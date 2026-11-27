// Unicidade da cobranca aberta no banco (spec 0019, RF8) e o ciclo de vida
// do compromisso de retorno (RF4-RF5): criar, substituir, vencer com
// evidencia, consumir pela escada e encerrar por satisfacao ou fechamento.
// PGlite em memoria serializa a concorrencia — a corrida de verdade e
// coberta pelo indice parcial, que o INSERT direto testa aqui.

import { describe, expect, it } from 'vitest';
import { projetarCasos } from '../shared/casos.js';
import { consumirRetornosVencidosDoStore, estadoCasoDoStore } from './portas-operador.js';
import { createLiteDb } from './db.js';
import { LedgerStore } from './store.js';

const CHAVE = '35260123456789000123550010000000011000000019';
const EM_7_DIAS = () => new Date(Date.now() + 7 * 24 * 3600e3);

async function storeNova(workspace = 'w1') {
  const db = await createLiteDb();
  const store = new LedgerStore(db, workspace);
  await store.init();
  await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
  return { db, store };
}

describe('spec 0019: uma cobranca aberta por pedido, garantida no banco (RF8)', () => {
  it('criarCobrancaPendente e idempotente e devolve a existente', async () => {
    const { store } = await storeNova();
    const a = await store.criarCobrancaPendente(CHAVE, null, 'ops@transp.dev', EM_7_DIAS(), 'c1');
    const b = await store.criarCobrancaPendente(CHAVE, null, 'ops@transp.dev', EM_7_DIAS(), 'c1');
    expect(a.criada).toBe(true);
    expect(b.criada).toBe(false);
    expect(b.cobranca.id).toBe(a.cobranca.id);
    expect(await store.cobrancaAbertaDoPedido(CHAVE)).toMatchObject({ id: a.cobranca.id });
  });

  it('INSERT direto de segunda aberta falha no indice parcial', async () => {
    const { db, store } = await storeNova();
    await store.criarCobrancaPendente(CHAVE, null, null, EM_7_DIAS());
    await expect(
      db.query(
        `INSERT INTO cobrancas (workspace_id, pedido_id, expira_em) VALUES ('w1', $1, now() + interval '7 days')`,
        [CHAVE],
      ),
    ).rejects.toThrow(/cobrancas_aberta_unica|duplicate key/i);
  });

  it('fechada a aberta, a proxima entra livre', async () => {
    const { store } = await storeNova();
    const a = await store.criarCobrancaPendente(CHAVE, null, null, EM_7_DIAS());
    await store.atualizarCobranca(a.cobranca.id, { respondida: true });
    const b = await store.criarCobrancaPendente(CHAVE, null, null, EM_7_DIAS());
    expect(b.criada).toBe(true);
    expect(b.cobranca.id).not.toBe(a.cobranca.id);
  });
});

describe('spec 0019: compromissos de retorno (RF4-RF5)', () => {
  it('criar substitui a promessa aberta do mesmo caso; de outro caso nao', async () => {
    const { store } = await storeNova();
    const c1 = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:a', canal: 'email', venceEm: '2026-02-10T00:00:00Z' });
    const c2 = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:b', canal: 'email', venceEm: '2026-02-11T00:00:00Z' });
    expect((await store.compromissosAbertosDoPedido(CHAVE)).map((c) => c.id)).toEqual([c1.id, c2.id]);
    const c3 = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:a', canal: 'email', venceEm: '2026-02-12T00:00:00Z' });
    const abertos = await store.compromissosAbertosDoPedido(CHAVE);
    expect(abertos.map((c) => c.id).sort()).toEqual([c2.id, c3.id].sort());
    expect(await store.compromissosDoCaso(CHAVE, 'caso:a')).toMatchObject([{ id: c3.id }]);
    expect(await store.compromissosDoCaso(CHAVE, 'caso:b')).toMatchObject([{ id: c2.id }]);
  });

  it('criar dentro da tx do chamador junta a dela (sem tx paralela nem deadlock)', async () => {
    const { store } = await storeNova();
    const c = await store.transaction((tx) =>
      tx.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:tx', canal: 'email', venceEm: EM_7_DIAS().toISOString() }),
    );
    expect((await store.compromissosAbertosDoPedido(CHAVE)).map((x) => x.id)).toEqual([c.id]);
  });

  it('vencerCompromissos marca e devolve uma vez; consumir marca a escalada', async () => {
    const { store } = await storeNova();
    const agora = new Date();
    const vencido = await store.criarCompromisso({ pedidoId: CHAVE, canal: 'email', venceEm: new Date(agora.getTime() - 1000).toISOString() });
    await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:x', canal: 'whatsapp', venceEm: EM_7_DIAS().toISOString() });

    const vencidos = await store.vencerCompromissos(agora);
    expect(vencidos.map((c) => c.id)).toEqual([vencido.id]);
    // segundo tick: o mesmo compromisso nao gera evento de novo
    expect(await store.vencerCompromissos(agora)).toHaveLength(0);

    // ainda venceu mas nao foi consumido pela escada
    const abertos = await store.compromissosAbertosDoPedido(CHAVE);
    const dele = abertos.find((c) => c.id === vencido.id)!;
    expect(dele.vencidoEm).toBeTruthy();
    expect(dele.consumidoEm).toBeUndefined();

    await store.consumirCompromissosVencidos([vencido.id]);
    // consumido pela escada fecha o ciclo: sai dos abertos e a mesma
    // promessa nao escala duas vezes
    expect((await store.compromissosAbertosDoPedido(CHAVE)).some((c) => c.id === vencido.id)).toBe(false);
    // segunda leitura da escada nao consome de novo nem falha
    await store.consumirCompromissosVencidos([vencido.id]);
  });

  it('encerrar por cobranca, por caso e individual', async () => {
    const { store } = await storeNova();
    const cob = (await store.criarCobrancaPendente(CHAVE, null, null, EM_7_DIAS())).cobranca;
    const c1 = await store.criarCompromisso({ pedidoId: CHAVE, cobrancaId: cob.id, casoId: 'caso:a', canal: 'email', venceEm: EM_7_DIAS().toISOString() });
    const c2 = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:b', canal: 'whatsapp', venceEm: EM_7_DIAS().toISOString() });

    await store.encerrarCompromissosDaCobranca(cob.id);
    expect((await store.compromissosAbertosDoPedido(CHAVE)).map((c) => c.id)).toEqual([c2.id]);

    const c3 = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:a', canal: 'email', venceEm: EM_7_DIAS().toISOString() });
    const c4 = await store.criarCompromisso({ pedidoId: CHAVE, canal: 'email', venceEm: EM_7_DIAS().toISOString() }); // sem caso
    await store.encerrarCompromissosDoCaso(CHAVE, 'caso:a');
    expect((await store.compromissosAbertosDoPedido(CHAVE)).map((c) => c.id).sort()).toEqual([c2.id].sort());
    void c3; void c4; void c1;
  });

  it('listarCompromissosAbertos ve sessao e seed, sem os encerrados', async () => {
    const { store } = await storeNova('w-comp-lista');
    const seed = store.paraWorkspace('seed');
    const daSessao = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:s', canal: 'email', venceEm: EM_7_DIAS().toISOString() });
    const daSeed = await seed.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:seed', canal: 'email', venceEm: EM_7_DIAS().toISOString() });
    const fechado = await store.criarCompromisso({ pedidoId: CHAVE, casoId: 'caso:f', canal: 'email', venceEm: EM_7_DIAS().toISOString() });
    await store.encerrarCompromisso(fechado.id);

    const visiveis = await store.listarCompromissosAbertos();
    expect(visiveis.map((c) => c.id).sort()).toEqual([daSessao.id, daSeed.id].sort());
  });

  it('cancelarCobrancasPendentesDoCaso so toca pendente/pendente_envio do caso', async () => {
    const { store } = await storeNova();
    const cob = (await store.criarCobrancaPendente(CHAVE, null, null, EM_7_DIAS(), 'caso:a')).cobranca;
    expect(cob.status).toBe('pendente');
    const canceladas = await store.cancelarCobrancasPendentesDoCaso(CHAVE, 'caso:a');
    expect(canceladas.map((c) => c.id)).toEqual([cob.id]);
    const final = await store.cobrancaPorId(cob.id);
    expect(final?.status).toBe('cancelada');
    expect(final?.motivo).toBe('caso_fechado');
    // idempotente: nada mais pendente do caso
    expect(await store.cancelarCobrancasPendentesDoCaso(CHAVE, 'caso:a')).toHaveLength(0);
    // 'cancelada' e terminal: nao segura o indice parcial, criacao nova entra
    const b = await store.criarCobrancaPendente(CHAVE, null, null, EM_7_DIAS(), 'caso:b');
    expect(b.criada).toBe(true);
  });
});


// estadoCasoDoStore (spec 0019, RF4-RF7): o fluxo le o compromisso junto do
// caso — vigente segura o degrau ate o prazo, vencido escala uma so vez,
// documento novo cumpre e caso fechado cancela.
describe('spec 0019: compromisso no estado do caso', () => {
  const EM_1H = () => new Date(Date.now() + 3600e3).toISOString();
  const HA_1H = () => new Date(Date.now() - 3600e3).toISOString();

  async function comCaso(ws = 'w1') {
    const { store } = await storeNova(ws);
    const div = await store.append(CHAVE, 'divergencia', {
      campo: 'previsaoEntrega',
      fonteA: 'nfe',
      fonteB: 'cte',
      valorA: '2026-02-01',
      valorB: '2026-02-03',
    });
    const caso = projetarCasos(await store.eventosDoPedido(CHAVE)).find((c) => c.id === `${CHAVE}:${div.seq}`)!;
    return { store, casoId: caso.id };
  }

  it('vigente devolve vigente com o restante ate o prazo prometido', async () => {
    const { store, casoId } = await comCaso();
    await store.criarCompromisso({ pedidoId: CHAVE, casoId, canal: 'email', venceEm: EM_1H() });
    const est = await estadoCasoDoStore(store, store.workspace, CHAVE, casoId);
    expect(est.compromisso).toBe('vigente');
    expect(est.compromissoRestanteMs).toBeGreaterThan(0);
    expect(est.casoFechado).toBe(false);
  });

  it('vencido devolve vencido uma vez; consumido, a proxima leitura ve nenhuma', async () => {
    const { store, casoId } = await comCaso();
    await store.criarCompromisso({ pedidoId: CHAVE, casoId, canal: 'email', venceEm: HA_1H() });
    // leitura sem consumir (a do laco de espera, que so decide): ve vencido
    // e nao gasta — a pausa por revisao nao queima o aviso
    expect((await estadoCasoDoStore(store, store.workspace, CHAVE, casoId)).compromisso).toBe('vencido');
    expect((await estadoCasoDoStore(store, store.workspace, CHAVE, casoId)).compromisso).toBe('vencido');
    // o passo que efetivamente sobe consome: ainda devolve vencido nesta leitura
    expect(
      (await estadoCasoDoStore(store, store.workspace, CHAVE, casoId, { consumirRetornoVencido: true })).compromisso,
    ).toBe('vencido');
    // e na seguinte a mesma promessa nao escala de novo
    expect((await estadoCasoDoStore(store, store.workspace, CHAVE, casoId)).compromisso).toBe('nenhuma');
  });

  it('consumo dedicado mira os ids vistos e nao toca sinal do operador', async () => {
    const { store, casoId } = await comCaso();
    const vencido1 = await store.criarCompromisso({ pedidoId: CHAVE, casoId, canal: 'email', venceEm: HA_1H() });
    // Segunda promessa de outro caso, tambem vencida: fora dos ids da
    // decisao, nao pode ser queimada pelo passo cirurgico.
    const vencido2 = await store.criarCompromisso({ pedidoId: CHAVE, casoId: `${CHAVE}:999`, canal: 'email', venceEm: HA_1H() });
    await store.registrarSinalOperador(CHAVE, 991, 'ligacao_transportadora', null);

    const est = await estadoCasoDoStore(store, store.workspace, CHAVE, casoId);
    expect(est.compromissosVencidosIds).toEqual([vencido1.id]);
    // A leitura normal consumiu o sinal, como sempre; registra outro para
    // provar que o consumo cirurgico nao finge ler declaracao nenhuma.
    await store.registrarSinalOperador(CHAVE, 992, 'ligacao_transportadora', null);
    await consumirRetornosVencidosDoStore(store, store.workspace, CHAVE, casoId, est.compromissosVencidosIds ?? []);

    const abertos = await store.compromissosAbertosDoPedido(CHAVE);
    expect(abertos.some((c) => c.id === vencido1.id)).toBe(false);
    expect(abertos.some((c) => c.id === vencido2.id)).toBe(true);
    expect((await store.sinaisOperadorPendentes(CHAVE)).map((s) => s.revisaoId)).toEqual([992]);
  });

  it('documento depois da promessa cumpre o compromisso', async () => {
    const { store, casoId } = await comCaso();
    await store.criarCompromisso({ pedidoId: CHAVE, casoId, canal: 'email', venceEm: EM_1H() });
    await store.append(CHAVE, 'status_declarado', { fonte: 'email_transportadora', campos: { status: 'em_transito' }, dados: {} });
    expect((await estadoCasoDoStore(store, store.workspace, CHAVE, casoId)).compromisso).toBe('nenhuma');
    expect(await store.compromissosAbertosDoPedido(CHAVE)).toHaveLength(0);
  });

  it('caso resolvido cancela os compromissos abertos dele', async () => {
    const { store, casoId } = await comCaso();
    await store.criarCompromisso({ pedidoId: CHAVE, casoId, canal: 'email', venceEm: EM_1H() });
    await store.append(CHAVE, 'caso_resolvido', { casoId, resolvidoPor: 'analista' });
    const est = await estadoCasoDoStore(store, store.workspace, CHAVE, casoId);
    expect(est.casoFechado).toBe(true);
    expect(est.compromisso).toBe('nenhuma');
    expect(await store.compromissosAbertosDoPedido(CHAVE)).toHaveLength(0);
  });
});
