// Tetos de performance dos shaders em mobile (spec 0037): contratos
// grepáveis — DPR, FPS e passos de marcha ficam explícitos no código.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('visualizador de áudio (Prisma Acústico)', () => {
  const motor = readFileSync(new URL('./visualizadorAudioMotor.ts', import.meta.url), 'utf8');

  it('tetos de FPS por estado: idle 20, thinking 30, ativo 60', () => {
    expect(motor).toContain("if (state === 'idle' && (stateWeights[0] ?? 0) > 0.92) return 20;");
    expect(motor).toContain("if (state === 'thinking' && (stateWeights[2] ?? 0) > 0.92) return 30;");
    expect(motor).toContain('return 60;');
  });

  it('DPR cap mobile 1.25 (1.0 em estreito) e coarse 1.25/fine 1.75', () => {
    expect(motor).toContain('narrow ? 1.0 : 1.25');
    expect(motor).toContain('isCoarse ? 1.25 : 1.75');
  });

  it('contexto WebGL com powerPreference low-power e trilha de perda', () => {
    expect(motor).toContain("powerPreference: 'low-power'");
    expect(motor).toContain('webglcontextlost');
    expect(motor).toContain('webglcontextrestored');
  });

  it('pausa em aba oculta e fora da tela (IntersectionObserver)', () => {
    expect(motor).toContain('visibilitychange');
    expect(motor).toContain('IntersectionObserver');
  });

  it('fallback estático em prefers-reduced-motion no wrapper React', () => {
    const wrapper = readFileSync(new URL('./VisualizadorAudioShader.tsx', import.meta.url), 'utf8');
    expect(wrapper).toContain('movimentoReduzido');
    expect(wrapper).toContain('FallbackEstatico');
    expect(wrapper).toContain('data-fallback="true"');
  });

  it('página IA pulsa o stream sem setState a cada chunk', () => {
    const pagina = readFileSync(new URL('./PaginaAssistenteIA.tsx', import.meta.url), 'utf8');
    expect(pagina).toContain('vizAudioRef.current?.pulse(');
    expect(pagina).toContain("ev.tipo === 'texto_delta'");
    expect(pagina).toContain("forseti:ia-voz");
  });
});

describe('SuperficieMineralIA (otimização mobile)', () => {
  const src = readFileSync(new URL('./SuperficieMineralIA.tsx', import.meta.url), 'utf8');

  it('DPR efetivo tem teto de 0.7 em coarse/<60rem (paradoxo resolvido)', () => {
    expect(src).toContain('ehPerfilMovel ? 0.7 : 1.25');
    expect(src).toContain('ehPerfilMovel ? 0.58 : 0.92');
  });

  it('passos de marcha adaptativos: 7 mobile, 11 desktop fine', () => {
    expect(src).toContain('ehPerfilMovel ? 7 : 11');
    expect(src).toContain('uniform int   uPassos');
    expect(src).toContain('if (i >= uPassos) break;');
  });

  it('throttle adaptativo ~30fps em repouso e 60 em escuta/stream/pulso', () => {
    expect(src).toContain("if (estadoRef.current === 'ouvindo' || matrizAtivaRef.current) return 60;");
    expect(src).toContain('return 30;');
    expect(src).toContain('ultimoPulsoMs < 900');
  });

  it('powerPreference low-power no mobile, high-performance no desktop fine', () => {
    expect(src).toContain("prefereBaixaPotencia ? 'low-power' : 'high-performance'");
  });

  it('pausa com composer focado no mobile (teclado disputa o frame budget)', () => {
    expect(src).toContain(".ia-composer-shell");
  });

  it('precision highp preservada (sem spike de banding, não rebaixa)', () => {
    expect(src).toContain('precision highp float');
    expect(src).not.toContain('precision mediump float;\n#endif');
  });
});

describe('CamadaShader (cap coarse)', () => {
  it('DPR cap 1.25 sob pointer coarse, 2 no desktop fine', () => {
    const src = readFileSync(new URL('../shaders/CamadaShader.tsx', import.meta.url), 'utf8');
    expect(src).toContain('(pointer: coarse)');
    expect(src).toContain('? 1.25');
  });
});
