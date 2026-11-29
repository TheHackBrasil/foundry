// Contrato da lista do rail (spec 0033, RF2): lista simples de pedidos com
// deep link, aria-current no selecionado e retry no erro. Sem seções de
// parceiros/documentos/regras e sem GET de versões por pedido no shell.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PedidoResumo } from '../api.ts';
import { PedidoLista } from './PedidoLista.tsx';

const pedido = (extra: Partial<PedidoResumo> = {}): PedidoResumo => ({
  pedidoId: '35260211222333000181550010000048211000004821',
  totalEventos: 5,
  criadoEm: '2026-11-20T10:00:00Z',
  ultimoEm: '2026-11-21T01:29:59+00:00',
  emitente: 'Krona Eletrônicos',
  ...extra,
});

const baseProps = {
  selecionado: null as string | null,
  rota: 'torre' as const,
  aoTentarDeNovo: () => {},
};

describe('PedidoLista', () => {
  it('renderiza um link por pedido com href de deep link e o selecionado atual', () => {
    const html = renderToStaticMarkup(
      createElement(PedidoLista, {
        ...baseProps,
        pedidos: { estado: 'ok', dados: [pedido(), pedido({ pedidoId: 'outro', emitente: 'Packsul' })] },
        selecionado: 'outro',
      }),
    );
    expect(html).toContain('href="#/pedido/35260211222333000181550010000048211000004821"');
    expect(html).toContain('href="#/pedido/outro"');
    expect(html).toContain('Krona Eletrônicos');
    expect(html).toContain('aria-current="page"');
    // O índice wiki duplicado foi aposentado: sem seções de índice, o que
    // sobra é a lista de pedidos.
    expect(html).not.toContain('Parceiros');
    expect(html).not.toContain('Documentos');
    expect(html).not.toContain('Regras');
    expect(html).not.toContain('mw-secao');
  });

  it('na rota do assistente os itens apontam para #/ia/<id>', () => {
    const html = renderToStaticMarkup(
      createElement(PedidoLista, {
        ...baseProps,
        pedidos: { estado: 'ok', dados: [pedido({ pedidoId: 'p1' })] },
        rota: 'ia',
      }),
    );
    expect(html).toContain('href="#/ia/p1"');
  });

  it('erro mostra alerta com tentar de novo', () => {
    const html = renderToStaticMarkup(
      createElement(PedidoLista, {
        ...baseProps,
        pedidos: { estado: 'erro', mensagem: 'falhou' },
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('falhou');
    expect(html).toContain('Tentar de novo');
  });

  it('lista vazia avisa que ainda não há pedidos', () => {
    const html = renderToStaticMarkup(
      createElement(PedidoLista, {
        ...baseProps,
        pedidos: { estado: 'ok', dados: [] },
      }),
    );
    expect(html).toContain('Nenhum pedido ainda');
  });
});
