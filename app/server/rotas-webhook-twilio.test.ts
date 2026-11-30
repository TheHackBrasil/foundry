// WhatsApp via Twilio sandbox (spec 0026): adaptador REST (Basic auth,
// form-urlencoded, sid como id externo, mesmas fronteiras da via Meta) e
// webhook form-urlencoded com X-Twilio-Signature (HMAC-SHA1 sobre a URL
// exata + params ordenados), dedupe pelo MessageSid e o efeito
// compartilhado da via whatsapp. Fixtures sinteticas (A7).

import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { montarRoteiro, type RoteiroPlano } from '../operador/roteiro.js';
import {
  configWhatsappTwilioDoEnv,
  criarCanalWhatsappTwilio,
  WHATSAPP_TWILIO_PADRAO,
} from '../operador/canais/whatsapp-twilio.js';
import { createLiteDb } from './db.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import {
  CAMINHO_WEBHOOK_TWILIO,
  registrarWebhookTwilio,
  webhookTwilioDoEnv,
} from './rotas-webhook-twilio.js';

const WS = 'ws-twl-1';
const SID = 'AC' + '1'.repeat(32);
const TOKEN = 'tok-twilio-teste';
const URL_PUBLICA = `https://forseti.example.com${CAMINHO_WEBHOOK_TWILIO}`;
const CHAVE = '35260123456789000123550010000000011000000019';
const FONE = '+5511999990001';
const HASH = 'hash-roteiro-twl';

const roteiro = (canal: 'whatsapp' | 'ligacao' = 'whatsapp'): RoteiroPlano =>
  montarRoteiro({
    canal,
    chaveNota: CHAVE,
    motivo: 'divergencia',
    contato: { nome: 'Transportadora Teste', destino: FONE },
    empresa: 'Embarcador Teste',
    pessoa: 'Maria do rastreio',
  });

const pedido = (extra: Record<string, unknown> = {}) => ({
  chave: 'ws:pedido:3:1:whatsapp:1',
  canal: 'whatsapp' as const,
  workspace: 'ws',
  pedidoId: CHAVE,
  casoId: `${CHAVE}:3`,
  contatoId: 7,
  destino: FONE,
  hashRoteiro: HASH,
  ...extra,
});

const config = { sid: SID, token: TOKEN, de: WHATSAPP_TWILIO_PADRAO, contentSid: null as string | null };
const respostaOk = () => new Response(JSON.stringify({ sid: 'SM' + 'a'.repeat(32) }), { status: 201 });

function canal(resposta: () => Response | Promise<Response>, lerRoteiro: () => Promise<RoteiroPlano | null> = async () => roteiro()) {
  const chamadas: Array<{ url: string; auth: string | null; form: URLSearchParams }> = [];
  const c = criarCanalWhatsappTwilio({
    config,
    destinosPermitidos: [FONE],
    lerRoteiro,
    fetch: async (url, init) => {
      chamadas.push({
        url,
        auth: (init.headers as Record<string, string>).authorization ?? null,
        form: new URLSearchParams(String(init.body)),
      });
      return resposta();
    },
  });
  return { c, chamadas };
}

describe('config do env', () => {
  it('sem sid ou token devolve null (canal nao sobe)', () => {
    expect(configWhatsappTwilioDoEnv({})).toBeNull();
    expect(configWhatsappTwilioDoEnv({ TWILIO_SID: SID })).toBeNull();
    expect(configWhatsappTwilioDoEnv({ TWILIO_TOKEN: TOKEN })).toBeNull();
    expect(configWhatsappTwilioDoEnv({ TWILIO_SID: SID, TWILIO_TOKEN: TOKEN })).toEqual({
      sid: SID,
      token: TOKEN,
      de: WHATSAPP_TWILIO_PADRAO,
      contentSid: null,
    });
  });
});

describe('adaptador enviar', () => {
  it('recusa canal incompativel e destino fora da politica', async () => {
    const { c } = canal(respostaOk);
    expect(await c.enviar(pedido({ canal: 'sms' as never }))).toEqual({
      status: 'recusado',
      motivo: 'canal_incompativel',
    });
    expect(await c.enviar(pedido({ destino: '+5511888888888' }))).toEqual({
      status: 'recusado',
      motivo: 'destino_nao_permitido',
    });
    expect(await c.enviar(pedido({ hashRoteiro: undefined }))).toEqual({ status: 'recusado', motivo: 'sem_roteiro' });
    const { c: semRoteiro } = canal(respostaOk, async () => null);
    expect(await semRoteiro.enviar(pedido())).toEqual({ status: 'recusado', motivo: 'roteiro_indisponivel' });
  });

  it('envia form-urlencoded com Basic auth e volta o MessageSid', async () => {
    const { c, chamadas } = canal(respostaOk);
    const r = await c.enviar(pedido());
    expect(r).toEqual({ status: 'aceito', idExterno: 'SM' + 'a'.repeat(32) });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`);
    expect(chamadas[0]!.auth).toBe(`Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}`);
    expect(chamadas[0]!.form.get('From')).toBe(WHATSAPP_TWILIO_PADRAO);
    expect(chamadas[0]!.form.get('To')).toBe(`whatsapp:${FONE}`);
    expect(chamadas[0]!.form.get('Body')).toContain('Embarcador Teste');
  });

  it('com contentSid manda ContentSid+ContentVariables, sem Body', async () => {
    const chamadas: URLSearchParams[] = [];
    const c = criarCanalWhatsappTwilio({
      config: { ...config, contentSid: 'HXtemplate1' },
      destinosPermitidos: [FONE],
      lerRoteiro: async () => roteiro(),
      fetch: async (_url, init) => {
        chamadas.push(new URLSearchParams(String(init.body)));
        return respostaOk();
      },
    });
    const r = await c.enviar(pedido());
    expect(r.status).toBe('aceito');
    expect(chamadas[0]!.get('ContentSid')).toBe('HXtemplate1');
    const vars = JSON.parse(chamadas[0]!.get('ContentVariables') ?? '{}') as Record<string, string>;
    expect(vars['1']).toContain('Embarcador Teste');
    expect(chamadas[0]!.get('Body')).toBeNull();
  });

  it('erro 4xx vira recusado twilio_<code>; 5xx lanca (incerto)', async () => {
    const { c: foraJanela } = canal(
      () => new Response(JSON.stringify({ code: 63016, message: 'outside window', status: 400 }), { status: 400 }),
    );
    expect(await foraJanela.enviar(pedido())).toEqual({ status: 'recusado', motivo: 'twilio_63016' });
    const { c: instavel } = canal(() => new Response('x', { status: 502 }));
    await expect(instavel.enviar(pedido())).rejects.toThrow('twilio 502');
    const { c: semSid } = canal(() => new Response(JSON.stringify({}), { status: 201 }));
    await expect(semSid.enviar(pedido())).rejects.toThrow('sid da mensagem ausente');
  });

  it('consultar e sempre desconhecido', async () => {
    const { c } = canal(respostaOk);
    expect(await c.consultar({} as never)).toEqual({ status: 'desconhecido' });
  });
});

// --- webhook ---

function formTwilio(extra: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    From: `whatsapp:${FONE}`,
    To: WHATSAPP_TWILIO_PADRAO,
    Body: 'saiu para entrega, previsao amanha',
    MessageSid: 'SM' + 'b'.repeat(32),
    NumMedia: '0',
    ...extra,
  });
}

function assinar(form: URLSearchParams, url = URL_PUBLICA, token = TOKEN): string {
  const pares = new Map<string, string>();
  form.forEach((v, k) => pares.set(k, v));
  const corpo = url + [...pares.keys()].sort().map((k) => `${k}${pares.get(k)}`).join('');
  return createHmac('sha1', token).update(corpo, 'utf8').digest('base64');
}

async function storeNova() {
  const db = await createLiteDb();
  const store = new LedgerStore(db, WS);
  await store.init();
  await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
  await store.append(CHAVE, 'pendencia_aberta', { motivo: 'sem_atualizacao' });
  await store.upsertContato({ parte: 'transportadora', nome: 'Ops Transp', canal: 'whatsapp', destino: FONE, fonte: 'manual' });
  return store;
}

async function appCom(store: LedgerStore, deps: Partial<Parameters<typeof registrarWebhookTwilio>[1]> = {}) {
  const app = Fastify();
  await registrarWebhookTwilio(app, {
    store,
    canal: new CanalSSE(),
    token: TOKEN,
    urlPublica: URL_PUBLICA,
    workspaces: [WS],
    ...deps,
  });
  return app;
}

const post = (app: Awaited<ReturnType<typeof appCom>>, form: URLSearchParams, sig?: string) =>
  app.inject({
    method: 'POST',
    url: CAMINHO_WEBHOOK_TWILIO,
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(sig ? { 'x-twilio-signature': sig } : {}),
    },
    payload: form.toString(),
  });

describe('webhook twilio', () => {
  it('503 sem token, 401 sem assinatura ou com assinatura errada', async () => {
    const store = await storeNova();
    const semToken = await appCom(store, { token: null });
    expect((await post(semToken, formTwilio(), 'x')).statusCode).toBe(503);

    const app = await appCom(store);
    expect((await post(app, formTwilio())).statusCode).toBe(401);
    const ruim = await post(app, formTwilio(), assinar(formTwilio(), URL_PUBLICA, 'outro-token'));
    expect(ruim.statusCode).toBe(401);
  });

  it('mensagem valida entra no efeito whatsapp e a repetida responde repetido', async () => {
    const store = await storeNova();
    const app = await appCom(store);
    const form = formTwilio();
    const r1 = await post(app, form, assinar(form));
    expect(r1.statusCode).toBe(200);
    expect(r1.json()).toEqual({ ok: true });
    const r2 = await post(app, form, assinar(form));
    expect(r2.statusCode).toBe(200);
    expect(r2.json()).toEqual({ ok: true, repetido: true });
  });

  it('remetente fora da agenda responde 202 com motivo', async () => {
    const store = await storeNova();
    const app = await appCom(store);
    const form = formTwilio({ From: 'whatsapp:+5511988887777', MessageSid: 'SM' + 'c'.repeat(32) });
    const r = await post(app, form, assinar(form));
    expect(r.statusCode).toBe(202);
    expect(r.json().motivo).toBe('remetente_desconhecido');
  });

  it('midia/vazio responde 200 sem efeito', async () => {
    const store = await storeNova();
    const app = await appCom(store);
    const form = formTwilio({ NumMedia: '1', Body: '', MessageSid: 'SM' + 'd'.repeat(32) });
    const r = await post(app, form, assinar(form));
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true });
  });
});

describe('envs do webhook', () => {
  it('sem token devolve null; com token le a url publica opcional', () => {
    expect(webhookTwilioDoEnv({})).toBeNull();
    expect(webhookTwilioDoEnv({ TWILIO_TOKEN: TOKEN })).toEqual({ token: TOKEN, urlPublica: null });
    expect(webhookTwilioDoEnv({ TWILIO_TOKEN: TOKEN, TWILIO_WEBHOOK_URL: URL_PUBLICA })).toEqual({
      token: TOKEN,
      urlPublica: URL_PUBLICA,
    });
  });
});
