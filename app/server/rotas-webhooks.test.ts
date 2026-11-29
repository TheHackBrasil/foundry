// Rotas dos webhooks de entrada por token (spec 0021): SMS inbound Telnyx e
// declaracao de portal, ponta a ponta sobre PGlite — token por workspace,
// dedupe pelo id da mensagem, resposta_classificada com canal 'sms' e a
// declaracao entrando na revisao (nunca como fato confirmado). Fixtures
// sinteticas (A7).

import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { Evento } from '../shared/model.js';
import { createLiteDb } from './db.js';
import { registrarWebhooksEntrada, CAMINHO_WEBHOOK_PORTAL, CAMINHO_WEBHOOK_SMS, type DepsWebhooksEntrada } from './rotas-webhooks.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';

const WS = 'ws-hook-1';
const TOK = 'tok-hook-sintetico';
const CHAVE = '35260123456789000123550010000000011000000019';
const CHAVE_B = '35260123456789000123550010000000022000000028';
const FONE = '+5511999990001';
const AGORA = Date.UTC(2026, 10, 26, 13, 0);

async function storeNova(comCaso = true) {
  const db = await createLiteDb();
  const store = new LedgerStore(db, WS);
  await store.init();
  await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
  if (comCaso) await store.append(CHAVE, 'pendencia_aberta', { motivo: 'sem_atualizacao' });
  return store;
}

async function contatoSms(store: LedgerStore, destino = FONE) {
  await store.upsertContato({ parte: 'transportadora', nome: 'Ops Transp', canal: 'sms', destino, fonte: 'manual' });
  return store.contatoDaParte('transportadora', 'sms');
}

function payloadSms(extra: Record<string, unknown> = {}) {
  return {
    data: {
      event_type: 'message.received',
      id: 'evt-1',
      payload: { id: 'msg-1', from: FONE, to: '+5511988880000', text: 'saiu para entrega, previsao amanha', ...extra },
    },
  };
}

function payloadPortal(extra: Record<string, unknown> = {}) {
  return { chaveNfe: CHAVE, status: 'em_transito', ...extra };
}

async function appCom(store: LedgerStore, deps: Partial<DepsWebhooksEntrada> = {}) {
  const app = Fastify();
  await registrarWebhooksEntrada(app, {
    store,
    canal: new CanalSSE(),
    tokens: [{ workspaceId: WS, token: TOK }],
    hoje: () => '2026-11-26',
    agora: () => AGORA,
    ...deps,
  });
  await app.ready();
  return app;
}

function post(app: Awaited<ReturnType<typeof appCom>>, url: string, payload: unknown, token: string | null = TOK) {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/json', ...(token === null ? {} : { 'x-operador-token': token }) },
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });
}

const eventosDo = (store: LedgerStore, tipo: Evento['tipo'], pedidoId = CHAVE): Promise<Evento[]> =>
  store.eventosDoPedido(pedidoId).then((l) => l.filter((e) => e.tipo === tipo));

describe('webhook de SMS (Telnyx)', () => {
  it('mensagem com caso aberto vira resposta_classificada canal sms e declaracao na revisao', async () => {
    const store = await storeNova();
    const contato = await contatoSms(store);
    const cob = await store.criarCobrancaPendente(CHAVE, contato!.id, FONE, new Date(AGORA + 72 * 3_600_000));
    const app = await appCom(store);

    const r = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms());
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true });

    const classificadas = await eventosDo(store, 'resposta_classificada');
    expect(classificadas).toHaveLength(1);
    const p = classificadas[0]!.payload;
    expect(p['canal']).toBe('sms');
    expect(p['classe']).toBe('status');
    expect(p['cobrancaId']).toBe(cob.cobranca.id);
    expect(p['casoId']).toBe(`${CHAVE}:2`);
    expect(p['contatoId']).toBe(contato!.id);
    expect(p['forte']).toBe(false);
    expect(p['sinais']).toEqual(expect.arrayContaining(['conversa', 'remetente']));

    // A cobranca fecha pela chegada da resposta, como no e-mail.
    expect((await store.cobrancaPorId(cob.cobranca.id))?.status).toBe('respondida');

    // A declaracao nunca entra direta: fica na revisao como a do WhatsApp.
    const itens = await store.listarRevisao();
    expect(itens).toHaveLength(1);
    expect(itens[0]!.origem).toBe('sms');
    expect(itens[0]!.motivo).toBe('canal_sem_assinatura');
    expect(itens[0]!.payload).toMatchObject({
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'sms_transportadora',
      campos: { status: 'em_transito', previsaoEntrega: '2026-11-27' },
    });
    await app.close();
  });

  it('mesmo id de mensagem nao grava duas vezes', async () => {
    const store = await storeNova();
    await contatoSms(store);
    const app = await appCom(store);
    const r1 = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms());
    const r2 = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms());
    expect(r1.json()).toEqual({ ok: true });
    expect(r2.statusCode).toBe(200);
    expect(r2.json()).toEqual({ ok: true, repetido: true });
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(1);
    expect(await store.listarRevisao()).toHaveLength(1);
    await app.close();
  });

  it('sem token 401; token errado 401; sem token configurado 503', async () => {
    const store = await storeNova();
    await contatoSms(store);
    const app = await appCom(store);
    expect((await post(app, CAMINHO_WEBHOOK_SMS, payloadSms(), null)).statusCode).toBe(401);
    expect((await post(app, CAMINHO_WEBHOOK_SMS, payloadSms(), 'errado')).statusCode).toBe(401);
    const desligada = await appCom(store, { tokens: [] });
    const r = await post(desligada, CAMINHO_WEBHOOK_SMS, payloadSms());
    expect(r.statusCode).toBe(503);
    expect(r.json()).toEqual({ ok: false, motivo: 'entrada_desligada' });
    await app.close();
    await desligada.close();
  });

  it('remetente fora da agenda responde 202 sem efeito', async () => {
    const store = await storeNova();
    await contatoSms(store);
    const app = await appCom(store);
    const r = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms({ from: '+5511999990002' }));
    expect(r.statusCode).toBe(202);
    expect(r.json()).toEqual({ ok: true, motivo: 'remetente_desconhecido' });
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(0);
    await app.close();
  });

  it('sem caso aberto responde 202 sem efeito', async () => {
    const store = await storeNova(false); // pedido existe, caso nao
    await contatoSms(store);
    const app = await appCom(store);
    const r = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms());
    expect(r.statusCode).toBe(202);
    expect(r.json()).toEqual({ ok: true, motivo: 'sem_caso_aberto' });
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(0);
    await app.close();
  });

  it('dois casos abertos no workspace responde 202 ambiguo', async () => {
    const store = await storeNova();
    await contatoSms(store);
    await store.append(CHAVE_B, 'nfe', { fonte: 'nfe', campos: {}, dados: {} });
    await store.append(CHAVE_B, 'pendencia_aberta', { motivo: 'sem_atualizacao' });
    const app = await appCom(store);
    const r = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms());
    expect(r.statusCode).toBe(202);
    expect(r.json()).toEqual({ ok: true, motivo: 'caso_ambiguo' });
    // Citando a chave de 44 digitos o mesmo SMS desambigua.
    const r2 = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms({ id: 'msg-2', text: `nota ${CHAVE_B} saiu para entrega` }));
    expect(r2.statusCode).toBe(200);
    const classificadas = await eventosDo(store, 'resposta_classificada', CHAVE_B);
    expect(classificadas).toHaveLength(1);
    await app.close();
  });

  it('texto de alerta escala na hora e cai na revisao com a classe', async () => {
    const store = await storeNova();
    await contatoSms(store);
    const app = await appCom(store);
    const r = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms({ text: 'tivemos um sinistro, a carga foi roubada' }));
    expect(r.statusCode).toBe(200);
    const p = (await eventosDo(store, 'resposta_classificada'))[0]!.payload;
    expect(p['classe']).toBe('alerta');
    const itens = await store.listarRevisao();
    expect(itens[0]!.motivo).toBe('escalado_alerta');
    expect(itens[0]!.payload['dados']).toMatchObject({ canal: 'sms', classe: 'alerta' });
    await app.close();
  });

  it('resposta espontanea (sem cobranca) marca o flag e nao abre dedupe', async () => {
    const store = await storeNova();
    await contatoSms(store);
    const app = await appCom(store);
    const r = await post(app, CAMINHO_WEBHOOK_SMS, payloadSms({ text: 'vou verificar e te retorno ate as 15h' }));
    expect(r.statusCode).toBe(200);
    const p = (await eventosDo(store, 'resposta_classificada'))[0]!.payload;
    expect(p['classe']).toBe('promessa_com_prazo');
    expect(p['espontaneo']).toBe(true);
    expect(typeof p['prometidoAte']).toBe('string');
    expect(await store.listarRevisao()).toHaveLength(0);
    await app.close();
  });
});

describe('webhook de portal da transportadora', () => {
  it('declaracao por chave entra na revisao com fonte portal_transportadora', async () => {
    const store = await storeNova(false);
    await store.vincularDocumento(CHAVE, 'nfe', [`doc:${CHAVE}`, `chave:${CHAVE}`]);
    const app = await appCom(store);

    const r = await post(app, CAMINHO_WEBHOOK_PORTAL, payloadPortal({ id: 'ev-1', previsaoEntrega: '2026-12-01', detalhe: 'em rota' }));
    expect(r.statusCode).toBe(200);
    const itens = await store.listarRevisao();
    expect(itens).toHaveLength(1);
    expect(itens[0]!.origem).toBe('portal');
    expect(itens[0]!.motivo).toBe('canal_sem_assinatura');
    expect(itens[0]!.payload).toMatchObject({
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'portal_transportadora',
      campos: { status: 'em_transito', previsaoEntrega: '2026-12-01' },
    });
    expect(itens[0]!.payload['dados']).toMatchObject({ canal: 'portal', tipoReferencia: 'chave_nfe', idExterno: 'ev-1', detalhe: 'em rota' });
    // Nada vira fato confirmado: o pedido nao ganha status_declarado direto.
    expect(await eventosDo(store, 'status_declarado')).toHaveLength(0);
    await app.close();
  });

  it('id repetido nao enfileira de novo; pedidoRef casa pelo xPed', async () => {
    const store = await storeNova(false);
    await store.vincularDocumento(CHAVE, 'nfe', [`xped:PO-123`]);
    const app = await appCom(store);
    const corpo = { pedidoRef: 'PO-123', status: 'entregue', id: 'ev-2' };
    expect((await post(app, CAMINHO_WEBHOOK_PORTAL, corpo)).statusCode).toBe(200);
    const r2 = await post(app, CAMINHO_WEBHOOK_PORTAL, corpo);
    expect(r2.json()).toEqual({ ok: true, repetido: true });
    const itens = await store.listarRevisao();
    expect(itens).toHaveLength(1);
    expect(itens[0]!.payload['pedidoId']).toBe(CHAVE);
    await app.close();
  });

  it('pedido desconhecido responde 202 e registra o item para o analista', async () => {
    const store = await storeNova(false);
    const app = await appCom(store);
    const r = await post(app, CAMINHO_WEBHOOK_PORTAL, { chaveNfe: CHAVE_B, status: 'atrasada' });
    expect(r.statusCode).toBe(202);
    expect(r.json()).toEqual({ ok: true, motivo: 'pedido_desconhecido' });
    const itens = await store.listarRevisao();
    expect(itens).toHaveLength(1);
    expect(itens[0]!.motivo).toBe('pedido_desconhecido');
    await app.close();
  });

  it('payload fora do schema responde 400', async () => {
    const store = await storeNova(false);
    const app = await appCom(store);
    for (const ruim of [
      {},
      { pedidoRef: 'PO', status: 'perdida' },
      { chaveNfe: CHAVE, status: 'em_transito', extra: 1 },
      { pedidoRef: 'PO', chaveNfe: CHAVE, status: 'em_transito' },
    ]) {
      expect((await post(app, CAMINHO_WEBHOOK_PORTAL, ruim)).statusCode).toBe(400);
    }
    expect(await store.listarRevisao()).toHaveLength(0);
    await app.close();
  });
});
