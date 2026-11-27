// Item da mesa: todo acionável é um <a> com deep link específico — abre,
// recarrega e compartilha como link de verdade (spec 0019, RF16/RF19).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ItemMesaLinha } from './EntradaInsights.tsx';

describe('ItemMesaLinha', () => {
  it('renderiza link com href de deep link, título, detalhe e data', () => {
    const html = renderToStaticMarkup(
      createElement(ItemMesaLinha, {
        item: {
          id: 'revisao-9',
          titulo: 'Revisar e-mail: resposta em canal sem assinatura',
          detalhe: 'Pedido …4821 aguarda sua decisão.',
          href: '#/operacao/caso/P1%3A3/revisao/9',
          em: '2026-11-26T10:00:00Z',
        },
      }),
    );
    expect(html).toContain('href="#/operacao/caso/P1%3A3/revisao/9"');
    expect(html).toContain('Revisar e-mail: resposta em canal sem assinatura');
    expect(html).toContain('aguarda sua decisão');
    expect(html).toContain('<time');
  });

  it('item de exemplo ganha a pílula sem esconder o link', () => {
    const html = renderToStaticMarkup(
      createElement(ItemMesaLinha, {
        item: {
          id: 'contestado-1',
          titulo: 'Parceiro contestou o caso',
          detalhe: 'previsaoEntrega difere entre fontes no pedido …4821.',
          href: '#/operacao/caso/P1%3A3',
          exemplo: true,
        },
      }),
    );
    expect(html).toContain('exemplo');
    expect(html).toContain('href="#/operacao/caso/P1%3A3"');
  });
});
