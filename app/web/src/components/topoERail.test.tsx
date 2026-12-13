// Topo enxuto + rail com tema e revisão (spec 0037): o seletor de tema saiu
// do topo em todas as larguras e vive no rodapé do monólito; a Fila de
// Revisão virou linha de Operação no drawer mobile.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Cabecalho } from './Cabecalho.tsx';
import { SeletorTemaRail } from './SeletorTemaRail.tsx';
import { RailOperacaoMobile } from './RailOperacaoMobile.tsx';

const cabecalhoBase = {
  rota: 'torre' as const,
  pedidoId: null,
  pedidos: [],
  contatos: [],
  revisaoPendentes: 0,
  aoAbrirRevisao: () => {},
  aoAbrirAgenda: () => {},
  aoAbrirAssistente: () => {},
  tema: 'light' as const,
};

describe('Cabecalho enxuto (spec 0037)', () => {
  it('topo não tem mais seletor de tema em nenhuma largura', () => {
    const html = renderToStaticMarkup(createElement(Cabecalho, cabecalhoBase));
    expect(html).not.toContain('class="tema"');
    expect(html).not.toContain('Usar tema claro');
    expect(html).not.toContain('Usar tema escuro');
  });

  it('topo mobile não tem botão de menu nem botão solto de revisão/atalho IA', () => {
    const html = renderToStaticMarkup(
      createElement(Cabecalho, { ...cabecalhoBase, revisaoPendentes: 2 }),
    );
    expect(html).not.toContain('topo-menu-btn');
    expect(html).not.toContain('topo-atalho-rota');
    // Revisão existe só no bloco desktop (topo-so-desktop)
    expect(html).not.toContain('topo-btn-compacto');
    expect(html).toContain('topo-so-desktop');
    expect(html).toContain('topo-marca-mobile');
    expect(html).toContain('Forseti');
  });

  it('fonte do Cabecalho não importa ícones de tema nem de menu', () => {
    const src = readFileSync(new URL('./Cabecalho.tsx', import.meta.url), 'utf8');
    expect(src).not.toContain('IconeSol');
    expect(src).not.toContain('IconeLua');
    expect(src).not.toContain('IconeMenu');
  });
});

describe('SeletorTemaRail (tema exclusivo do rail)', () => {
  it('renderiza grupo Claro/Escuro com estado pressionado correto', () => {
    const claro = renderToStaticMarkup(
      createElement(SeletorTemaRail, { tema: 'light', aoTema: () => {} }),
    );
    expect(claro).toContain('role="group"');
    expect(claro).toContain('aria-label="Tema"');
    expect(claro).toContain('data-tema-ativo="light"');
    expect(claro).toContain('Claro');
    expect(claro).toContain('Escuro');
    const escuro = renderToStaticMarkup(
      createElement(SeletorTemaRail, { tema: 'dark', aoTema: () => {} }),
    );
    expect(escuro).toContain('data-tema-ativo="dark"');
  });
});

describe('ícone Prisma Mineral unificado (D6)', () => {
  it('rail e paleta usam IconePrismaIA, não o sparkle antigo', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('IconePrismaIA');
    expect(app).not.toContain('IconeAssistente');
    const busca = readFileSync(new URL('./BuscaUniversal.tsx', import.meta.url), 'utf8');
    expect(busca).toContain('assistente: IconePrismaIA');
    expect(busca).not.toContain('IconeAssistente');
  });
});

describe('RailOperacaoMobile (revisão no drawer)', () => {
  it('Fila de Revisão aparece acima de Agenda com badge tabular', () => {
    const html = renderToStaticMarkup(
      createElement(RailOperacaoMobile, {
        revisaoPendentes: 5,
        aoAbrirRevisao: () => {},
        aoAbrirAgenda: () => {},
      }),
    );
    expect(html).toContain('Fila de Revisão');
    expect(html).toContain('Agenda de contatos');
    expect(html).toContain('rail-op-cont num">5</span>');
    expect(html).toContain('5 pendentes');
    // Revisão vem antes de Agenda na ordem visual
    expect(html.indexOf('Fila de Revisão')).toBeLessThan(html.indexOf('Agenda de contatos'));
  });

  it('sem pendência o badge some e o rótulo fica limpo', () => {
    const html = renderToStaticMarkup(
      createElement(RailOperacaoMobile, {
        revisaoPendentes: 0,
        aoAbrirRevisao: () => {},
        aoAbrirAgenda: () => {},
      }),
    );
    expect(html).not.toContain('rail-op-cont');
    expect(html).toContain('aria-label="Fila de revisão"');
  });

  it('linha de operação usa a classe de alvo 44px do rail', () => {
    const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
    const trecho = css.slice(css.indexOf('.rail-op-btn {'), css.indexOf('.rail-op-btn {') + 400);
    expect(trecho).toContain('min-height: 2.75rem');
  });
});
