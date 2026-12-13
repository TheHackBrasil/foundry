// Modal dedicado da IA (spec 0037): contrato de envio para o caminho
// existente abrirAssistente, fallback de voz e anatomia do bottom sheet.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ModalIA, prepararEnvioModalIA } from './ModalIA.tsx';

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
    const veu = css.slice(css.indexOf('.mia-veu {'), css.indexOf('.mia-veu {') + 320);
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
    // z resolvido: modal acima da paleta, sem empate 70x70
    const css = readFileSync(new URL('../modal-ia.css', import.meta.url), 'utf8');
    expect(css).toContain('z-index: 75');
  });

  it('B3: modal compõe a inert do shell no App', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('|| modalIAAberto;');
  });

  it('M2: sair da aba Falar interrompe a escuta, não só fechar o modal', () => {
    expect(src).toContain("(!aberto || modo !== 'falar') && voz.ouvindo");
    expect(src).toContain('[aberto, modo]');
  });
});
