// Fragment shader "Prisma Acústico Mineral" (spec 0037) — portado do
// protótipo Estúdio Neon (audio-visualizer-neon, 2026-12-13) sem alteração
// de lógica: passe único analítico, 0 raymarch, 0 texturas, GLSL ES 1.00.
// Uniforms e estados seguem o contrato do relatório de integração.

export const FRAGMENT_PRISMA_ACUSTICO = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;

uniform vec2  uRes;
uniform float uDpr;
uniform float uTime;
uniform float uDark;
uniform float uLayout;       // 0.0 = Modal compacto (orbe), 1.0 = Palco #/ia (horizontal)
uniform float uRms;          // Nível RMS suavizado [0..1]
uniform vec4  uBands;        // x=low(80-300Hz), y=lowMid(300-1.2k), z=highMid(1.2-3.4k), w=high(3.4-8k)
uniform vec4  uState;        // x=idle, y=listening, z=thinking, w=streaming
uniform float uStreamPhase;  // Fase monotônica proporcional à cadência do stream
uniform float uStreamPulse;  // Pulso decaído [0..1] a cada chunk/token de stream
uniform float uStreamRate;   // Vazão suavizada do stream [0..1]
uniform vec3  uColSurface;
uniform vec3  uColPrimary;
uniform vec3  uColChange;
uniform vec3  uColCord;
uniform vec3  uColOk;

const float PI  = 3.14159265;
const float TAU = 6.28318530;

// Hash leve e noise 2D (sem loops, compatível mobile)
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Interleaved Gradient Noise dither (+/-1.5/255) contra banding 8-bit
float ignDither(vec2 fc) {
  float n = fract(52.9829189 * fract(dot(fc, vec2(0.06711056, 0.00583715))));
  return (n - 0.5) * (3.0 / 255.0);
}

vec3 linearToSrgb(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

// Curva fílmica preservando saturação cromática (evita lavado branco em altas luzes)
vec3 filmicPreserveChroma(vec3 c) {
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float mapped = (lum * (1.85 * lum + 0.25)) / (lum * (1.85 * lum + 0.95) + 0.14);
  vec3 scaled = c * (mapped / max(lum, 0.0001));
  // Desatura apenas nos picos especulares reais (> 0.85)
  float peak = smoothstep(0.78, 1.35, lum);
  return mix(scaled, vec3(mapped), peak * 0.35);
}

// Avalia uma fita harmônica óptica e sua derivada analítica (espessura constante)
vec2 evalRibbon(float x, float idx, float wIdle, float wListen, float wThink, float wStream) {
  float fi = idx;
  float bandVal = (idx < 0.5) ? uBands.x : (idx < 1.5) ? uBands.y : (idx < 2.5) ? uBands.z : uBands.w;
  float freq = 1.65 + fi * 0.62;
  float spread = (fi - 1.5) * 0.052;

  // 1) Idle: respiração mineral lenta e poética
  float phIdle = x * (freq * 1.05) + uTime * (0.42 + fi * 0.10) + fi * 1.48;
  float ampIdle = 0.042 + 0.014 * sin(uTime * 0.65 + fi);
  float yIdle = spread * 0.58 + ampIdle * sin(phIdle);
  float dIdle = ampIdle * (freq * 1.05) * cos(phIdle);

  // 2) Listening: espectro acústico bilateral C-infinito suave (sem quina em x=0)
  float rSmooth = sqrt(x * x + 0.055);
  float drdx = x / rSmooth;
  float k1 = freq * 2.25;
  float k2 = freq * 4.10;
  float phL1 = rSmooth * k1 - uTime * (3.1 + fi * 0.52) + fi * 1.32;
  float phL2 = x * k2 + uTime * (4.1 - fi * 0.38) + fi * 2.05;
  float ampL = 0.10 + 0.245 * bandVal + 0.14 * uRms;
  float envBell = exp(-x * x * 1.35);
  float h2w = 0.22 + 0.24 * uBands.w;
  float yListen = spread * (0.65 + 1.25 * uRms) + ampL * envBell * (sin(phL1) * 0.78 + sin(phL2) * h2w);
  float dListen = ampL * envBell * (cos(phL1) * k1 * drdx * 0.78 + cos(phL2) * k2 * h2w);

  // 3) Thinking: pacote interferométrico disciplinado varrendo suavemente
  float scanX = sin(uTime * 1.25) * 0.52;
  float envThink = exp(-pow((x - scanX) * 2.2, 2.0));
  float kT = 5.0 + fi * 1.15;
  float phT = (x - scanX) * kT - uTime * (2.4 + fi * 0.32) + fi * 1.57;
  float ampT = (0.048 + 0.125 * envThink) * (0.86 + 0.14 * sin(uTime * 2.8 + fi));
  float yThink = spread * 0.42 + ampT * sin(phT);
  float dThink = ampT * kT * cos(phT);

  // 4) Streaming: correnteza sedosa direcional movida por uStreamPhase + ondas viajantes
  float kS1 = 2.45 + fi * 0.52;
  float kS2 = 4.95 + fi * 0.78;
  float flowPh = x * kS1 - uStreamPhase * (1.75 + fi * 0.24) + fi * 1.25;
  float flowPh2 = x * kS2 - uStreamPhase * (2.75 + fi * 0.30) - fi * 0.85;
  // Cristas luminosas viajando da esquerda para a direita a cada chunk do stream
  float crestPos = fract(uStreamPhase * 0.20 + fi * 0.21) * 2.8 - 1.4;
  float crestEnv = exp(-pow((x - crestPos) * 2.2, 2.0)) * (0.40 + 0.85 * uStreamPulse);
  float ampS = (0.115 + 0.125 * uStreamRate + 0.105 * uRms + 0.085 * bandVal) * (0.80 + 0.52 * crestEnv);
  float yStream = spread * 1.15 + ampS * (sin(flowPh) * 0.70 + sin(flowPh2) * 0.30);
  float dStream = ampS * (kS1 * cos(flowPh) * 0.70 + kS2 * cos(flowPh2) * 0.30);

  float y = yIdle * wIdle + yListen * wListen + yThink * wThink + yStream * wStream;
  float dy = dIdle * wIdle + dListen * wListen + dThink * wThink + dStream * wStream;
  return vec2(y, dy);
}

// Gotículas & micro-cometas luminosos procedurais O(1) acompanhando a corrente do stream
// Raio estritamente contido dentro da célula (< 0.26 vs margem 0.28) => zero artefato de grade.
vec2 evalStreamMotes(vec2 p, float aspect, float flowShift, float ampGuide, float pulse) {
  float coreAcc = 0.0;
  float haloAcc = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float speed = 0.72 + fl * 0.44;
    float cellX = (layer == 0) ? 2.6 : 4.2;
    float cellY = (layer == 0) ? 2.6 : 4.2;
    // Acompanha a ondulação da correnteza principal
    float driftY = sin(p.x * (2.4 + fl * 0.9) - flowShift * (1.75 + fl * 0.35) + fl * 1.8) * (0.15 + 0.14 * ampGuide);
    // Espaço isotrópico (x multiplicado por aspect) => células quadradas e gotas redondas
    vec2 q = vec2(p.x * aspect - flowShift * speed * 0.56, p.y - driftY);
    vec2 g = vec2(q.x * cellX, q.y * cellY);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float rnd = hash21(id + fl * 37.1);
    float rnd2 = hash21(id * 1.7 + 19.3 + fl * 11.0);
    float active = step(0.44, rnd);
    // Offset contido em [-0.21, +0.21] garante >= 0.29 de folga até qualquer borda de célula
    vec2 offset = (vec2(rnd, rnd2) - 0.5) * 0.42;
    vec2 d = f - offset;
    // Leve cauda aerodinâmica para a esquerda (direção da correnteza)
    vec2 dTail = vec2(d.x * (d.x < 0.0 ? 0.62 : 1.15), d.y * 1.12);
    float distCore = length(d);
    float distTail = length(dTail);
    float twinkle = 0.58 + 0.42 * sin(uTime * (3.2 + rnd * 4.0) + rnd2 * TAU);
    float rad = (0.055 + 0.042 * rnd2) * (0.88 + 0.32 * pulse);
    float core = smoothstep(rad, rad * 0.18, distCore);
    // Halo com suporte compacto estrito (0.0 exato para distTail >= 0.27)
    float hNorm = clamp(1.0 - distTail / 0.27, 0.0, 1.0);
    float halo = hNorm * hNorm * hNorm * 0.72;
    float cellSafe = smoothstep(0.495, 0.34, max(abs(f.x), abs(f.y)));
    // Concentra as gotículas perto da faixa de correnteza
    float riverMask = exp(-pow(p.y - driftY * 0.85, 2.0) * 5.6);
    float lw = (layer == 0) ? 1.0 : 0.76;
    coreAcc += active * core * cellSafe * twinkle * riverMask * lw;
    haloAcc += active * halo * cellSafe * twinkle * riverMask * lw;
  }
  return vec2(clamp(coreAcc, 0.0, 1.3), clamp(haloAcc, 0.0, 1.3));
}

void main() {
  vec2 res = max(uRes, vec2(1.0));
  float aspect = res.x / res.y;
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * 2.0;
  vec2 pa = vec2(p.x * aspect, p.y);

  float wIdle   = uState.x;
  float wListen = uState.y;
  float wThink  = uState.z;
  float wStream = uState.w;

  // Cores semânticas em espaço linear calibradas para Claro (Carrara) e Escuro (Obsidiana)
  vec3 jadeDeep   = mix(vec3(0.010, 0.068, 0.058), vec3(0.025, 0.220, 0.180), uDark);
  vec3 jadeBright = mix(vec3(0.028, 0.220, 0.145), vec3(0.115, 0.580, 0.395), uDark);
  vec3 ametDeep   = mix(vec3(0.135, 0.042, 0.340), vec3(0.240, 0.105, 0.620), uDark);
  vec3 ametVivid  = mix(vec3(0.275, 0.095, 0.610), vec3(0.520, 0.295, 0.940), uDark);
  vec3 orchidGlow = mix(vec3(0.540, 0.340, 0.880), vec3(0.750, 0.585, 0.995), uDark);
  vec3 pearlGlow  = mix(vec3(0.860, 0.790, 0.985), vec3(0.920, 0.865, 1.000), uDark);
  vec3 specWhite  = vec3(0.995, 0.990, 1.000);

  // Fundo mineral sutil de cavidade óptica
  float vig = smoothstep(1.65, 0.12, length(p * vec2(0.82, 1.04)));
  vec3 bgDark = mix(vec3(0.004, 0.014, 0.013), vec3(0.012, 0.032, 0.030), vig);
  vec3 bgLight = mix(vec3(0.942, 0.928, 0.900), vec3(0.985, 0.978, 0.964), vig);
  vec3 baseBg = mix(bgLight, bgDark, uDark);

  // Janela suave nas bordas para nada cortar seco
  float hannX = smoothstep(0.0, 0.13, uv.x) * smoothstep(1.0, 0.87, uv.x);
  float hannY = smoothstep(0.0, 0.10, uv.y) * smoothstep(1.0, 0.90, uv.y);

  // ==========================================================================
  // CAMADA A: FITAS HARMÔNICAS ÓPTICAS (seda translúcida + cáustica nos cruzamentos)
  // ==========================================================================
  float ribbonScaleX = mix(1.05, 1.42, uLayout);
  float rx = p.x * ribbonScaleX;
  float ry = p.y * mix(1.36, 1.08, uLayout);
  float pxPerUnit = res.y * 0.5 / mix(1.36, 1.08, uLayout);

  float ribbonSum = 0.0;
  float ribbonMax = 0.0;
  float ribbonHalo = 0.0;
  vec3  ribbonColAcc = vec3(0.0);
  float ribbonColW = 0.0;

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 resR = evalRibbon(rx, fi, wIdle, wListen, wThink, wStream);
    float yC = resR.x;
    float dy = resR.y * (ribbonScaleX / max(aspect, 0.5));
    float dOrtho = abs(ry - yC) / sqrt(1.0 + dy * dy * 0.45);
    float dPx = dOrtho * pxPerUnit;

    // Traço calibrado por DPR: fino e lapidado (evita faixa grossa estourada)
    float baseThick = mix(1.45, 2.05, uLayout) + (fi == 1.0 ? 0.55 : 0.0);
    float thickness = (baseThick + uRms * 0.85 * wListen + uStreamPulse * 0.70 * wStream) * max(uDpr, 1.0);
    float coreLine = 1.0 - smoothstep(thickness * 0.30, thickness * 1.38, dPx);
    float silkAura = exp(-dOrtho * mix(8.5, 6.2, uLayout)) * (0.24 + 0.22 * uRms * wListen + 0.22 * wStream);
    float weight = (0.72 + 0.28 * (1.0 - abs(fi - 1.5) * 0.5));

    ribbonSum += coreLine * weight;
    ribbonMax = max(ribbonMax, coreLine * weight);
    ribbonHalo += silkAura * weight;

    float tMix = fi / 3.0;
    vec3 cIdle   = mix(jadeDeep, ametDeep, 0.38 + 0.45 * tMix);
    vec3 cListen = mix(ametDeep, ametVivid, clamp(0.20 + 0.62 * tMix + 0.28 * uRms, 0.0, 1.0));
    vec3 cThink  = mix(jadeDeep, ametVivid, 0.28 + 0.48 * (0.5 + 0.5 * sin(rx * 2.0 - uTime * 1.6 + fi)));
    // Streaming alterna seda ametista e corrente mineral jade-esmeralda
    float sWave = 0.5 + 0.5 * sin(rx * 1.9 - uStreamPhase * 1.45 + fi * 1.1);
    vec3 cStream = mix(ametVivid, jadeBright, clamp(0.15 + 0.62 * tMix * 0.7 + 0.32 * sWave, 0.0, 1.0));
    vec3 cRib = cIdle * wIdle + cListen * wListen + cThink * wThink + cStream * wStream;

    float contribution = coreLine * weight + silkAura * 0.62;
    ribbonColAcc += cRib * contribution;
    ribbonColW += contribution;
  }

  float causticCross = clamp((ribbonSum - ribbonMax) * 1.45, 0.0, 1.0);
  vec3 ribbonTint = (ribbonColW > 0.0001) ? (ribbonColAcc / ribbonColW) : ametDeep;
  float modalRibbonGate = mix(0.22 * wIdle + 0.78 * wListen + 0.45 * wThink + 0.98 * wStream, 1.0, uLayout);
  float ribbonVis = hannX * hannY * modalRibbonGate;

  // ==========================================================================
  // CAMADA B: ORBE MINERAL ESCULTURAL (protagonista no Modal)
  // ==========================================================================
  float orbStrength = 1.0 - uLayout;
  float orbMask = 0.0;
  float orbRim = 0.0;
  float orbAura = 0.0;
  float orbSpec = 0.0;
  float orbCausticIn = 0.0;
  float orbRings = 0.0;
  float thinkArcs = 0.0;
  vec3  orbColor = ametDeep;

  if (orbStrength > 0.01) {
    // No streaming, o orbe vira lente aerodinâmica de fluxo
    vec2 qOrb = pa * vec2(mix(1.0, 0.82, wStream), mix(1.0, 1.10, wStream));
    float r = length(qOrb);
    float ang = atan(qOrb.y, qOrb.x);

    float nWarp = vnoise(qOrb * 2.4 + vec2(uTime * 0.42 - uStreamPhase * 0.35 * wStream, -uTime * 0.30)) - 0.5;
    float lobIdle = 0.015 * sin(ang * 2.0 + uTime * 0.75) + 0.010 * cos(ang * 3.0 - uTime * 0.55);
    float lobListen = (0.044 * uBands.y + 0.028 * uRms) * sin(ang * 3.0 - uTime * 3.6)
                    + (0.032 * uBands.z) * cos(ang * 5.0 + uTime * 5.0)
                    + (0.020 * uBands.w) * sin(ang * 7.0 - uTime * 6.5);
    // Thinking usa harmônico trefoil (3 lóbulos suaves) em vez de 4 (evita aspecto quadrado)
    float lobThink = 0.016 * sin(ang * 3.0 - uTime * 2.2) + 0.010 * cos(ang * 2.0 + uTime * 1.6);
    float lobStream = 0.028 * sin(ang * 2.0 - uStreamPhase * 2.1) + 0.020 * uStreamPulse * cos(ang * 3.0 - uStreamPhase * 3.0);

    float baseRad = 0.42
                  + 0.014 * sin(uTime * 1.10) * wIdle
                  + (0.038 + 0.115 * uBands.x + 0.062 * uRms) * wListen
                  - 0.022 * wThink
                  + (0.026 + 0.048 * uStreamPulse + 0.032 * uRms) * wStream;

    float surfR = baseRad + lobIdle * wIdle + lobListen * wListen + lobThink * wThink + lobStream * wStream + nWarp * (0.024 + 0.052 * wListen + 0.046 * wStream);
    float sdf = r - surfR;

    // Corpo volumétrico translúcido com borda lapidada
    orbMask = (1.0 - smoothstep(-0.018, 0.030, sdf)) * orbStrength;
    // Borda Fresnel fina e elegante (não estoura em branco grosso)
    float rimBand = exp(-pow((r - surfR * 0.93) / 0.052, 2.0));
    orbRim = rimBand * (0.45 + 0.42 * uRms * wListen + 0.42 * wThink + 0.46 * wStream) * orbStrength;
    orbAura = exp(-max(sdf, 0.0) * 4.4) * (0.24 + 0.36 * uRms * wListen + 0.22 * wThink + 0.34 * wStream) * orbStrength;

    // Folhas de luz internas (efeito vidro prismático/líquido multi-camada)
    vec2 fCoord = qOrb * 2.7 + vec2(-uStreamPhase * 0.65 * wStream + uTime * 0.22 * wIdle, sin(uTime * 0.55) * 0.25);
    float fold1 = sin(fCoord.x * 2.5 + cos(fCoord.y * 2.6 - uTime * (0.85 + 1.8 * wListen + 1.1 * wStream)));
    float fold2 = cos(fCoord.y * 3.1 - sin(fCoord.x * 2.2 + uTime * (0.65 + 1.4 * wListen + 1.6 * wStream)));
    float innerMix = clamp((fold1 * 0.5 + 0.5) * 0.55 + (fold2 * 0.5 + 0.5) * 0.45, 0.0, 1.0);
    // Veio cáustico interno delicado acompanhando a curvatura da esfera
    float innerVeil = exp(-abs(fold1 + fold2 * 0.65) * 3.8) * smoothstep(surfR, surfR * 0.15, r);
    orbCausticIn = innerVeil * (0.35 + 0.55 * wListen + 0.40 * wThink + 0.65 * wStream) * orbMask;

    // Profundidade radial (centro mais translúcido-profundo, menisco mais luminoso)
    float radialDepth = smoothstep(0.0, surfR, r);

    // Specular direcional superior-esquerdo (sensação de cristal lapidado)
    float specDot = exp(-pow(length(qOrb - vec2(-0.14, 0.15)) * 5.2, 2.0)) * (0.55 + 0.30 * innerMix);
    float specArc = smoothstep(0.28, 0.96, dot(normalize(qOrb + vec2(0.0001)), normalize(vec2(-0.55, 0.72))))
                  * exp(-pow((r - surfR * 0.80) / 0.068, 2.0));
    orbSpec = (specDot * 0.68 + specArc * 0.52) * orbMask;

    vec3 cOrbIdle   = mix(jadeDeep, ametDeep, 0.30 + 0.58 * innerMix + 0.15 * radialDepth);
    vec3 cOrbListen = mix(ametDeep, ametVivid, clamp(0.18 + 0.62 * innerMix + 0.25 * radialDepth, 0.0, 1.0));
    vec3 cOrbThink  = mix(jadeDeep, ametDeep, 0.22 + 0.52 * innerMix + 0.20 * radialDepth);
    vec3 cOrbStream = mix(ametVivid, jadeBright, clamp(0.22 + 0.55 * innerMix + 0.25 * sin(qOrb.x * 3.0 - uStreamPhase * 2.0) * 0.5, 0.0, 1.0));
    orbColor = cOrbIdle * wIdle + cOrbListen * wListen + cOrbThink * wThink + cOrbStream * wStream;

    // Ondas acústicas concêntricas suaves com decaimento antes das bordas da moldura
    if (wListen > 0.01) {
      float edgeFade = smoothstep(0.98, 0.56, abs(p.y)) * smoothstep(1.0, 0.62, abs(p.x));
      float rOut = max(r - surfR, 0.0);
      float wave1 = exp(-pow((fract(rOut * 3.2 - uTime * 1.15) - 0.18) * 13.0, 2.0));
      float wave2 = exp(-pow((fract(rOut * 3.2 - uTime * 1.15 + 0.5) - 0.18) * 13.0, 2.0));
      float falloff = smoothstep(surfR, surfR + 0.07, r) * exp(-rOut * 4.2) * edgeFade;
      orbRings = (wave1 + wave2 * 0.60) * falloff * (0.28 + 0.88 * (uRms * 0.62 + uBands.z * 0.52)) * wListen * orbStrength;
    }

    // Arcos interferométricos orbitais precisos no estado THINKING
    if (wThink > 0.01) {
      float rOuter = surfR + 0.135;
      float rInner = surfR - 0.105;
      float a1 = smoothstep(0.020, 0.004, abs(r - rOuter)) * smoothstep(-0.05, 0.72, sin(ang * 2.0 - uTime * 2.3));
      float a2 = smoothstep(0.015, 0.003, abs(r - (rOuter + 0.060))) * smoothstep(0.20, 0.88, sin(ang * 3.0 + uTime * 1.7));
      float a3 = smoothstep(0.014, 0.003, abs(r - rInner)) * smoothstep(-0.10, 0.68, cos(ang * 3.0 + uTime * 2.9));
      thinkArcs = (a1 * 0.92 + a2 * 0.55 + a3 * 0.60) * wThink * orbStrength;
    }
  }

  // ==========================================================================
  // CAMADA C: PALCO #/IA — AURA VOLUMÉTRICA + NÓS INTERFEROMÉTRICOS
  // ==========================================================================
  float stageAura = 0.0;
  float stageThinkBeam = 0.0;
  float stageThinkDots = 0.0;
  if (uLayout > 0.01) {
    float yEnv = exp(-p.y * p.y * mix(4.6, 3.2, wListen * 0.6 + wStream * 0.5));
    float xEnv = exp(-p.x * p.x * mix(1.35, 0.72, wStream));
    float nBed = vnoise(vec2(p.x * 2.2 - uStreamPhase * 0.65 * wStream, p.y * 2.8 + uTime * 0.35));
    stageAura = yEnv * xEnv * (0.24 + 0.40 * nBed) * (0.22 * wIdle + (0.40 + 0.48 * uRms) * wListen + 0.28 * wThink + (0.48 + 0.36 * uStreamRate) * wStream) * uLayout;

    if (wThink > 0.01) {
      float scanX = sin(uTime * 1.25) * 0.56;
      stageThinkBeam = exp(-pow((p.x - scanX) * 6.5, 2.0)) * exp(-p.y * p.y * 4.5) * wThink * uLayout;
      // 5 nós calibrados discretos ao longo do eixo central, acesos pela varredura
      float localCell = fract((p.x + 0.625) * 4.0) - 0.5;
      float dNode = length(vec2(localCell * 0.25 * aspect, p.y));
      float nodeCore = smoothstep(0.068, 0.018, dNode) * step(abs(p.x), 0.72);
      float nodeHalo = exp(-dNode * 14.0) * step(abs(p.x), 0.72) * 0.45;
      stageThinkDots = (nodeCore + nodeHalo) * (0.45 + 1.15 * exp(-pow((p.x - scanX) * 3.8, 2.0))) * wThink * uLayout;
    }
  }

  // ==========================================================================
  // CAMADA D: GOTÍCULAS & COMETAS CADENCIADOS DO STREAM (wStream > 0)
  // ==========================================================================
  vec2 streamMotes = vec2(0.0);
  if (wStream > 0.01) {
    streamMotes = evalStreamMotes(p, aspect, uStreamPhase, uStreamRate + uRms * 0.45, uStreamPulse) * wStream * hannX * hannY;
  }

  // ==========================================================================
  // COMPOSIÇÃO ÓPTICA DUAL (Carrara pigmento-cristal vs Obsidiana emissiva controlada)
  // ==========================================================================
  vec3 col = baseBg;

  if (uDark > 0.5) {
    // --- TEMA ESCURO (Nero Marquina / Obsidiana-Petróleo com saturação preservada) ---
    vec3 auraTint = mix(ametDeep, jadeBright, 0.25 * wIdle + 0.45 * wThink + 0.48 * wStream);
    col += auraTint * (stageAura * 0.48 + orbAura * 0.58);

    // Fitas harmônicas com croma vivo (sem estourar em branco)
    col += ribbonTint * (ribbonHalo * 0.44 + ribbonMax * 0.78) * ribbonVis;
    col += mix(orchidGlow, pearlGlow, 0.55) * causticCross * 0.56 * ribbonVis;

    if (orbStrength > 0.01) {
      vec3 orbFill = orbColor * (0.78 + 0.34 * (uRms * wListen + uStreamPulse * 0.45 * wStream));
      orbFill += mix(orchidGlow, jadeBright, wStream * 0.55) * orbCausticIn * 0.55;
      col = mix(col, orbFill, orbMask * 0.90);
      col += mix(ametVivid, pearlGlow, 0.42) * orbRim * 0.56;
      col += specWhite * orbSpec * 0.48;
      col += mix(ametVivid, orchidGlow, 0.45) * orbRings * 0.64;
      col += mix(jadeBright, pearlGlow, 0.48) * thinkArcs * 0.76;
    }

    // Varredura & nós interferométricos no palco #/ia
    col += mix(jadeBright, ametVivid, 0.45) * stageThinkBeam * 0.34;
    col += mix(jadeBright, pearlGlow, 0.52) * stageThinkDots * 0.85;

    // Gotículas do stream (halo jade/ametista + núcleo perolado nítido)
    col += mix(ametVivid, jadeBright, 0.48) * streamMotes.y * 0.65;
    col += mix(pearlGlow, specWhite, 0.5) * streamMotes.x * 0.92;

    col = filmicPreserveChroma(col);
  } else {
    // --- TEMA CLARO (Carrara Alabastro: vidro mineral + pigmento ametista/petróleo + cáustica) ---
    vec3 lightWashTint = mix(vec3(0.74, 0.65, 0.91), vec3(0.68, 0.83, 0.77), 0.35 * wIdle + 0.52 * wThink + 0.45 * wStream);
    col = mix(col, lightWashTint, clamp(stageAura * 0.54 + orbAura * 0.58, 0.0, 0.52));

    float ribHaloAlpha = clamp(ribbonHalo * 0.46 * ribbonVis, 0.0, 0.52);
    col = mix(col, mix(ribbonTint, orchidGlow, 0.32), ribHaloAlpha);
    float ribCoreAlpha = clamp(ribbonMax * 0.92 * ribbonVis, 0.0, 0.95);
    col = mix(col, ribbonTint, ribCoreAlpha);
    col = mix(col, pearlGlow, clamp(causticCross * 0.62 * ribbonVis, 0.0, 0.72));

    if (orbStrength > 0.01) {
      col = mix(col, ametVivid, clamp(orbRings * 0.72, 0.0, 0.78));
      col = mix(col, mix(jadeDeep, ametDeep, 0.48), clamp(thinkArcs * 0.86, 0.0, 0.90));
      vec3 orbLightBody = mix(orbColor, mix(orchidGlow, jadeBright, wStream * 0.55), orbCausticIn * 0.55);
      col = mix(col, orbLightBody, orbMask * 0.92);
      col = mix(col, pearlGlow, clamp(orbRim * 0.44, 0.0, 0.60));
      col = mix(col, specWhite, clamp(orbSpec * 0.72, 0.0, 0.78));
    }

    // Varredura & nós interferométricos no palco #/ia
    col = mix(col, mix(jadeBright, ametVivid, 0.45), clamp(stageThinkBeam * 0.28, 0.0, 0.35));
    col = mix(col, mix(jadeDeep, ametDeep, 0.45), clamp(stageThinkDots * 0.88, 0.0, 0.92));

    // Gotículas cadenciadas do stream com alto contraste tátil no claro
    vec3 moteHaloCol = mix(ametVivid, jadeBright, 0.48);
    vec3 moteCoreCol = mix(ametDeep, jadeDeep, 0.38);
    col = mix(col, moteHaloCol, clamp(streamMotes.y * 0.58, 0.0, 0.65));
    col = mix(col, moteCoreCol, clamp(streamMotes.x * 0.88, 0.0, 0.92));
    col = mix(col, specWhite, clamp((streamMotes.x - 0.62) * 0.75, 0.0, 0.55));
  }

  float dither = ignDither(gl_FragCoord.xy);
  vec3 outSrgb = clamp(linearToSrgb(col) + vec3(dither), 0.0, 1.0);
  gl_FragColor = vec4(outSrgb, 1.0);
}`;
