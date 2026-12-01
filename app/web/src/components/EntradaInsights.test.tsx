// Item da mesa: todo acionável é um <a> com deep link específico — abre,
// recarrega e compartilha como link de verdade (spec 0019, RF16/RF19).
// A apresentação temporizada foi aposentada (spec 0033, RF3): os testes
// aqui garantem que nada abre sozinho e que a entrada expõe
// ingestão de exemplos em um clique e o CTA de Mandatos.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EntradaInsights, ItemMesaLinha } from './EntradaInsights.tsx';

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

describe('EntradaInsights (spec 0033, RF3)', () => {
  const html = renderToStaticMarkup(
    createElement(EntradaInsights, {
      pedidos: [],
      vazio: true,
      aguardando: false,
      pulsoEventoSeq: 0,
      aoEnviarDocumento: () => {},
      aoAnunciar: () => {},
    }),
  );

  it('não monta apresentação nem autoplay na entrada', () => {
    expect(html).not.toContain('insights-seg');
    expect(html).not.toContain('insights-progresso');
    expect(html).not.toContain('Ver no pedido');
    expect(html).not.toContain('Ver a apresentação');
  });

  it('expõe ingestão de demonstração em um clique fora do modal', () => {
    expect(html).toContain('Começar por um documento de exemplo');
    expect(html).toContain('NF-e completa');
    expect(html).toContain('Planilha desconhecida');
    expect(html).toContain('CC-e de reagendamento');
  });

  it('a fila de trabalho segue montando e o CTA de Mandatos fica visível', () => {
    expect(html).toContain('Fila de trabalho');
    expect(html).toContain('href="#/mandatos"');
    expect(html).toContain('Mandatos');
  });

  it('demo e onboarding ficam abaixo das superfícies operacionais', () => {
    const iFila = html.indexOf('Fila de trabalho');
    const iPedidos = html.indexOf('mesa-pedidos');
    const iPrimeiroUso = html.indexOf('Começar com dados reais');
    const iDemo = html.indexOf('Demonstração guiada');
    expect(iFila).toBeGreaterThanOrEqual(0);
    expect(iPedidos).toBeGreaterThan(iFila);
    expect(iPrimeiroUso).toBeGreaterThan(iPedidos);
    expect(iDemo).toBeGreaterThan(iPedidos);
  });
});
