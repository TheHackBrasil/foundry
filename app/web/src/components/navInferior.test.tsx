// Pill inferior mobile (spec 0037): label visível só na aba ativa, slots de
// largura fixa e igual, IA neutra sem roxo, ponto lavanda de revisão no menu.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NavInferior } from './NavInferior.tsx';

const base = {
  abaAtiva: null,
  revisaoPendentes: 0,
  aoAbrirMenu: () => {},
  aoAbrirModalIA: () => {},
  recolhida: false,
  menuAberto: false,
};

describe('NavInferior (pill mobile)', () => {
  it('label real aparece só na aba ativa; inativas levam label fantasma oculto', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'casos' }));
    // Aba ativa: label visível sem a classe fantasma.
    expect(html).toContain('navi-label">Casos</span>');
    // Inativas: o rótulo existe só como fantasma aria-hidden (mesma geometria).
    expect(html).toContain('navi-label-fantasma" aria-hidden="true">Início</span>');
    expect(html).toContain('navi-label-fantasma" aria-hidden="true">Pedidos</span>');
    expect(html).not.toContain('navi-label">Início</span>');
    expect(html).not.toContain('navi-label">Pedidos</span>');
  });

  it('aria-current=page só no destino ativo', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'pedidos' }));
    const correntes = html.match(/aria-current="page"/g) ?? [];
    expect(correntes).toHaveLength(1);
    expect(html).toContain('navi-label">Pedidos</span>');
  });

  it('todo item da pill tem nome acessível mesmo inativo (B1, WCAG 4.1.2)', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: null }));
    // Inativos: ícone é decorativo e o único texto é fantasma aria-hidden,
    // então o nome vem do aria-label do próprio link/botão.
    expect(html).toContain('aria-label="Início"');
    expect(html).toContain('aria-label="Casos"');
    expect(html).toContain('aria-label="Pedidos"');
    expect(html).toContain('aria-label="Assistente IA"');
    expect(html).toContain('aria-label="Abrir menu"');
  });

  it('sem aba ativa nenhum slot acende (rotas fora dos 4 destinos)', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: null }));
    expect(html).not.toContain('aria-current="page"');
    expect(html).not.toContain('data-ativo="true"');
  });

  it('os 5 slots usam a mesma classe de largura fixa navi-slot', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'inicio' }));
    const slots = html.match(/navi-slot/g) ?? [];
    // 3 destinos + IA + menu (menu tem classe extra navi-menu)
    expect(slots.length).toBeGreaterThanOrEqual(5);
    expect(html).toContain('href="#/"');
    expect(html).toContain('href="#/casos"');
    expect(html).toContain('href="#/pedidos"');
  });

  it('ponto lavanda de revisão aparece no menu só quando há pendência', () => {
    const sem = renderToStaticMarkup(createElement(NavInferior, { ...base, revisaoPendentes: 0 }));
    expect(sem).not.toContain('navi-ponto');
    const com = renderToStaticMarkup(
      createElement(NavInferior, { ...base, revisaoPendentes: 3, abaAtiva: 'inicio' }),
    );
    expect(com).toContain('navi-ponto');
    expect(com).toContain('3 revisões pendentes');
  });

  it('aba IA é botão neutro (não link) e não carrega tint nem borda roxa no CSS', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, abaAtiva: 'ia' }));
    expect(html).toContain('aria-label="Assistente IA"');
    expect(html).toContain('navi-label">IA</span>');
    const css = readFileSync(new URL('../nav-inferior.css', import.meta.url), 'utf8');
    // Neutro por contrato: nenhuma regra da pill usa a cor de mudança/roxo.
    expect(css).not.toContain('--change');
    expect(css).not.toContain('rgba(101,65,153');
  });

  it('recolhida marca data-recolhida para o CSS esconder na rota da IA', () => {
    const html = renderToStaticMarkup(createElement(NavInferior, { ...base, recolhida: true }));
    expect(html).toContain('data-recolhida="true"');
  });

  it('CSS garante slots fixos, alvo >=44px e pill só no mobile', () => {
    const css = readFileSync(new URL('../nav-inferior.css', import.meta.url), 'utf8');
    // Base mobile-first estreita; degrau pleno de 60px entra por min-width
    // (spec 0036: zero max-width no app/web).
    expect(css).toContain('width: 3.25rem');
    expect(css).toContain('@media (min-width: 22.5625rem)');
    expect(css).toContain('width: 3.75rem');
    expect(css).toContain('min-height: 3rem');
    expect(css).toContain('@media (min-width: 60rem)');
    expect(css).toContain('.navi { display: none; }');
    // Liquid Glass com blur contido e fallback sem backdrop-filter
    expect(css).toContain('blur(16px)');
    expect(css).toContain('@supports not');
    // Zero max-width: mobile-first estrito em todo o arquivo
    expect(css).not.toContain('@media (max-' + 'width');
  });

  it('geometria de linhas fixas (D3) e label de 12px (D7)', () => {
    const css = readFileSync(new URL('../nav-inferior.css', import.meta.url), 'utf8');
    expect(css).toContain('grid-template-rows: 1.1875rem 0.75rem');
    expect(css).toContain('font-size: 0.75rem');
    // focus-visible acompanha a forma de pill nos slots
    expect(css).toContain('.navi-slot:focus-visible');
  });
});
