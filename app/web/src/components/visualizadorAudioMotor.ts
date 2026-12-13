// Motor do visualizador de áudio reativo "Prisma Acústico Mineral" (spec 0037).
// Porte quase verbatim do protótipo Estúdio Neon (forseti-audio-shader.js,
// 2026-12-13): mesmo GLSL, mesma governança de FPS (idle 20, thinking 30,
// ativo até 60 — divisores inteiros de 60/120Hz), DPR cap, IntersectionObserver,
// pausa em aba oculta e recuperação de perda de contexto. O que ficou de fora:
// o gerenciador de microfone/síntese demo do protótipo standalone — aqui o
// AnalyserNode real chega de useVoz.ts e o streaming chega por pulsoStream().
import { FRAGMENT_PRISMA_ACUSTICO } from '../shaders/glsl/prismaAcustico.ts';
import { VERTEX_SHADER_UNIVERSAL, VERTICES_TRIANGULO_TELA } from '../shaders/glsl/comum.ts';

export type EstadoVisualizadorAudio = 'idle' | 'listening' | 'thinking' | 'streaming';
export type EnquadramentoVisualizadorAudio = 'modal' | 'stage';
export type TemaVisualizador = 'light' | 'dark';
export type SituacaoContextoAudio = 'ready' | 'unsupported' | 'error' | 'lost';

// Paleta Forseti Brandbook v4 (alinhada a tokens.css e paletaTema.ts) — os
// mesmos valores do protótipo, convertidos para RGB linear na hora do draw.
const PALETTES = {
  light: {
    surface: [0.988, 0.98, 0.965],
    bg: [0.961, 0.949, 0.922],
    primary: [0.086, 0.235, 0.22],
    change: [0.396, 0.255, 0.6],
    cord: [0.843, 0.773, 0.918],
    ok: [0.192, 0.412, 0.247],
  },
  dark: {
    surface: [0.082, 0.157, 0.145],
    bg: [0.055, 0.122, 0.114],
    primary: [0.91, 0.941, 0.933],
    change: [0.788, 0.698, 0.941],
    cord: [0.843, 0.773, 0.918],
    ok: [0.584, 0.843, 0.635],
  },
} as const;

function toLinear(rgb: readonly [number, number, number]): [number, number, number] {
  return [
    Math.pow(Math.max(0, rgb[0]), 2.2),
    Math.pow(Math.max(0, rgb[1]), 2.2),
    Math.pow(Math.max(0, rgb[2]), 2.2),
  ];
}

interface AmostraAudio {
  rms: number;
  bands: [number, number, number, number];
  live?: boolean;
}

// Perfis de fala sintética (prosódia pt-BR do protótipo): sílabas 3.5-5.5Hz,
// pausas de frase, formantes. Alimentam o shader quando não há AnalyserNode
// (fallback Linux/ALSA de useVoz ou stream puramente textual).
function sampleDemoSpeech(t: number): AmostraAudio {
  const phrasePos = (t % 3.4) / 3.4;
  const talking = phrasePos < 0.84 ? 1.0 : Math.max(0, 1.0 - (phrasePos - 0.84) / 0.08);
  const syl1 = Math.max(0, Math.sin(t * 14.5 + Math.sin(t * 2.3) * 1.4));
  const syl2 = Math.max(0, Math.sin(t * 9.2 + 1.1));
  const emphasis = 0.58 + 0.42 * Math.sin(t * 2.15 + 0.4);
  const env = talking * (0.2 + 0.8 * Math.pow(syl1 * 0.65 + syl2 * 0.35, 1.15)) * emphasis;
  const low = Math.min(1, env * (0.62 + 0.32 * Math.sin(t * 4.1)));
  const lowMid = Math.min(1, env * (0.85 + 0.25 * Math.cos(t * 6.7 + 0.6)));
  const highMid = Math.min(1, env * (0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(t * 19.3)), 2.0)));
  const high = Math.min(1, env * (0.3 + 0.6 * Math.pow(Math.max(0, Math.sin(t * 27.1 + 1.7)), 3.0)));
  const rms = Math.min(1, low * 0.28 + lowMid * 0.42 + highMid * 0.2 + high * 0.1);
  return { rms, bands: [low, lowMid, highMid, high] };
}

function sampleDemoStream(t: number, streamPulse: number, streamRate: number): AmostraAudio {
  const flowWave = 0.45 + 0.35 * Math.sin(t * 5.6) + 0.2 * Math.cos(t * 11.2 + 0.7);
  const energy = Math.min(1, 0.28 + 0.42 * streamRate + 0.38 * streamPulse);
  const low = Math.min(1, energy * (0.48 + 0.25 * Math.sin(t * 3.1)));
  const lowMid = Math.min(1, energy * (0.72 + 0.28 * flowWave));
  const highMid = Math.min(1, energy * (0.58 + 0.34 * Math.sin(t * 8.4 + 1.2) * 0.5 + 0.2));
  const high = Math.min(1, energy * (0.4 + 0.48 * streamPulse));
  const rms = Math.min(1, low * 0.25 + lowMid * 0.4 + highMid * 0.22 + high * 0.13);
  return { rms, bands: [low, lowMid, highMid, high] };
}

// Extrator de áudio sobre AnalyserNode real com suavização assimétrica
// (ataque 38ms, queda 165ms). Zero alocações por quadro.
function createAudioMeter() {
  let freqBuf: Uint8Array<ArrayBuffer> | null = null;
  let timeBuf: Uint8Array<ArrayBuffer> | null = null;
  let smoothedRms = 0;
  const smoothedBands: [number, number, number, number] = [0, 0, 0, 0];

  function bandMean(buf: Uint8Array, sampleRate: number, minHz: number, maxHz: number): number {
    const bins = buf.length;
    const hzPerBin = (sampleRate * 0.5) / bins;
    const i0 = Math.max(1, Math.floor(minHz / hzPerBin));
    const i1 = Math.min(bins - 1, Math.ceil(maxHz / hzPerBin));
    let sum = 0;
    let n = 0;
    for (let i = i0; i <= i1; i++) {
      sum += (buf[i] ?? 0) / 255;
      n++;
    }
    return n > 0 ? sum / n : 0;
  }

  return {
    sample(analyser: AnalyserNode | null, dtSec: number, fallbackSample: AmostraAudio | null): AmostraAudio {
      let targetRms = 0;
      let targetBands: [number, number, number, number] = [0, 0, 0, 0];
      let usedLive = false;
      if (analyser && analyser.frequencyBinCount > 0) {
        if (!freqBuf || freqBuf.length !== analyser.frequencyBinCount) {
          freqBuf = new Uint8Array(analyser.frequencyBinCount);
          timeBuf = new Uint8Array(analyser.fftSize || analyser.frequencyBinCount * 2);
        }
        analyser.getByteFrequencyData(freqBuf);
        analyser.getByteTimeDomainData(timeBuf!);
        let sq = 0;
        for (let i = 0; i < timeBuf!.length; i++) {
          const v = ((timeBuf![i] ?? 128) - 128) / 128;
          sq += v * v;
        }
        const rawRms = Math.sqrt(sq / timeBuf!.length);
        const sr = (analyser.context && analyser.context.sampleRate) || 48000;
        const b0 = Math.min(1, Math.max(0, (bandMean(freqBuf, sr, 80, 300) - 0.04) * 1.55));
        const b1 = Math.min(1, Math.max(0, (bandMean(freqBuf, sr, 300, 1200) - 0.03) * 1.75));
        const b2 = Math.min(1, Math.max(0, (bandMean(freqBuf, sr, 1200, 3400) - 0.025) * 2.05));
        const b3 = Math.min(1, Math.max(0, (bandMean(freqBuf, sr, 3400, 8000) - 0.02) * 2.35));
        const rmsGain = Math.min(1, Math.max(0, (rawRms - 0.008) * 5.2));
        const fftEnergy = b0 * 0.28 + b1 * 0.42 + b2 * 0.2 + b3 * 0.1;
        targetRms = Math.min(1, Math.max(rmsGain, fftEnergy));
        targetBands = [b0, b1, b2, b3];
        usedLive = true;
      } else if (fallbackSample) {
        targetRms = fallbackSample.rms;
        targetBands = fallbackSample.bands;
      }
      const dtMs = Math.min(64, Math.max(4, dtSec * 1000));
      const aUp = 1 - Math.exp(-dtMs / 38);
      const aDown = 1 - Math.exp(-dtMs / 165);
      smoothedRms += (targetRms - smoothedRms) * (targetRms > smoothedRms ? aUp : aDown);
      for (let k = 0; k < 4; k++) {
        const tVal = targetBands[k] ?? 0;
        const atual = smoothedBands[k] ?? 0;
        smoothedBands[k] = atual + (tVal - atual) * (tVal > atual ? aUp : aDown);
      }
      return {
        rms: smoothedRms,
        bands: [smoothedBands[0], smoothedBands[1], smoothedBands[2], smoothedBands[3]],
        live: usedLive,
      };
    },
  };
}

export interface OpcoesVisualizadorAudio {
  canvas: HTMLCanvasElement;
  layout: EnquadramentoVisualizadorAudio;
  theme: TemaVisualizador;
  state: EstadoVisualizadorAudio;
  mobileProfile: boolean;
  reducedMotion: boolean;
  getAnalyser: () => AnalyserNode | null;
  getEnergia?: () => number;
  onContextChange?: (situacao: SituacaoContextoAudio) => void;
}

export interface VisualizadorAudioInstancia {
  setState: (estado: EstadoVisualizadorAudio) => void;
  setTheme: (tema: TemaVisualizador) => void;
  setLayout: (enquadramento: EnquadramentoVisualizadorAudio) => void;
  setReducedMotion: (reduzido: boolean) => void;
  pulseStream: (forca?: number) => void;
  destroy: () => void;
}

export function criarVisualizadorAudio(options: OpcoesVisualizadorAudio): VisualizadorAudioInstancia {
  const canvas = options.canvas;
  let layout = options.layout;
  let theme = options.theme;
  let state: EstadoVisualizadorAudio = options.state;
  const mobileProfile = options.mobileProfile;
  let reducedMotion = options.reducedMotion;
  const onContextChange = options.onContextChange ?? null;
  const externalAnalyserGetter = options.getAnalyser;
  const externalEnergiaGetter = options.getEnergia ?? null;
  const meter = createAudioMeter();

  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let posBuffer: WebGLBuffer | null = null;
  interface UniformsPrisma {
    uRes: WebGLUniformLocation | null;
    uDpr: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
    uLayout: WebGLUniformLocation | null;
    uRms: WebGLUniformLocation | null;
    uBands: WebGLUniformLocation | null;
    uState: WebGLUniformLocation | null;
    uStreamPhase: WebGLUniformLocation | null;
    uStreamPulse: WebGLUniformLocation | null;
    uStreamRate: WebGLUniformLocation | null;
    uColSurface: WebGLUniformLocation | null;
    uColPrimary: WebGLUniformLocation | null;
    uColChange: WebGLUniformLocation | null;
    uColCord: WebGLUniformLocation | null;
    uColOk: WebGLUniformLocation | null;
  }
  let uniforms: UniformsPrisma | null = null;
  let contextLost = false;
  let supported = true;

  let simTime = 2.4;
  let streamPhase = 1.2;
  let streamPulse = 0;
  let streamRate = 0.65;
  let darkLerp = theme === 'dark' ? 1.0 : 0.0;
  let stateWeights = [
    state === 'idle' ? 1 : 0,
    state === 'listening' ? 1 : 0,
    state === 'thinking' ? 1 : 0,
    state === 'streaming' ? 1 : 0,
  ];

  let rafId: number | null = null;
  let lastRafMs = 0;
  let lastDrawMs = 0;
  let isVisible = true;
  let destroyed = false;

  let currentDpr = 1;
  let lastSample: AmostraAudio = { rms: 0, bands: [0, 0, 0, 0], live: false };

  function getDprCap(): number {
    const raw = window.devicePixelRatio || 1;
    if (mobileProfile) {
      const narrow = (canvas.clientWidth || window.innerWidth) < 340;
      return Math.min(raw, narrow ? 1.0 : 1.25);
    }
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return Math.min(raw, isCoarse ? 1.25 : 1.75);
  }

  // Teto de FPS por estado (divisores inteiros de 60/120Hz, sem judder):
  // idle = 20, thinking = 30, listening/streaming = 60.
  function getTargetFps(): number {
    if (reducedMotion) return 0;
    if (state === 'idle' && (stateWeights[0] ?? 0) > 0.92) return 20;
    if (state === 'thinking' && (stateWeights[2] ?? 0) > 0.92) return 30;
    return 60;
  }

  function compileShader(glCtx: WebGLRenderingContext | WebGL2RenderingContext, type: number, src: string) {
    const sh = glCtx.createShader(type);
    if (!sh) return null;
    glCtx.shaderSource(sh, src);
    glCtx.compileShader(sh);
    if (!glCtx.getShaderParameter(sh, glCtx.COMPILE_STATUS)) {
      const info = glCtx.getShaderInfoLog(sh);
      glCtx.deleteShader(sh);
      throw new Error('Shader compile error: ' + info);
    }
    return sh;
  }

  function initWebGL(): boolean {
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    };
    gl = (canvas.getContext('webgl2', attrs) ||
      canvas.getContext('webgl', attrs)) as WebGLRenderingContext | WebGL2RenderingContext | null;
    if (!gl) {
      supported = false;
      onContextChange?.('unsupported');
      return false;
    }

    try {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_UNIVERSAL);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_PRISMA_ACUSTICO);
      if (!vs || !fs) throw new Error('Falha ao alocar shaders');
      program = gl.createProgram();
      if (!program) throw new Error('Falha ao alocar programa');
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error('Program link error: ' + gl.getProgramInfoLog(program));
      }

      posBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, VERTICES_TRIANGULO_TELA, gl.STATIC_DRAW);

      const aPos = gl.getAttribLocation(program, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      uniforms = {
        uRes: gl.getUniformLocation(program, 'uRes'),
        uDpr: gl.getUniformLocation(program, 'uDpr'),
        uTime: gl.getUniformLocation(program, 'uTime'),
        uDark: gl.getUniformLocation(program, 'uDark'),
        uLayout: gl.getUniformLocation(program, 'uLayout'),
        uRms: gl.getUniformLocation(program, 'uRms'),
        uBands: gl.getUniformLocation(program, 'uBands'),
        uState: gl.getUniformLocation(program, 'uState'),
        uStreamPhase: gl.getUniformLocation(program, 'uStreamPhase'),
        uStreamPulse: gl.getUniformLocation(program, 'uStreamPulse'),
        uStreamRate: gl.getUniformLocation(program, 'uStreamRate'),
        uColSurface: gl.getUniformLocation(program, 'uColSurface'),
        uColPrimary: gl.getUniformLocation(program, 'uColPrimary'),
        uColChange: gl.getUniformLocation(program, 'uColChange'),
        uColCord: gl.getUniformLocation(program, 'uColCord'),
        uColOk: gl.getUniformLocation(program, 'uColOk'),
      };

      gl.useProgram(program);
      supported = true;
      contextLost = false;
      onContextChange?.('ready');
      return true;
    } catch (err) {
      console.error('[VisualizadorAudioShader]', err);
      supported = false;
      onContextChange?.('error');
      return false;
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || canvas.clientWidth || 320));
    const cssH = Math.max(1, Math.round(rect.height || canvas.clientHeight || 140));
    currentDpr = getDprCap();
    const targetW = Math.max(1, Math.round(cssW * currentDpr));
    const targetH = Math.max(1, Math.round(cssH * currentDpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    if (gl && !contextLost) {
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    if (reducedMotion) {
      drawFrame();
    }
  }

  function applyStaticSnapshot() {
    stateWeights = [
      state === 'idle' ? 1 : 0,
      state === 'listening' ? 1 : 0,
      state === 'thinking' ? 1 : 0,
      state === 'streaming' ? 1 : 0,
    ];
    darkLerp = theme === 'dark' ? 1.0 : 0.0;
    if (state === 'listening') {
      lastSample = { rms: 0.56, bands: [0.48, 0.72, 0.58, 0.36], live: false };
    } else if (state === 'streaming') {
      lastSample = { rms: 0.52, bands: [0.42, 0.64, 0.54, 0.44], live: false };
      streamPulse = 0.65;
      streamRate = 0.82;
    } else if (state === 'thinking') {
      lastSample = { rms: 0.14, bands: [0.12, 0.18, 0.16, 0.1], live: false };
    } else {
      lastSample = { rms: 0.04, bands: [0.04, 0.05, 0.03, 0.02], live: false };
    }
    drawFrame();
  }

  function drawFrame() {
    if (!gl || !program || !uniforms || contextLost || !supported) return;

    const pal = theme === 'dark' ? PALETTES.dark : PALETTES.light;
    const cSurf = toLinear(pal.surface as unknown as [number, number, number]);
    const cPrim = toLinear(pal.primary as unknown as [number, number, number]);
    const cChg = toLinear(pal.change as unknown as [number, number, number]);
    const cCord = toLinear(pal.cord as unknown as [number, number, number]);
    const cOk = toLinear(pal.ok as unknown as [number, number, number]);

    gl.useProgram(program);
    gl.uniform2f(uniforms.uRes ?? null, canvas.width, canvas.height);
    gl.uniform1f(uniforms.uDpr ?? null, currentDpr);
    gl.uniform1f(uniforms.uTime ?? null, simTime);
    gl.uniform1f(uniforms.uDark ?? null, darkLerp);
    gl.uniform1f(uniforms.uLayout ?? null, layout === 'stage' ? 1.0 : 0.0);
    gl.uniform1f(uniforms.uRms ?? null, lastSample.rms);
    gl.uniform4f(
      uniforms.uBands,
      lastSample.bands[0] ?? 0,
      lastSample.bands[1] ?? 0,
      lastSample.bands[2] ?? 0,
      lastSample.bands[3] ?? 0,
    );
    gl.uniform4f(
      uniforms.uState ?? null,
      stateWeights[0] ?? 0,
      stateWeights[1] ?? 0,
      stateWeights[2] ?? 0,
      stateWeights[3] ?? 0,
    );
    gl.uniform1f(uniforms.uStreamPhase ?? null, streamPhase);
    gl.uniform1f(uniforms.uStreamPulse ?? null, streamPulse);
    gl.uniform1f(uniforms.uStreamRate ?? null, streamRate);
    gl.uniform3f(uniforms.uColSurface ?? null, cSurf[0], cSurf[1], cSurf[2]);
    gl.uniform3f(uniforms.uColPrimary ?? null, cPrim[0], cPrim[1], cPrim[2]);
    gl.uniform3f(uniforms.uColChange ?? null, cChg[0], cChg[1], cChg[2]);
    gl.uniform3f(uniforms.uColCord ?? null, cCord[0], cCord[1], cCord[2]);
    gl.uniform3f(uniforms.uColOk ?? null, cOk[0], cOk[1], cOk[2]);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function stepSimulation(dtSec: number) {
    simTime += dtSec;

    const targetDark = theme === 'dark' ? 1.0 : 0.0;
    darkLerp += (targetDark - darkLerp) * (1 - Math.exp(-8.0 * dtSec));

    const targets = [
      state === 'idle' ? 1 : 0,
      state === 'listening' ? 1 : 0,
      state === 'thinking' ? 1 : 0,
      state === 'streaming' ? 1 : 0,
    ];
    const kState = 1 - Math.exp(-5.8 * dtSec);
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const alvoI = targets[i] ?? 0;
      const pesoI = stateWeights[i] ?? 0;
      stateWeights[i] = pesoI + (alvoI - pesoI) * kState;
      sum += stateWeights[i] ?? 0;
    }
    if (sum > 0.001) {
      for (let j = 0; j < 4; j++) stateWeights[j] = (stateWeights[j] ?? 0) / sum;
    }

    if ((stateWeights[3] ?? 0) > 0.01) {
      const speed = 1.05 + 1.35 * streamRate + 0.95 * streamPulse;
      streamPhase += dtSec * speed;
    }
    streamPulse *= Math.exp(-dtSec * 4.4);
    const targetRate = state === 'streaming' ? Math.max(0.55, streamRate) : 0.0;
    streamRate += (targetRate - streamRate) * (1 - Math.exp(-2.2 * dtSec));

    const liveAnalyser = externalAnalyserGetter();
    let fallback: AmostraAudio;
    if (state === 'listening') {
      fallback = sampleDemoSpeech(simTime);
      // Sem AnalyserNode (fallback Linux/ALSA de useVoz): a energia
      // sintética do reconhecimento de fala modula o envelope demo.
      const energia = externalEnergiaGetter ? externalEnergiaGetter() : 0;
      if (!liveAnalyser && energia > 0.01) {
        const escala = Math.min(1, 0.35 + energia * 0.85);
        fallback = {
          rms: fallback.rms * escala,
          bands: [
            (fallback.bands[0] ?? 0) * escala,
            (fallback.bands[1] ?? 0) * escala,
            (fallback.bands[2] ?? 0) * escala,
            (fallback.bands[3] ?? 0) * escala,
          ],
        };
      }
    } else if (state === 'streaming') {
      fallback = sampleDemoStream(simTime, streamPulse, streamRate);
    } else if (state === 'thinking') {
      const th = 0.14 + 0.06 * Math.sin(simTime * 2.8);
      fallback = { rms: th, bands: [th * 0.8, th, th * 1.1, th * 0.6] };
    } else {
      const idl = 0.03 + 0.015 * Math.sin(simTime * 0.9);
      fallback = { rms: idl, bands: [idl, idl * 1.1, idl * 0.8, idl * 0.5] };
    }

    const useLive = state === 'listening' || state === 'streaming' ? liveAnalyser : null;
    lastSample = meter.sample(useLive, dtSec, fallback);
  }

  function loop(nowMs: number) {
    rafId = null;
    if (destroyed || reducedMotion || contextLost || !supported || document.hidden || !isVisible) {
      return;
    }

    const currentTargetFps = getTargetFps();
    const minFrameMs = currentTargetFps > 0 ? 1000 / currentTargetFps : 1000;
    const threshold = currentTargetFps >= 60 ? 13.5 : minFrameMs - 2.0;

    if (lastDrawMs === 0 || nowMs - lastDrawMs >= threshold) {
      const dtSec = lastRafMs > 0 ? Math.min((nowMs - lastRafMs) / 1000, 0.064) : 1 / 60;
      lastRafMs = nowMs;
      lastDrawMs = nowMs;

      stepSimulation(dtSec);
      drawFrame();
    }

    rafId = window.requestAnimationFrame(loop);
  }

  function startLoop() {
    if (destroyed || reducedMotion || contextLost || !supported || document.hidden || !isVisible) {
      return;
    }
    if (rafId !== null) return;
    lastRafMs = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function onVisibilityChange() {
    if (document.hidden) stopLoop();
    else startLoop();
  }

  function onContextLost(e: Event) {
    e.preventDefault();
    contextLost = true;
    stopLoop();
    onContextChange?.('lost');
  }

  function onContextRestored() {
    contextLost = false;
    if (initWebGL()) {
      resize();
      if (reducedMotion) applyStaticSnapshot();
      else startLoop();
    }
  }

  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
  document.addEventListener('visibilitychange', onVisibilityChange);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas);
  }

  let intersectionObserver: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) startLoop();
        else stopLoop();
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(canvas);
  }

  initWebGL();
  resize();
  if (reducedMotion) {
    applyStaticSnapshot();
  } else {
    startLoop();
  }

  return {
    setState(nextState: EstadoVisualizadorAudio) {
      if (['idle', 'listening', 'thinking', 'streaming'].indexOf(nextState) === -1) return;
      state = nextState;
      if (nextState === 'streaming') {
        streamRate = Math.max(streamRate, 0.72);
        streamPulse = Math.max(streamPulse, 0.65);
      }
      if (reducedMotion) {
        applyStaticSnapshot();
      }
    },
    setTheme(nextTheme: TemaVisualizador) {
      theme = nextTheme;
      if (reducedMotion) {
        darkLerp = theme === 'dark' ? 1.0 : 0.0;
        drawFrame();
      }
    },
    setLayout(nextLayout: EnquadramentoVisualizadorAudio) {
      layout = nextLayout;
      resize();
      if (reducedMotion) drawFrame();
    },
    setReducedMotion(enabled: boolean) {
      reducedMotion = Boolean(enabled);
      if (reducedMotion) {
        stopLoop();
        applyStaticSnapshot();
      } else {
        startLoop();
      }
    },
    pulseStream(strength?: number) {
      const s = typeof strength === 'number' ? strength : 0.78;
      streamPulse = Math.min(1.0, Math.max(streamPulse, s));
      streamRate = Math.min(1.0, streamRate * 0.75 + 0.25 * Math.min(1.0, 0.55 + s * 0.45));
    },
    destroy() {
      destroyed = true;
      stopLoop();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      if (gl && !contextLost) {
        if (posBuffer) gl.deleteBuffer(posBuffer);
        if (program) gl.deleteProgram(program);
      }
    },
  };
}
