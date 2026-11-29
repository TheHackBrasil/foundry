// Histórico da entrada (spec 0033, RF3): comporMudancas monta as mudanças
// das últimas 24 horas com deep link específico; a apresentação
// temporizada e o comporInsights foram removidos — este arquivo cobre o
// que ficou.
import { describe, expect, it } from 'vitest';
import type { CasoLista, CobrancaLista } from './operacao/dominio.ts';
import { comporMudancas } from './insights.ts';

const PED = '35260211222333000181550010000048211000004821';
const AGORA = '2026-11-26T12:00:00Z';

const caso = (extra: Partial<CasoLista> = {}): CasoLista => ({
  id: `${PED}:3`,
  pedidoId: PED,
  origem: 'divergencia',
  origemSeq: 3,
  status: 'aberto',
  abertoEm: '2026-11-26T10:00:00Z',
  ciclos: 0,
  divergencia: {
    campo: 'previsaoEntrega',
    fonteA: 'cte',
    fonteB: 'planilha',
    valorA: '2026-01-22',
    valorB: '2026-01-25',
  },
  ...extra,
});

const cobranca = (extra: Partial<CobrancaLista> = {}): CobrancaLista => ({
  id: 7,
  pedidoId: PED,
  workspaceId: 'ws-1',
  canal: 'email',
  contatoId: null,
  casoId: `${PED}:3`,
  status: 'respondida',
  criadaEm: '2026-11-25T10:00:00Z',
  enviadaEm: '2026-11-25T10:05:00Z',
  respondidaEm: '2026-11-26T09:00:00Z',
  expiraEm: '2026-11-28T10:00:00Z',
  ...extra,
});

describe('comporMudancas', () => {
  it('lista abertura, resolução e resposta de parceiro com deep link do caso', () => {
    const c = caso({
      resolvidoEm: '2026-11-26T11:00:00Z',
      ultimaRespostaParceiro: { acao: 'contestar', em: '2026-11-26T11:30:00Z' },
    });
    const itens = comporMudancas([c], [], AGORA);
    expect(itens.map((i) => i.id)).toEqual([
      `parceiro-${c.id}`,
      `resolvido-${c.id}`,
      `aberto-${c.id}`,
    ]);
    expect(itens[0]?.titulo).toBe('Parceiro contestou o caso');
    expect(itens.every((i) => i.href === `#/casos/caso/${encodeURIComponent(c.id)}`)).toBe(true);
  });

  it('fica de fora o que passou de 24 horas ou ainda não aconteceu', () => {
    const velho = caso({ abertoEm: '2026-11-24T11:59:59Z' });
    const futuro = caso({ id: 'f:1', abertoEm: '2026-11-26T12:00:01Z' });
    const itens = comporMudancas([velho, futuro], [], AGORA);
    expect(itens).toEqual([]);
  });

  it('resposta de cobrança ancora no caso vinculado e ordena pelo mais recente', () => {
    const c = caso({ abertoEm: '2026-11-25T10:00:00Z' });
    const itens = comporMudancas([c], [cobranca()], AGORA);
    expect(itens[0]?.id).toBe('cobranca-resp-7');
    expect(itens[0]?.href).toBe(`#/casos/caso/${encodeURIComponent(c.id)}`);
  });

  it('cobrança sem casoId usa o caso ativo mais urgente do pedido', () => {
    const contestado = caso({ id: 'c:contestado', status: 'contestado', abertoEm: '2026-11-26T08:00:00Z' });
    const aberto = caso({ id: 'c:aberto', status: 'aberto', abertoEm: '2026-11-26T11:00:00Z' });
    const itens = comporMudancas(
      [aberto, contestado],
      [cobranca({ casoId: undefined })],
      AGORA,
    );
    const resp = itens.find((i) => i.id === 'cobranca-resp-7');
    expect(resp?.href).toBe(`#/casos/caso/${encodeURIComponent('c:contestado')}`);
  });

  it('marca item de exemplo quando o dado não é da sessão e omite quando é', () => {
    const daSessao = caso({ daSessao: true });
    const deFora = caso({ id: 'f:2', pedidoId: 'outro' });
    const itens = comporMudancas([daSessao, deFora], [], AGORA);
    expect(itens.find((i) => i.id === `aberto-${daSessao.id}`)?.exemplo).toBeUndefined();
    expect(itens.find((i) => i.id === 'aberto-f:2')?.exemplo).toBe(true);
  });

  it('limita a seis itens, do mais recente ao mais antigo', () => {
    const casos = Array.from({ length: 9 }, (_, i) =>
      caso({ id: `c:${i}`, abertoEm: `2026-11-26T${String(i).padStart(2, '0')}:00:00Z` }),
    );
    const itens = comporMudancas(casos, [], AGORA);
    expect(itens).toHaveLength(6);
    expect(itens[0]?.em).toBe('2026-11-26T08:00:00Z');
    expect(itens[5]?.em).toBe('2026-11-26T03:00:00Z');
  });
});
