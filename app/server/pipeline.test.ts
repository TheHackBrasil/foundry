// Concorrencia e aprovacao na fila de revisao (spec 0008, T210/T215):
// dois uploads identicos simultaneos gravam um documento so (RF1); aprovacao
// escreve no workspace do item, uma vez so, e item da seed nao se decide.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { projetarCasos } from '../shared/casos.js';
import { projetarExcecoes } from '../shared/excecoes.js';
import { createLiteDb } from './db.js';
import { aprovarRevisao, ingerir } from './pipeline.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const ler = (f: string): Buffer => readFileSync(join(FIX, f));
const CHAVE = '35260123456789000123550010000000011000000019';
const WS = '00000000-0000-4000-8000-00000000c001';

async function novo() {
  const db = await createLiteDb();
  const store = new LedgerStore(db, WS, 'seed');
  await store.init();
  return { db, store, canal: new CanalSSE('seed') };
}

describe('uploads simultaneos identicos', () => {
  it('gravam um documento so, com sequencia continua e cadeia valida', async () => {
    const { db, store, canal } = await novo();
    const nfe = ler('nfe-ok.xml');

    const [a, b] = await Promise.all([ingerir(store, canal, 'nfe-ok.xml', nfe), ingerir(store, canal, 'nfe-ok.xml', nfe)]);
    const evs = await store.eventosDoPedido(CHAVE);

    expect(evs.filter((e) => e.tipo === 'nfe')).toHaveLength(1);
    expect(a.eventos.length + b.eventos.length).toBe(evs.length); // um ganha, o outro e no-op
    expect(evs.map((e) => e.seq)).toEqual(evs.map((_, i) => i + 1));
    expect((await store.auditar(CHAVE)).valida).toBe(true);
    await db.close();
  });

  it('docs diferentes do mesmo pedido nao perdem nem duplicam evento', async () => {
    const { db, store, canal } = await novo();

    await Promise.all([ingerir(store, canal, 'nfe-ok.xml', ler('nfe-ok.xml')), ingerir(store, canal, 'cte-ok.xml', ler('cte-ok.xml'))]);
    const evs = await store.eventosDoPedido(CHAVE);

    expect(evs.map((e) => e.tipo)).toEqual(expect.arrayContaining(['nfe', 'cte']));
    expect(evs.map((e) => e.seq)).toEqual(evs.map((_, i) => i + 1));
    expect((await store.auditar(CHAVE)).valida).toBe(true);
    await db.close();
  });
});

describe('aprovarRevisao', () => {
  const CHAVE_ORFA = '35260100000000000100550010000099991000099991';
  const cteOrfao = (): Buffer => Buffer.from(ler('cte-ok.xml').toString('utf8').replaceAll(CHAVE, CHAVE_ORFA));

  it('aprova uma vez, grava no workspace do item e a segunda aprovacao falha', async () => {
    const { db, store, canal } = await novo();
    const outroWs = '00000000-0000-4000-8000-00000000c002';
    const outro = store.paraWorkspace(outroWs);

    const r = await ingerir(store, canal, 'orfao.xml', cteOrfao());
    expect(r.revisaoId).not.toBeNull();
    const eventos = await aprovarRevisao(store, canal, r.revisaoId!);

    expect(eventos).not.toBeNull();
    expect(eventos!.some((e) => e.tipo === 'cte')).toBe(true);
    expect(await store.eventosDoPedido(CHAVE_ORFA)).toHaveLength(eventos!.length);
    expect(await outro.eventosDoPedido(CHAVE_ORFA)).toHaveLength(0); // ws alheio nao recebe
    expect(await aprovarRevisao(store, canal, r.revisaoId!)).toBeNull(); // segunda vez: nada
    await db.close();
  });

  it('declaracao mista (campos + promessa) aprovada preserva os campos', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', ler('nfe-ok.xml'));
    const id = await store.enfileirarRevisao('operador', 'extracao_ok', {
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'ligacao_transportadora',
      campos: { previsaoEntrega: '2026-12-02' },
      dados: {
        canal: 'ligacao',
        leitura: { tipo: 'promessa', retornoAte: new Date(Date.now() + 72 * 3_600_000).toISOString() },
      },
      confianca: 0.9,
    });

    const eventos = await aprovarRevisao(store, canal, id);
    expect(eventos?.some((e) => e.tipo === 'status_declarado')).toBe(true);
    const claim = eventos!.find((e) => e.tipo === 'status_declarado')!;
    expect((claim.payload as { campos: Record<string, unknown> }).campos['previsaoEntrega']).toBe('2026-12-02');
    expect(await store.compromissosAbertosDoPedido(CHAVE)).toHaveLength(0);
    await db.close();
  });

  it('correção humana altera a declaração aprovada e grava antes/depois auditável', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', ler('nfe-ok.xml'));
    const id = await store.enfileirarRevisao('operador', 'extracao_ok', {
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'whatsapp_transportadora',
      campos: { previsaoEntrega: '2026-12-02', volumes: 10 },
      dados: { canal: 'whatsapp', evidenciaHash: 'hash-evidencia' },
      confianca: 0.42,
    });

    const eventos = await aprovarRevisao(store, canal, id, {
      campos: { previsaoEntrega: '2026-12-04', volumes: 10 },
      originais: { previsaoEntrega: '2026-12-02' },
      alterados: ['previsaoEntrega'],
    });
    const declarado = eventos!.find((e) => e.tipo === 'status_declarado')!;
    expect((declarado.payload as { campos: Record<string, unknown> }).campos['previsaoEntrega']).toBe('2026-12-04');
    const corrigido = eventos!.find((e) => e.tipo === 'revisao_corrigida')!;
    expect(corrigido.payload['originais']).toEqual({ previsaoEntrega: '2026-12-02' });
    expect(corrigido.payload['corrigidos']).toEqual({ previsaoEntrega: '2026-12-04' });
    expect(corrigido.payload['fonte']).toBe('whatsapp_transportadora');
    expect((await store.auditar(CHAVE)).valida).toBe(true);
    await db.close();
  });

  it('promessa aprovada guarda o instante da resposta, nao o da aprovacao', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', ler('nfe-ok.xml'));
    const id = await store.enfileirarRevisao('operador', 'extracao_ok', {
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'ligacao_transportadora',
      campos: {},
      dados: {
        canal: 'ligacao',
        leitura: { tipo: 'promessa', retornoAte: new Date(Date.now() + 72 * 3_600_000).toISOString() },
      },
      confianca: 0.9,
    });
    const recebidaEm = '2026-11-20T10:00:00.000Z';
    await db.query(`UPDATE review_queue SET ts = $1 WHERE id = $2`, [recebidaEm, id]);

    const eventos = await aprovarRevisao(store, canal, id);
    expect(eventos).toEqual([]);
    const [comp] = await store.compromissosAbertosDoPedido(CHAVE);
    expect(comp).toBeTruthy();
    expect(Date.parse(comp!.prometidoEm)).toBe(Date.parse(recebidaEm));
    await db.close();
  });

  it('item da fila da seed nao e aprovado por uma sessao', async () => {
    const { db, store, canal } = await novo();
    const seed = store.paraWorkspace('seed');
    const id = await seed.enfileirarRevisao('imap', 'pedido_desconhecido', {
      pedidoId: CHAVE_ORFA,
      docTipo: 'cte',
      fonte: 'cte',
      campos: {},
      dados: {},
    });

    expect(await aprovarRevisao(store, canal, id)).toBeNull();
    expect((await seed.buscarRevisao(id))?.['status']).toBe('pendente');
    await db.close();
  });
});


// Spec 0019, T015/RF12: a excecao e canonica — a mesma identidade nao abre
// caso duplicado. Reingestao alterada grava caso_recorrencia no caso
// principal com a evidencia nova, append-only, e reabre se estava
// resolvido.
describe('spec 0019: reingestao alterada consolida a excecao', () => {
  const cteCom = (peso: string, volumes = '12'): Buffer =>
    Buffer.from(
      ler('cte-ok.xml')
        .toString('utf8')
        .replace('<qCarga>520.000</qCarga>', `<qCarga>${peso}</qCarga>`)
        .replace('<qCarga>12</qCarga>', `<qCarga>${volumes}</qCarga>`),
    );

  it('reingestao com valor novo vira caso_recorrencia, nao divergencia duplicada', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', ler('nfe-ok.xml'));
    await ingerir(store, canal, 'cte-ok.xml', ler('cte-ok.xml'));
    const antes = await store.eventosDoPedido(CHAVE);
    const casosAntes = projetarCasos(antes);
    const divsAntes = antes.filter((e) => e.tipo === 'divergencia');
    expect(casosAntes).toHaveLength(divsAntes.length); // um caso por divergencia
    expect(divsAntes.length).toBeGreaterThan(0);

    const r = await ingerir(store, canal, 'cte-alt.xml', cteCom('530.000'));
    const depois = await store.eventosDoPedido(CHAVE);
    const recorrencias = depois.filter((e) => e.tipo === 'caso_recorrencia');

    // Toda contradicao que persistiu agregou num caso existente — nada de
    // divergencia duplicada para a mesma identidade canonica.
    expect(recorrencias.length).toBeGreaterThan(0);
    const divsDepois = depois.filter((e) => e.tipo === 'divergencia');
    for (const rec of recorrencias) {
      const p = rec.payload as { casoId?: string; campo?: string; fonteA?: string; fonteB?: string };
      expect(casosAntes.some((c) => c.id === p.casoId)).toBe(true); // aponta caso pre-existente
      expect(typeof p.campo).toBe('string'); // evidencia da ocorrencia nova preservada
    }
    // Divergencias novas so as de identidade nova (a mudanca da propria fonte).
    for (const d of divsDepois.slice(divsAntes.length)) {
      const p = d.payload as { tipo?: string };
      expect(p.tipo).toBe('mudanca'); // so a fonte que mudou de versao abre caso
    }
    // A projecao consolidada conta uma excecao por identidade.
    const exc = projetarExcecoes(projetarCasos(depois));
    expect(exc.length).toBeLessThan(depois.filter((e) => e.tipo === 'divergencia' || e.tipo === 'pendencia_aberta').length + recorrencias.length);
    expect(r.eventos.some((e) => e.tipo === 'caso_recorrencia')).toBe(true);
    await db.close();
  });

  it('caso_recorrencia sobre caso resolvido reabre o principal com ciclo novo', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', ler('nfe-ok.xml'));
    await ingerir(store, canal, 'cte-ok.xml', ler('cte-ok.xml'));
    const casos = projetarCasos(await store.eventosDoPedido(CHAVE));
    const alvo = casos.find((c) => c.divergencia?.campo === 'pesoTotal')!;
    await store.append(CHAVE, 'caso_resolvido', { casoId: alvo.id, texto: 'peso conferido' });

    await ingerir(store, canal, 'cte-alt2.xml', cteCom('540.000'));

    const depois = projetarCasos(await store.eventosDoPedido(CHAVE));
    const reaberto = depois.find((c) => c.id === alvo.id)!;
    expect(reaberto.status).toBe('aberto');
    expect(reaberto.ciclos).toBe(1);
    expect(reaberto.recorrencias).toBe(1);
    expect(depois).toHaveLength(casos.length + 1); // so a mudanca abriu caso novo
    await db.close();
  });
});
