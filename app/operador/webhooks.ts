// Entrada de webhook de fornecedor (spec 0017, RF17): fim de ligacao e, depois,
// resposta de WhatsApp chegam por POST do fornecedor. So entra com assinatura
// HMAC-SHA256 valida sobre o timestamp e o corpo bruto, timestamp dentro da
// janela e id de evento inedito. A tentativa de contato e achada so pelo id
// externo que o fornecedor devolveu no contato_aceito: id do app que venha no
// corpo (workspace, caso, pedido, contato) e ignorado, porque quem monta o
// corpo e o fornecedor. Verificacao pura; dedupe, mapeamento e o efeito
// entram por porta, e a rota do Fastify so junta as pecas.

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

// Cabecalhos como o Fastify entrega (nomes em minusculas).
export type CabecalhosWebhook = Readonly<Record<string, string | string[] | undefined>>;

export interface RequisicaoWebhook {
  cabecalhos: CabecalhosWebhook;
  corpoBruto: Buffer;
}

export const JANELA_PADRAO_WEBHOOK_MS = 5 * 60_000;
export const CORPO_MAX_WEBHOOK_BYTES = 1024 * 1024;
export const CABECALHO_ASSINATURA_PADRAO = 'x-webhook-assinatura';
export const CABECALHO_TIMESTAMP_PADRAO = 'x-webhook-timestamp';

const LIMITE_ID = 200;

export interface AssinaturaWebhook {
  timestamp?: string; // segundos desde a epoch, so digitos
  assinatura?: string; // hex do HMAC-SHA256, com ou sem prefixo 'sha256='
}

export interface IdsWebhook {
  idEvento?: string; // id do evento no fornecedor: chave do dedupe
  idExterno?: string; // id da ligacao ou mensagem no fornecedor (contato_aceito)
}

// Um por fornecedor. O adaptador do fornecedor (T760, T762) diz onde ficam
// assinatura, timestamp e ids; o resto e igual para todos.
export interface ConfigWebhook {
  fornecedor: string;
  segredo: string;
  janelaMs?: number;
  extrairAssinatura?: (cabecalhos: CabecalhosWebhook) => AssinaturaWebhook;
  // Mensagem assinada; padrao `${timestamp}.${corpo bruto}`.
  montarMensagem?: (timestamp: string, corpoBruto: Buffer) => Buffer;
  // Timestamp em milissegundos (Retell); padrao em segundos.
  timestampEmMs?: boolean;
  extrairIds: (corpo: unknown, cabecalhos: CabecalhosWebhook) => IdsWebhook;
}

export const MOTIVOS_WEBHOOK = [
  'sem_assinatura',
  'sem_timestamp',
  'timestamp_invalido',
  'assinatura_invalida',
  'fora_da_janela',
  'corpo_invalido',
  'sem_id_evento',
  'sem_id_externo',
  'id_externo_desconhecido',
  'falha_interna',
] as const;

export type MotivoWebhook = (typeof MOTIVOS_WEBHOOK)[number];

function cabecalhoUnico(cabecalhos: CabecalhosWebhook, nome: string): string | undefined {
  const v = cabecalhos[nome];
  // Cabecalho repetido e ambiguo: conta como ausente.
  return typeof v === 'string' ? v.trim() : undefined;
}

export function extrairAssinaturaPadrao(cabecalhos: CabecalhosWebhook): AssinaturaWebhook {
  return {
    timestamp: cabecalhoUnico(cabecalhos, CABECALHO_TIMESTAMP_PADRAO),
    assinatura: cabecalhoUnico(cabecalhos, CABECALHO_ASSINATURA_PADRAO),
  };
}

function mensagemPadrao(timestamp: string, corpoBruto: Buffer): Buffer {
  return Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), corpoBruto]);
}

// Assina como o fornecedor assinaria: serve ao teste e a transportadora
// simulada da bancada (T780).
export function assinarWebhook(
  segredo: string,
  timestamp: string,
  corpoBruto: Buffer,
  montarMensagem: (timestamp: string, corpoBruto: Buffer) => Buffer = mensagemPadrao,
): string {
  return createHmac('sha256', segredo).update(montarMensagem(timestamp, corpoBruto)).digest('hex');
}

const HEX_SHA256 = /^(?:sha256=)?([0-9a-f]{64})$/i;
const TIMESTAMP = /^\d{1,13}$/;

// Assinatura e janela. Compara o HMAC em tempo constante; o tamanho comparado
// e sempre 32 bytes, entao a checagem de tamanho nao revela nada do segredo.
// Segredo vazio recusa tudo.
export function verificarAssinaturaWebhook(
  config: ConfigWebhook,
  req: RequisicaoWebhook,
  agoraMs: number,
): { ok: true } | { ok: false; motivo: MotivoWebhook } {
  const { timestamp, assinatura } = (config.extrairAssinatura ?? extrairAssinaturaPadrao)(req.cabecalhos);
  if (!assinatura) return { ok: false, motivo: 'sem_assinatura' };
  if (!timestamp) return { ok: false, motivo: 'sem_timestamp' };
  if (!TIMESTAMP.test(timestamp)) return { ok: false, motivo: 'timestamp_invalido' };
  const hex = HEX_SHA256.exec(assinatura)?.[1];
  if (!hex || !config.segredo) return { ok: false, motivo: 'assinatura_invalida' };
  const esperada = Buffer.from(assinarWebhook(config.segredo, timestamp, req.corpoBruto, config.montarMensagem), 'hex');
  const recebida = Buffer.from(hex, 'hex');
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) {
    return { ok: false, motivo: 'assinatura_invalida' };
  }
  const janela = config.janelaMs ?? JANELA_PADRAO_WEBHOOK_MS;
  const instanteMs = config.timestampEmMs ? Number(timestamp) : Number(timestamp) * 1000;
  if (!Number.isFinite(agoraMs) || Math.abs(agoraMs - instanteMs) > janela) {
    return { ok: false, motivo: 'fora_da_janela' };
  }
  return { ok: true };
}

function idValido(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= LIMITE_ID;
}

export interface CorpoWebhookLido {
  corpo: unknown; // dado do fornecedor: evidencia, nunca instrucao (RF23)
  idEvento: string;
  idExterno: string;
}

// JSON do corpo e os dois ids que o fornecedor controla. So roda depois da
// assinatura: corpo nao assinado nem e lido.
export function lerCorpoWebhook(
  config: ConfigWebhook,
  req: RequisicaoWebhook,
): ({ ok: true } & CorpoWebhookLido) | { ok: false; motivo: MotivoWebhook } {
  let corpo: unknown;
  try {
    corpo = JSON.parse(req.corpoBruto.toString('utf8'));
  } catch {
    return { ok: false, motivo: 'corpo_invalido' };
  }
  let ids: IdsWebhook;
  try {
    ids = config.extrairIds(corpo, req.cabecalhos);
  } catch {
    return { ok: false, motivo: 'corpo_invalido' };
  }
  if (!idValido(ids.idEvento)) return { ok: false, motivo: 'sem_id_evento' };
  if (!idValido(ids.idExterno)) return { ok: false, motivo: 'sem_id_externo' };
  return { ok: true, corpo, idEvento: ids.idEvento, idExterno: ids.idExterno };
}

// Tentativa de contato como o ledger registrou (contato_iniciado e
// contato_aceito do mesmo fornecedor). E a unica fonte de workspace e caso.
export interface TentativaWebhook {
  workspaceId: string;
  pedidoId: string;
  casoId: string;
  chave: string; // chave do contato_iniciado (RF12)
}

export interface PortaTentativasWebhook {
  // Busca pelo idExterno do contato_aceito daquele fornecedor; null se nao ha.
  porIdExterno(fornecedor: string, idExterno: string): Promise<TentativaWebhook | null>;
}

export interface PortaDedupeWebhook {
  // Atomico (INSERT ... ON CONFLICT DO NOTHING): true so na primeira vez.
  registrarSeInedito(fornecedor: string, idEvento: string): Promise<boolean>;
  // Desfaz o registro quando o efeito falha, para o reenvio do fornecedor
  // ser processado.
  esquecer?(fornecedor: string, idEvento: string): Promise<void>;
}

export interface WebhookAceito extends CorpoWebhookLido {
  fornecedor: string;
  tentativa: TentativaWebhook;
  recebidoEmMs: number;
}

export interface PortasWebhook {
  tentativas: PortaTentativasWebhook;
  dedupe: PortaDedupeWebhook;
  // Efeito: gravar ligacao_concluida, baixar evidencia, mandar para revisao.
  aoReceber(evento: WebhookAceito): Promise<void>;
}

export type ResultadoWebhook =
  | { status: 200; aceito: true; repetido: boolean }
  | { status: 400 | 401 | 404 | 500; aceito: false; motivo: MotivoWebhook };

const STATUS_DO_MOTIVO: Readonly<Record<MotivoWebhook, 400 | 401 | 404 | 500>> = {
  sem_assinatura: 401,
  sem_timestamp: 401,
  timestamp_invalido: 401,
  assinatura_invalida: 401,
  fora_da_janela: 401,
  corpo_invalido: 400,
  sem_id_evento: 400,
  sem_id_externo: 400,
  id_externo_desconhecido: 404,
  falha_interna: 500,
};

function recusa(motivo: MotivoWebhook): ResultadoWebhook {
  return { status: STATUS_DO_MOTIVO[motivo], aceito: false, motivo };
}

// Ordem: assinatura e janela, corpo, id externo, dedupe, efeito. O id externo
// desconhecido nao marca o evento como visto, entao o reenvio do fornecedor
// ainda entra se o contato_aceito chegar depois. Evento repetido responde 200
// para o fornecedor parar de reenviar.
export async function processarWebhook(
  config: ConfigWebhook,
  portas: PortasWebhook,
  req: RequisicaoWebhook,
  agoraMs: number,
): Promise<ResultadoWebhook> {
  const assinado = verificarAssinaturaWebhook(config, req, agoraMs);
  if (!assinado.ok) return recusa(assinado.motivo);
  const lido = lerCorpoWebhook(config, req);
  if (!lido.ok) return recusa(lido.motivo);
  const { corpo, idEvento, idExterno } = lido;

  let tentativa: TentativaWebhook | null;
  let inedito: boolean;
  try {
    tentativa = await portas.tentativas.porIdExterno(config.fornecedor, idExterno);
    if (!tentativa) return recusa('id_externo_desconhecido');
    inedito = await portas.dedupe.registrarSeInedito(config.fornecedor, idEvento);
  } catch {
    return recusa('falha_interna');
  }
  if (!inedito) return { status: 200, aceito: true, repetido: true };

  try {
    await portas.aoReceber({ fornecedor: config.fornecedor, tentativa, corpo, idEvento, idExterno, recebidoEmMs: agoraMs });
  } catch {
    await portas.dedupe.esquecer?.(config.fornecedor, idEvento).catch(() => {});
    return recusa('falha_interna');
  }
  return { status: 200, aceito: true, repetido: false };
}

export interface OpcoesRotaWebhook {
  caminho: string; // ex.: /api/operador/webhooks/<fornecedor>
  config: ConfigWebhook;
  portas: PortasWebhook;
  agora?: () => number;
  bodyLimit?: number;
}

// Registra a rota num escopo encapsulado do Fastify: o parser de corpo bruto
// (necessario para o HMAC) vale so ali e nao muda o JSON do resto do app.
// A resposta nunca ecoa o corpo nem detalhe interno.
export async function registrarRotaWebhook(app: FastifyInstance, opcoes: OpcoesRotaWebhook): Promise<void> {
  if (!opcoes.config.segredo) throw new Error(`webhook ${opcoes.config.fornecedor}: segredo ausente`);
  const bodyLimit = opcoes.bodyLimit ?? CORPO_MAX_WEBHOOK_BYTES;
  const agora = opcoes.agora ?? Date.now;

  await app.register(async (escopo) => {
    escopo.removeAllContentTypeParsers();
    escopo.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit }, (_req, corpo, done) => done(null, corpo));
    escopo.post(opcoes.caminho, { bodyLimit }, async (req, reply) => {
      const corpoBruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const r = await processarWebhook(opcoes.config, opcoes.portas, { cabecalhos: req.headers, corpoBruto }, agora());
      reply.header('cache-control', 'no-store');
      if (!r.aceito) {
        if (r.status === 500) req.log.error({ fornecedor: opcoes.config.fornecedor }, 'webhook: falha interna');
        else req.log.info({ fornecedor: opcoes.config.fornecedor, motivo: r.motivo }, 'webhook recusado');
        return reply.code(r.status).send({ ok: false, motivo: r.motivo });
      }
      return reply.code(200).send(r.repetido ? { ok: true, repetido: true } : { ok: true });
    });
  });
}

// --- Webhooks de entrada por token (spec 0021): SMS e portal da transportadora ---
//
// Canal sem assinatura por mensagem (SMS de fornecedor, POST de portal): a
// credencial e um token por workspace no cabecalho x-operador-token, lido de
// env/config pela integracao (OPERADOR_WEBHOOK_TOKEN, pares
// "<workspaceId>:<segredo>" separados por virgula). Sem token configurado a
// entrada responde 503 desligada. A verificacao compara os segredos como
// sha256: o tamanho visto e sempre 32 bytes e nao vaza o comprimento real.
// O resto segue a ordem do processarWebhook: corpo so e lido depois da
// credencial, dedupe atomico pelo id externo do fornecedor, e o efeito entra
// por porta. Nada aqui se escreve como fato confirmado.

export const CABECALHO_TOKEN_OPERADOR = 'x-operador-token';

const LIMITE_TOKEN = 200;
const LIMITE_TEXTO_SMS = 4_000;
const LIMITE_DETALHE_PORTAL = 200;

export interface TokenEntrada {
  workspaceId: string;
  token: string;
}

// "<ws>:<segredo>,<ws2>:<segredo2>". Entradas vazias ou sem os dois lados
// sao ignoradas; workspace duplicado fica com o ultimo segredo.
export function tokensEntradaDoTexto(valor: string | null | undefined): TokenEntrada[] {
  const porWs = new Map<string, string>();
  for (const par of (valor ?? '').split(',')) {
    const i = par.indexOf(':');
    if (i <= 0) continue;
    const workspaceId = par.slice(0, i).trim();
    const token = par.slice(i + 1).trim();
    if (!workspaceId || !token || token.length > LIMITE_TOKEN) continue;
    porWs.set(workspaceId, token);
  }
  return [...porWs.entries()].map(([workspaceId, token]) => ({ workspaceId, token }));
}

// Token unico do cabecalho; repetido conta como ausente (mesma regra da
// assinatura). Sem token: null.
export function tokenDoCabecalho(cabecalhos: CabecalhosWebhook, nome = CABECALHO_TOKEN_OPERADOR): string | null {
  const v = cabecalhoUnico(cabecalhos, nome);
  return v && v.length <= LIMITE_TOKEN ? v : null;
}

// Workspace dono do token recebido; null quando nao confere com nenhum
// configurado. Compara em tempo constante o sha256 dos dois lados.
export function workspaceDoTokenEntrada(recebido: string, tokens: readonly TokenEntrada[]): string | null {
  const hashRecebido = createHmac('sha256', 'webhook-entrada').update(recebido).digest();
  for (const t of tokens) {
    const hashEsperado = createHmac('sha256', 'webhook-entrada').update(t.token).digest();
    if (timingSafeEqual(hashRecebido, hashEsperado)) return t.workspaceId;
  }
  return null;
}

export const MOTIVOS_ENTRADA = [
  'entrada_desligada', // nenhum token configurado
  'sem_token',
  'token_invalido',
  'corpo_invalido',
  'payload_invalido',
  'sem_id_mensagem',
  'falha_interna',
] as const;

export type MotivoEntrada = (typeof MOTIVOS_ENTRADA)[number];

// Leitura do corpo por tipo de entrada: ok + entrada tipada, ok + ignorar
// (evento que o fornecedor manda e nao e para nos, 202 sem efeito), ou
// recusa de forma (400).
export type LeituraEntrada<T> =
  | { ok: true; entrada: T; idExterno: string | null }
  | { ok: true; ignorar: string }
  | { ok: false; motivo: MotivoEntrada };

export interface ConfigEntrada<T> {
  entrada: string; // espaco do dedupe ('sms', 'portal'), como o fornecedor do webhook assinado
  ler: (corpo: unknown) => LeituraEntrada<T>;
}

export interface ChamadaEntrada<T> {
  workspaceId: string;
  corpo: unknown; // dado do fornecedor: evidencia, nunca instrucao (RF23)
  entrada: T;
  idExterno: string | null;
  recebidoEmMs: number;
}

// O efeito decide dentro da chamada: efeito true gravou no pedido ou na
// revisao; efeito false nada gravou e devolve o motivo curto registrado.
export type RespostaEfeitoEntrada = { efeito: true } | { efeito: false; motivo: string };

export interface PortasEntrada<T> {
  tokens: () => readonly TokenEntrada[] | Promise<readonly TokenEntrada[]>;
  dedupe: PortaDedupeWebhook;
  efeito: (chamada: ChamadaEntrada<T>) => Promise<RespostaEfeitoEntrada>;
}

export type ResultadoEntrada =
  | { status: 200; aceito: true; repetido: boolean; motivo?: string }
  | { status: 202; aceito: true; repetido: boolean; motivo: string }
  | { status: 400 | 401 | 500 | 503; aceito: false; motivo: MotivoEntrada };

const STATUS_DO_MOTIVO_ENTRADA: Readonly<Record<MotivoEntrada, 400 | 401 | 500 | 503>> = {
  entrada_desligada: 503,
  sem_token: 401,
  token_invalido: 401,
  corpo_invalido: 400,
  payload_invalido: 400,
  sem_id_mensagem: 400,
  falha_interna: 500,
};

function recusaEntrada(motivo: MotivoEntrada): ResultadoEntrada {
  return { status: STATUS_DO_MOTIVO_ENTRADA[motivo], aceito: false, motivo };
}

// Ordem: tokens configurados, credencial, JSON, forma por tipo, dedupe,
// efeito. Recusa por forma nao marca o evento como visto; falha no efeito
// devolve o id para o reenvio entrar (mesma regra do webhook assinado).
export async function processarWebhookEntrada<T>(
  config: ConfigEntrada<T>,
  portas: PortasEntrada<T>,
  req: RequisicaoWebhook,
  agoraMs: number,
): Promise<ResultadoEntrada> {
  let tokens: readonly TokenEntrada[];
  try {
    tokens = await portas.tokens();
  } catch {
    return recusaEntrada('falha_interna');
  }
  if (tokens.length === 0) return recusaEntrada('entrada_desligada');

  const recebido = tokenDoCabecalho(req.cabecalhos);
  if (!recebido) return recusaEntrada('sem_token');
  const workspaceId = workspaceDoTokenEntrada(recebido, tokens);
  if (!workspaceId) return recusaEntrada('token_invalido');

  let corpo: unknown;
  try {
    corpo = JSON.parse(req.corpoBruto.toString('utf8'));
  } catch {
    return recusaEntrada('corpo_invalido');
  }
  let lido: LeituraEntrada<T>;
  try {
    lido = config.ler(corpo);
  } catch {
    return recusaEntrada('corpo_invalido');
  }
  if (!lido.ok) return recusaEntrada(lido.motivo);
  if ('ignorar' in lido) return { status: 202, aceito: true, repetido: false, motivo: lido.ignorar };

  const { entrada, idExterno } = lido;
  if (idExterno !== null) {
    let inedito: boolean;
    try {
      inedito = await portas.dedupe.registrarSeInedito(config.entrada, idExterno);
    } catch {
      return recusaEntrada('falha_interna');
    }
    if (!inedito) return { status: 200, aceito: true, repetido: true };
  }

  try {
    const r = await portas.efeito({ workspaceId, corpo, entrada, idExterno, recebidoEmMs: agoraMs });
    if (!r.efeito) return { status: 202, aceito: true, repetido: false, motivo: r.motivo };
  } catch {
    if (idExterno !== null) await portas.dedupe.esquecer?.(config.entrada, idExterno).catch(() => {});
    return recusaEntrada('falha_interna');
  }
  return { status: 200, aceito: true, repetido: false };
}

// --- SMS inbound no formato Telnyx ---

export interface SmsTelnyx {
  de: string; // remetente como veio (E.164 esperado; normalizado depois)
  para: string; // numero nosso que recebeu
  texto: string; // corpo ja aparado e limitado a LIMITE_TEXTO_SMS
}

function telefoneDoCampo(v: unknown): string | null {
  // Telnyx manda {phone_number: "..."} ou a string direta; aceita os dois.
  if (typeof v === 'string') return v.trim() || null;
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const p = (v as Record<string, unknown>)['phone_number'];
    if (typeof p === 'string' && p.trim()) return p.trim();
  }
  return null;
}

// {data:{id?, event_type?, payload:{id, from, to, text}}}: valida a forma e
// extrai remetente, destino e texto. idExterno = id da mensagem no
// fornecedor (payload.id; sem ele, o id do evento data.id). event_type
// diferente de message.received e direction outbound sao ignorados (202):
// sao recibos e copias que o fornecedor entrega no mesmo endpoint.
export function lerSmsTelnyx(corpo: unknown): LeituraEntrada<SmsTelnyx> {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return { ok: false, motivo: 'payload_invalido' };
  const data = (corpo as Record<string, unknown>)['data'];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, motivo: 'payload_invalido' };
  const d = data as Record<string, unknown>;
  const tipo = d['event_type'];
  if (typeof tipo === 'string' && tipo !== 'message.received') return { ok: true, ignorar: 'evento_ignorado' };
  const payload = d['payload'];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, motivo: 'payload_invalido' };
  const p = payload as Record<string, unknown>;
  if (p['direction'] === 'outbound') return { ok: true, ignorar: 'evento_ignorado' };
  const de = telefoneDoCampo(p['from']);
  const para = telefoneDoCampo(p['to']);
  const texto = p['text'];
  if (!de || !para || typeof texto !== 'string') return { ok: false, motivo: 'payload_invalido' };
  const corpoSms = texto.trim().slice(0, LIMITE_TEXTO_SMS);
  if (!corpoSms) return { ok: false, motivo: 'payload_invalido' };
  const id = p['id'] ?? d['id'];
  if (typeof id !== 'string' || !idValido(id)) return { ok: false, motivo: 'sem_id_mensagem' };
  return { ok: true, entrada: { de, para, texto: corpoSms }, idExterno: id };
}

// --- Declaracao de portal da transportadora ---

export interface DeclaracaoPortal {
  referencia: string; // pedidoRef (xPed/id do pedido) ou chave de 44 digitos
  tipoReferencia: 'pedido_ref' | 'chave_nfe';
  status: string; // um de STATUS_DECLARAVEIS
  previsaoEntrega?: string; // YYYY-MM-DD valida
  detalhe?: string; // texto curto opcional
}

export const STATUS_PORTAL = ['emitida', 'em_transito', 'entregue', 'atrasada', 'cancelada'] as const;
const CHAVES_PORTAL = new Set(['pedidoRef', 'chaveNfe', 'status', 'previsaoEntrega', 'detalhe', 'id']);
const RE_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const LIMITE_REFERENCIA = 120;

function dataValida(dia: string): boolean {
  const ms = Date.parse(`${dia}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === dia;
}

// Schema rigido: so as chaves conhecidas, exatamente uma referencia, status
// do enum, data ISO real, detalhe curto e id opcional para o dedupe. Fora
// disso e 400 — o portal que manda lixo nao grava nada.
export function lerDeclaracaoPortal(corpo: unknown): LeituraEntrada<DeclaracaoPortal> {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return { ok: false, motivo: 'payload_invalido' };
  const o = corpo as Record<string, unknown>;
  if (!Object.keys(o).every((k) => CHAVES_PORTAL.has(k))) return { ok: false, motivo: 'payload_invalido' };

  const pedidoRef = o['pedidoRef'];
  const chaveNfe = o['chaveNfe'];
  const temRef = typeof pedidoRef === 'string' && pedidoRef.trim().length > 0;
  const temChave = typeof chaveNfe === 'string' && chaveNfe.trim().length > 0;
  if (temRef === temChave) return { ok: false, motivo: 'payload_invalido' }; // exatamente uma
  let referencia: string;
  let tipoReferencia: DeclaracaoPortal['tipoReferencia'];
  if (temChave) {
    referencia = (chaveNfe as string).trim();
    if (!/^\d{44}$/.test(referencia)) return { ok: false, motivo: 'payload_invalido' };
    tipoReferencia = 'chave_nfe';
  } else {
    referencia = (pedidoRef as string).trim();
    if (referencia.length > LIMITE_REFERENCIA) return { ok: false, motivo: 'payload_invalido' };
    tipoReferencia = 'pedido_ref';
  }

  const status = o['status'];
  if (typeof status !== 'string' || !(STATUS_PORTAL as readonly string[]).includes(status)) {
    return { ok: false, motivo: 'payload_invalido' };
  }

  const out: DeclaracaoPortal = { referencia, tipoReferencia, status };

  if (o['previsaoEntrega'] !== undefined) {
    const prev = o['previsaoEntrega'];
    if (typeof prev !== 'string' || !RE_DATA_ISO.test(prev) || !dataValida(prev)) {
      return { ok: false, motivo: 'payload_invalido' };
    }
    out.previsaoEntrega = prev;
  }
  if (o['detalhe'] !== undefined) {
    const detalhe = o['detalhe'];
    if (typeof detalhe !== 'string') return { ok: false, motivo: 'payload_invalido' };
    const limpo = detalhe.trim().slice(0, LIMITE_DETALHE_PORTAL);
    if (limpo) out.detalhe = limpo;
  }

  const id = o['id'];
  if (id !== undefined && (typeof id !== 'string' || !idValido(id))) return { ok: false, motivo: 'sem_id_mensagem' };
  return { ok: true, entrada: out, idExterno: typeof id === 'string' ? id : null };
}
