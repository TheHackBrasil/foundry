// Webhook do WhatsApp Cloud API (spec 0024), ponta a ponta sobre PGlite:
// GET de verificacao da Meta, POST com X-Hub-Signature-256 (HMAC do corpo
// bruto com o segredo do app), dedupe pelo wamid e a mensagem entrando
// pelo caminho do SMS (resposta_classificada canal whatsapp + declaracao
// da fonte whatsapp_transportadora na revisao). Fixtures sinteticas (A7).

import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { Evento } from '../shared/model.js';
import { createLiteDb } from './db.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import { CAMINHO_WEBHOOK_WHATSAPP, registrarWebhookWhatsapp, webhookWhatsappDoEnv } from './rotas-webhook-whatsapp.js';

const WS = 'ws-wa-1';
const SEGREDO = 'segredo-app-meta';
const VERIFY = 'verify-token-meta';
const CHAVE = '35260123456789000123550010000000011000000019';
const FONE = '+5511999990001';
const FONE_SEM_MAIS = '5511999990001';
const AGORA = Date.UTC(2026, 10, 29, 13, 0);

async function storeNova(comCaso = true) {
  const db = await createLiteDb();
  const store = new LedgerStore(db, WS);
  await store.init();
  await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
  if (comCaso) await store.append(CHAVE, 'pendencia_aberta', { motivo: 'sem_atualizacao' });
  return store;
}

async function contatoFone(store: LedgerStore, destino = FONE) {
  await store.upsertContato({ parte: 'transportadora', nome: 'Ops Transp', canal: 'whatsapp', destino, fonte: 'manual' });
  return store.contatoDaParte('transportadora', 'whatsapp');
}

function payloadWa(extra: Record<string, unknown> = {}) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA-1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '1555000111', phone_number_id: '123456789' },
              messages: [
                {
                  from: FONE_SEM_MAIS,
                  id: 'wamid.msg-1',
                  timestamp: '1764373200',
                  type: 'text',
                  text: { body: 'saiu para entrega, previsao amanha', ...extra },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

function assinar(corpo: string, segredo = SEGREDO): string {
  return `sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}`;
}

async function appCom(
  store: LedgerStore,
  deps: Partial<Parameters<typeof registrarWebhookWhatsapp>[1]> = {},
) {
  const app = Fastify();
  await registrarWebhookWhatsapp(app, {
    store,
    canal: new CanalSSE(),
    segredo: SEGREDO,
    verifyToken: VERIFY,
    workspaces: [WS],
    hoje: () => '2026-11-29',
    agora: () => AGORA,
    ...deps,
  });
  await app.ready();
  return app;
}

function post(app: Awaited<ReturnType<typeof appCom>>, payload: unknown, segredo: string | null = SEGREDO) {
  const corpo = JSON.stringify(payload);
  return app.inject({
    method: 'POST',
    url: CAMINHO_WEBHOOK_WHATSAPP,
    headers: {
      'content-type': 'application/json',
      ...(segredo === null ? {} : { 'x-hub-signature-256': assinar(corpo, segredo) }),
    },
    payload: corpo,
  });
}

const eventosDo = (store: LedgerStore, tipo: Evento['tipo'], pedidoId = CHAVE): Promise<Evento[]> =>
  store.eventosDoPedido(pedidoId).then((l) => l.filter((e) => e.tipo === tipo));

describe('GET de verificacao da Meta', () => {
  it('devolve o hub.challenge com o token certo e 403 com o errado', async () => {
    const store = await storeNova();
    const app = await appCom(store);
    const ok = await app.inject({
      method: 'GET',
      url: `${CAMINHO_WEBHOOK_WHATSAPP}?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toBe('12345');
    const errado = await app.inject({
      method: 'GET',
      url: `${CAMINHO_WEBHOOK_WHATSAPP}?hub.mode=subscribe&hub.verify_token=outro&hub.challenge=12345`,
    });
    expect(errado.statusCode).toBe(403);
    await app.close();
  });
});

describe('POST assinado', () => {
  it('mensagem com caso aberto vira resposta_classificada canal whatsapp e declaracao na revisao', async () => {
    const store = await storeNova();
    await contatoFone(store);
    const app = await appCom(store);

    const r = await post(app, payloadWa());
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true });

    const classificadas = await eventosDo(store, 'resposta_classificada');
    expect(classificadas).toHaveLength(1);
    const p = classificadas[0]!.payload;
    expect(p['canal']).toBe('whatsapp');
    expect(p['classe']).toBe('status');
    expect(p['casoId']).toBe(`${CHAVE}:2`);
    expect(p['espontaneo']).toBe(true);

    const itens = await store.listarRevisao();
    expect(itens).toHaveLength(1);
    expect(itens[0]!.origem).toBe('whatsapp');
    expect(itens[0]!.motivo).toBe('canal_sem_assinatura');
    expect(itens[0]!.payload).toMatchObject({
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'whatsapp_transportadora',
    });
    expect(itens[0]!.payload['dados']).toMatchObject({ canal: 'whatsapp', idExterno: 'wamid.msg-1' });
    await app.close();
  });

  it('sem assinatura 401; assinatura com outro segredo 401; wamid repetido nao grava duas vezes', async () => {
    const store = await storeNova();
    await contatoFone(store);
    const app = await appCom(store);
    expect((await post(app, payloadWa(), null)).statusCode).toBe(401);
    expect((await post(app, payloadWa(), 'segredo-errado')).statusCode).toBe(401);
    expect((await post(app, payloadWa())).statusCode).toBe(200);
    expect((await post(app, payloadWa())).statusCode).toBe(200); // mesmo wamid: dedupe
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(1);
    await app.close();
  });

  it('numero em conversa entra na conversa e nao passa pelo caminho generico (spec 0027)', async () => {
    const store = await storeNova();
    await contatoFone(store);
    const recebidas: Array<{ de: string; texto: string }> = [];
    const app = await appCom(store, {
      conversa: async (m) => (recebidas.push(m), true),
    });
    const r = await post(app, payloadWa());
    expect(r.statusCode).toBe(200);
    expect(recebidas).toEqual([{ de: FONE, texto: 'saiu para entrega, previsao amanha' }]);
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(0);
    await app.close();
  });

  it('conversa que nao aceita (numero sem conversa aberta) cai no caminho generico', async () => {
    const store = await storeNova();
    await contatoFone(store);
    const app = await appCom(store, { conversa: async () => false });
    const r = await post(app, payloadWa());
    expect(r.statusCode).toBe(200);
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(1);
    await app.close();
  });

  it('remetente fora da agenda responde 202 sem efeito; so statuses responde 200', async () => {
    const store = await storeNova();
    const app = await appCom(store); // agenda vazia
    const r = await post(app, payloadWa());
    expect(r.statusCode).toBe(202);
    expect(r.json()).toEqual({ ok: true, motivo: 'remetente_desconhecido' });
    expect(await eventosDo(store, 'resposta_classificada')).toHaveLength(0);

    const soStatus = { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.s1', status: 'delivered' }] } }] }] };
    expect((await post(app, soStatus)).statusCode).toBe(200);
    await app.close();
  });

  it('sem segredo do app o POST responde 503 desligado', async () => {
    const store = await storeNova();
    const app = await appCom(store, { segredo: null });
    const r = await post(app, payloadWa());
    expect(r.statusCode).toBe(503);
    expect(r.json()).toEqual({ ok: false, motivo: 'entrada_desligada' });
    await app.close();
  });
});

describe('webhookWhatsappDoEnv', () => {
  it('sem credencial devolve null; com as envs monta as tres pecas', () => {
    expect(webhookWhatsappDoEnv({})).toBeNull();
    const cfg = webhookWhatsappDoEnv({
      META_WA_APP_SECRET: 's',
      META_WA_VERIFY_TOKEN: 'v',
      META_WA_WORKSPACE: 'ws1, ws2',
    });
    expect(cfg).toEqual({ segredo: 's', verifyToken: 'v', workspaces: ['ws1', 'ws2'] });
  });
});
