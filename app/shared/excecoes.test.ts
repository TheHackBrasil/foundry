// Spec 0019, T014: identidade canonica e consolidacao de excecoes por
// projecao pura — par de fontes invertido, recorrencia apos resolucao e
// historico duplicado agrupado sem tocar no ledger.

import { describe, expect, it } from 'vitest';
import { projetarCasos } from './casos.js';
import {
  casoDaExcecao,
  identidadeDaDivergencia,
  identidadeDaOrigem,
  identidadeDaPendencia,
  identidadeDoCaso,
  projetarExcecoes,
} from './excecoes.js';
import type { Evento } from './model.js';

let seq = 0;
const ev = (tipo: Evento['tipo'], payload: Record<string, unknown>, pedidoId = 'ped'): Evento => ({
  id: ++seq,
  seq,
  ts: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
  pedidoId,
  tipo,
  payload,
  prevHash: '',
  hash: '',
});

const div = (fonteA: string, fonteB: string, extra: Record<string, unknown> = {}, pedidoId = 'ped') =>
  ev('divergencia', { campo: 'previsaoEntrega', fonteA, fonteB, valorA: '2026-01-01', valorB: '2026-01-02', ...extra }, pedidoId);

describe('spec 0019: identidade canonica', () => {
  it('contradicao ignora a ordem das fontes: par invertido tem a mesma identidade', () => {
    const a = identidadeDaDivergencia({ campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte' });
    const b = identidadeDaDivergencia({ campo: 'previsaoEntrega', fonteA: 'cte', fonteB: 'nfe' });
    expect(a).toBe(b);
    expect(a).toBe('contradicao:previsaoEntrega:cte|nfe');
  });

  it('contradicao de outro campo ou par tem identidade diferente', () => {
    const base = identidadeDaDivergencia({ campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte' });
    expect(identidadeDaDivergencia({ campo: 'status', fonteA: 'nfe', fonteB: 'cte' })).not.toBe(base);
    expect(identidadeDaDivergencia({ campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha' })).not.toBe(base);
  });

  it('mudanca usa a fonte unica, sem par ordenado', () => {
    expect(identidadeDaDivergencia({ campo: 'status', fonteA: 'nfe', fonteB: 'nfe', tipo: 'mudanca' })).toBe(
      'mudanca:status:nfe',
    );
    // fonteA === fonteB sem tipo tambem cai em mudanca: so uma fonte existe.
    expect(identidadeDaDivergencia({ campo: 'status', fonteA: 'nfe', fonteB: 'nfe' })).toBe('mudanca:status:nfe');
  });

  it('pendencia usa so o motivo', () => {
    expect(identidadeDaPendencia('sem_atualizacao')).toBe('pendencia:sem_atualizacao');
    expect(identidadeDaPendencia('entrega_sem_confirmacao')).toBe('pendencia:entrega_sem_confirmacao');
  });

  it('identidadeDaOrigem le o evento de abertura direto do payload', () => {
    expect(identidadeDaOrigem(div('nfe', 'cte'))).toBe('contradicao:previsaoEntrega:cte|nfe');
    expect(identidadeDaOrigem(ev('pendencia_aberta', { motivo: 'sem_atualizacao' }))).toBe('pendencia:sem_atualizacao');
    expect(identidadeDaOrigem(ev('nfe', {}))).toBeUndefined();
  });
});

describe('spec 0019: consolidacao por projecao', () => {
  it('historico duplicado (duas divergencias, mesma identidade) vira uma excecao', () => {
    // Casos abertos antes da dedupe canonica ficam como ocorrencias da
    // mesma excecao — a projecao agrupa sem reescrever nada.
    const casos = projetarCasos([div('nfe', 'cte'), div('cte', 'nfe')]);
    expect(casos).toHaveLength(2);
    const exc = projetarExcecoes(casos);
    expect(exc).toHaveLength(1);
    expect(exc[0]!.identidade).toBe('contradicao:previsaoEntrega:cte|nfe');
    expect(exc[0]!.ocorrencias).toHaveLength(2);
    expect(exc[0]!.principal).toBe(exc[0]!.ocorrencias[0]);
    expect(exc[0]!.exigeAcao).toBe(true);
    expect(exc[0]!.recorrencias).toBe(1);
  });

  it('identidades distintas no mesmo pedido nao se fundem', () => {
    const casos = projetarCasos([
      div('nfe', 'cte'),
      div('nfe', 'planilha'),
      ev('pendencia_aberta', { motivo: 'sem_atualizacao' }),
      ev('pendencia_aberta', { motivo: 'entrega_sem_confirmacao' }),
    ]);
    expect(projetarExcecoes(casos)).toHaveLength(4);
  });

  it('mesma identidade em pedidos distintos nao se funde (escopo)', () => {
    const casos = projetarCasos([div('nfe', 'cte', {}, 'p1'), div('cte', 'nfe', {}, 'p2')]);
    const exc = projetarExcecoes(casos);
    expect(exc).toHaveLength(2);
    expect(exc.map((e) => e.pedidoId).sort()).toEqual(['p1', 'p2']);
  });

  it('sem caso ativo, o principal e a ocorrencia mais recente e nao exige acao', () => {
    const [d1, d2] = [div('nfe', 'cte'), div('cte', 'nfe')];
    const casos = projetarCasos([
      d1!,
      d2!,
      ev('caso_resolvido', { casoId: `${d1!.pedidoId}:${d1!.seq}` }),
      ev('caso_resolvido', { casoId: `${d2!.pedidoId}:${d2!.seq}` }),
    ]);
    const exc = projetarExcecoes(casos);
    expect(exc).toHaveLength(1);
    expect(exc[0]!.exigeAcao).toBe(false);
    expect(exc[0]!.principal.id).toBe(`${d2!.pedidoId}:${d2!.seq}`);
  });

  it('caso_recorrencia em caso ativo agrega sem abrir caso novo', () => {
    const d = div('nfe', 'cte');
    const cid = `${d.pedidoId}:${d.seq}`;
    const casos = projetarCasos([
      d,
      ev('caso_recorrencia', { casoId: cid, campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte' }),
      ev('caso_recorrencia', { casoId: cid, campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte' }),
    ]);
    expect(casos).toHaveLength(1);
    expect(casos[0]!.status).toBe('aberto');
    expect(casos[0]!.recorrencias).toBe(2);
    const exc = projetarExcecoes(casos);
    expect(exc[0]!.recorrencias).toBe(2);
    expect(exc[0]!.exigeAcao).toBe(true);
  });

  it('caso_recorrencia apos resolucao reabre o caso principal com mais um ciclo', () => {
    const d = div('nfe', 'cte');
    const cid = `${d.pedidoId}:${d.seq}`;
    const casos = projetarCasos([
      d,
      ev('caso_resolvido', { casoId: cid, texto: 'confirmado por telefone' }),
      ev('caso_recorrencia', { casoId: cid, campo: 'previsaoEntrega', fonteA: 'cte', fonteB: 'nfe' }),
    ]);
    expect(casos).toHaveLength(1);
    expect(casos[0]!.status).toBe('aberto');
    expect(casos[0]!.resolvidoEm).toBeUndefined();
    expect(casos[0]!.resolucao).toBeUndefined();
    expect(casos[0]!.ciclos).toBe(1);
    expect(casos[0]!.recorrencias).toBe(1);
    expect(projetarExcecoes(casos)[0]!.exigeAcao).toBe(true);
  });

  it('casoDaExcecao escolhe o ativo mais antigo; sem ativo, o mais recente', () => {
    const [d1, d2] = [div('nfe', 'cte'), div('cte', 'nfe')];
    const id = 'contradicao:previsaoEntrega:cte|nfe';
    const casos = projetarCasos([d1!, d2!, ev('caso_resolvido', { casoId: `${d1!.pedidoId}:${d1!.seq}` })]);
    // ativo: a segunda divergencia, ainda aberta
    expect(casoDaExcecao(casos, id)!.id).toBe(`${d2!.pedidoId}:${d2!.seq}`);
    const [e1, e2] = [div('nfe', 'cte'), div('cte', 'nfe')];
    const todos = projetarCasos([
      e1!,
      e2!,
      ev('caso_resolvido', { casoId: `${e1!.pedidoId}:${e1!.seq}` }),
      ev('caso_resolvido', { casoId: `${e2!.pedidoId}:${e2!.seq}` }),
    ]);
    expect(casoDaExcecao(todos, id)!.id).toBe(`${e2!.pedidoId}:${e2!.seq}`);
    expect(casoDaExcecao(casos, 'pendencia:x')).toBeUndefined();
  });

  it('identidadeDoCaso cobre divergencia e pendencia', () => {
    const [cd, cp] = projetarCasos([div('nfe', 'cte'), ev('pendencia_aberta', { motivo: 'sem_atualizacao' })]);
    expect(identidadeDoCaso(cd!)).toBe('contradicao:previsaoEntrega:cte|nfe');
    expect(identidadeDoCaso(cp!)).toBe('pendencia:sem_atualizacao');
  });
});
