// Cobranca de status a transportadora (spec 0010): pendencia por tempo
// sugere cobranca; o envio sai pelo canal de e-mail do contato da agenda,
// sempre com template do servidor: a sessao nunca injeta destinatario nem
// corpo livre (RF4/RF5). Janela anti-spam e opt-in COBRANCA_AUTO.
// Spec 0017 (T712): o Message-ID e derivado da cobranca e da tentativa e
// gravado antes do envio; envio e expiracao viram eventos no ledger.

import { randomUUID } from 'node:crypto';
import { CANAIS_CONTATO, type Cobranca, type Evento } from '../shared/model.js';
import { ehWorkspaceDemonstracao } from '../shared/namespaces.js';
import type { ContatoTransportadora, SolicitacaoViagem } from '../shared/transportadoras.js';
import { smtpConfigDoEnv, criarRemetente, type Remetente, type SmtpConfig } from './smtp.js';
import type { EscopoCobranca, LedgerStore } from './store.js';
import { ValorStore, type EscopoSolicitacaoViagem } from './valor-store.js';

export interface ConfigCobranca {
  intervaloHoras: number; // COBRANCA_INTERVALO_HORAS: minimo entre envios do mesmo pedido
  expiraHoras: number; // COBRANCA_EXPIRA_HORAS: espera por resposta
  auto: boolean; // COBRANCA_AUTO=1: o verificador envia sem aprovacao humana
}

export function configCobrancaDoEnv(): ConfigCobranca {
  const intervalo = Number(process.env['COBRANCA_INTERVALO_HORAS']);
  const expira = Number(process.env['COBRANCA_EXPIRA_HORAS']);
  return {
    intervaloHoras: Number.isFinite(intervalo) && intervalo > 0 ? intervalo : 24,
    expiraHoras: Number.isFinite(expira) && expira > 0 ? expira : 72,
    auto: process.env['COBRANCA_AUTO'] === '1',
  };
}

interface EmailTransportadoraVinculada {
  vinculada: boolean;
  contato: ContatoTransportadora | null;
}

// A vinculacao do CT-e escolhe a transportadora da cobranca. Quando ela
// existe, a agenda legada por parte nao pode substituir nem completar o
// contato dela, senao duas transportadoras no mesmo workspace se misturam.
async function emailTransportadoraVinculada(
  store: LedgerStore,
  pedidoId: string,
): Promise<EmailTransportadoraVinculada> {
  const vinculo = (await store.eventosDoPedido(pedidoId)).reverse().find((e) => e.tipo === 'transportadora_vinculada');
  const transportadoraId = (vinculo?.payload as { transportadoraId?: unknown } | undefined)?.transportadoraId;
  if (typeof transportadoraId !== 'string') return { vinculada: false, contato: null };
  const contatos = await new ValorStore(store.banco, store.workspace).contatosTransportadora(transportadoraId);
  return {
    vinculada: true,
    contato: contatos.find((c) => c.canal === 'email' && !c.naoContatarIa) ?? null,
  };
}

// A cobranca nasce mesmo sem contato de e-mail: fica pendente com o motivo
// visivel e o operador corrige a agenda antes de enviar (RF1). casoId e o
// caso de pendencia que pediu a cobranca (spec 0017, T705).
export async function criarCobrancaParaPendencia(
  store: LedgerStore,
  pedidoId: string,
  expiraHoras: number,
  casoId: string | null = null,
): Promise<{ cobranca: Cobranca; criada: boolean }> {
  // Transportadora vinculada pelo CT-e tem agenda propria; o contato dela
  // prevalece sobre a agenda legada de uma unica transportadora por parte.
  const vinculada = await emailTransportadoraVinculada(store, pedidoId);
  const email = vinculada.vinculada ? null : await store.contatoDaParte('transportadora', 'email');
  // Sem e-mail, o contato de outro canal so explica o motivo.
  const contato = vinculada.vinculada ? null : email ?? (await store.contatoDaParte('transportadora', CANAIS_CONTATO));
  const destinatario = vinculada.contato?.destino ?? email?.destino ?? null;
  const r = await store.criarCobrancaPendente(
    pedidoId,
    contato?.id ?? null,
    destinatario,
    new Date(Date.now() + expiraHoras * 3_600_000),
    casoId,
  );
  if (r.criada && !destinatario) {
    const motivo = vinculada.vinculada
      ? 'transportadora vinculada sem canal de e-mail'
      : contato
        ? `contato da transportadora usa ${contato.canal}, nao e-mail`
        : 'contato da transportadora sem canal de e-mail';
    await store.atualizarCobranca(r.cobranca.id, {
      status: 'pendente_envio',
      motivo,
    });
    r.cobranca = (await store.cobrancaPorId(r.cobranca.id)) ?? r.cobranca;
  }
  return r;
}

// Assunto e corpo fixos do servidor (RF4): a chave de 44 digitos na linha de
// assunto e a via de matching da resposta quando o In-Reply-To se perde.
export function assuntoECorpo(pedidoId: string): { assunto: string; corpo: string } {
  return {
    assunto: `Status de entrega - NF-e ${pedidoId}`,
    corpo: [
      'Ola,',
      '',
      `Sobre a entrega referente a NF-e ${pedidoId}:`,
      'qual a previsao de entrega atual e o status da carga?',
      '',
      'Responda este e-mail apenas com a data prevista e o status',
      '(ex.: "entrega prevista para 28/11, em transito").',
      '',
      'Este pedido de status foi gerado pela camada de reconciliacao do embarcador.',
    ].join('\n'),
  };
}

// Message-ID da tentativa (spec 0017, T712): a mesma cobranca e a mesma
// tentativa dao sempre o mesmo id, entao repetir um envio que caiu no meio
// manda a mesma mensagem e o servidor de destino descarta a copia. O segredo
// da cobranca impede que alguem monte o id de outra cobranca pela sequencia
// e responda por ela, ja que a resposta casa em qualquer workspace (RF27).
export function messageIdDaCobranca(cobrancaId: number, tentativa: number, segredo: string, dominio: string): string {
  return `<cobranca.${cobrancaId}.${tentativa}.${segredo}@${dominio}>`;
}

const RE_MESSAGE_ID_COBRANCA = /^<cobranca\.(\d{1,18})\.(\d{1,9})\.([0-9a-f]{16})@[^<>@\s]+>$/i;

export function lerMessageIdDaCobranca(
  messageId: string,
): { cobrancaId: number; tentativa: number; segredo: string } | null {
  const m = RE_MESSAGE_ID_COBRANCA.exec(messageId.trim());
  if (!m) return null;
  return { cobrancaId: Number(m[1]), tentativa: Number(m[2]), segredo: m[3]!.toLowerCase() };
}

// Cobranca citada por um Message-ID do In-Reply-To/References: o ultimo
// envio esta na coluna message_id; tentativa anterior casa pelo id e pelo
// segredo lidos do proprio Message-ID.
export async function cobrancaDaReferencia(
  store: LedgerStore,
  referencia: string,
  escopo: EscopoCobranca,
): Promise<Cobranca | null> {
  const ref = referencia.trim();
  if (!ref) return null;
  const exata = await store.cobrancaPorMessageId(ref, escopo);
  if (exata) return exata;
  const lido = lerMessageIdDaCobranca(ref);
  return lido ? store.cobrancaPorSegredo(lido.cobrancaId, lido.segredo, escopo) : null;
}

export interface ResultadoEnvio {
  ok: boolean;
  status: Cobranca['status'];
  motivo?: string;
  // Codigo estavel para a rota distinguir bloqueio de regra operacional de
  // indisponibilidade de infraestrutura sem casar texto livre.
  codigo?: 'cobranca_em_viagem';
  // cobranca_enviada gravado no pedido; quem chama repassa ao SSE.
  evento?: Evento;
}

function hostLoopbackEstrito(host: string): boolean {
  return host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

// Guarda de transporte compartilhada pela cobranca individual e pela
// solicitacao de viagem. Workspace demo nunca le o env: so aceita remetente
// e SMTP explicitamente injetados num host loopback estrito.
function resolverTransporte(
  workspace: string,
  remetente: Remetente | null | undefined,
  smtp: SmtpConfig | null | undefined,
): { ok: true; cfg: SmtpConfig; enviar: Remetente } | { ok: false; motivo: string } {
  const cfg = smtp === undefined ? smtpConfigDoEnv() : smtp;
  if (ehWorkspaceDemonstracao(workspace)) {
    const injetadoLoopback =
      smtp !== undefined &&
      remetente !== undefined &&
      smtp !== null &&
      remetente !== null &&
      hostLoopbackEstrito(smtp.host);
    if (!injetadoLoopback) {
      return { ok: false, motivo: 'namespace de demonstracao exige SMTP loopback explicitamente injetado' };
    }
  }
  const enviar = remetente === undefined ? (cfg ? criarRemetente(cfg) : null) : remetente;
  if (!enviar || !cfg) return { ok: false, motivo: 'SMTP nao configurado' };
  return { ok: true, cfg, enviar };
}

// Envia a cobranca pendente. Sem SMTP configurado, marca pendente_envio sem
// erro; falha de envio vira erro_envio com o motivo, nunca retry cego.
// smtp: config injetada (o degrau de e-mail do operador e os testes); ausente,
// vale o env. Workspace demo nunca le o env: so aceita remetente e SMTP
// explicitamente injetados num host loopback estrito.
export async function enviarCobranca(
  store: LedgerStore,
  cobranca: Cobranca,
  remetente?: Remetente | null,
  smtp?: SmtpConfig | null,
): Promise<ResultadoEnvio> {
  // Cobranca ligada a uma solicitacao de viagem aberta pertence a mensagem
  // logica agrupada. O corte fica nesta funcao (e nao so na rota legada)
  // porque o degrau de e-mail do operador tambem passa por aqui; nenhum dos
  // dois pode reencostar a carga pelo contato da agenda antiga.
  const valor = new ValorStore(store.banco, store.workspace);
  if (await valor.solicitacaoAbertaDaCobranca(cobranca.id)) {
    return {
      ok: false,
      status: cobranca.status,
      codigo: 'cobranca_em_viagem',
      motivo: 'cobrança ligada a uma solicitação de viagem aberta: use a solicitação agrupada da viagem',
    };
  }
  const transporte = resolverTransporte(store.workspace, remetente, smtp);
  if (!transporte.ok) {
    if (transporte.motivo === 'SMTP nao configurado') {
      await store.atualizarCobranca(cobranca.id, {
        status: 'pendente_envio',
        motivo: 'SMTP nao configurado (SMTP_HOST/SMTP_FROM)',
      });
      return { ok: false, status: 'pendente_envio', motivo: 'SMTP nao configurado' };
    }
    return { ok: false, status: cobranca.status, motivo: transporte.motivo };
  }
  const { cfg, enviar } = transporte;
  // Re-resolve na hora do envio: o operador pode ter corrigido a agenda
  // depois que a pendencia criou a cobranca sem e-mail valido. Com CT-e
  // vinculado, apenas a agenda daquela transportadora participa da escolha.
  const vinculada = await emailTransportadoraVinculada(store, cobranca.pedidoId);
  const email = vinculada.vinculada ? null : await store.contatoDaParte('transportadora', 'email');
  const contato = vinculada.vinculada ? null : email ?? (await store.contatoDaParte('transportadora', CANAIS_CONTATO));
  const destinatario = vinculada.vinculada
    ? vinculada.contato?.destino
    : email ? email.destino : cobranca.destinatario;
  if (vinculada.vinculada) {
    if (cobranca.contatoId !== null || destinatario !== cobranca.destinatario) {
      await store.atualizarCobranca(cobranca.id, {
        contatoId: null,
        destinatario: destinatario ?? null,
      });
    }
  } else if (contato && (contato.id !== cobranca.contatoId || destinatario !== cobranca.destinatario)) {
    await store.atualizarCobranca(cobranca.id, {
      contatoId: contato.id,
      destinatario: destinatario ?? null,
    });
  }
  if (!destinatario) {
    await store.atualizarCobranca(cobranca.id, {
      status: 'pendente_envio',
      motivo: 'contato da transportadora sem canal de e-mail',
    });
    return { ok: false, status: 'pendente_envio', motivo: 'sem destinatario de e-mail na agenda' };
  }
  // Tentativa = envios confirmados no ledger + 1: envio que falhou repete o
  // mesmo Message-ID; reenvio depois de um envio confirmado ganha outro.
  const tentativa = (await store.enviosDaCobranca(cobranca)) + 1;
  const segredo = await store.segredoDaCobranca(cobranca.id);
  if (!segredo) return { ok: false, status: cobranca.status, motivo: 'cobranca nao encontrada' };
  const messageId = messageIdDaCobranca(cobranca.id, tentativa, segredo, cfg.dominio);
  // Gravado antes do envio: resposta a um envio que saiu e nao foi
  // confirmado (queda entre o SMTP e o UPDATE) ainda casa.
  await store.atualizarCobranca(cobranca.id, { messageId });
  const { assunto, corpo } = assuntoECorpo(cobranca.pedidoId);
  try {
    await enviar.enviar({ para: destinatario, assunto, corpo, messageId, de: cfg.from });
  } catch (e) {
    const motivo = (e as Error).message.slice(0, 200);
    await store.atualizarCobranca(cobranca.id, { status: 'erro_envio', motivo });
    return { ok: false, status: 'erro_envio', motivo };
  }
  // Confirmacao e fato do ledger sao atomicos. Uma queda depois do SMTP nao
  // pode deixar status terminal sem cobranca_enviada: o envio fica incerto e
  // o retry conserva o mesmo Message-ID gravado antes da tentativa.
  const evento = await store.transaction(async (txStore) => {
    await txStore.atualizarCobranca(cobranca.id, { status: 'enviada', messageId });
    // Payload so com ids (spec 0017, RF25): nada de endereco de e-mail.
    return txStore.append(cobranca.pedidoId, 'cobranca_enviada', {
      cobrancaId: cobranca.id,
      ...(cobranca.casoId ? { casoId: cobranca.casoId } : {}),
      tentativa,
    });
  });
  return { ok: true, status: 'enviada', evento };
}

// Janela anti-spam (RF5): o ultimo envio deste pedido precisa respeitar
// COBRANCA_INTERVALO_HORAS antes de reenviar.
export function dentroDaJanela(cobranca: Cobranca, intervaloHoras: number, agora = new Date()): boolean {
  if (!cobranca.enviadaEm) return false;
  return agora.getTime() - new Date(cobranca.enviadaEm).getTime() < intervaloHoras * 3_600_000;
}

// --- Solicitacao de posicao por viagem (spec 0020, RF33-RF35) ---
//
// Uma mensagem logica cobre varias cargas da mesma viagem: o e-mail sai uma
// vez para o contato da transportadora dona da viagem, e cada carga mantem
// cobranca e ledger proprios. A agenda legada por parte nunca participa da
// escolha do destinatario aqui, nem como fallback: duas transportadoras no
// mesmo workspace nao podem herdar o contato errado.

const RE_CHAVE_NFE_44 = /^\d{44}$/;

// Referencia forte da carga no texto da mensagem logica: a chave NF-e de 44
// digitos gravada na associacao ou, na falta dela, o proprio pedidoId quando
// ele e a chave. Qualquer outra coisa (identificador interno, chave
// malformada) nao e referencia forte: sai do formato chave:<44> em vez de
// fingir uma ancora que o matching forte jamais reconheceria na resposta.
export function chaveForteDaCarga(carga: { pedidoId: string; chaveNfe: string | null }): string | null {
  if (carga.chaveNfe !== null && RE_CHAVE_NFE_44.test(carga.chaveNfe)) return carga.chaveNfe;
  return RE_CHAVE_NFE_44.test(carga.pedidoId) ? carga.pedidoId : null;
}

// Assunto e corpo fixos do servidor (RF4): a referencia canonica
// viagem:<codigo> ancora a thread textual e cada carga aparece com a sua
// chave de 44 digitos no formato que o matching forte le de volta
// (chave:<44>). Quem responde citando uma chave identifica exatamente uma
// carga; quem responde so sobre a viagem cai na revisao.
export function assuntoECorpoViagem(
  viagem: { codigo: string; tipo: 'viagem' | 'romaneio' },
  cargas: readonly { pedidoId: string; chaveNfe: string | null }[],
): { assunto: string; corpo: string } {
  const rotulo = viagem.tipo === 'romaneio' ? 'romaneio' : 'viagem';
  const linhas = cargas.map((c) => {
    const chave = chaveForteDaCarga(c);
    return chave ? `- chave:${chave}` : `- carga ${c.pedidoId} (sem chave NF-e de 44 digitos)`;
  });
  return {
    assunto: `Posicao de entrega - ${rotulo} ${viagem.codigo} (${cargas.length} cargas)`,
    corpo: [
      'Ola,',
      '',
      `Sobre a ${rotulo} ${viagem.codigo} (referencia viagem:${viagem.codigo}), qual a previsao de entrega e o status de cada carga?`,
      '',
      ...linhas,
      '',
      'Responda este e-mail indicando a chave da nota e o status de cada carga',
      '(ex.: "chave:3526... entrega prevista para 28/11, em transito").',
      '',
      'Este pedido de posicao foi gerado pela camada de reconciliacao do embarcador.',
    ].join('\n'),
  };
}

// Message-ID da tentativa agrupada: mesma derivacao deterministico da
// cobranca individual. Repetir um envio que caiu no meio manda a mesma
// mensagem e o servidor de destino descarta a copia; o segredo impede que
// alguem monte o id de outra solicitacao pela sequencia.
export function messageIdDaSolicitacaoViagem(solicitacaoId: number, tentativa: number, segredo: string, dominio: string): string {
  return `<viagem.${solicitacaoId}.${tentativa}.${segredo}@${dominio}>`;
}

const RE_MESSAGE_ID_VIAGEM = /^<viagem\.(\d{1,18})\.(\d{1,9})\.([0-9a-f]{16})@[^<>@\s]+>$/i;

export function lerMessageIdDaSolicitacaoViagem(
  messageId: string,
): { solicitacaoId: number; tentativa: number; segredo: string } | null {
  const m = RE_MESSAGE_ID_VIAGEM.exec(messageId.trim());
  if (!m) return null;
  return { solicitacaoId: Number(m[1]), tentativa: Number(m[2]), segredo: m[3]!.toLowerCase() };
}

// Thread da viagem citada por um Message-ID do In-Reply-To/References: o
// ultimo envio esta na coluna message_id; tentativa anterior casa pelo id e
// pelo segredo lidos do proprio Message-ID (mesmo desenho da cobranca).
export async function solicitacaoDaReferencia(
  valor: ValorStore,
  referencia: string,
  escopo: EscopoSolicitacaoViagem,
): Promise<SolicitacaoViagem | null> {
  const ref = referencia.trim();
  if (!ref) return null;
  const exata = await valor.solicitacaoPorMessageId(ref, escopo);
  if (exata) return exata;
  const lido = lerMessageIdDaSolicitacaoViagem(ref);
  return lido ? valor.solicitacaoPorSegredo(lido.solicitacaoId, lido.segredo, escopo) : null;
}

export type PreparacaoViagem =
  | { status: 'erro'; motivo: 'viagem_nao_encontrada' | 'viagem_sem_cargas' | 'envio_em_andamento' | 'carga_sem_chave_nfe' }
  | {
      status: 'preparada';
      solicitacao: SolicitacaoViagem;
      criada: boolean;
      cobrancas: Cobranca[];
      cargas: Array<{ pedidoId: string; chaveNfe: string | null }>;
      trava?: string;
    };

// Prepara a solicitacao agrupada sem enviar nada: cria (ou reusa a aberta),
// garante uma cobranca aberta por carga — idempotente pelo indice parcial
// por pedido, entao retry nunca duplica cobranca — e liga cada uma a
// solicitacao. Solicitacao reaberta cujas cobrancas ligadas ja fecharam
// todas e encerrada e uma nova nasce: a viagem nunca fica presa numa thread
// morta. Nao ha reaproveitamento entre workspaces porque tudo aqui ja vem
// escopado pelo store do chamador.
export async function prepararSolicitacaoViagem(
  store: LedgerStore,
  viagemId: string,
  expiraHoras: number,
  opcoes: { travar?: boolean } = {},
): Promise<PreparacaoViagem> {
  const valor = new ValorStore(store.banco, store.workspace);
  const viagem = await valor.viagem(viagemId);
  if (!viagem) return { status: 'erro', motivo: 'viagem_nao_encontrada' };
  const cargasBrutas = await valor.cargasDaViagem(viagemId);
  if (cargasBrutas.length === 0) return { status: 'erro', motivo: 'viagem_sem_cargas' };
  const cargas = cargasBrutas.map((c) => ({ pedidoId: c.pedidoId, chaveNfe: chaveForteDaCarga(c) }));

  let { solicitacao, criada } = await valor.criarSolicitacaoViagem(viagemId);

  // A trava sai antes de qualquer mutacao de thread. Como uma thread com
  // envio tentado nunca e substituida por mudanca de recorte, a linha da
  // propria solicitacao basta para serializar a decisao: a troca so acontece
  // depois de confirmada (sem SMTP em voo) ou quando a thread ficou vazia.
  let trava: string | undefined;
  if (opcoes.travar) {
    trava = randomUUID();
    const travada = await valor.adquirirTravaEnvioSolicitacao(solicitacao.id, trava);
    if (!travada) return { status: 'erro', motivo: 'envio_em_andamento' };
    solicitacao = travada;
  }

  let preparada = false;
  try {
    let ligadas = criada ? [] : await valor.cargasDaSolicitacao(solicitacao.id);

    const virarThreadNova = async (): Promise<boolean> => {
      // O encerramento aceita o token desta operacao, mas recusa a trava de
      // outra execucao com lease valido. Fechar a thread limpa o token velho;
      // a nova thread recebe o mesmo token para a confirmacao ter um dono so.
      if (!(await valor.encerrarSolicitacaoViagem(solicitacao.id, trava))) return false;
      const nova = await valor.criarSolicitacaoViagem(viagemId);
      if (trava) {
        const travadaNova = await valor.adquirirTravaEnvioSolicitacao(nova.solicitacao.id, trava);
        if (!travadaNova) return false;
        solicitacao = travadaNova;
      } else {
        solicitacao = nova.solicitacao;
      }
      criada = nova.criada;
      ligadas = criada ? [] : await valor.cargasDaSolicitacao(solicitacao.id);
      return true;
    };

    if (!criada && ligadas.length > 0) {
      let algumaAberta = false;
      for (const l of ligadas) {
        const cob = await store.cobrancaPorId(l.cobrancaId);
        if (cob && ['pendente', 'pendente_envio', 'enviada'].includes(cob.status)) {
          algumaAberta = true;
          break;
        }
      }
      if (!algumaAberta && !(await virarThreadNova())) return { status: 'erro', motivo: 'envio_em_andamento' };
    }

    // Uma thread confirmada (enviada) tem recorte imutavel: carga que entra
    // depois nao pode ser ligada a ela, senao responderia uma pergunta que
    // nunca recebeu; o recorte novo nasce em thread separada. Thread ainda
    // nao confirmada nunca e trocada por mudanca de recorte: nao se sabe se o
    // e-mail saiu, entao o retry repete exatamente a mesma mensagem (mesmo
    // Message-ID deterministico, deduplicado no destino) e a carga nova
    // espera a proxima solicitacao — nunca uma segunda mensagem externa
    // sobre cargas sobrepostas.
    if (!criada && solicitacao.status === 'enviada') {
      const antes = ligadas.map((l) => l.pedidoId).sort().join('\n');
      const agora = cargas.map((c) => c.pedidoId).sort().join('\n');
      if (antes !== agora && !(await virarThreadNova())) return { status: 'erro', motivo: 'envio_em_andamento' };
    }

    // Thread com envio ja tentado (messageId gravado) e ainda nao confirmada
    // esta congelada: o recorte efetivo e o das cargas ligadas a ela. Carga
    // que chegou depois nao ganha cobranca nem vinculo nesta thread — a
    // confirmacao a marcaria como cobrada por uma pergunta que o e-mail nao
    // fez — e aguarda a nova solicitacao aberta depois da confirmacao.
    // Thread sem messageId ainda nao tentou envio e incorpora livremente.
    const congelada = !criada && solicitacao.status !== 'enviada' && !!solicitacao.messageId;
    const efetivas = congelada ? cargas.filter((c) => ligadas.some((l) => l.pedidoId === c.pedidoId)) : cargas;

    // A recusa vale para o recorte efetivo inteiro: a mensagem logica e uma
    // so, entao nenhuma carga dela pode ficar sem referencia forte — jamais
    // fingindo uma pseudo-chave que o matching forte nao reconheceria.
    if (efetivas.some((c) => !c.chaveNfe)) return { status: 'erro', motivo: 'carga_sem_chave_nfe' };

    const contatoViagem = (await valor.contatosTransportadora(viagem.transportadoraId)).find((c) => c.canal === 'email' && !c.naoContatarIa) ?? null;
    const cobrancas: Cobranca[] = [];
    for (const carga of efetivas) {
      const r = await criarCobrancaParaPendencia(store, carga.pedidoId, expiraHoras);
      await valor.vincularCargaSolicitacao(solicitacao.id, carga.pedidoId, r.cobranca.id);
      let cobranca = r.cobranca;
      // Antes do primeiro envio agrupado, a cobranca visivel nao pode apontar
      // para a agenda legada nem para outra transportadora. Cobranca ja enviada
      // preserva o destinatario historico ate a mensagem da viagem substitui-lo.
      if ((cobranca.status === 'pendente' || cobranca.status === 'pendente_envio') &&
        (cobranca.contatoId !== null || cobranca.destinatario !== (contatoViagem?.destino ?? undefined))) {
        await store.atualizarCobranca(cobranca.id, { contatoId: null, destinatario: contatoViagem?.destino ?? null });
        cobranca = (await store.cobrancaPorId(cobranca.id)) ?? cobranca;
      }
      cobrancas.push(cobranca);
    }
    preparada = true;
    return { status: 'preparada', solicitacao, criada, cobrancas, cargas: efetivas, ...(trava ? { trava } : {}) };
  } finally {
    // Erro de preparacao nao tem efeito externo incerto: a trava sai na hora
    // para a correcao operacional destravar a thread sem esperar o lease.
    if (!preparada && trava) await valor.liberarTravaEnvioSolicitacao(solicitacao.id, trava).catch(() => false);
  }
}

export interface ResultadoEnvioViagem {
  ok: boolean;
  motivo?: string;
  // true quando o envio nao saiu por janela anti-spam: retry nao duplica a
  // mensagem logica nem infla metrica.
  naJanela: boolean;
  solicitacao: SolicitacaoViagem;
  eventos: Evento[];
}

function isoOuNull(v: string | undefined): number | null {
  if (!v) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

// Envia a mensagem logica da solicitacao. Uma so chamada SMTP por viagem,
// para o e-mail da transportadora dona da viagem; cada carga ligada recebe
// cobranca_enviada no proprio pedido com solicitacaoViagemId, que e o que
// deduplica o trabalho automatico nas metricas. Janela anti-spam olha o
// ultimo envio da thread e tambem o de cada cobranca ligada: uma carga
// cobrada individualmente ha pouco nao e reencostada pela viagem.
export async function enviarSolicitacaoViagem(
  store: LedgerStore,
  solicitacao: SolicitacaoViagem,
  cobrancas: readonly Cobranca[],
  opcoes: {
    intervaloHoras?: number;
    agora?: Date;
    remetente?: Remetente | null;
    smtp?: SmtpConfig | null;
    trava?: string;
    cargasPreparadas?: readonly { pedidoId: string; chaveNfe: string | null }[];
  } = {},
): Promise<ResultadoEnvioViagem> {
  const valor = new ValorStore(store.banco, store.workspace);
  const trava = opcoes.trava ?? randomUUID();
  const indisponivel = async (): Promise<ResultadoEnvioViagem> => {
    const atual = (await valor.solicitacaoViagem(solicitacao.id)) ?? solicitacao;
    return {
      ok: false,
      motivo: 'solicitação indisponível para envio agora: outro envio está em andamento ou a thread foi encerrada',
      naJanela: false,
      solicitacao: atual,
      eventos: [],
    };
  };
  // O SMTP fica fora de transacao longa. A trava persistida serializa a vez;
  // depois que o e-mail sai, confirmacao da thread, cobrancas e eventos entram
  // numa unica tx. Se essa tx falhar, a trava fica retida ate o lease expirar
  // e o retry reusa o mesmo Message-ID deterministico da tentativa.
  let smtpSaiu = false;
  try {
    const travada = await valor.adquirirTravaEnvioSolicitacao(solicitacao.id, trava);
    if (!travada) return indisponivel();

    const cobrancasAtuais: Cobranca[] = [];
    for (const c of cobrancas) {
      cobrancasAtuais.push((await store.cobrancaPorId(c.id)) ?? c);
    }
    const falha = async (motivo: string, marcaCobrancas: boolean): Promise<ResultadoEnvioViagem> => {
      await valor.atualizarSolicitacaoViagem(solicitacao.id, { status: 'pendente_envio', motivo });
      if (marcaCobrancas) {
        for (const c of cobrancasAtuais) {
          if (c.status === 'pendente' || c.status === 'pendente_envio') {
            await store.atualizarCobranca(c.id, { status: 'pendente_envio', motivo });
          }
        }
      }
      const atual = (await valor.solicitacaoViagem(solicitacao.id)) ?? travada;
      return { ok: false, motivo, naJanela: false, solicitacao: atual, eventos: [] };
    };

    const agora = opcoes.agora ?? new Date();
    const intervalo = opcoes.intervaloHoras ?? configCobrancaDoEnv().intervaloHoras;
    const ultimos = [isoOuNull(travada.enviadaEm), ...cobrancasAtuais.map((c) => isoOuNull(c.enviadaEm))].filter((v): v is number => v !== null);
    const maisRecente = ultimos.length > 0 ? Math.max(...ultimos) : null;
    if (maisRecente !== null && agora.getTime() - maisRecente < intervalo * 3_600_000) {
      return { ok: false, motivo: 'janela anti-spam: aguarde antes de reenviar', naJanela: true, solicitacao: travada, eventos: [] };
    }

    // O corpo usa exatamente o recorte autoritativo cobrado nesta tentativa.
    // Reler cargasDaViagem aqui misturaria uma carga associada depois da
    // preparacao: ela apareceria no e-mail sem cobranca, vinculo ou evento.
    const conhecidas = opcoes.cargasPreparadas ?? (await valor.cargasDaViagem(travada.viagemId));
    const preparadas = new Map(conhecidas.map((c) => [c.pedidoId, c.chaveNfe]));
    const cargasRecorte = cobrancasAtuais.map((c) => ({
      pedidoId: c.pedidoId,
      chaveNfe: chaveForteDaCarga({ pedidoId: c.pedidoId, chaveNfe: preparadas.get(c.pedidoId) ?? null }),
    }));
    // Mesma recusa da preparacao, repetida na fronteira do efeito externo:
    // a mensagem logica e uma so e nenhuma carga dela pode sair sem referencia
    // forte. A validacao fica antes da gravacao do messageId para a thread
    // nao congelar num estado que o operador ainda pode corrigir livremente.
    const semChave = cargasRecorte.filter((c) => !c.chaveNfe);
    if (semChave.length > 0) {
      return falha(`carga sem chave NF-e valida de 44 digitos: ${semChave.map((c) => c.pedidoId).join(', ')}`, true);
    }

    const viagem = await valor.viagem(travada.viagemId);
    if (!viagem) return { ok: false, motivo: 'viagem nao encontrada', naJanela: false, solicitacao: travada, eventos: [] };
    // Destinatario so da agenda da transportadora dona da viagem: sem fallback
    // para a agenda legada, senao duas transportadoras no mesmo workspace se
    // misturam. Sem e-mail nela, a solicitacao fica pendente_envio visivel.
    const contatos = await valor.contatosTransportadora(viagem.transportadoraId);
    const contato = contatos.find((c) => c.canal === 'email' && !c.naoContatarIa) ?? null;
    if (!contato) return falha('transportadora da viagem sem canal de e-mail', true);

    const transporte = resolverTransporte(store.workspace, opcoes.remetente, opcoes.smtp);
    if (!transporte.ok) return falha(transporte.motivo === 'SMTP nao configurado' ? 'SMTP nao configurado (SMTP_HOST/SMTP_FROM)' : transporte.motivo, transporte.motivo === 'SMTP nao configurado');

    const segredo = await valor.segredoDaSolicitacaoViagem(solicitacao.id);
    if (!segredo) return { ok: false, motivo: 'solicitacao nao encontrada', naJanela: false, solicitacao: travada, eventos: [] };
    const tentativa = travada.tentativas + 1;
    const messageId = messageIdDaSolicitacaoViagem(solicitacao.id, tentativa, segredo, transporte.cfg.dominio);
    // Gravado antes do envio (T712): resposta a um envio que saiu e nao foi
    // confirmado ainda casa na thread.
    await valor.atualizarSolicitacaoViagem(solicitacao.id, { messageId });
    const { assunto, corpo } = assuntoECorpoViagem(viagem, cargasRecorte);
    try {
      await transporte.enviar.enviar({ para: contato.destino, assunto, corpo, messageId, de: transporte.cfg.from });
      smtpSaiu = true;
    } catch (e) {
      const motivo = (e as Error).message.slice(0, 200);
      // pendente_envio e nao erro_envio: a falha e da mensagem logica inteira
      // e o operador decide o reenvio, nunca retry cego. A thread nao morre.
      await valor.atualizarSolicitacaoViagem(solicitacao.id, { status: 'pendente_envio', motivo });
      const atual = (await valor.solicitacaoViagem(solicitacao.id)) ?? travada;
      return { ok: false, motivo, naJanela: false, solicitacao: atual, eventos: [] };
    }

    // Confirmacao, cobrancas e fatos do ledger sao atomicos. Um erro aqui nao
    // grava meia mensagem logica: tudo volta junto e a trava retida impede
    // corrida ate o lease expirar; o retry reusa o mesmo Message-ID deterministico.
    const eventos = await store.transaction(async (txStore) => {
      const valorTx = new ValorStore(txStore.banco, txStore.workspace);
      if (!(await valorTx.confirmarEnvioSolicitacao(solicitacao.id, trava))) {
        throw new Error('trava de envio da solicitação foi perdida antes da confirmação');
      }
      const eventosTx: Evento[] = [];
      for (const c of cobrancasAtuais) {
        // Cada carga tem a propria cobranca tocada pela mesma mensagem logica:
        // o destinatario gravado e o da transportadora da viagem (contatoId
        // nulo: nao e id da agenda legada). Cobranca terminal nao renasce.
        const naTx = (await txStore.cobrancaPorId(c.id)) ?? c;
        if (naTx.status === 'pendente' || naTx.status === 'pendente_envio') {
          await txStore.atualizarCobranca(c.id, { status: 'enviada', contatoId: null, destinatario: contato.destino });
        } else if (naTx.status === 'enviada') {
          await txStore.atualizarCobranca(c.id, { contatoId: null, destinatario: contato.destino });
        }
        eventosTx.push(
          await txStore.append(c.pedidoId, 'cobranca_enviada', {
            cobrancaId: c.id,
            ...(c.casoId ? { casoId: c.casoId } : {}),
            tentativa,
            solicitacaoViagemId: solicitacao.id,
            viagemId: solicitacao.viagemId,
          }),
        );
      }
      return eventosTx;
    });
    const atual = (await valor.solicitacaoViagem(solicitacao.id)) ?? travada;
    return { ok: true, naJanela: false, solicitacao: atual, eventos };
  } finally {
    if (!smtpSaiu) {
      // Antes do SMTP nao ha efeito externo incerto: liberar imediatamente
      // deixa a operacao re tentar sem esperar o lease. A liberacao e
      // condicional ao token, entao nunca solta a trava de outra execucao.
      await valor.liberarTravaEnvioSolicitacao(solicitacao.id, trava).catch(() => false);
    }
  }
}

export interface ResultadoSolicitacaoViagem {
  ok: boolean;
  motivo?: string;
  criada: boolean;
  naJanela: boolean;
  solicitacao: SolicitacaoViagem;
  cobrancas: Cobranca[];
  eventos: Evento[];
}

export type SaidaSolicitacaoViagem =
  | { status: 'erro'; motivo: 'viagem_nao_encontrada' | 'viagem_sem_cargas' | 'envio_em_andamento' | 'carga_sem_chave_nfe' }
  | ({ status: 'executada' } & ResultadoSolicitacaoViagem);

// Fatia funcional da RF33: solicitar posicao de uma viagem inteira. Prepara
// (idempotente) e envia (uma mensagem logica) numa unica chamada do
// operador; o retry cai nas mesmas protecoes das partes.
export async function solicitarPosicaoViagem(
  store: LedgerStore,
  viagemId: string,
  opcoes: {
    expiraHoras?: number;
    intervaloHoras?: number;
    agora?: Date;
    remetente?: Remetente | null;
    smtp?: SmtpConfig | null;
    trava?: string;
    cargasPreparadas?: readonly { pedidoId: string; chaveNfe: string | null }[];
  } = {},
): Promise<SaidaSolicitacaoViagem> {
  const prep = await prepararSolicitacaoViagem(store, viagemId, opcoes.expiraHoras ?? configCobrancaDoEnv().expiraHoras, { travar: true });
  if (prep.status === 'erro') return prep;
  const envio = await enviarSolicitacaoViagem(store, prep.solicitacao, prep.cobrancas, { ...opcoes, trava: prep.trava, cargasPreparadas: prep.cargas });
  return {
    status: 'executada',
    ok: envio.ok,
    ...(envio.motivo ? { motivo: envio.motivo } : {}),
    criada: prep.criada,
    naJanela: envio.naJanela,
    solicitacao: envio.solicitacao,
    cobrancas: prep.cobrancas,
    eventos: envio.eventos,
  };
}
