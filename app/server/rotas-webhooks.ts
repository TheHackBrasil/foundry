// Rotas dos webhooks de entrada por token (spec 0021): SMS inbound no formato
// Telnyx e declaracao de status do portal da transportadora. A credencial e
// o token por workspace do cabecalho x-operador-token (verificacao e parsers
// em app/operador/webhooks.ts); a integracao liga as duas rotas chamando
// registrarWebhooksEntrada com a store raiz, o canal SSE e os tokens lidos
// de OPERADOR_WEBHOOK_TOKEN.
//
// As duas entradas obedecem ao mesmo contrato das outras fontes: nada grava
// fato confirmado. O SMS passa pelo mesmo classificador da resposta escrita
// (resposta_classificada com canal 'sms'); o status declarado por portal
// entra na revisao como declaracao da fonte 'portal_transportadora', no
// formato que aprovarRevisao ja entende.
//
// Gap de modelo documentado para a integracao: 'sms_transportadora' nao
// existe em FonteDocumento/FONTES_DOCUMENTO (shared/model.ts). O item de
// revisao do SMS sai com essa fonte — aprovacao posterior grava o
// status_declarado com ela, entao a integracao deve incluir a fonte no
// modelo (e em FONTES_OPERADOR de pipeline.ts e na lista de
// declaracaoEmRevisao em store.ts) para o sinal ao operador disparar.
// 'portal_transportadora' ja existe no modelo e tem o mesmo gap em
// FONTES_OPERADOR/declaracaoEmRevisao.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { projetarCasos } from '../shared/casos.js';
import type { CamposObservados, CanalContato } from '../shared/model.js';
import { avaliarConfianca, NOMES_SINAIS } from '../operador/agente/confianca.js';
import { classificarResposta, CLASSES_QUE_ESCALAM } from '../operador/agente/classificador.js';
import { citaOutraNota, concordam, lerRespostaTransportadora, notasCitadas } from '../operador/agente/parser-resposta.js';
import { normalizarTelefoneE164 } from '../operador/politica.js';
import {
  CORPO_MAX_WEBHOOK_BYTES,
  lerDeclaracaoPortal,
  lerSmsTelnyx,
  processarWebhookEntrada,
  type ChamadaEntrada,
  type ConfigEntrada,
  type DeclaracaoPortal,
  type PortasEntrada,
  type RespostaEfeitoEntrada,
  type SmsTelnyx,
  type TokenEntrada,
} from '../operador/webhooks.js';
import { notaDaChave, prazoPrometido, type ExtracaoDeclarada } from './pipeline.js';
import { portaDedupeWebhookDoStore } from './portas-operador.js';
import { emitirExcecao } from './resumo.js';
import type { CanalSSE } from './sse.js';
import type { LedgerStore } from './store.js';

export const CAMINHO_WEBHOOK_SMS = '/api/operador/webhooks/sms';
export const CAMINHO_WEBHOOK_PORTAL = '/api/operador/webhooks/portal';

// Origens da fila de revisao (rotulo do ItemRevisao.origem, texto livre).
export const ORIGEM_REVISAO_SMS = 'sms';
export const ORIGEM_REVISAO_PORTAL = 'portal';

// Espacos do dedupe em webhook_eventos (mesma tabela do webhook assinado).
export const DEDUPE_SMS = 'sms';
export const DEDUPE_PORTAL = 'portal';

// FONTE_SMS entra no item de revisao como string: ver o gap de modelo acima.
const FONTE_SMS = 'sms_transportadora';
const FONTE_PORTAL = 'portal_transportadora';
const TETO_DECLARACAO_WEBHOOK = 0.6; // canal sem assinatura por mensagem
const CANAIS_FONE: readonly CanalContato[] = ['sms', 'whatsapp', 'ligacao'];

export interface DepsWebhooksEntrada {
  store: LedgerStore; // raiz: cada chamada abre paraWorkspace(workspace do token)
  canal: CanalSSE;
  // Tokens por workspace: lista ou provedor (env lida a cada pedido).
  tokens: readonly TokenEntrada[] | (() => readonly TokenEntrada[] | Promise<readonly TokenEntrada[]>);
  // Extracao por LLM opcional (extrairDeclaracaoEmail ja serve de adaptador):
  // sem ela, a leitura deterministica segue sozinha e a confianca fica em 0.
  extrator?: (texto: string) => Promise<ExtracaoDeclarada | null>;
  hoje?: () => string; // YYYY-MM-DD no fuso do operador (teste injeta)
  agora?: () => number;
  limiteEscrita?: Record<string, unknown>; // config de rate limit das escritas
}

function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

// Caso aberto do pedido que casa com o SMS: primeiro as notas citadas no
// texto (chave de 44 digitos ou numero da nota, como o espontaneo da 0020),
// depois os pedidos do workspace com caso nao resolvido. Exatamente um
// candidato segue; zero e mais de um recusam sem efeito — nunca se chuta.
async function pedidoDoSms(s: LedgerStore, texto: string): Promise<{ pedidoId: string; casoId: string } | null | 'ambiguo'> {
  const citadas = notasCitadas(texto);
  const comCitacao = citadas.chaves.size > 0 || citadas.numeros.size > 0;
  const citou = (pedidoId: string): boolean => {
    if (citadas.chaves.has(pedidoId)) return true;
    const nota = notaDaChave(pedidoId);
    return nota !== null && citadas.numeros.has(nota.numero);
  };
  const candidatos: Array<{ pedidoId: string; casoId: string }> = [];
  for (const p of await s.listarPedidos()) {
    // O webhook e do workspace do token: a seed visivel nao entra no match.
    if (p.workspaceId !== s.workspace) continue;
    if (comCitacao && !citou(p.pedidoId)) continue;
    const aberto = projetarCasos(await s.eventosDoPedido(p.pedidoId))
      .filter((c) => c.status !== 'resolvido')
      .at(-1);
    if (aberto) candidatos.push({ pedidoId: p.pedidoId, casoId: aberto.id });
  }
  if (candidatos.length === 0) return null;
  return candidatos.length === 1 ? candidatos[0]! : 'ambiguo';
}

// O que o efeito por telefone precisa das deps (o token da entrada nao
// entra: quem chama ja sabe a workspace).
export type DepsEfeitoFone = Pick<DepsWebhooksEntrada, 'store' | 'canal' | 'extrator' | 'hoje' | 'agora'>;

// Origem da resposta por telefone (SMS ou WhatsApp): canal gravado no
// resposta_classificada, fonte do item de revisao e rotulo da origem.
export interface ViaRespostaFone {
  canal: 'sms' | 'whatsapp';
  fonte: string; // sms_transportadora | whatsapp_transportadora
  origem: string; // ORIGEM_REVISAO_*
}

// Resposta da transportadora por telefone com caso aberto: mesma
// classificacao da resposta escrita (pipeline.ts processarRespostaEml),
// com o canal da via e sem sinal de dkim — entao conf.forte nunca sai e a
// declaracao sempre cai na revisao. SMS e WhatsApp dividem este caminho;
// o que muda e a via (canal gravado, fonte da revisao, origem).
export async function efeitoRespostaFone(
  deps: DepsEfeitoFone,
  chamada: ChamadaEntrada<SmsTelnyx>,
  via: ViaRespostaFone,
): Promise<RespostaEfeitoEntrada> {
  const { workspaceId } = chamada;
  const s = deps.store.paraWorkspace(workspaceId);

  const remetente = normalizarTelefoneE164(chamada.entrada.de);
  if (!remetente) return { efeito: false, motivo: 'remetente_invalido' };

  // O remetente precisa estar na agenda do proprio workspace (canal de
  // telefone). O contato mais recente da parte da o id para o evento; os
  // demais so provam que o numero e conhecido.
  const recente = await s.contatoDaParte('transportadora', CANAIS_FONE);
  const contato = recente && normalizarTelefoneE164(recente.destino) === remetente ? recente : null;
  const conhecido =
    contato !== null ||
    (await s.listarContatos()).some(
      (c) =>
        c.workspaceId === workspaceId &&
        c.parte === 'transportadora' &&
        CANAIS_FONE.includes(c.canal) &&
        normalizarTelefoneE164(c.destino) === remetente,
    );
  if (!conhecido) return { efeito: false, motivo: 'remetente_desconhecido' };

  const alvo = await pedidoDoSms(s, chamada.entrada.texto);
  if (alvo === null) return { efeito: false, motivo: 'sem_caso_aberto' };
  if (alvo === 'ambiguo') return { efeito: false, motivo: 'caso_ambiguo' };
  const { pedidoId, casoId } = alvo;

  const texto = chamada.entrada.texto;
  const hoje = deps.hoje?.() ?? hojeSaoPaulo();
  const leitura = lerRespostaTransportadora(texto, hoje);
  const extraido = deps.extrator ? await deps.extrator(texto) : null;
  const classe = classificarResposta({ texto, leitura, ...(extraido ? { extraido: extraido.campos } : {}) });
  const cobranca = await s.cobrancaAbertaDoPedido(pedidoId);
  const conf = avaliarConfianca({
    dkim: false,
    conversa: cobranca !== null,
    remetente:
      cobranca !== null &&
      ((contato !== null && cobranca.contatoId === contato.id) || normalizarTelefoneE164(cobranca.destinatario ?? '') === remetente),
    schema: extraido !== null && Object.keys(extraido.campos).length > 0,
    concordancia: concordam(leitura.campos, extraido?.campos ?? {}),
  });
  const prometidoAte = classe.classe === 'promessa_com_prazo' ? prazoPrometido(leitura.horaPrometida, chamada.recebidoEmMs) : undefined;

  // A resposta chegou: a cobranca fecha mesmo quando o que veio vai para a
  // revisao (mesma regra do e-mail).
  if (cobranca) await s.atualizarCobranca(cobranca.id, { respondida: true });
  const lida = await s.append(pedidoId, 'resposta_classificada', {
    casoId,
    ...(cobranca ? { cobrancaId: cobranca.id } : {}),
    ...(contato ? { contatoId: contato.id } : {}),
    canal: via.canal,
    classe: classe.classe,
    motivo: classe.motivo,
    sinais: NOMES_SINAIS.filter((x) => conf.sinais[x]),
    forte: conf.forte,
    ...(prometidoAte ? { prometidoAte } : {}),
    ...(cobranca ? {} : { espontaneo: true }),
  });
  deps.canal.evento(lida, workspaceId);

  // Declaracao da fonte no formato que aprovarRevisao grava: nunca direto
  // no pedido (canal sem assinatura por mensagem).
  const campos: CamposObservados = { ...leitura.campos, ...(extraido?.campos ?? {}) };
  const item: Record<string, unknown> = {
    pedidoId,
    docTipo: 'status_declarado',
    fonte: via.fonte,
    campos,
    dados: {
      ...(extraido?.dados ?? {}),
      canal: via.canal,
      remetente,
      ...(chamada.idExterno ? { idExterno: chamada.idExterno } : {}),
    },
    confianca: Math.min(extraido?.confianca ?? 0, TETO_DECLARACAO_WEBHOOK),
  };

  if (CLASSES_QUE_ESCALAM.has(classe.classe)) {
    emitirExcecao({ workspaceId, pedidoId, motivo: classe.classe, casoId });
    await s.enfileirarRevisao(via.origem, `escalado_${classe.classe}`, {
      ...item,
      dados: { ...(item['dados'] as Record<string, unknown>), classe: classe.classe },
    });
    return { efeito: true };
  }
  if (classe.classe === 'status' && citaOutraNota(texto, pedidoId)) {
    await s.enfileirarRevisao(via.origem, 'cita_outra_nota', item);
    return { efeito: true };
  }
  if (classe.classe === 'status') {
    await s.enfileirarRevisao(via.origem, 'canal_sem_assinatura', item);
  }
  // promessa_com_prazo, sem_conteudo e pergunta ficam no resposta_classificada;
  // o operador decide o proximo passo como faz com o e-mail.
  return { efeito: true };
}

const VIA_SMS: ViaRespostaFone = { canal: 'sms', fonte: FONTE_SMS, origem: ORIGEM_REVISAO_SMS };

async function efeitoSms(deps: DepsWebhooksEntrada, chamada: ChamadaEntrada<SmsTelnyx>): Promise<RespostaEfeitoEntrada> {
  return efeitoRespostaFone(deps, chamada, VIA_SMS);
}

// Declaracao do portal: localiza o pedido pelas referencias conhecidas (id
// do pedido, chave de NF-e, xPed) e entra na revisao como declaracao da
// fonte 'portal_transportadora'. Pedido desconhecido ou conflito tambem vao
// para a fila, como o pipeline faz com documento sem dono.
async function efeitoPortal(deps: DepsWebhooksEntrada, chamada: ChamadaEntrada<DeclaracaoPortal>): Promise<RespostaEfeitoEntrada> {
  const s = deps.store.paraWorkspace(chamada.workspaceId);
  const { referencia, tipoReferencia, status, previsaoEntrega, detalhe } = chamada.entrada;
  const referencias =
    tipoReferencia === 'chave_nfe' ? [`doc:${referencia}`, `chave:${referencia}`] : [`doc:${referencia}`, `xped:${referencia}`];
  const pedidoIds = [...new Set((await s.pedidosPorReferencias(referencias)).map((m) => m.pedidoId))];

  const campos: CamposObservados = { status, ...(previsaoEntrega ? { previsaoEntrega } : {}) };
  const dados: Record<string, unknown> = {
    canal: 'portal',
    tipoReferencia,
    referencia,
    ...(detalhe ? { detalhe } : {}),
    ...(chamada.idExterno ? { idExterno: chamada.idExterno } : {}),
  };
  const item = (pedidoId: string, extra?: Record<string, unknown>): Record<string, unknown> => ({
    pedidoId,
    docTipo: 'status_declarado',
    fonte: FONTE_PORTAL,
    campos,
    dados: { ...dados, ...(extra ?? {}) },
    confianca: TETO_DECLARACAO_WEBHOOK,
  });

  if (pedidoIds.length === 0) {
    await s.enfileirarRevisao(ORIGEM_REVISAO_PORTAL, 'pedido_desconhecido', item(referencia));
    return { efeito: false, motivo: 'pedido_desconhecido' };
  }
  if (pedidoIds.length > 1) {
    await s.enfileirarRevisao(ORIGEM_REVISAO_PORTAL, 'identidade_conflitante', item(referencia, { pedidos: pedidoIds }));
    return { efeito: false, motivo: 'identidade_conflitante' };
  }
  await s.enfileirarRevisao(ORIGEM_REVISAO_PORTAL, 'canal_sem_assinatura', item(pedidoIds[0]!));
  return { efeito: true };
}

// Registra as duas rotas POST num escopo com parser de corpo bruto (o JSON e
// lido dentro do processador, depois da credencial — corpo de quem nao tem
// token nem e parseado). Sem token configurado a entrada responde 503.
export async function registrarWebhooksEntrada(app: FastifyInstance, deps: DepsWebhooksEntrada): Promise<void> {
  const tokens = typeof deps.tokens === 'function' ? deps.tokens : () => Promise.resolve(deps.tokens as readonly TokenEntrada[]);
  const dedupe = portaDedupeWebhookDoStore(deps.store);
  const agora = deps.agora ?? Date.now;
  const limite = { bodyLimit: CORPO_MAX_WEBHOOK_BYTES, config: deps.limiteEscrita ?? {} };

  const configSms: ConfigEntrada<SmsTelnyx> = { entrada: DEDUPE_SMS, ler: lerSmsTelnyx };
  const configPortal: ConfigEntrada<DeclaracaoPortal> = { entrada: DEDUPE_PORTAL, ler: lerDeclaracaoPortal };
  const portasSms: PortasEntrada<SmsTelnyx> = { tokens, dedupe, efeito: (c) => efeitoSms(deps, c) };
  const portasPortal: PortasEntrada<DeclaracaoPortal> = { tokens, dedupe, efeito: (c) => efeitoPortal(deps, c) };

  const responder =
    <T>(nome: string, config: ConfigEntrada<T>, portas: PortasEntrada<T>) =>
    async (req: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
      const corpoBruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const r = await processarWebhookEntrada(config, portas, { cabecalhos: req.headers, corpoBruto }, agora());
      reply.header('cache-control', 'no-store');
      if (!r.aceito) {
        if (r.status === 500) req.log.error({ entrada: nome }, 'webhook de entrada: falha interna');
        else req.log.info({ entrada: nome, motivo: r.motivo }, 'webhook de entrada recusado');
        return reply.code(r.status).send({ ok: false, motivo: r.motivo });
      }
      if (r.status === 202) {
        req.log.info({ entrada: nome, motivo: r.motivo }, 'webhook de entrada sem efeito');
        return reply.code(202).send({ ok: true, motivo: r.motivo });
      }
      return reply.code(200).send(r.repetido ? { ok: true, repetido: true } : { ok: true });
    };

  await app.register(async (escopo) => {
    escopo.removeAllContentTypeParsers();
    escopo.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: CORPO_MAX_WEBHOOK_BYTES }, (_req, corpo, done) =>
      done(null, corpo),
    );
    escopo.post(CAMINHO_WEBHOOK_SMS, limite, responder('sms', configSms, portasSms));
    escopo.post(CAMINHO_WEBHOOK_PORTAL, limite, responder('portal', configPortal, portasPortal));
  });
}
