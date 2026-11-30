// Webhook do WhatsApp Cloud API (spec 0024). Diferente das entradas por
// token (SMS/portal), a credencial aqui e a assinatura da Meta:
// X-Hub-Signature-256 = 'sha256=' + HMAC-SHA256 do corpo bruto com o
// segredo do app (META_WA_APP_SECRET), comparado em tempo constante. A
// Meta nao manda timestamp: sem janela de replay deste lado, o dedupe
// atomico pelo wamid cobre a reentrega.
//
// GET e a verificacao da Meta: hub.mode 'subscribe' + hub.verify_token
// casando com META_WA_VERIFY_TOKEN devolve o hub.challenge; outra coisa
// responde 403. POST le entry[].changes[].value.messages[]; cada mensagem
// de texto deduplica pelo wamid e segue o caminho do SMS inbound
// (efeitoRespostaFone com a via whatsapp): remetente conhecido na agenda
// de telefone da transportadora, caso aberto pelas notas citadas,
// resposta_classificada com canal 'whatsapp' e declaracao da fonte
// whatsapp_transportadora na revisao. Statuses e midias ficam fora
// (spec 0024) — respondem 202 sem efeito.
//
// A chamada da Meta nao traz workspace (uma app = um numero): os
// candidatos vem de META_WA_WORKSPACE (lista separada por virgula) e a
// agenda decide — a primeira workspace onde a via produz efeito fica com
// a mensagem. Sem candidato configurado o POST responde 503 desligado.

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { normalizarTelefoneE164 } from '../operador/politica.js';
import {
  CORPO_MAX_WEBHOOK_BYTES,
  type ChamadaEntrada,
  type RespostaEfeitoEntrada,
  type SmsTelnyx,
} from '../operador/webhooks.js';
import { portaDedupeWebhookDoStore } from './portas-operador.js';
import type { CanalSSE } from './sse.js';
import type { LedgerStore } from './store.js';
import { efeitoRespostaFone } from './rotas-webhooks.js';
import type { ExtracaoDeclarada } from './pipeline.js';

export const CAMINHO_WEBHOOK_WHATSAPP = '/api/operador/webhooks/whatsapp';
const DEDUPE_WHATSAPP = 'whatsapp';
const FONTE_WHATSAPP = 'whatsapp_transportadora';
const ORIGEM_REVISAO_WHATSAPP = 'whatsapp';
const LIMITE_TEXTO_WHATSAPP = 4_000;
const LIMITE_WORKSPACES = 50;
const LIMITE_MENSAGENS = 50;
const RE_WAMID = /^[A-Za-z0-9_.-]{1,200}$/;

export interface DepsWebhookWhatsapp {
  store: LedgerStore; // raiz: cada chamada abre paraWorkspace(workspace resolvido)
  canal: CanalSSE;
  segredo: string | null; // META_WA_APP_SECRET; null desliga o POST (503)
  verifyToken: string | null; // META_WA_VERIFY_TOKEN; null desliga o GET (403)
  // Workspaces candidatas da mensagem (META_WA_WORKSPACE, por virgula).
  workspaces: readonly string[] | (() => readonly string[]);
  extrator?: (texto: string) => Promise<ExtracaoDeclarada | null>;
  // Spec 0027: numero com conversa aberta entra na conversa e nao passa
  // pelo caminho generico. true = mensagem aceita pela conversa.
  conversa?: (m: { de: string; texto: string }) => Promise<boolean>;
  hoje?: () => string;
  agora?: () => number;
  limiteEscrita?: Record<string, unknown>;
}

export interface MensagemWhatsapp {
  de: string; // remetente como veio (com DDI, sem +)
  texto: string;
  wamid: string;
}

// Mensagens de texto do payload da Meta; qualquer outra coisa (statuses,
// midia, reacao) e ignorada declarada.
export function mensagensDoPayload(corpo: unknown): MensagemWhatsapp[] {
  const entradas = (corpo as { entry?: unknown } | null)?.entry;
  if (!Array.isArray(entradas)) return [];
  const lista: MensagemWhatsapp[] = [];
  for (const e of entradas.slice(0, 10)) {
    const mudancas = (e as { changes?: unknown } | null)?.changes;
    if (!Array.isArray(mudancas)) continue;
    for (const c of mudancas.slice(0, 10)) {
      const valor = (c as { value?: unknown } | null)?.value;
      const mensagens = (valor as { messages?: unknown } | null)?.messages;
      if (!Array.isArray(mensagens)) continue;
      for (const m of mensagens.slice(0, LIMITE_MENSAGENS)) {
        const msg = m as { from?: unknown; id?: unknown; type?: unknown; text?: { body?: unknown } } | null;
        if (msg?.type !== 'text' || typeof msg.text?.body !== 'string') continue;
        const de = typeof msg.from === 'string' ? msg.from : null;
        const wamid = typeof msg.id === 'string' && RE_WAMID.test(msg.id) ? msg.id : null;
        const texto = msg.text.body.trim().slice(0, LIMITE_TEXTO_WHATSAPP);
        if (!de || !wamid || !texto) continue;
        lista.push({ de, texto, wamid });
      }
    }
  }
  return lista;
}

// Assinatura da Meta: hex do HMAC-SHA256 do corpo bruto com o segredo do
// app, no cabecalho x-hub-signature-256 com prefixo sha256=.
export function assinaturaWhatsappOk(segredo: string, cabecalho: string | undefined, corpoBruto: Buffer): boolean {
  const m = /^sha256=([0-9a-f]{64})$/i.exec(cabecalho?.trim() ?? '');
  if (!m || !segredo) return false;
  const esperada = createHmac('sha256', segredo).update(corpoBruto).digest();
  const recebida = Buffer.from(m[1]!, 'hex');
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

const cabecalhoUnico = (req: FastifyRequest, nome: string): string | undefined => {
  const v = req.headers[nome];
  return typeof v === 'string' ? v : undefined;
};

// O que o efeito por mensagem de whatsapp precisa das deps do webhook:
// usado tambem pelo inbound do Baileys (spec 0025), sem segredo e sem
// HTTP.
export type DepsEfeitoWhatsapp = Pick<
  DepsWebhookWhatsapp,
  'store' | 'canal' | 'workspaces' | 'extrator' | 'conversa' | 'hoje' | 'agora'
>;

// A agenda decide a workspace: cada candidata recebe a chamada e a via
// responde se aquele numero e caso sao dela (remetente_desconhecido,
// sem_caso_aberto e caso_ambiguo seguem para a proxima). A primeira que
// grava fica com a mensagem.
export async function efeitoWhatsapp(deps: DepsEfeitoWhatsapp, msg: MensagemWhatsapp): Promise<RespostaEfeitoEntrada> {
  const remetente = normalizarTelefoneE164(`+${msg.de}`);
  if (!remetente) return { efeito: false, motivo: 'remetente_invalido' };

  // Numero em conversa (spec 0027): a mensagem e do caso que a contatou,
  // nao uma resposta espontanea para o roteador generico.
  if (deps.conversa && (await deps.conversa({ de: remetente, texto: msg.texto }))) return { efeito: true };

  const candidatas = (typeof deps.workspaces === 'function' ? deps.workspaces() : deps.workspaces).slice(
    0,
    LIMITE_WORKSPACES,
  );
  let ultimoMotivo = 'remetente_desconhecido';
  for (const workspaceId of candidatas) {
    const chamada: ChamadaEntrada<SmsTelnyx> = {
      workspaceId,
      corpo: null,
      entrada: { de: remetente, para: '', texto: msg.texto },
      idExterno: msg.wamid,
      recebidoEmMs: (deps.agora ?? Date.now)(),
    };
    const r = await efeitoRespostaFone(deps, chamada, {
      canal: 'whatsapp',
      fonte: FONTE_WHATSAPP,
      origem: ORIGEM_REVISAO_WHATSAPP,
    });
    if (r.efeito) return r;
    ultimoMotivo = r.motivo;
  }
  return { efeito: false, motivo: ultimoMotivo };
}

export async function registrarWebhookWhatsapp(app: FastifyInstance, deps: DepsWebhookWhatsapp): Promise<void> {
  const dedupe = portaDedupeWebhookDoStore(deps.store);
  const limite = { bodyLimit: CORPO_MAX_WEBHOOK_BYTES, config: deps.limiteEscrita ?? {} };

  const verificar = async (req: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    const q = req.query as Record<string, unknown>;
    const modo = typeof q['hub.mode'] === 'string' ? q['hub.mode'] : '';
    const token = typeof q['hub.verify_token'] === 'string' ? q['hub.verify_token'] : '';
    const desafio = typeof q['hub.challenge'] === 'string' ? q['hub.challenge'] : '';
    reply.header('cache-control', 'no-store');
    if (!deps.verifyToken || modo !== 'subscribe' || token !== deps.verifyToken || !desafio) {
      return reply.code(403).send({ ok: false });
    }
    return reply.code(200).type('text/plain').send(desafio);
  };

  const receber = async (req: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    reply.header('cache-control', 'no-store');
    if (!deps.segredo) return reply.code(503).send({ ok: false, motivo: 'entrada_desligada' });
    const corpoBruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!assinaturaWhatsappOk(deps.segredo, cabecalhoUnico(req, 'x-hub-signature-256'), corpoBruto)) {
      req.log.info({ entrada: DEDUPE_WHATSAPP }, 'webhook whatsapp recusado: assinatura');
      return reply.code(401).send({ ok: false, motivo: 'assinatura_invalida' });
    }
    let corpo: unknown;
    try {
      corpo = JSON.parse(corpoBruto.toString('utf8'));
    } catch {
      return reply.code(400).send({ ok: false, motivo: 'corpo_invalido' });
    }

    const mensagens = mensagensDoPayload(corpo);
    let efeitos = 0;
    let repetidos = 0;
    let ultimoMotivo: string | null = null;
    for (const msg of mensagens) {
      let inedito: boolean;
      try {
        inedito = await dedupe.registrarSeInedito(DEDUPE_WHATSAPP, msg.wamid);
      } catch {
        req.log.error({ entrada: DEDUPE_WHATSAPP }, 'webhook whatsapp: dedupe falhou');
        return reply.code(500).send({ ok: false, motivo: 'falha_interna' });
      }
      if (!inedito) {
        repetidos += 1;
        continue;
      }
      try {
        const r = await efeitoWhatsapp(deps, msg);
        if (r.efeito) efeitos += 1;
        else ultimoMotivo = r.motivo;
      } catch (e) {
        // Desfaz o dedupe para a reentrega da Meta ser processada.
        await dedupe.esquecer?.(DEDUPE_WHATSAPP, msg.wamid).catch(() => {});
        req.log.error({ entrada: DEDUPE_WHATSAPP, err: e }, 'webhook whatsapp: falha interna');
        return reply.code(500).send({ ok: false, motivo: 'falha_interna' });
      }
    }
    // Semantico das entradas: mensagem nova sem efeito responde 202 com o
    // motivo; tudo repetido ou so com statuses responde 200 (recebido).
    if (efeitos === 0 && repetidos === 0 && mensagens.length > 0) {
      return reply.code(202).send({ ok: true, motivo: ultimoMotivo ?? 'sem_efeito' });
    }
    return reply.code(200).send(repetidos > 0 ? { ok: true, repetido: true } : { ok: true });
  };

  await app.register(async (escopo) => {
    escopo.removeAllContentTypeParsers();
    escopo.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: CORPO_MAX_WEBHOOK_BYTES }, (_req, corpo, done) =>
      done(null, corpo),
    );
    escopo.get(CAMINHO_WEBHOOK_WHATSAPP, limite, verificar);
    escopo.post(CAMINHO_WEBHOOK_WHATSAPP, limite, receber);
  });
}

// Workspaces candidatas do whatsapp (META_WA_WORKSPACE, por virgula).
// Compartilhada pelo webhook da Meta e pelo inbound do Baileys: a env
// nomeia "quais workspaces a mensagem pode ser", nao o fornecedor.
export function workspacesWhatsappDoEnv(env: Readonly<Record<string, string | undefined>>): string[] {
  return (env['META_WA_WORKSPACE'] ?? '')
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);
}

// Envs do webhook: o GET precisa do verify token, o POST do segredo do
// app e das workspaces candidatas. Cada metade se guarda sozinha.
export function webhookWhatsappDoEnv(env: Readonly<Record<string, string | undefined>>): {
  segredo: string | null;
  verifyToken: string | null;
  workspaces: readonly string[];
} | null {
  const segredo = env['META_WA_APP_SECRET']?.trim() || null;
  const verifyToken = env['META_WA_VERIFY_TOKEN']?.trim() || null;
  if (!segredo && !verifyToken) return null;
  return { segredo, verifyToken, workspaces: workspacesWhatsappDoEnv(env) };
}
