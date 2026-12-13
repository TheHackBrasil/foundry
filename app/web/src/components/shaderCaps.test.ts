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

describe('integração do shader na rota da IA (remediação D1/D2)', () => {
  it('barrinhas antigas fora do composer — o shader é o visualizador', () => {
    const pagina = readFileSync(new URL('./PaginaAssistenteIA.tsx', import.meta.url), 'utf8');
    expect(pagina).not.toContain('VisualizadorVoz');
    expect(pagina).toContain("data-palco-voz");
  });

  it('respiro do composer garante gap com a pill (D2) mobile-first', () => {
    const css = readFileSync(new URL('../assistente.css', import.meta.url), 'utf8');
    const i = css.indexOf('.ia-composer-dock {');
    const bloco = css.slice(i, css.indexOf('}', i));
    // Base mobile já carrega o respiro de 5.25rem (4.5 da pill + 12px de gap)
    expect(bloco).toContain('calc(5.25rem + env(safe-area-inset-bottom, 0px))');
    // Desktop restaura o padding original por min-width, nunca max-width
    expect(css).toContain('@media (min-width: 60rem)');
    expect(css).not.toContain('@media (max-' + 'width');
  });

  it('conversa ganha respiro extra com o palco montado (D1)', () => {
    const css = readFileSync(new URL('../assistente.css', import.meta.url), 'utf8');
    expect(css).toContain(".ia-estudio[data-palco-voz='true'] .ia-conversa");
  });

  it('dock desce ao respiro normal só com voz ativa, nunca pelo palco (M1/D1)', () => {
    const css = readFileSync(new URL('../assistente.css', import.meta.url), 'utf8');
    // Em streaming digitado o input fica disabled, a pill volta visível e
    // o dock precisa do respiro de 5.25rem (D2). A redução vale só com o
    // microfone aberto — condição data-voz-ativa, NUNCA data-palco-voz.
    const i = css.indexOf(".ia-estudio[data-voz-ativa='true'] .ia-composer-dock");
    expect(i).toBeGreaterThan(-1);
    const bloco = css.slice(i, css.indexOf('}', i));
    expect(bloco).toContain('padding-bottom: calc(0.875rem + env(safe-area-inset-bottom, 0px))');
    expect(css).not.toContain(".ia-estudio[data-palco-voz='true'] .ia-composer-dock");
  });

  it('data-voz-ativa no estúdio deriva de voz.ouvindo', () => {
    const src = readFileSync(new URL('./PaginaAssistenteIA.tsx', import.meta.url), 'utf8');
    expect(src).toContain("data-voz-ativa={voz.ouvindo ? 'true' : 'false'}");
  });

  it('respiro do palco vence também no modo santuário (D1 final)', () => {
    const css = readFileSync(new URL('../assistente.css', import.meta.url), 'utf8');
    // Regra combinada com especificidade maior que a do santuário simples
    expect(css).toContain(".ia-estudio[data-modo='santuario'][data-palco-voz='true'] .ia-conversa");
    // E vem DEPOIS da regra simples do santuário no arquivo
    const simples = css.indexOf(".ia-estudio[data-modo='santuario'] .ia-conversa {");
    const combinada = css.indexOf("[data-modo='santuario'][data-palco-voz='true']");
    expect(simples).toBeGreaterThan(-1);
    expect(combinada).toBeGreaterThan(simples);
  });

  it('zero mídias max-width em todo o app/web (spec 0036)', () => {
    for (const arquivo of ['../nav-inferior.css', '../assistente.css', '../busca.css', '../modal-ia.css', '../styles.css']) {
      const conteudo = readFileSync(new URL(arquivo, import.meta.url), 'utf8');
      expect(conteudo, `${arquivo} com max-width`).not.toContain('@media (max-' + 'width');
    }
  });
});

describe('CamadaShader (cap coarse)', () => {
  it('DPR cap 1.25 sob pointer coarse, 2 no desktop fine', () => {
    const src = readFileSync(new URL('../shaders/CamadaShader.tsx', import.meta.url), 'utf8');
    expect(src).toContain('(pointer: coarse)');
    expect(src).toContain('? 1.25');
  });
});
