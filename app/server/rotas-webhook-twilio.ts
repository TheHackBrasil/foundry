// Webhook do WhatsApp via Twilio (spec 0026). O POST chega como
// application/x-www-form-urlencoded com From=whatsapp:+E164, Body e
// MessageSid. A credencial e a assinatura do Twilio:
// X-Twilio-Signature = base64 do HMAC-SHA1, com o auth token, sobre a
// URL exata que o Twilio chamou seguida de cada par nome+valor do
// corpo em ordem alfabetica — comparada em tempo constante. Sem
// timestamp do Twilio deste lado: o dedupe atomico pelo MessageSid
// cobre a reentrega.
//
// Mensagem valida segue o mesmo efeito do webhook da Meta e do socket
// Baileys (efeitoWhatsapp): agenda decide a workspace entre as
// candidatas de META_WA_WORKSPACE, caso aberto pelas notas citadas,
// resposta_classificada com canal 'whatsapp' e fonte
// whatsapp_transportadora na revisao. Midias (NumMedia>0) ficam fora
// desta spec — respondem 202 declarado.
//
// Como a URL assinada e a exata (host+path encaminhados no proxy), a
// rota aceita a URL publica configurada em TWILIO_WEBHOOK_URL quando
// presente; sem ela reconstroi por x-forwarded-* + host.

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  CORPO_MAX_WEBHOOK_BYTES,
} from '../operador/webhooks.js';
import { portaDedupeWebhookDoStore } from './portas-operador.js';
import { efeitoWhatsapp, type DepsEfeitoWhatsapp, type MensagemWhatsapp } from './rotas-webhook-whatsapp.js';

export const CAMINHO_WEBHOOK_TWILIO = '/api/operador/webhooks/twilio/whatsapp';
const DEDUPE_TWILIO = 'whatsapp';
const LIMITE_CORPO_TWILIO = 32_768;
const LIMITE_TEXTO_TWILIO = 4_000;
const RE_MESSAGE_SID = /^SM[0-9a-f]{32}$/i;

export interface DepsWebhookTwilio extends DepsEfeitoWhatsapp {
  token: string | null; // TWILIO_TOKEN; null desliga o POST (503)
  urlPublica?: string | null; // TWILIO_WEBHOOK_URL: a URL exata configurada no console
}

// Assinatura do Twilio: HMAC-SHA1(token, url + concat(chave+valor dos
// params em ordem alfabetica)), base64. O corpo e form-urlencoded.
export function assinaturaTwilioOk(
  token: string,
  urlChamada: string,
  params: ReadonlyMap<string, string>,
  cabecalho: string | undefined,
): boolean {
  if (!token || !cabecalho) return false;
  const corpo = urlChamada + [...params.keys()].sort().map((k) => `${k}${params.get(k)}`).join('');
  const esperada = createHmac('sha1', token).update(corpo, 'utf8').digest();
  const recebida = Buffer.from(cabecalho.trim(), 'base64');
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

// A URL que o Twilio assinou: a publica configurada vence; senao,
// proto+host encaminhados + o path original da requisicao.
export function urlChamadaTwilio(req: FastifyRequest, urlPublica?: string | null): string {
  if (urlPublica?.trim()) return urlPublica.trim();
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host || '';
  return `${proto}://${host}${req.raw.url ?? ''}`;
}

// Mensagem do form do Twilio; null quando nao e texto whatsapp valido.
export function mensagemDoFormTwilio(params: ReadonlyMap<string, string>): MensagemWhatsapp | null {
  const de = params.get('From') ?? '';
  const m = /^whatsapp:\+(\d{8,15})$/.exec(de.trim());
  const texto = (params.get('Body') ?? '').trim().slice(0, LIMITE_TEXTO_TWILIO);
  const sid = params.get('MessageSid') ?? '';
  if (!m || !texto || !RE_MESSAGE_SID.test(sid)) return null;
  return { de: m[1]!, texto, wamid: sid };
}

const cabecalhoUnico = (req: FastifyRequest, nome: string): string | undefined => {
  const v = req.headers[nome];
  return typeof v === 'string' ? v : undefined;
};

export async function registrarWebhookTwilio(app: FastifyInstance, deps: DepsWebhookTwilio): Promise<void> {
  const dedupe = portaDedupeWebhookDoStore(deps.store);
  const limite = { bodyLimit: CORPO_MAX_WEBHOOK_BYTES, config: {} };

  const receber = async (req: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    reply.header('cache-control', 'no-store');
    if (!deps.token) return reply.code(503).send({ ok: false, motivo: 'entrada_desligada' });
    const corpoBruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const params = new Map<string, string>();
    new URLSearchParams(corpoBruto.toString('utf8').slice(0, LIMITE_CORPO_TWILIO)).forEach((v, k) => {
      if (!params.has(k)) params.set(k, v.slice(0, LIMITE_TEXTO_TWILIO));
    });
    const url = urlChamadaTwilio(req, deps.urlPublica);
    if (!assinaturaTwilioOk(deps.token, url, params, cabecalhoUnico(req, 'x-twilio-signature'))) {
      req.log.info({ entrada: DEDUPE_TWILIO }, 'webhook twilio recusado: assinatura');
      return reply.code(401).send({ ok: false, motivo: 'assinatura_invalida' });
    }

    const msg = mensagemDoFormTwilio(params);
    if (!msg) return reply.code(200).send({ ok: true }); // midia/vazio: recebido, sem efeito
    let inedito: boolean;
    try {
      inedito = await dedupe.registrarSeInedito(DEDUPE_TWILIO, msg.wamid);
    } catch {
      req.log.error({ entrada: DEDUPE_TWILIO }, 'webhook twilio: dedupe falhou');
      return reply.code(500).send({ ok: false, motivo: 'falha_interna' });
    }
    if (!inedito) return reply.code(200).send({ ok: true, repetido: true });
    try {
      const r = await efeitoWhatsapp(deps, msg);
      if (!r.efeito) return reply.code(202).send({ ok: true, motivo: r.motivo });
    } catch (e) {
      await dedupe.esquecer?.(DEDUPE_TWILIO, msg.wamid).catch(() => {});
      req.log.error({ entrada: DEDUPE_TWILIO, err: e }, 'webhook twilio: falha interna');
      return reply.code(500).send({ ok: false, motivo: 'falha_interna' });
    }
    return reply.code(200).send({ ok: true });
  };

  await app.register(async (escopo) => {
    escopo.removeAllContentTypeParsers();
    escopo.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: CORPO_MAX_WEBHOOK_BYTES }, (_req, corpo, done) =>
      done(null, corpo),
    );
    escopo.post(CAMINHO_WEBHOOK_TWILIO, limite, receber);
  });
}

// Envs do webhook: o POST precisa do auth token (assinatura) e das
// workspaces candidatas; a URL publica e opcional (proxy reconstruido).
export function webhookTwilioDoEnv(env: Readonly<Record<string, string | undefined>>): {
  token: string | null;
  urlPublica: string | null;
} | null {
  const token = env['TWILIO_TOKEN']?.trim() || null;
  if (!token) return null;
  return { token, urlPublica: env['TWILIO_WEBHOOK_URL']?.trim() || null };
}
