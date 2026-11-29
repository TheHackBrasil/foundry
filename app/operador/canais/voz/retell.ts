// Degrau de ligacao pela Retell (spec 0017, RF15 a RF18; T760 e T762). A
// Retell faz a voz (Claude no cerebro, voz pt-BR) e o numero sai pelo tronco
// SIP da Telnyx importado nela. Este modulo tem tres pecas:
//
// - criarCanalLigacaoRetell: o adaptador do fluxo. Repete a checagem de
//   destino da politica (RF8), monta as variaveis so do roteiro aprovado
//   (RF11, RF16) e dispara a ligacao com chave de idempotencia derivada da
//   chave do efeito. O id externo e o call_id da Retell.
// - configWebhookRetell: assinatura `x-retell-signature: v=<ms>,d=<hex>`,
//   HMAC-SHA256 com a chave da API sobre corpo bruto + timestamp.
// - aoFimDaLigacaoRetell: no call_ended grava transcricao e audio como
//   evidencia por hash, a ligacao_concluida no ledger, o opt-out quando a
//   transportadora pede, e manda a declaracao extraida para a revisao.
//   O call_analyzed chega depois com o call_analysis (in_voicemail e os
//   campos de ANALISE_POS_LIGACAO): e a segunda via quando o call_ended
//   se perdeu, sem duplicar o evento quando ele ja gravou.
//
// Sem credencial o canal nao e registrado e o degrau e pulado, declarado
// (canal_sem_adaptador). A consulta por chave devolve desconhecido: a API
// de listagem da Retell mudou e nao ha busca por metadado; o fluxo trata
// como incerto e devolve ao analista.

import { createHash } from 'node:crypto';
import type { Evento } from '../../../shared/model.js';
import type { LedgerStore } from '../../../server/store.js';
import { enfileirarDeclaracaoOperador } from '../../../server/pipeline.js';
import type { ClienteClaude } from '../../agente/claude.js';
import { extrairDeclaracao } from '../../agente/extracao.js';
import {
  baixarEvidencia,
  exigirPayloadSemDadoPessoal,
  TIPOS_CONTEUDO_PADRAO,
  salvarEvidencia,
  type FetchEvidencia,
  type PortaEvidencias,
} from '../../evidencia.js';
import type { AdaptadorCanal, PedidoEnvio, RespostaConsulta, RespostaEnvio } from '../../fluxo/caso.js';
import { normalizarTelefoneE164 } from '../../politica.js';
import type { RoteiroPlano } from '../../roteiro.js';
import type { CabecalhosWebhook, ConfigWebhook, WebhookAceito } from '../../webhooks.js';
import { ANALISE_POS_LIGACAO, FERRAMENTAS_LIGACAO, variaveisLigacao } from './roteiro-ligacao.js';
import { RESULTADO_CAIXA_POSTAL, sinaisDaLigacao } from './sinais.js';

export const FORNECEDOR_RETELL = 'retell';
export const URL_API_RETELL = 'https://api.retellai.com';
export const HOSTS_GRAVACAO_RETELL_PADRAO = ['dxc03zgurdly9.cloudfront.net'];
// Estimativa para a politica (teto por caso e por dia), nao custo medido: a
// ligacao de teste de 3 min 25 s custou US$ 0,27 na Retell.
export const CUSTO_ESTIMADO_LIGACAO_BRL = 2;

export interface ConfigRetell {
  apiKey: string;
  agentId: string;
  numeroOrigem: string; // E.164, importado na Retell
  hostsGravacao: readonly string[];
  cabecalhosSip?: Readonly<Record<string, string>>; // ex.: X-Telnyx-Username
}

type Env = Readonly<Record<string, string | undefined>>;

// null quando falta qualquer peca: o canal nao sobe.
export function configRetellDoEnv(env: Env = process.env): ConfigRetell | null {
  const apiKey = env['RETELL_API_KEY']?.trim();
  const agentId = env['RETELL_AGENT_ID']?.trim();
  const numeroOrigem = normalizarTelefoneE164(env['RETELL_FROM_NUMBER']?.trim() ?? '');
  if (!apiKey || !agentId || !numeroOrigem) return null;
  const hosts = (env['RETELL_HOSTS_GRAVACAO'] ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const usuarioSip = env['TELNYX_SIP_USER']?.trim();
  return {
    apiKey,
    agentId,
    numeroOrigem,
    hostsGravacao: hosts.length ? hosts : HOSTS_GRAVACAO_RETELL_PADRAO,
    ...(usuarioSip ? { cabecalhosSip: { 'X-Telnyx-Username': usuarioSip } } : {}),
  };
}

export type FetchRetell = (url: string, init: RequestInit) => Promise<Response>;

export interface OpcoesCanalRetell {
  config: ConfigRetell;
  // Lista fixa ou lida a cada envio (backoffice no banco).
  destinosPermitidos: readonly string[] | (() => readonly string[]);
  // Roteiro aprovado, lido da evidencia pelo hash do plano.
  lerRoteiro(workspace: string, hashRoteiro: string): Promise<RoteiroPlano | null>;
  fetch?: FetchRetell;
  custoEstimadoBrl?: number;
}

// A Retell aceita [A-Za-z0-9_-]{5,255} e guarda por uma hora.
export function chaveIdempotenciaRetell(chave: string): string {
  return `forseti-${createHash('sha256').update(chave).digest('hex').slice(0, 48)}`;
}

const RE_CALL_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function criarCanalLigacaoRetell(o: OpcoesCanalRetell): AdaptadorCanal {
  const fetcher = o.fetch ?? ((url, init) => fetch(url, init));
  const permitidos = (): Set<string> => {
    const lista = typeof o.destinosPermitidos === 'function' ? o.destinosPermitidos() : o.destinosPermitidos;
    return new Set(lista.map((d) => normalizarTelefoneE164(d)).filter((d): d is string => !!d));
  };
  return {
    canal: 'ligacao',
    fornecedor: FORNECEDOR_RETELL,
    custoEstimadoBrl: o.custoEstimadoBrl ?? CUSTO_ESTIMADO_LIGACAO_BRL,

    async enviar(pedido: PedidoEnvio): Promise<RespostaEnvio> {
      if (pedido.canal !== 'ligacao') return { status: 'recusado', motivo: 'canal_incompativel' };
      const destino = normalizarTelefoneE164(pedido.destino);
      if (!destino || !permitidos().has(destino)) return { status: 'recusado', motivo: 'destino_nao_permitido' };
      if (!pedido.hashRoteiro) return { status: 'recusado', motivo: 'sem_roteiro' };
      const roteiro = await o.lerRoteiro(pedido.workspace, pedido.hashRoteiro);
      if (!roteiro || roteiro.canal !== 'ligacao') return { status: 'recusado', motivo: 'roteiro_indisponivel' };

      const r = await fetcher(`${URL_API_RETELL}/v2/create-phone-call`, {
        method: 'POST',
        headers: { authorization: `Bearer ${o.config.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from_number: o.config.numeroOrigem,
          to_number: destino,
          override_agent_id: o.config.agentId,
          idempotency_key: chaveIdempotenciaRetell(pedido.chave),
          metadata: { chave: pedido.chave },
          retell_llm_dynamic_variables: variaveisLigacao(roteiro),
          ...(o.config.cabecalhosSip ? { custom_sip_headers: o.config.cabecalhosSip } : {}),
        }),
      });
      // 5xx: nao se sabe se a ligacao saiu; lancar faz o fluxo consultar.
      if (r.status >= 500) throw new Error(`retell ${r.status}`);
      if (!r.ok) return { status: 'recusado', motivo: `retell_${r.status}` };
      const corpo = (await r.json().catch(() => null)) as { call_id?: unknown } | null;
      const callId = corpo?.call_id;
      if (typeof callId !== 'string' || !RE_CALL_ID.test(callId)) throw new Error('retell: call_id ausente');
      return { status: 'aceito', idExterno: callId };
    },

    async consultar(): Promise<RespostaConsulta> {
      return { status: 'desconhecido' };
    },
  };
}

// --- Endereco do webhook ---
// A Retell guarda o webhook no agente. Em producao o servidor aponta para a
// propria URL publica ao subir (URL_PUBLICA); no PC, o comando `npm run tunel`
// faz o mesmo com o endereco do tunel. Cada ambiente usa o proprio agente
// (RETELL_AGENT_ID), senao um rouba o webhook do outro.
export const CAMINHO_WEBHOOK_RETELL = '/api/operador/webhooks/retell';

export async function sincronizarWebhookRetell(
  config: Pick<ConfigRetell, 'apiKey' | 'agentId'>,
  urlPublica: string,
  fetcher: FetchRetell = (url, init) => fetch(url, init),
): Promise<{ ok: true; url: string } | { ok: false; motivo: string }> {
  let base: URL;
  try {
    base = new URL(urlPublica);
  } catch {
    return { ok: false, motivo: 'url_invalida' };
  }
  if (base.protocol !== 'https:') return { ok: false, motivo: 'url_sem_https' };
  const url = new URL(CAMINHO_WEBHOOK_RETELL, base).href;
  const r = await fetcher(`${URL_API_RETELL}/update-agent/${encodeURIComponent(config.agentId)}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      webhook_url: url,
      // call_ended fecha a ligacao_concluida; call_analyzed traz o
      // call_analysis e cobre o caso de o primeiro evento se perder.
      webhook_events: ['call_ended', 'call_analyzed'],
      // Config do agente versionada no codigo: ferramentas (encerrar,
      // tecla DTMF para URA) e extracao pos-ligacao lida pelos sinais.
      general_tools: FERRAMENTAS_LIGACAO,
      post_call_analysis_data: ANALISE_POS_LIGACAO,
    }),
  }).catch(() => null);
  if (!r) return { ok: false, motivo: 'falha_rede' };
  return r.ok ? { ok: true, url } : { ok: false, motivo: `retell_${r.status}` };
}

// --- Webhook (RF17) ---

const RE_ASSINATURA_RETELL = /^v=(\d{1,13}),d=([0-9a-f]{64})$/i;

export function configWebhookRetell(apiKey: string): ConfigWebhook {
  return {
    fornecedor: FORNECEDOR_RETELL,
    segredo: apiKey,
    timestampEmMs: true,
    extrairAssinatura(cabecalhos: CabecalhosWebhook) {
      const v = cabecalhos['x-retell-signature'];
      const m = typeof v === 'string' ? RE_ASSINATURA_RETELL.exec(v.trim()) : null;
      return m ? { timestamp: m[1]!, assinatura: m[2]! } : {};
    },
    montarMensagem: (timestamp, corpoBruto) => Buffer.concat([corpoBruto, Buffer.from(timestamp, 'utf8')]),
    extrairIds(corpo) {
      const c = corpo as { event?: unknown; call?: { call_id?: unknown } } | null;
      const evento = typeof c?.event === 'string' ? c.event : undefined;
      const callId = typeof c?.call?.call_id === 'string' ? c.call.call_id : undefined;
      return {
        ...(evento && callId ? { idEvento: `${evento}:${callId}` } : {}),
        ...(callId ? { idExterno: callId } : {}),
      };
    },
  };
}

export interface Fala {
  quem: 'agente' | 'transportadora';
  texto: string;
}

const MAX_FALAS = 400;
const MAX_TEXTO_FALA = 2_000;

// transcript_object da Retell: [{ role: 'agent' | 'user', content }]. Dado do
// fornecedor: so role e content passam, o resto (palavras, tempos) fica fora.
export function falasDaLigacao(call: unknown): Fala[] {
  const lista = (call as { transcript_object?: unknown } | null)?.transcript_object;
  if (!Array.isArray(lista)) return [];
  const falas: Fala[] = [];
  for (const f of lista.slice(0, MAX_FALAS)) {
    const r = f as { role?: unknown; content?: unknown } | null;
    if (typeof r?.content !== 'string' || !r.content.trim()) continue;
    if (r.role !== 'agent' && r.role !== 'user') continue;
    falas.push({ quem: r.role === 'agent' ? 'agente' : 'transportadora', texto: r.content.trim().slice(0, MAX_TEXTO_FALA) });
  }
  return falas;
}

// Opt-out (RF17): a transportadora pede para nao ser mais contatada. Regra
// conservadora sobre as falas dela; o analista ve a transcricao de todo modo.
const RE_OPTOUT =
  /\bn[aã]o\s+(?:me\s+|nos\s+)?(?:ligu?[ea]m?|liga|contat[ea]m?|procur[ea]m?)\s+mais\b|\bn[aã]o\s+quero\s+(?:mais\s+)?(?:ser\s+)?(?:contatad[oa]|liga[cç][aã]o|receber)|\b(?:tir[ae]|remov[ae])\s+(?:meu|nosso|o)\s+(?:n[uú]mero|contato)\b|\bpar[ae]m?\s+de\s+(?:me\s+|nos\s+)?ligar\b/i;

export function pediuOptout(falas: readonly Fala[]): boolean {
  return falas.some((f) => f.quem === 'transportadora' && RE_OPTOUT.test(f.texto));
}

const RE_CODIGO = /^[a-z0-9_]{1,64}$/;

// WAV, MP3 (com ou sem ID3), OGG ou FLAC pelos primeiros bytes.
export function pareceAudio(c: Buffer): boolean {
  const cab = c.subarray(0, 4).toString('latin1');
  return cab === 'RIFF' || cab === 'OggS' || cab === 'fLaC' || cab.startsWith('ID3') || (c[0] === 0xff && ((c[1] ?? 0) & 0xe0) === 0xe0);
}

export interface DepsFimLigacao {
  raiz: LedgerStore;
  evidencias: PortaEvidencias;
  cliente: ClienteClaude;
  config: Pick<ConfigRetell, 'hostsGravacao'>;
  fetch?: FetchEvidencia;
  retencaoDias?: number;
  agora?: () => number;
  hoje?: () => string; // YYYY-MM-DD no fuso do operador
  aoEvento?: (evento: Evento, workspace: string) => void;
  acordarPedido?: (workspace: string, pedidoId: string) => Promise<unknown>;
  log?: (msg: string) => void;
}

const hojeSaoPaulo = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

// Efeito do webhook aceito (assinatura, tentativa e dedupe ja conferidos).
// Lancar desfaz o dedupe e a Retell reenvia.
export function aoFimDaLigacaoRetell(deps: DepsFimLigacao): (ev: WebhookAceito) => Promise<void> {
  const agora = deps.agora ?? Date.now;
  const hoje = deps.hoje ?? hojeSaoPaulo;
  return async (ev) => {
    const corpo = ev.corpo as { event?: unknown; call?: Record<string, unknown> } | null;
    if ((corpo?.event !== 'call_ended' && corpo?.event !== 'call_analyzed') || !corpo.call) return; // outros eventos: so o dedupe
    const call = corpo.call;
    const { workspaceId, pedidoId, casoId, chave } = ev.tentativa;
    const store = deps.raiz.paraWorkspace(workspaceId);
    // call_ended e call_analyzed chegam para a mesma ligacao, um dedupe por
    // tipo; a segunda copia nao escreve outra ligacao_concluida.
    const anteriores = await store.eventosDoPedido(pedidoId);
    if (anteriores.some((e) => e.tipo === 'ligacao_concluida' && (e.payload as { chave?: unknown }).chave === chave)) return;
    const agoraMs = agora();
    const falas = falasDaLigacao(call);

    let hashTranscricao: string | undefined;
    if (falas.length > 0) {
      const salva = await salvarEvidencia(deps.evidencias, {
        workspaceId,
        tipo: 'transcricao',
        conteudo: Buffer.from(JSON.stringify({ falas }), 'utf8'),
        agoraMs,
        ...(deps.retencaoDias ? { retencaoDias: deps.retencaoDias } : {}),
      });
      hashTranscricao = salva.hash;
    }
    let hashAudio: string | undefined;
    if (typeof call['recording_url'] === 'string') {
      // O CDN da Retell serve a gravação como octet-stream: o tipo aceito
      // inclui isso, e os primeiros bytes confirmam que é áudio de verdade.
      const r = await baixarEvidencia(call['recording_url'], 'audio', {
        hostsPermitidos: deps.config.hostsGravacao,
        fetch: deps.fetch ?? ((u, i) => fetch(u, i)),
        tiposConteudo: [...TIPOS_CONTEUDO_PADRAO.audio, 'binary/octet-stream', 'application/octet-stream'],
      });
      if (r.ok && pareceAudio(r.conteudo)) {
        const salva = await salvarEvidencia(deps.evidencias, {
          workspaceId,
          tipo: 'audio',
          conteudo: r.conteudo,
          agoraMs,
          ...(deps.retencaoDias ? { retencaoDias: deps.retencaoDias } : {}),
        });
        hashAudio = salva.hash;
      } else {
        deps.log?.(`retell: gravacao nao baixada (${r.ok ? 'nao_e_audio' : r.motivo})`);
      }
    }

    const motivoFim = typeof call['disconnection_reason'] === 'string' ? call['disconnection_reason'].toLowerCase() : '';
    const duracaoMs = typeof call['duration_ms'] === 'number' ? call['duration_ms'] : null;
    // Sinais deterministicos (spec 0021): caixa postal vira o resultado
    // caixa_postal (o motivo cru do fornecedor fica em resultadoFornecedor);
    // URA e retorno combinado viram flags para a politica e a memoria.
    const sinais = sinaisDaLigacao(call, falas);
    const concluida = {
      casoId,
      chave,
      canal: 'ligacao',
      fornecedor: FORNECEDOR_RETELL,
      idExterno: ev.idExterno,
      ...(sinais.caixaPostal ? { resultado: RESULTADO_CAIXA_POSTAL } : RE_CODIGO.test(motivoFim) ? { resultado: motivoFim } : {}),
      ...(RE_CODIGO.test(motivoFim) ? { resultadoFornecedor: motivoFim } : {}),
      ...(duracaoMs !== null && duracaoMs >= 0 ? { duracaoS: Math.round(duracaoMs / 1000) } : {}),
      ...(sinais.codigos.length > 0 ? { sinais: sinais.codigos } : {}),
      ...(sinais.uraDetectada ? { uraDetectada: true } : {}),
      ...(sinais.uraOpcao ? { uraOpcao: sinais.uraOpcao } : {}),
      ...(sinais.promessaDeHorario ? { promessaDeHorario: true } : {}),
      ...(hashAudio ? { hashAudio } : {}),
      ...(hashTranscricao ? { hashTranscricao } : {}),
    };
    exigirPayloadSemDadoPessoal(concluida);
    const eventos: Evento[] = [await store.append(pedidoId, 'ligacao_concluida', concluida)];

    if (pediuOptout(falas)) {
      eventos.push(await store.append(pedidoId, 'contato_optout', { casoId, chave, canal: 'ligacao', fonte: 'ligacao' }));
    }

    if (falas.some((f) => f.quem === 'transportadora')) {
      const texto = falas.map((f) => `${f.quem === 'agente' ? 'Agente' : 'Transportadora'}: ${f.texto}`).join('\n');
      const extraida = await extrairDeclaracao(deps.cliente, {
        fonte: 'ligacao_transportadora',
        pedidoId,
        texto,
        hoje: hoje(),
        idExterno: ev.idExterno,
        ...(hashTranscricao ? { evidenciaHash: hashTranscricao } : {}),
      });
      await enfileirarDeclaracaoOperador(store, extraida);
    }

    for (const e of eventos) deps.aoEvento?.(e, workspaceId);
    await deps.acordarPedido?.(workspaceId, pedidoId);
  };
}
