// Pill inferior mobile (spec 0037, nav v3 positiva): icon-only sem label
// fantasma (estado por peso regular<->fill do Phosphor), ordem 2+1+2 com
// Mandatos na pill, esfera da IA em ametista dentro do relevo positivo,
// menu como FAB flutuante fora da pill, recolhimento conjunto (M1), fim do
// fundo azul ao clicar (Seção 8) e reduced-motion sem deslocamento.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NavInferior } from './NavInferior.tsx';
import { IconeNavPedidos } from './icones.tsx';

const base = {
  abaAtiva: null,
  revisaoPendentes: 0,
  aoAbrirMenu: () => {},
  aoAbrirModalIA: () => {},
  recolhida: false,
  menuAberto: false,
};

const lerCssNav = () => readFileSync(new URL('../nav-inferior.css', import.meta.url), 'utf8');
const lerStyles = () => readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const lerApp = () => readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const caminhoDoPath = (html: string) => html.match(/<path d="([^"]+)"/)?.[1];

describe('NavInferior (pill mobile v3 positiva)', () => {
  it('(a) icon-only: nenhum label fantasma nem texto de aba na pill', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'casos' }));
    expect(html).not.toContain('navi-label');
    expect(html).not.toContain('fantasma');
    expect(html).not.toContain('>Casos<');
    expect(html).not.toContain('>Pedidos<');
    // Grade fixa por slot: ícone centrado sem linha reservada de texto.
    expect(lerCssNav()).toContain('place-items: center');
  });

  it('(a) estado ativo é peso fill; inativo é regular (Phosphor)', () => {
    const fill = caminhoDoPath(
      renderToStaticMarkup(createElement(IconeNavPedidos, { ativo: true })),
    );
    const regular = caminhoDoPath(
      renderToStaticMarkup(createElement(IconeNavPedidos, { ativo: false })),
    );
    expect(fill).toBeTruthy();
    expect(regular).toBeTruthy();
    expect(fill).not.toBe(regular);
    const ativo = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'pedidos' }));
    expect(ativo).toContain(`d="${fill}"`);
    expect(ativo).not.toContain(`d="${regular}"`);
    const inativo = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'inicio' }));
    expect(inativo).toContain(`d="${regular}"`);
    expect(inativo).not.toContain(`d="${fill}"`);
  });

  it('(c) ordem 2+1+2 na pill: Início · Pedidos · IA · Mandatos · Casos', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'inicio' }));
    const ordem = ['aria-label="Início"', 'aria-label="Pedidos"', 'aria-label="Assistente IA"', 'aria-label="Mandatos"', 'aria-label="Casos"'];
    const posicoes = ordem.map((alvo) => html.indexOf(alvo));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));
    expect(html).toContain('href="#/"');
    expect(html).toContain('href="#/pedidos"');
    expect(html).toContain('href="#/mandatos"');
    expect(html).toContain('href="#/casos"');
  });

  it('grade de 11 colunas: 6 espaçadores alternados com os 5 itens, sem sobrepor', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'inicio' }));
    const faixa = html.slice(html.indexOf('navi-faixa'), html.indexOf('navi-menu-fab'));
    const espaco = '<span aria-hidden="true"></span>';
    expect(faixa.match(/<span aria-hidden="true"><\/span>/g) ?? []).toHaveLength(6);
    // Ordem alternada exata: espaçador terminal, Início, 2px, Pedidos, respiro,
    // IA, respiro, Mandatos, 2px, Casos, espaçador terminal. Remover qualquer
    // espaçador quebra a sequência e a contagem acima.
    const sequencia = [
      espaco,
      'aria-label="Início"',
      espaco,
      'aria-label="Pedidos"',
      espaco,
      'aria-label="Assistente IA"',
      espaco,
      'aria-label="Mandatos"',
      espaco,
      'aria-label="Casos"',
      espaco,
    ];
    let cursor = 0;
    for (const token of sequencia) {
      const pos = faixa.indexOf(token, cursor);
      expect(pos, token).toBeGreaterThanOrEqual(0);
      cursor = pos + token.length;
    }
    // A grade CSS segue com 11 trilhas nas duas geometrias (contrato de (a)).
    expect(lerCssNav()).toContain('grid-template-columns: 4px 44px 2px 44px 8px 44px 8px 44px 2px 44px 4px');
    expect(lerCssNav()).toContain('grid-template-columns: 8px 52px 2px 52px 12px 48px 12px 52px 2px 52px 8px');
  });

  it('(c) menu é FAB fora da pill, com aria-expanded/aria-controls do drawer', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'inicio' }));
    expect(html).toContain('navi-menu-fab');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="painel-lateral"');
    // FAB depois da pill, mas dentro do mesmo <nav> (recolhe junto).
    expect(html.indexOf('navi-menu-fab')).toBeGreaterThan(html.indexOf('href="#/casos"'));
    expect(html.indexOf('navi-menu-fab')).toBeLessThan(html.indexOf('</nav>'));
    const aberto = renderToStaticMarkup(createElement(NavInferior, { ...base, menuAberto: true }));
    expect(aberto).toContain('aria-expanded="true"');
    expect(aberto).toContain('aria-label="Fechar menu"');
  });

  it('aria-current=page só no destino ativo (inclui Mandatos)', () => {
    for (const aba of ['inicio', 'pedidos', 'ia', 'mandatos', 'casos'] as const) {
      const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: aba }));
      expect(html.match(/aria-current="page"/g) ?? [], aba).toHaveLength(1);
    }
    const sem = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: null }));
    expect(sem).not.toContain('aria-current="page"');
    expect(sem).not.toContain('data-ativo="true"');
  });

  it('todo item icon-only tem nome acessível mesmo inativo (B1, WCAG 4.1.2)', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: null }));
    for (const rotulo of ['Início', 'Pedidos', 'Assistente IA', 'Mandatos', 'Casos', 'Abrir menu']) {
      expect(html).toContain(`aria-label="${rotulo}"`);
    }
  });

  it('ponto de revisão aparece no FAB só quando há pendência', () => {
    const sem = renderToStaticMarkup(createElement(NavInferior, { ...base, revisaoPendentes: 0 }));
    expect(sem).not.toContain('navi-ponto');
    const com = renderToStaticMarkup(
      createElement(NavInferior, { ...base, revisaoPendentes: 3, abaAtiva: 'inicio' }),
    );
    expect(com).toContain('navi-ponto');
    expect(com).toContain('3 revisões pendentes');
  });

  it('esfera da IA: ametista da spec v3 (contrato antigo de neutralidade revertido)', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'ia' }));
    expect(html).toContain('navi-ia');
    expect(html).toContain('aria-label="Assistente IA"');
    const css = lerCssNav();
    expect(css).toContain('#754fae');
    expect(css).toContain('#59358b');
    expect(css).toContain('brightness(0.92)');
  });

  it('(d) recolhida marca data-recolhida no nav inteiro (pill + FAB juntos)', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, recolhida: true }));
    expect(html).toContain('data-recolhida="true"');
    expect(lerCssNav()).toContain(".navi[data-recolhida='true']");
    // M1 no App: só recolhe na rota da IA com voz ativa ou composer focado.
    expect(lerApp()).toContain("tarefaAtual === 'assistente' && (iaVozAtiva || iaComposerFocado)");
  });

  it('(b) Seção 8: tap-highlight transparente e :active sem azul na nav e na base', () => {
    const css = lerCssNav();
    expect(css).toContain('-webkit-tap-highlight-color: transparent');
    expect(css).toContain('-webkit-user-select: none');
    expect(css).toContain('-webkit-touch-callout: none');
    expect(css).toContain('.navi-slot:active');
    expect(css).toContain('scale(0.94)');
    expect(css).toContain('.navi-ia:active');
    expect(css).toContain('.navi-menu-fab:active');
    expect(css).not.toMatch(/background:\s*blue/);
    expect(css).not.toContain('#0000ff');
    expect(lerStyles()).toContain('button, a { -webkit-tap-highlight-color: transparent');
    // Clique nunca desenha anel; teclado (focus-visible) mantém o anel.
    expect(css).toContain(':focus:not(:focus-visible)');
    expect(css).toContain('.navi-slot:focus-visible');
    expect(css).toContain('outline: 2px solid var(--focus)');
  });

  it('(e) reduced-motion: cross-fade de opacidade, sem deslocamento animado', () => {
    const css = lerCssNav();
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('transition: opacity 100ms ease');
    expect(lerStyles()).toContain(".rota-palco[data-dir='1']");
    expect(lerStyles()).toContain('entrar-rota-prox');
    expect(lerApp()).toContain('data-dir={palcoDir.dir}');
  });

  it('geometria positiva: grades 320/390, domo travado e indicador por data-aba', () => {
    const css = lerCssNav();
    expect(css).toContain('grid-template-columns: 4px 44px 2px 44px 8px 44px 8px 44px 2px 44px 4px');
    expect(css).toContain('grid-template-columns: 8px 52px 2px 52px 12px 48px 12px 52px 2px 52px 8px');
    expect(css).toContain('@media (min-width: 22.5625rem)');
    expect(css).toContain('padding-bottom: max(8px, env(safe-area-inset-bottom, 0px))');
    expect(css).toContain(".navi-pill[data-aba='pedidos'] .navi-indicador");
    expect(css).toContain('transform 220ms cubic-bezier(0.22, 1, 0.36, 1)');
    expect(css).toContain('blur(18px)');
    expect(css).toContain('@supports not');
    expect(css).not.toContain('@media (max-' + 'width');
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'mandatos' }));
    expect(html).toContain('data-aba="mandatos"');
    expect(html).toContain('navi-indicador');
  });

  it('CSS garante alvos >=44px nos dois degraus e pill só no mobile', () => {
    const css = lerCssNav();
    expect(css).toContain('width: 44px');
    expect(css).toContain('width: 52px');
    expect(css).toContain('@media (min-width: 60rem)');
    expect(css).toContain('.navi { display: none; }');
  });
});
