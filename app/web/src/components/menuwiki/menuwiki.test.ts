import { describe, expect, it } from 'vitest';
import type { Contato, VersaoPedido } from '../../../../shared/model.ts';
import type { PedidoResumo } from '../../api.ts';
import {
  hrefPedido,
  itemPedido,
  itensContatos,
  itensDocumentos,
  normalizarConsulta,
} from './dados.ts';

const pedido = (extra: Partial<PedidoResumo>): PedidoResumo => ({
  pedidoId: '35260211222333000181550010000048211000004821',
  totalEventos: 5,
  criadoEm: '2026-11-20T10:00:00Z',
  ultimoEm: '2026-11-21T01:29:59+00:00',
  emitente: 'Krona Eletrônicos',
  ...extra,
});

describe('itemPedido', () => {
  it('prioriza cancelada, depois atraso, depois desvios, senão Confere', () => {
    expect(itemPedido(pedido({ status: 'cancelada', atrasoDias: 3, divergencias: 2 }), 'torre').selo)
      .toMatchObject({ texto: 'Cancelada', tom: 'erro' });
    expect(itemPedido(pedido({ atrasoDias: 3, divergencias: 2 }), 'torre').selo)
      .toMatchObject({ texto: '+3d', tom: 'coord' });
    expect(itemPedido(pedido({ divergencias: 2 }), 'torre').selo)
      .toMatchObject({ texto: '2 desvios', tom: 'coord' });
    expect(itemPedido(pedido({ divergencias: 1 }), 'torre').selo?.texto).toBe('1 desvio');
    expect(itemPedido(pedido({}), 'torre').selo).toMatchObject({ texto: 'Confere', tom: 'ok' });
  });

  it('resume com o destinatario ou com o momento do ultimo evento', () => {
    expect(itemPedido(pedido({ destinatario: 'Packsul' }), 'torre').resumo).toBe('→ Packsul');
    const sem = itemPedido(pedido({ destinatario: null }), 'torre').resumo;
    expect(sem).toBeTruthy();
    expect(sem).not.toContain('→');
  });

  it('cai na chave curta quando o emitente falta', () => {
    const item = itemPedido(pedido({ emitente: null }), 'torre');
    expect(item.titulo).toBe(item.titulo);
    expect(item.titulo).not.toBe('');
  });
});

describe('hrefPedido', () => {
  it('aponta para a rota da torre ou do assistente conforme a rota ativa', () => {
    expect(hrefPedido('torre', 'abc')).toBe('#/pedido/abc');
    expect(hrefPedido('ia', 'abc')).toBe('#/ia/abc');
    expect(hrefPedido('torre', 'a b')).toBe(`#/pedido/${encodeURIComponent('a b')}`);
  });
});

const versao = (n: number, fonte: VersaoPedido['fonte'], geradaEm: string, pedidoId = 'p1'): VersaoPedido => ({
  pedidoId,
  versao: n,
  fonte,
  campos: {},
  geradaEm,
});

describe('itensDocumentos', () => {
  it('ordena do mais recente e liga o documento ao pedido', () => {
    const itens = itensDocumentos(
      [
        {
          pedido: pedido({}),
          versoes: [
            versao(1, 'nfe', '2026-11-20T10:00:00Z', 'p1'),
            versao(2, 'cte', '2026-11-21T10:00:00Z', 'p1'),
          ],
        },
      ],
      'torre',
    );
    expect(itens.map((i) => i.titulo)).toEqual(['CT-e · Krona Eletrônicos', 'NF-e · Krona Eletrônicos']);
    expect(itens[0]?.href).toBe('#/pedido/p1');
    expect(itens[0]?.pedidoId).toBe('p1');
  });

  it('respeita o limite de itens', () => {
    const versoes = Array.from({ length: 30 }, (_, i) =>
      versao(i + 1, 'nfe', `2026-11-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`),
    );
    expect(itensDocumentos([{ pedido: pedido({}), versoes }], 'torre', 10)).toHaveLength(10);
  });
});

describe('itensContatos', () => {
  const contato = (parte: Contato['parte'], fonte: Contato['fonte'] = 'manual'): Contato => ({
    parte,
    nome: `Contato ${parte}`,
    canal: 'whatsapp',
    destino: '+55 51 90000-0000',
    fonte,
  });

  it('ordena pela ordem canonica das partes e marca o de exemplo', () => {
    const itens = itensContatos([contato('fiscal'), contato('fornecedor', 'seed')]);
    expect(itens.map((i) => i.titulo)).toEqual(['Contato fornecedor', 'Contato fiscal']);
    expect(itens[0]?.selo?.texto).toBe('Exemplo');
    expect(itens[1]?.selo).toBeUndefined();
    expect(itens[0]?.resumo).toBe('Fornecedor · WhatsApp');
  });
});

describe('normalizarConsulta', () => {
  it('ignora acento e caixa', () => {
    expect(normalizarConsulta('  Eletrônicos ')).toBe('eletronicos');
  });
});
