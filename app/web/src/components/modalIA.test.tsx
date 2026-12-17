// Modal dedicado da IA (spec 0037): contrato de envio para o caminho
// existente abrirAssistente, fallback de voz e anatomia do bottom sheet.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ModalIA, origemRelativaModalIA, prepararEnvioModalIA } from './ModalIA.tsx';

describe('prepararEnvioModalIA (contrato puro de envio)', () => {
  it('texto aparado vira comando com o pedido em contexto', () => {
    expect(prepararEnvioModalIA('  resuma o pedido  ', 'PED-9')).toEqual({
      comando: 'resuma o pedido',
      pedidoId: 'PED-9',
    });
  });

  it('sem pedido em contexto vai para todos os pedidos (sem pedidoId)', () => {
    expect(prepararEnvioModalIA('quais pendências?', null)).toEqual({
      comando: 'quais pendências?',
    });
  });

  it('texto vazio ou só espaços não envia nada', () => {
    expect(prepararEnvioModalIA('', 'PED-9')).toBeNull();
    expect(prepararEnvioModalIA('   ', null)).toBeNull();
  });
});

describe('origemRelativaModalIA (origem do sheet a partir do gatilho)', () => {
  it('desconta a borda do painel: centro da esfera vira X local', () => {
    // Painel em tela cheia (mobile): X da viewport é o X local do sheet.
    expect(origemRelativaModalIA(166, 0, 390)).toBe(166);
    expect(origemRelativaModalIA(134, 0, 320)).toBe(134);
    // Painel deslocado (cartão desktop/offset): desconta a borda esquerda.
    expect(origemRelativaModalIA(166, 16, 390)).toBe(150);
  });

  it('prende a origem à largura do painel quando o gatilho está fora dele', () => {
    expect(origemRelativaModalIA(1000, 200, 480)).toBe(480);
    expect(origemRelativaModalIA(50, 200, 480)).toBe(0);
  });

  it('sem gatilho medido (ou medida inválida) volta undefined para o fallback 50%', () => {
    expect(origemRelativaModalIA(undefined, 0, 390)).toBeUndefined();
    expect(origemRelativaModalIA(Number.NaN, 0, 390)).toBeUndefined();
    expect(origemRelativaModalIA(166, 0, 0)).toBeUndefined();
  });
});

describe('ModalIA fechado', () => {
  it('não renderiza nada quando aberto=false', () => {
    const html = renderToStaticMarkup(
      createElement(ModalIA, {
        aberto: false,
        aoFechar: () => {},
        pedidos: [],
        pedidoId: null,
        aoAbrirAssistente: () => {},
      }),
    );
    expect(html).toBe('');
  });
});

describe('ModalIA: wiring do envio e estrutura (contrato de fonte)', () => {
  const src = readFileSync(new URL('./ModalIA.tsx', import.meta.url), 'utf8');

  it('enviar chama aoAbrirAssistente com comando e pedido do pacote', () => {
    expect(src).toContain('aoAbrirAssistente(pacote.comando, pacote.pedidoId)');
  });

  it('bottom sheet mobile com safe-area e cartão centrado no desktop', () => {
    const css = readFileSync(new URL('../modal-ia.css', import.meta.url), 'utf8');
    const veu = css.slice(css.indexOf('.mia-veu {'), css.indexOf('.mia-veu {') + 620);
    expect(veu).toContain('align-items: flex-end');
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toContain('@media (min-width: 60rem)');
  });

  it('segmentado Digitar/Falar com fallback quando Web Speech indisponível', () => {
    expect(src).toContain("setModo('digitar')");
    expect(src).toContain("setModo('falar')");
    expect(src).toContain('disabled={micIndisponivel}');
    expect(src).toContain('Reconhecimento de voz indisponível');
  });

  it('textarea usa fonte 16px (anti-zoom iOS)', () => {
    const css = readFileSync(new URL('../modal-ia.css', import.meta.url), 'utf8');
    const trecho = css.slice(css.indexOf('.mia-texto {'), css.indexOf('.mia-texto {') + 420);
    expect(trecho).toContain('font-size: 1rem');
  });

  it('shader reativo monta no modo Falar com props de voz existentes', () => {
    expect(src).toContain('VisualizadorAudioShader');
    expect(src).toContain('enquadramento="modal"');
    expect(src).toContain("estado={voz.ouvindo ? 'listening' : 'idle'}");
    expect(src).toContain('voz.analyserRef');
  });

  it('link secundário leva direto à rota da IA sem comando', () => {
    expect(src).toContain('Ir direto para a página da IA');
    expect(src).toContain('aoAbrirAssistente(undefined, pedidoId ?? undefined)');
  });

  it('B3: armadilha de foco no padrão dos drawers + restauração ao fechar', () => {
    expect(src).toContain('focoElementos(painelRef.current)');
    expect(src).toContain("e.key === 'Tab'");
    expect(src).toContain('acionadorAnterior?.focus({ preventScroll: true })');
    // z resolvido no padrão da casa: paleta (70) acima do modal (65),
    // modal acima de backdrop (45) e lateral (50), sem empate.
    const css = readFileSync(new URL('../modal-ia.css', import.meta.url), 'utf8');
    expect(css).toContain('z-index: 65');
    expect(css).not.toContain('z-index: 75');
  });

  it('B3: modal compõe a inert do shell no App', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('|| modalIAAberto;');
  });

  it('M2: sair da aba Falar interrompe a escuta, não só fechar o modal', () => {
    expect(src).toContain("(!aberto || modo !== 'falar') && voz.ouvindo");
    expect(src).toContain('[aberto, modo]');
  });

  it('P2: origem real do gatilho via --mia-origin-x, com fallback e scale só na entrada', () => {
    // ModalIA recebe originX (viewport), mede o painel em layout e injeta a variável.
    expect(src).toContain('originX?: number');
    expect(src).toContain('origemRelativaModalIA(originX, veuLeft + painel.offsetLeft, painel.offsetWidth)');
    expect(src).toContain("'--mia-origin-x': `${origemRelativa}px`");
    const css = readFileSync(new URL('../modal-ia.css', import.meta.url), 'utf8');
    expect(css).toContain('transform-origin: var(--mia-origin-x, 50%) 100%;');
    expect(css).toContain('transform: translate3d(0, 18px, 0) scale(0.97);');
    expect(css).toContain('transform: translate3d(0, 0, 0) scale(1);');
    // Reduced-motion: só opacidade, sem translate/scale em nenhum estado.
    const reduzido = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduzido).toContain('transform: none;');
    // Fio completo: a esfera mede o próprio centro e o App guarda e repassa.
    const nav = readFileSync(new URL('./NavInferior.tsx', import.meta.url), 'utf8');
    expect(nav).toContain('e.currentTarget.getBoundingClientRect()');
    expect(nav).toContain('aoAbrirModalIA(ret.left + ret.width / 2)');
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('setModalIAOrigemX(origemX)');
    expect(app).toContain('originX={modalIAOrigemX}');
  });

  it('B3-final: atalhos da paleta suspensos enquanto o modal está aberto', () => {
    const busca = readFileSync(new URL('./BuscaUniversal.tsx', import.meta.url), 'utf8');
    expect(busca).toContain('atalhosSuspensos');
    expect(busca).toContain('else if (!atalhosSuspensos) abrir();');
    expect(busca).toContain('if (atalhosSuspensos) return;');
    // fio completo: App passa modalIAAberto pelo Cabecalho
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('buscaSuspensa={modalIAAberto}');
    const cab = readFileSync(new URL('./Cabecalho.tsx', import.meta.url), 'utf8');
    expect(cab).toContain('atalhosSuspensos={buscaSuspensa}');
  });
});
