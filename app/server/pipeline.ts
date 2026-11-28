// Pipeline de ingestao (spec 0004): doc -> DocData -> evento no ledger
// -> divergencias -> tarefas -> SSE. Entrada unica: rota, IMAP e seed.
// Fios da camada AI (spec 0007): sinais de texto livre (T140), notificacao
// da tarefa propagada (T141), mapeamento de layout desconhecido (T124) e
// bootstrap da agenda por fone fiscal (T142). Todos degradam: sem LLM,
// sem provedora ou sem env, o fluxo fica igual ao da spec 0004.

import { createHash, randomUUID } from 'node:crypto';
import Papa from 'papaparse';
import { fechamentosDoMotor, projetarCasos } from '../shared/casos.js';
import { casoDaExcecao, identidadeDaDivergencia } from '../shared/excecoes.js';
import { divergenciasDaNovaFonte, mudancasDaFonte } from '../shared/divergence.js';
import { classificarResposta, destinoDaResposta, prazoRetornoValido, type ClasseResposta, type LeituraResposta } from '../shared/resposta.js';
import { casarRespostaTransportadora, type SolicitacaoViagem } from '../shared/transportadoras.js';
import { propagarTodas } from '../shared/rules.js';
import {
  CANAIS_CONTATO,
  STATUS_COBRANCA_TERMINAL,
  TIPOS_DOCUMENTO,
  type CamposObservados,
  type Cobranca,
  type DocData,
  type Evento,
  type PropostaMapeamento,
  type Sinal,
} from '../shared/model.js';
import type { CorrecaoExtracaoValidada, MetadadosCorrecaoRevisao, ReferenciaTrechoCorrecao } from '../shared/correcaoExtracao.js';

// A fila guarda no máximo uma prévia, não offsets no arquivo original. A
// referência auditável aponta esse escopo de forma explícita e carrega hash
// do trecho disponível; nunca finge endereço linha/coluna que o domínio não tem.
export function referenciaTrechoRevisao(payload: Record<string, unknown>): ReferenciaTrechoCorrecao {
  const textoPreview = typeof payload['textoPreview'] === 'string' ? payload['textoPreview'] : null;
  const amostraCsv = typeof payload['amostraCsv'] === 'string' ? payload['amostraCsv'] : null;
  const [tipo, texto] = textoPreview ? (['textoPreview', textoPreview] as const) : amostraCsv ? (['amostraCsv', amostraCsv] as const) : [null, null] as const;
  if (!tipo || texto === null || texto.length === 0) return { tipo: 'sem_trecho_enderecavel' };
  return {
    tipo,
    escopo: 'preview_completo',
    inicio: 0,
    fim: texto.length,
    totalCaracteres: texto.length,
    hash: createHash('sha256').update(texto, 'utf8').digest('hex'),
  };
}
import { avisarOperador } from './sinais-operador.js';
import { camposPorFonte, docDataParaPayload } from '../shared/projection.js';
import { cobrancaDaReferencia, solicitacaoDaReferencia } from './cobranca.js';
import type { Limites } from './config.js';
import { bootstrapContatos } from './contatos.js';
import { operadorAtivoNoWorkspace } from './pendencia.js';
import { aplicarMapeamento, aplicarTemplate, proporMapeamento, registrarTemplate } from './mapeamento.js';
import { notificarEmTarefaDoEnv, notificarTarefa } from './nvoip.js';
import { ErroRequisicao, mensagens } from './protecao.js';
import { extrairSinais } from './sinal.js';
import type { LedgerStore } from './store.js';
import type { ResultadoExtracao } from '../operador/agente/extracao.js';
import type { CanalSSE } from './sse.js';
import { detectarTipo } from './ingest/detect.js';
import { ErroParser, parseNFe } from './ingest/nfe.js';
import { parseCTe } from './ingest/cte.js';
import { parseEventoNFe, textoDoEvento } from './ingest/eventos.js';
import { parseCsv } from './ingest/csv.js';
import { parsePdf } from './ingest/pdf.js';
import { parseXlsx } from './ingest/xlsx.js';
import { extrairEml, type EmlLido } from './ingest/eml.js';
import { verificarDkim, type ResolverDns } from './ingest/dkim.js';
import { chatJson } from './llm.js';
import { nomeAnexoSeguro } from './ingest/imap.js';
import { decidirIdentidadeTransportadora } from '../shared/transportadoras.js';
import { ValorStore } from './valor-store.js';

// Resultado interno do pipeline (eventos gravados, nao o numero). O contrato
// publico ResultadoIngest, com eventos contados, fica em shared/model.ts.
export interface ResumoIngest {
  pedidoId: string | null;
  docs: number;
  eventos: Evento[];
  revisaoId: number | null;
  erro?: never;
}

// Doc sem pedido correspondente vai para a fila de revisao (RF7).
async function paraRevisao(store: LedgerStore, doc: DocData, motivo: string): Promise<number> {
  return store.enfileirarRevisao(doc.fonte, motivo, {
    pedidoId: doc.pedidoId,
    docTipo: doc.docTipo,
    fonte: doc.fonte,
    campos: doc.campos,
    dados: doc.dados,
  });
}

// Payload gravado no evento do documento; confianca entra so quando a extracao
// declarou (A7). O mesmo payload alimenta a checagem de reingestao.
// claims (spec 0011): cada campo vigiado declarado vira afirmacao com origem.
function payloadDoDoc(doc: DocData): Record<string, unknown> {
  // afirmadoEm = quando a fonte declarou (data do documento), com fallback
  // para o instante do ingest. Documento sem data declarada gera claim
  // volatil — a idempotencia ignora 'claims' na comparacao por isso.
  const declaradoEm =
    (typeof doc.dados['dataEmissao'] === 'string' && doc.dados['dataEmissao']) ||
    (typeof doc.dados['dhEmi'] === 'string' && doc.dados['dhEmi']) ||
    new Date().toISOString();
  const claims = Object.entries(doc.campos)
    .filter(([, v]) => v !== undefined)
    .map(([campo, valor]) => ({ campo, valor, fonte: doc.fonte, afirmadoEm: declaradoEm }));
  return {
    ...docDataParaPayload(doc),
    ...(claims.length > 0 ? { claims } : {}),
    ...(doc.confianca !== undefined ? { confianca: doc.confianca } : {}),
  };
}

// Referencias de identidade extraidas do documento (spec 0011): a chave
// declarada e os identificadores de negocio que o parser trouxe — tudo que
// permitiria reconhecer "e o mesmo pedido" por outra via.
function referenciasDoDoc(doc: DocData): string[] {
  const refs = new Set<string>([`doc:${doc.pedidoId}`]);
  const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
  const d = doc.dados;
  if (str(d['chave'])) refs.add(`chave:${d['chave']}`);
  if (str(d['xPed'])) refs.add(`xped:${d['xPed']}`);
  if (str(d['chaveCte'])) refs.add(`cte:${d['chaveCte']}`);
  if (Array.isArray(d['chavesNfe'])) {
    for (const c of d['chavesNfe']) if (str(c)) refs.add(`chave:${c}`);
  }
  const emit = d['emitente'] as { cnpj?: string } | undefined;
  if (emit?.cnpj && str(d['serie']) && str(d['numero'])) {
    refs.add(`nfid:${emit.cnpj}:${d['serie']}:${d['numero']}`);
  }
  return [...refs];
}

// CT-e identifica transportadora pelo emitente do proprio CT-e, nunca pelo
// emitente da NF-e. CNPJ valido e candidato forte; ausente, invalido ou
// ambiguo vai para revisao sem bloquear o documento fiscal.
async function registrarTransportadoraDoCte(store: LedgerStore, doc: DocData): Promise<Evento[]> {
  if (doc.docTipo !== 'cte') return [];
  const bruto = doc.dados['transportadora'] as { cnpj?: unknown; nome?: unknown } | undefined;
  const valor = new ValorStore(store.banco, store.workspace);
  const existentes = await valor.transportadorasPorCnpj(bruto?.cnpj);
  const decisao = decidirIdentidadeTransportadora({ cnpj: bruto?.cnpj, existentesPorCnpj: existentes });
  if (decisao.destino === 'revisao') {
    await store.enfileirarRevisao(doc.fonte, `transportadora_${decisao.motivo}`, {
      pedidoId: doc.pedidoId,
      docTipo: doc.docTipo,
      fonte: doc.fonte,
      transportadora: { cnpj: typeof bruto?.cnpj === 'string' ? bruto.cnpj : null, nome: typeof bruto?.nome === 'string' ? bruto.nome : null },
    });
    return [];
  }
  let transportadoraId: string;
  if (decisao.destino === 'criar_pendente') {
    try {
      transportadoraId = (
        await valor.criarTransportadora({
          nome: typeof bruto?.nome === 'string' && bruto.nome.trim() ? bruto.nome.trim() : 'Transportadora sem nome no CT-e',
          cnpj: typeof bruto?.cnpj === 'string' ? bruto.cnpj : null,
        })
      ).id;
    } catch {
      const deNovo = await valor.transportadorasPorCnpj(bruto?.cnpj);
      if (deNovo.length !== 1) throw new Error('falha ao criar transportadora do CT-e');
      transportadoraId = deNovo[0]!.id;
    }
  } else {
    transportadoraId = decisao.transportadoraId;
  }
  const ev = await store.append(doc.pedidoId, 'transportadora_vinculada', {
    transportadoraId,
    cnpj: typeof bruto?.cnpj === 'string' ? bruto.cnpj.replace(/\D/g, '') : null,
    motivo: decisao.motivo,
    chaveCte: typeof doc.dados['chaveCte'] === 'string' ? doc.dados['chaveCte'] : null,
  });
  return [ev];
}

// Doc + divergencias + tarefas dentro da tx do chamador, que trava o pedido
// antes (appendVarios refaz o lock, no-op dentro da tx). O calculo compara a
// fonte nova com a ultima declaracao de cada outra fonte.
async function registrarDoc(tx: LedgerStore, doc: DocData): Promise<Evento[]> {
  const inseridos: Evento[] = [];
  inseridos.push(await tx.append(doc.pedidoId, doc.docTipo, payloadDoDoc(doc)));

  const historico = await tx.eventosDoPedido(doc.pedidoId);
  const porFonte = camposPorFonte(historico.slice(0, -1)); // exclui a doc nova
  const existentes = [...porFonte.entries()].map(([fonte, campos]) => ({ fonte, campos }));
  const nova = { fonte: doc.fonte, campos: doc.campos };
  const divs = [
    ...divergenciasDaNovaFonte(nova, existentes),
    // spec 0011: a mesma fonte mudou de versao tambem e excecao.
    ...mudancasDaFonte(existentes.find((f) => f.fonte === doc.fonte), nova),
  ];

  // Spec 0019, RF12: a excecao e canonica — a mesma identidade nao abre
  // caso duplicado. Divergencia cuja identidade ja tem caso vira
  // caso_recorrencia nele (reabre se estava resolvido); a propagacao de
  // tarefa e o token de resposta so nascem com divergencia nova.
  const casosDoPedido = projetarCasos(historico);
  const novasDivs: typeof divs = [];
  for (const d of divs) {
    const caso = casoDaExcecao(casosDoPedido, identidadeDaDivergencia(d));
    if (caso) {
      inseridos.push(await tx.append(doc.pedidoId, 'caso_recorrencia', { casoId: caso.id, ...d }));
      continue;
    }
    // token por divergencia = link de resposta do parceiro do caso aberto.
    inseridos.push(await tx.append(doc.pedidoId, 'divergencia', { ...d, token: randomUUID() }));
    novasDivs.push(d);
  }
  // Spec 0017, RF20: com o operador ativo no workspace, NVOIP_NOTIFY_ON_TASK
  // nao envia nada em paralelo; o operador e o unico que contata.
  // O contato webhook tambem cala: nenhum canal avisa em paralelo.
  const operador = operadorAtivoNoWorkspace(tx.workspace);
  const avisar = notificarEmTarefaDoEnv() && !operador;
  for (const t of propagarTodas(novasDivs)) {
    inseridos.push(await tx.append(doc.pedidoId, 'tarefa', { ...t }));
    // T141: a Nvoip so avisa com NVOIP_NOTIFY_ON_TASK ligado. Contato
    // webhook (spec 0012) dispara sempre: a URL foi cadastrada pela
    // propria sessao para receber a tarefa e nao depende da provedora. E o
    // mesmo contato que notificarTarefa escolhe (o salvo por ultimo).
    const contato = await tx.contatoDaParte(t.parte, CANAIS_CONTATO);
    if (!operador && (avisar || contato?.canal === 'webhook')) {
      const n = await notificarTarefa(tx, doc.pedidoId, t);
      if (n) inseridos.push(n);
    }
  }
  inseridos.push(...(await fecharPeloMotor(tx, doc.pedidoId)));
  return inseridos;
}

// Spec 0017, RF5: depois de cada documento gravado, o app fecha pela regra
// deterministica os casos de pendencia que ele resolveu. Roda na tx do
// chamador, com o pedido travado; caso ja resolvido nao volta, entao gravar
// o mesmo documento de novo nao duplica o fechamento.
export async function fecharPeloMotor(tx: LedgerStore, pedidoId: string): Promise<Evento[]> {
  const fechamentos = fechamentosDoMotor(await tx.eventosDoPedido(pedidoId));
  if (fechamentos.length === 0) return [];
  return tx.appendVarios(
    pedidoId,
    fechamentos.map((f) => ({
      tipo: 'caso_resolvido' as const,
      payload: { casoId: f.casoId, resolvidoPor: 'motor', regra: f.regra, seqDocumento: f.seqDocumento },
    })),
  );
}

// Doc + divergencias + tarefas numa unica tx. Antes grava a identidade:
// referencias do documento podem religa-lo a um pedido ja conhecido
// (xPed igual, chave referenciada) — conflito entre dois pedidos vai
// para revisao, nunca merge silencioso (spec 0011).
async function processarDoc(
  store: LedgerStore,
  canal: CanalSSE,
  docOriginal: DocData,
): Promise<{ eventos: Evento[]; revisaoId: number | null }> {
  const referencias = referenciasDoDoc(docOriginal);
  const matches = await store.pedidosPorReferencias(referencias);
  const outros = [...new Set(matches.map((m) => m.pedidoId).filter((p) => p !== docOriginal.pedidoId))];
  if (outros.length > 1) {
    const revisaoId = await paraRevisao(store, docOriginal, 'identidade_conflitante');
    return { eventos: [], revisaoId };
  }
  // Revinculo so para doc de chave propria (o pedidoId e identidade do
  // proprio documento): NF-e complementar ou planilha com xPed igual cai no
  // pedido conhecido. CT-e/CC-e declaram pedidoId = chave do doc coberto:
  // referencia desconhecida continua 'pedido_desconhecido', sem desvio por
  // ref secundaria (o CT-e que aponta para NF-e errada e conflito, nao merge).
  const chavePropria = docOriginal.docTipo === 'nfe' || docOriginal.docTipo === 'planilha' || docOriginal.docTipo === 'pdf';
  const revinculado = outros.length === 1 && chavePropria;
  const doc: DocData = revinculado ? { ...docOriginal, pedidoId: outros[0]! } : docOriginal;

  const criadorDePedido = doc.docTipo === 'nfe' || doc.docTipo === 'planilha';
  if (!criadorDePedido && !revinculado && !(await store.pedidoExiste(doc.pedidoId))) {
    const revisaoId = await paraRevisao(store, doc, 'pedido_desconhecido');
    return { eventos: [], revisaoId };
  }

  const eventos = await store.transaction(async (tx) => {
    // Lock antes de ler: dois uploads identicos em paralelo decidem em serie,
    // um insere e o outro ve o doc ja gravado (no-op idempotente, sem duplicata).
    await tx.travarPedido(doc.pedidoId);
    if (await tx.eventoExiste(doc.pedidoId, doc.docTipo, payloadDoDoc(doc))) {
      return []; // reingestao identica: no-op
    }
    const inseridos = await registrarDoc(tx, doc);
    if (revinculado) {
      inseridos.push(
        await tx.append(doc.pedidoId, 'documento_vinculado', {
          docTipo: doc.docTipo,
          fonte: doc.fonte,
          chaveDeclarada: docOriginal.pedidoId,
          referencias,
        }),
      );
    }
    return inseridos;
  });
  if (eventos.length > 0) {
    await store.vincularDocumento(doc.pedidoId, doc.docTipo, referencias);
    eventos.push(...(await registrarTransportadoraDoCte(store, doc)));
  }

  for (const ev of eventos) canal.evento(ev, store.workspace);
  return { eventos, revisaoId: null };
}

// Sinal consultivo (T140/RF3): a LLM ja devolveu os avisos tipados; aqui eles
// entram na cadeia do pedido. appendVarios refaz o lock por workspace+pedido.
// O texto bruto nunca entra: o payload e so {tipo, resumo, confianca, fonte}.
async function emitirSinais(store: LedgerStore, canal: CanalSSE, pedidoId: string, sinais: Sinal[]): Promise<Evento[]> {
  if (sinais.length === 0) return [];
  const eventos = await store.appendVarios(
    pedidoId,
    sinais.map((s) => ({ tipo: 'sinal', payload: { ...s } })),
  );
  for (const ev of eventos) canal.evento(ev, store.workspace);
  return eventos;
}

// Claim da resposta de cobranca (spec 0010, RF7-RF9): matching por
// In-Reply-To/References contra o Message-Id gravado, com fallback para a
// chave de 44 digitos no assunto/corpo. O .eml bruto fica em evidencias por
// hash; so emlHash + resultado DKIM entram nos dados do claim. Sem DKIM ou
// sem confianca o item vai para revisao, nunca direto para o campo vigiado.
const RE_CHAVE_44 = /\b\d{44}\b/;
const STATUS_DECLARADO_OK = new Set(['emitida', 'em_transito', 'entregue', 'atrasada', 'cancelada']);
const CONFIANCA_MIN_CLAIM = 0.7;
const TETO_SEM_DKIM = 0.6;

export interface ExtracaoDeclarada {
  campos: CamposObservados;
  confianca: number;
  // O que mais o extrator leu (modelo, local, observacao): vai para os dados
  // do claim ou do item de revisao, para o analista conferir.
  dados?: Record<string, unknown>;
  // Leitura tipada (spec 0019, RF1): 'declaracao' quando so campos vieram;
  // 'promessa' pode trazer retornoAte; 'pergunta' e 'sem_relacao' nao
  // carregam informacao de coleta.
  leitura?: LeituraResposta;
}

async function extrairCamposDeclarados(corpo: string): Promise<ExtracaoDeclarada | null> {
  if (!corpo) return null;
  let r: unknown;
  try {
    r = await chatJson([
      {
        role: 'system',
        content:
          'Voce le a resposta de uma transportadora sobre o status de uma entrega. ' +
          'Extraia somente o que o remetente declarou explicitamente; sem declaracao clara, confianca baixa. ' +
          'Classifique a mensagem: "declaracao" informa status ou prazo novo; "promessa" so promete retorno; ' +
          '"pergunta" pede informacao sem trazer nada; "sem_relacao" nao trata da coleta.',
      },
      {
        role: 'user',
        content:
          'Responda APENAS JSON: {"tipo": "declaracao|promessa|pergunta|sem_relacao", ' +
          '"retornoAte": "YYYY-MM-DD"|null, "previsaoEntrega": "YYYY-MM-DD"|null, ' +
          '"status": "emitida|em_transito|entregue|atrasada|cancelada"|null, "confianca": 0..1}\n\nMensagem:\n' +
          corpo.slice(0, 4000),
      },
    ]);
  } catch {
    // LLM indisponivel ou resposta quebrada: claim nao nasce, revisao decide.
    return null;
  }
  const o = (r ?? {}) as Record<string, unknown>;
  const confianca =
    typeof o['confianca'] === 'number' ? Math.min(1, Math.max(0, o['confianca'])) : 0;
  const campos: CamposObservados = {};
  const prev = o['previsaoEntrega'];
  if (typeof prev === 'string' && /^\d{4}-\d{2}-\d{2}/.test(prev)) {
    campos.previsaoEntrega = prev.slice(0, 10);
  }
  const st = o['status'];
  if (typeof st === 'string' && STATUS_DECLARADO_OK.has(st)) campos.status = st;
  const leitura = leituraDaExtracao(o);
  if (Object.keys(campos).length === 0) return { campos, confianca: Math.min(confianca, 0.5), leitura };
  return { campos, confianca, leitura };
}

// Leitura tipada do JSON do extrator: so entra o que esta no enum; o tipo
// ausente com retornoAte presente ja conta como promessa na classificacao.
function leituraDaExtracao(o: Record<string, unknown>): LeituraResposta | undefined {
  const tipo = TIPOS_LEITURA_SET.has(String(o['tipo'])) ? (o['tipo'] as LeituraResposta['tipo']) : undefined;
  const retornoAte = typeof o['retornoAte'] === 'string' ? o['retornoAte'] : null;
  if (tipo === undefined && retornoAte === null) return undefined;
  return { tipo, retornoAte };
}

const TIPOS_LEITURA_SET: ReadonlySet<string> = new Set(['declaracao', 'promessa', 'pergunta', 'sem_relacao']);

export interface DepsResposta {
  extrator?: (corpo: string) => Promise<ExtracaoDeclarada | null>;
  resolverDkim?: ResolverDns;
  // Caixa IMAP do sistema (spec 0017, RF27): casa cobranca de qualquer
  // workspace, so pelo Message-ID, e grava no workspace dono da cobranca.
  // Ausente: upload da sessao, que so casa as proprias cobrancas.
  global?: boolean;
}

// Referencia forte por carga no texto da resposta: chave:<44> prefixada e,
// dentro do proprio workspace, a chave de 44 digitos solta. viagem:<codigo>
// ancora a thread, nunca uma carga: sozinha nao aplica em ninguem.
const RE_CHAVE_PREFIXADA = /\bchave:\s*(\d{44})\b/gi;
const RE_VIAGEM_REF = /\bviagem:\s*([A-Za-z0-9][A-Za-z0-9._-]{0,63})/i;

// Resolve a carga unica citada no texto usando o matching forte puro
// (casarRespostaTransportadora): cada referencia precisa apontar para
// exatamente uma carga do workspace e todas convergem para a mesma. Duas
// chaves diferentes ou chave de fora do workspace viram revisao, jamais
// aplicacao em todas as cargas da viagem.
async function cargaUnicaDoTexto(
  alvo: LedgerStore,
  texto: string,
): Promise<{ pedidoId: string } | null> {
  const referencias: string[] = [];
  for (const m of texto.matchAll(RE_CHAVE_PREFIXADA)) referencias.push(`chave:${m[1]}`);
  const solta = RE_CHAVE_44.exec(texto)?.[0];
  if (solta) referencias.push(`chave:${solta}`);
  if (referencias.length === 0) return null;
  const cargas: { referencia: string; pedidoId: string; viagemId: string | null; workspaceId: string }[] = [];
  for (const ref of new Set(referencias)) {
    const chave = ref.slice('chave:'.length);
    if (await alvo.pedidoExiste(chave)) {
      cargas.push({ referencia: ref, pedidoId: chave, viagemId: null, workspaceId: alvo.workspace });
    }
  }
  const r = casarRespostaTransportadora({ workspaceId: alvo.workspace, referencias, cargas });
  return r.destino === 'aplicar' ? { pedidoId: r.pedidoId } : null;
}

type CargaForteDaSolicitacao =
  | { destino: 'aplicar'; pedidoId: string; cobranca: Cobranca | null }
  | { destino: 'ambiguo' }
  | { destino: 'sem_referencia' };

// A thread da viagem delimita o recorte da chave forte: a carga precisa
// estar ligada a esta solicitacao e, quando existe cobranca aberta, ela
// precisa ser a mesma cobranca vinculada. Chave de outro pedido, mais de
// uma chave ou cobranca divergente nunca aplicam; voltam como ambiguidade.
async function cargaForteNaSolicitacao(
  alvo: LedgerStore,
  solicitacao: SolicitacaoViagem,
  texto: string,
  ligadas?: readonly { pedidoId: string; cobrancaId: number }[],
): Promise<CargaForteDaSolicitacao> {
  const forte = await cargaUnicaDoTexto(alvo, texto);
  if (!forte) return { destino: 'sem_referencia' };
  const vinculos = ligadas ?? (await new ValorStore(alvo.banco, alvo.workspace).cargasDaSolicitacao(solicitacao.id));
  const vinculo = vinculos.find((l) => l.pedidoId === forte.pedidoId);
  if (!vinculo) return { destino: 'ambiguo' };
  const cobranca = await alvo.cobrancaAbertaDoPedido(forte.pedidoId);
  if (cobranca && cobranca.id !== vinculo.cobrancaId) return { destino: 'ambiguo' };
  return { destino: 'aplicar', pedidoId: forte.pedidoId, cobranca };
}

// Cobranca e workspace da resposta. Pelo Message-ID do In-Reply-To ou do
// References, no escopo pedido — inclusive o Message-ID da mensagem logica
// de viagem, que ancora a thread mas nao escolhe carga: resposta so com a
// referencia da viagem e ambigua por desenho e vai para revisao, nunca
// aplica em todas as cargas. A referencia forte por carga (chave de 44
// digitos, prefixada ou nao) dentro do proprio workspace decide exatamente
// uma carga; na caixa global a chave solta nao vale, porque dois visitantes
// com o mesmo XML da seed teriam a mesma chave.
async function cobrancaDaResposta(
  store: LedgerStore,
  lido: EmlLido,
  global: boolean,
): Promise<{ alvo: LedgerStore; cobranca: Cobranca | null; pedidoId: string } | { ambiguo: true } | null> {
  const cab = lido.cabecalho;
  const achadas = new Map<string, Cobranca>();
  const valorEntrada = new ValorStore(store.banco, store.workspace);
  const solicitacoes = new Map<string, SolicitacaoViagem>();
  for (const ref of [cab.inReplyTo, ...cab.references].filter((s): s is string => !!s)) {
    const cobranca = await cobrancaDaReferencia(store, ref, global ? 'todos' : 'workspace');
    if (cobranca) achadas.set(`${cobranca.workspaceId}:${cobranca.id}`, cobranca);
    const sol = await solicitacaoDaReferencia(valorEntrada, ref, global ? 'todos' : 'workspace');
    if (sol) solicitacoes.set(`${sol.workspaceId}:${sol.id}`, sol);
  }
  if (achadas.size > 1) return { ambiguo: true };
  if (solicitacoes.size > 1) return { ambiguo: true };
  const cobrancaRef = [...achadas.values()][0];
  const solRef = [...solicitacoes.values()][0];
  const texto = `${cab.assunto ?? ''}\n${lido.corpo}`;

  // Thread da viagem casada pelo Message-ID. Com cobranca individual junto,
  // as duas precisam contar a mesma historia: cobranca fora das cargas
  // ligadas e contradicao, vai para revisao.
  if (solRef) {
    const alvo = solRef.workspaceId === store.workspace ? store : store.paraWorkspace(solRef.workspaceId);
    const valorAlvo = new ValorStore(alvo.banco, alvo.workspace);
    const ligadas = await valorAlvo.cargasDaSolicitacao(solRef.id);
    if (cobrancaRef) {
      if (cobrancaRef.workspaceId !== solRef.workspaceId) return { ambiguo: true };
      if (!ligadas.some((l) => l.cobrancaId === cobrancaRef.id)) return { ambiguo: true };
      return { alvo, cobranca: cobrancaRef, pedidoId: cobrancaRef.pedidoId };
    }
    const forte = await cargaForteNaSolicitacao(alvo, solRef, texto, ligadas);
    if (forte.destino === 'aplicar') {
      return { alvo, cobranca: forte.cobranca, pedidoId: forte.pedidoId };
    }
    // So a referencia da viagem, chave fora do recorte, multiplas chaves ou
    // cobranca divergente: ambiguidade por desenho (RF35), revisao decide.
    return { ambiguo: true };
  }
  if (cobrancaRef) {
    const alvo = cobrancaRef.workspaceId === store.workspace ? store : store.paraWorkspace(cobrancaRef.workspaceId);
    return { alvo, cobranca: cobrancaRef, pedidoId: cobrancaRef.pedidoId };
  }
  if (global) return null;

  // Referencia textual da viagem sem thread: codigo so casa quando existe
  // exatamente uma solicitacao aberta com ele no workspace. Mesmo assim a
  // aplicacao exige a referencia forte por carga; sem ela, revisao.
  const codigoViagem = RE_VIAGEM_REF.exec(texto)?.[1];
  if (codigoViagem) {
    const abertas = await valorEntrada.solicitacoesAbertasPorCodigoViagem(codigoViagem);
    if (abertas.length > 1) return { ambiguo: true };
    if (abertas.length === 1) {
      const forte = await cargaForteNaSolicitacao(store, abertas[0]!, texto);
      if (forte.destino === 'aplicar') {
        return { alvo: store, cobranca: forte.cobranca, pedidoId: forte.pedidoId };
      }
      return { ambiguo: true };
    }
  }
  const chave = RE_CHAVE_44.exec(texto)?.[0];
  if (!chave || !(await store.pedidoExiste(chave))) return null;
  const cobranca = await store.cobrancaAbertaDoPedido(chave);
  return cobranca ? { alvo: store, cobranca, pedidoId: chave } : null;
}

// Devolve true quando o .eml e resposta de cobranca nossa (claim gravado ou
// revisao aberta); false libera o fluxo IMAP generico. Obrigatoriamente sem
// lancar: falha vira revisao ou false, nunca quebra o ingest.
export async function processarRespostaEml(
  storeEntrada: LedgerStore,
  canal: CanalSSE,
  raw: Buffer,
  lido: EmlLido,
  deps: DepsResposta = {},
): Promise<boolean> {
  const cab = lido.cabecalho;
  const achada = await cobrancaDaResposta(storeEntrada, lido, deps.global === true);
  if (!achada) return false;
  if ('ambiguo' in achada) {
    await storeEntrada.enfileirarRevisao('imap', 'referencia_ambigua', {
      docTipo: 'status_declarado',
      fonte: 'email_transportadora',
      referencias: [...cab.references, ...(cab.inReplyTo ? [cab.inReplyTo] : [])].map((r) => createHash('sha256').update(r).digest('hex').slice(0, 24)),
    });
    return true;
  }
  // Daqui em diante tudo grava no workspace dono da cobranca.
  const { alvo: store, cobranca, pedidoId } = achada;

  // RF2: recebimento, satisfacao da coleta e resolucao da excecao sao tres
  // registros separados. Toda resposta casada grava resposta_cobranca — a
  // chegada dos bytes nao fecha a cobranca nem infere nada dela.
  const emlHash = createHash('sha256').update(raw).digest('hex');
  await store.guardarEvidencia(emlHash, 'eml', raw);
  const resposta = async (classe: ClasseResposta, extra: Record<string, unknown> = {}): Promise<void> => {
    const ev = await store.append(pedidoId, 'resposta_cobranca', {
      ...(cobranca ? { cobrancaId: cobranca.id } : {}),
      ...(cobranca?.casoId ? { casoId: cobranca.casoId } : {}),
      canal: 'email',
      classe,
      emlHash,
      ...extra,
    });
    canal.evento(ev, store.workspace);
  };

  // Resposta automatica (out-of-office, bounce) nao e resposta da
  // transportadora: registra o recebimento, mas nao fecha a cobranca, nao
  // pausa a escada nem vira revisao (RF3).
  if (cab.automatica) {
    await resposta('automatica');
    return true;
  }

  const dkim = await verificarDkim(raw, deps.resolverDkim);
  const extrator = deps.extrator ?? extrairCamposDeclarados;
  const extraido = await extrator(lido.corpo);
  let confianca = extraido?.confianca ?? 0;
  if (dkim.resultado !== 'pass') confianca = Math.min(confianca, TETO_SEM_DKIM);

  const dados: Record<string, unknown> = {
    ...(extraido?.dados ?? {}),
    dkim: dkim.resultado,
    emlHash,
    ...(cab.remetente ? { remetente: cab.remetente } : {}),
    ...(cab.messageId ? { messageId: cab.messageId } : {}),
    ...(dkim.assinante ? { dkimAssinante: dkim.assinante } : {}),
    ...(cobranca ? { cobrancaId: cobranca.id } : {}),
    ...(extraido?.leitura ? { leitura: extraido.leitura } : {}),
  };

  // Sem leitura da extracao nao ha classe confiavel: e diferente de
  // resposta inutil, que a extracao conseguiu ler e nao achou nada. O
  // recebimento fica registrado e o analista decide pelo .eml guardado.
  if (extraido === null) {
    await resposta('pergunta_sem_informacao', { dkim: dkim.resultado });
    await store.enfileirarRevisao('imap', dkim.resultado !== 'pass' ? 'dkim_nao_verificado' : 'extracao_indisponivel', {
      pedidoId,
      docTipo: 'status_declarado',
      fonte: 'email_transportadora',
      campos: {},
      dados,
      confianca,
    });
    return true;
  }

  const campos = extraido.campos;
  const classe = classificarResposta({ relacionada: true, campos, leitura: extraido.leitura });
  const prazo = prazoRetornoValido(extraido.leitura?.retornoAte, Date.now());
  const confiancaOk = confianca >= CONFIANCA_MIN_CLAIM && Object.keys(campos).length > 0;
  const destino = destinoDaResposta(classe, { canalAutenticado: dkim.resultado === 'pass', confiancaOk, prazo });

  const itemRevisao = (dadosItem: Record<string, unknown>) =>
    store.enfileirarRevisao('imap', 'dkim_nao_verificado', {
      pedidoId,
      docTipo: 'status_declarado',
      fonte: 'email_transportadora',
      campos,
      dados: dadosItem,
      confianca,
    });

  switch (destino) {
    case 'registrar':
      // Inutil para a coleta (pergunta, fora do assunto, promessa sem
      // prazo valido): recebimento fica, cobranca e escada nao mudam (RF3).
      await resposta(classe, { dkim: dkim.resultado });
      return true;
    case 'compromisso': {
      // RF4: promessa com prazo valido e canal autenticado vira compromisso
      // com evidencia e vencimento; cobranca e escada seguem ate ele.
      const comp = await store.criarCompromisso({
        pedidoId,
        cobrancaId: cobranca?.id ?? null,
        casoId: cobranca?.casoId ?? null,
        canal: 'email',
        evidenciaHash: emlHash,
        venceEm: prazo!,
      });
      await resposta(classe, { dkim: dkim.resultado, venceEm: prazo, compromissoId: comp.id });
      // RF4/RF5: o fluxo dorme no prazo do degrau; sem o aviso ele so
      // descobre a promessa no proximo vencimento dele. O aviso so acorda —
      // quem decide e a escada, relendo o compromisso vigente.
      avisarOperador({ workspaceId: store.workspace, pedidoId, fonte: 'email_transportadora' });
      return true;
    }
    case 'revisao_compromisso': {
      // Mesma promessa, canal sem assinatura: revisao decide; aprovada,
      // aprovarRevisao cria o compromisso a partir de dados.compromisso.
      await resposta(classe, { dkim: dkim.resultado, venceEm: prazo });
      await itemRevisao({
        ...dados,
        compromisso: {
          venceEm: prazo,
          cobrancaId: cobranca?.id ?? null,
          casoId: cobranca?.casoId ?? null,
          canal: 'email',
          evidenciaHash: emlHash,
        },
      });
      return true;
    }
    case 'revisao': {
      // Declaracao sem aceite direto: revisao pausa a escada (RF9) e, se
      // aprovada, a aprovacao fecha a cobranca via dados.cobrancaId.
      await resposta(classe, { dkim: dkim.resultado });
      await store.enfileirarRevisao(
        'imap',
        dkim.resultado !== 'pass' ? 'dkim_nao_verificado' : 'resposta_baixa_confianca',
        { pedidoId, docTipo: 'status_declarado', fonte: 'email_transportadora', campos, dados, confianca },
      );
      return true;
    }
    case 'satisfacao': {
      // Declaracao aceita direto: claim no pipeline e a satisfacao fecha a
      // cobranca; sem cobranca casada (chave-44 sem aberta) so o doc vale.
      await resposta(classe, { dkim: dkim.resultado });
      await processarDoc(store, canal, {
        fonte: 'email_transportadora',
        docTipo: 'status_declarado',
        pedidoId,
        campos,
        dados,
        confianca,
      });
      if (cobranca) await satisfazerCobranca(store, canal, cobranca);
      return true;
    }
  }
}

// RF2: a declaracao aceita satisfaz o objetivo de coleta — a cobranca fecha;
// os compromissos dela encerram e cobranca_respondida grava no ledger.
// Idempotente: a segunda aceitacao nao repete o evento.
async function satisfazerCobranca(store: LedgerStore, canal: CanalSSE, cobranca: Cobranca): Promise<void> {
  const atual = await store.cobrancaPorId(cobranca.id);
  // Terminal nunca renasce: resposta tardia a cobranca cancelada/erro vale
  // recebimento (o resposta_cobranca ja esta gravado), nao satisfacao.
  if (!atual || STATUS_COBRANCA_TERMINAL.has(atual.status)) return;
  await store.atualizarCobranca(cobranca.id, { respondida: true });
  await store.encerrarCompromissosDaCobranca(cobranca.id);
  const ev = await store.append(atual.pedidoId, 'cobranca_respondida', {
    cobrancaId: atual.id,
    ...(atual.casoId ? { casoId: atual.casoId } : {}),
  });
  canal.evento(ev, store.workspace);
}

// Resposta sem anexo que chega na caixa IMAP do sistema (spec 0017, RF27):
// casa cobranca de qualquer workspace so pelo Message-ID, inclusive depois
// da expiracao. Nunca lanca: falha vai para o log e devolve false, e a
// mensagem fica nao lida. O log leva so o tipo do erro e a mensagem sem
// endereco de e-mail, nunca o corpo nem o cabecalho da resposta.
export async function responderImap(
  store: LedgerStore,
  canal: CanalSSE,
  raw: Buffer,
  deps: Omit<DepsResposta, 'global'> = {},
): Promise<boolean> {
  try {
    return await processarRespostaEml(store, canal, raw, await extrairEml(raw), { ...deps, global: true });
  } catch (e) {
    console.error(`imap: resposta de cobranca falhou (${descreverErroSemContato(e)})`);
    return false;
  }
}

const RE_EMAIL_LOG = /[^\s@<>"',;:()]+@[^\s@<>"',;:()]+/g;

function descreverErroSemContato(e: unknown): string {
  const nome = e instanceof Error ? e.name : typeof e;
  const msg = e instanceof Error ? e.message : '';
  const limpa = msg.replace(RE_EMAIL_LOG, '[email]').replace(/\s+/g, ' ').slice(0, 200);
  return limpa ? `${nome}: ${limpa}` : nome;
}

// Linhas de um CSV texto em objetos coluna -> valor: entrada de
// aplicarMapeamento/aplicarTemplate no fio do layout desconhecido (T124).
function csvParaLinhas(csv: string): Array<Record<string, string>> {
  const r = Papa.parse<Record<string, string>>(csv.trim(), { header: true, skipEmptyLines: true });
  return r.data;
}

// Aprovacao na revisao: o doc volta ao pipeline com aceite forcado e
// grava no workspace que gerou o item (nao no do aprovador). A rota so chega
// aqui com item da propria sessao; o status muda primeiro, na mesma tx, entao
// duas aprovacoes simultaneas nao gravam o documento duas vezes.
export async function aprovarRevisao(
  store: LedgerStore,
  canal: CanalSSE,
  id: number,
  correcao?: CorrecaoExtracaoValidada,
  metadadosCorrecao?: Omit<MetadadosCorrecaoRevisao, 'trecho'>,
): Promise<Evento[] | null> {
  const item = await store.buscarRevisao(id);
  if (!item || item['status'] !== 'pendente') return null;
  // buscarRevisao tambem ve a fila da seed: so o workspace dono do item decide.
  // A rota responde 403 antes; aqui o pipeline fecha a porta para outros usos.
  if (item['workspace_id'] !== store.workspace) return null;
  const alvo = store.paraWorkspace(String(item['workspace_id']));
  const p = item['payload'] as { pedidoId?: string; docTipo: DocData['docTipo']; fonte: DocData['fonte']; campos: DocData['campos']; dados: Record<string, unknown> };
  // Item sem doc completo: ou e a planilha de layout desconhecido com
  // proposta de mapeamento (RF11/T124) ou nao tem o que aprovar (extracao
  // falhou): null para a rota responder 404 em vez de 500.
  if (typeof p?.pedidoId !== 'string') {
    return aprovarComMapeamento(canal, alvo, id, item['payload'] as Record<string, unknown>);
  }
  const doOperador = FONTES_OPERADOR.has(p.fonte);
  // RF9: a declaracao de e-mail pausa a escada como WhatsApp e ligacao —
  // a aprovacao sinaliza e acorda o fluxo do mesmo jeito.
  const ehDeclaracao = doOperador || p.fonte === 'email_transportadora';
  // Promessa mista com campos e declaracao: classificarResposta da prioridade
  // ao fato informado. Tratar como promessa pura aqui descartaria os campos
  // na aprovacao (achado da revisao da 0019); o retorno prometido so vira
  // compromisso quando nao ha campo observado nenhum.
  const temCampos = Object.values(p.campos ?? {}).some((v) => v !== undefined && v !== null);
  const baseCompromisso = temCampos ? null : compromissoDoItem(p.dados);
  // A promessa nasce quando a resposta entra na fila, nao quando o analista
  // aprova: documento que chega entre os dois instantes ja cumpre o retorno.
  const tsItem = item['ts'];
  const prometidoEm = tsItem instanceof Date ? tsItem.toISOString() : typeof tsItem === 'string' ? tsItem : null;
  const compromisso = baseCompromisso === null ? null : { ...baseCompromisso, prometidoEm };
  const confianca = (item['payload'] as { confianca?: unknown }).confianca;
  const tsRevisao = item['ts'] instanceof Date ? item['ts'].toISOString() : String(item['ts'] ?? '');
  const metadados = correcao
    ? {
        versaoRevisao: metadadosCorrecao?.versaoRevisao ?? tsRevisao,
        ...(metadadosCorrecao?.justificativa ? { justificativa: metadadosCorrecao.justificativa } : {}),
        trecho: referenciaTrechoRevisao(item['payload'] as Record<string, unknown>),
      }
    : null;
  const dadosCorrigidos = correcao
    ? {
        ...p.dados,
        correcaoExtracao: {
          originais: correcao.originais,
          alterados: correcao.alterados,
          baseadoEm: 'payload da fila de revisão',
          ...(metadados ? metadados : {}),
        },
      }
    : p.dados;
  const doc: DocData = {
    fonte: p.fonte,
    docTipo: p.docTipo,
    pedidoId: p.pedidoId,
    campos: correcao?.campos ?? p.campos,
    dados: dadosCorrigidos,
    // Declaracao do operador guarda a confianca da extracao (A7, RF26).
    ...(ehDeclaracao && typeof confianca === 'number' && Number.isFinite(confianca) ? { confianca } : {}),
  };
  const r = await alvo.transaction(async (tx) => {
    // Mesma ordem do processarDoc: o lock do pedido vem antes da decisao.
    await tx.travarPedido(doc.pedidoId);
    if (!(await tx.resolverRevisao(id, 'aprovado'))) return null;
    let gravados: Evento[];
    const correcaoEvento = correcao
      ? await tx.append(doc.pedidoId, 'revisao_corrigida', {
          revisaoId: id,
          fonte: doc.fonte,
          docTipo: doc.docTipo,
          originais: correcao.originais,
          corrigidos: correcao.alterados.reduce<Record<string, unknown>>((acc, campo) => {
            acc[campo] = correcao.campos[campo];
            return acc;
          }, {}),
          alterados: correcao.alterados,
          ...(metadados ? metadados : {}),
        })
      : null;
    if (compromisso !== null) {
      // RF4: promessa aprovada nao vira doc — vira compromisso da
      // contraparte com o prazo validado na hora da aprovacao.
      await tx.criarCompromisso({ pedidoId: doc.pedidoId, ...compromisso });
      gravados = [];
    } else {
      gravados = (await tx.eventoExiste(doc.pedidoId, doc.docTipo, payloadDoDoc(doc)))
        ? [] // item irmao ja aprovado: doc identico ja esta no ledger
        : await registrarDoc(tx, doc);
      // RF2: declaracao aprovada satisfaz a cobranca que a pediu — o
      // recebimento (resposta_cobranca) ja esta gravado desde a chegada.
      const cobrancaId = cobrancaIdDoDados(p.dados);
      if (cobrancaId !== null) {
        const atual = await tx.cobrancaPorId(cobrancaId);
        // Mesma regra de satisfazerCobranca: cancelada/erro_envio nao
        // voltam a respondida por aprovacao tardia.
        if (atual && !STATUS_COBRANCA_TERMINAL.has(atual.status)) {
          await tx.atualizarCobranca(cobrancaId, { respondida: true });
          await tx.encerrarCompromissosDaCobranca(cobrancaId);
          gravados.push(
            await tx.append(doc.pedidoId, 'cobranca_respondida', {
              cobrancaId,
              ...(atual.casoId ? { casoId: atual.casoId } : {}),
            }),
          );
        }
      }
    }
    if (correcaoEvento) gravados.push(correcaoEvento);
    // RF18: aprovar a declaracao de canal sem assinatura sinaliza o
    // operador, na mesma tx do status_declarado. Compromisso aprovado nao
    // gera sinal: nao ha doc nem reinicio de prazo, so o compromisso vigente.
    if (ehDeclaracao && compromisso === null) {
      const seq = gravados.find((e) => e.tipo === doc.docTipo)?.seq ?? null;
      await tx.registrarSinalOperador(doc.pedidoId, id, doc.fonte, seq);
    }
    return gravados;
  });
  if (r === null) return null;
  for (const ev of r) canal.evento(ev, alvo.workspace);
  if (ehDeclaracao) avisarOperador({ workspaceId: alvo.workspace, pedidoId: doc.pedidoId, revisaoId: id, fonte: doc.fonte });
  return r;
}

// Promessa registrada no item: dados.compromisso (resposta de e-mail) ou
// dados.leitura.tipo 'promessa' (declaracao do operador). O prazo e
// revalidado na aprovacao — vencido ou ambiguo, o item cai no caminho de
// doc e o analista ve o conteudo como declaracao.
function compromissoDoItem(dados: Record<string, unknown> | undefined): {
  venceEm: string;
  canal: string;
  cobrancaId?: number | null;
  casoId?: string | null;
  tentativaChave?: string | null;
  evidenciaHash?: string | null;
} | null {
  if (!dados || typeof dados !== 'object') return null;
  const explicito = dados['compromisso'];
  if (explicito && typeof explicito === 'object') {
    const c = explicito as Record<string, unknown>;
    // venceEm veio validado do recebimento; revalida porque a aprovacao
    // pode sair depois do prazo — vencido, cai no caminho de doc.
    const venceEm = prazoRetornoValido(c['venceEm'], Date.now());
    if (venceEm === null) return null;
    return {
      venceEm,
      canal: typeof c['canal'] === 'string' ? c['canal'] : 'email',
      cobrancaId: typeof c['cobrancaId'] === 'number' ? c['cobrancaId'] : null,
      casoId: typeof c['casoId'] === 'string' ? c['casoId'] : null,
      tentativaChave: typeof c['tentativaChave'] === 'string' ? c['tentativaChave'] : null,
      evidenciaHash: typeof c['evidenciaHash'] === 'string' ? c['evidenciaHash'] : null,
    };
  }
  const leitura = dados['leitura'];
  if (!leitura || typeof leitura !== 'object') return null;
  const l = leitura as LeituraResposta;
  if (l.tipo !== 'promessa') return null;
  const venceEm = prazoRetornoValido(l.retornoAte, Date.now());
  if (venceEm === null) return null;
  return {
    venceEm,
    canal: typeof dados['canal'] === 'string' ? dados['canal'] : 'email',
    cobrancaId: cobrancaIdDoDados(dados),
    casoId: typeof dados['casoId'] === 'string' ? dados['casoId'] : null,
    tentativaChave: typeof dados['tentativaChave'] === 'string' ? dados['tentativaChave'] : null,
    evidenciaHash: typeof dados['emlHash'] === 'string' ? dados['emlHash'] : null,
  };
}

function cobrancaIdDoDados(dados: Record<string, unknown> | undefined): number | null {
  const id = dados?.['cobrancaId'];
  return typeof id === 'number' && Number.isFinite(id) ? id : null;
}

// --- Operador (spec 0017, RF18; T727) ---

// Fontes do operador: canal sem assinatura, sempre pela revisao.
const FONTES_OPERADOR: ReadonlySet<string> = new Set(['whatsapp_transportadora', 'ligacao_transportadora']);

export const ORIGEM_REVISAO_OPERADOR = 'operador';

// Resultado da extracao (operador/agente/extracao.ts) entra na fila de
// revisao como qualquer resposta sem assinatura: o item ja vem no formato
// que aprovarRevisao le. Nunca grava status_declarado direto (invariante 5).
export async function enfileirarDeclaracaoOperador(
  store: LedgerStore,
  resultado: Pick<ResultadoExtracao, 'motivo' | 'item'>,
): Promise<number> {
  const { item } = resultado;
  if (!FONTES_OPERADOR.has(item.fonte) || item.docTipo !== 'status_declarado') {
    throw new RangeError(`fonte fora do operador: ${String(item.fonte)}`);
  }
  return store.enfileirarRevisao(ORIGEM_REVISAO_OPERADOR, resultado.motivo, {
    pedidoId: item.pedidoId,
    docTipo: item.docTipo,
    fonte: item.fonte,
    campos: item.campos,
    dados: item.dados,
    confianca: item.confianca,
  });
}

// O mecanismo mora em sinais-operador.ts (modulo sem import do pipeline, o
// que deixa pendencia.ts acordar o fluxo sem ciclo). Reexporta para quem
// importa daqui.
export { avisarOperador, ouvirSinaisOperador } from './sinais-operador.js';
export type { AvisoOperador } from './sinais-operador.js';

// Aprovacao do item de layout desconhecido (RF11/T124): a proposta aceita
// roda o parser deterministico linha a linha (a LLM propos coluna -> campo,
// nunca valor) e vira template por (workspace, remetente) — o proximo
// arquivo do remetente entra direto. Sem proposta ou sem o CSV completo no
// item nao ha o que executar: null para a rota responder 404.
async function aprovarComMapeamento(
  canal: CanalSSE,
  alvo: LedgerStore,
  id: number,
  p: Record<string, unknown> | undefined,
): Promise<Evento[] | null> {
  const proposta = p?.['proposta'] as PropostaMapeamento | undefined;
  const csv = p?.['csvCompleto'];
  if (!proposta || typeof csv !== 'string' || !csv.trim()) return null;
  const docs = csvParaLinhas(csv)
    .map((linha, i) => aplicarMapeamento(linha, proposta.mapeamento, i))
    .filter((d): d is DocData => d !== null);
  if (docs.length === 0) return null;

  const r = await alvo.transaction(async (tx) => {
    // Mesma ordem do caminho sem proposta: a decisao do item primeiro, na tx.
    if (!(await tx.resolverRevisao(id, 'aprovado'))) return null;
    const out: Evento[] = [];
    for (const doc of docs) {
      await tx.travarPedido(doc.pedidoId);
      if (await tx.eventoExiste(doc.pedidoId, doc.docTipo, payloadDoDoc(doc))) continue;
      out.push(...(await registrarDoc(tx, doc)));
    }
    return out;
  });
  if (r === null) return null;

  // remetente = nome do arquivo sanitizado: o unico identificador que
  // atravessa upload, IMAP e seed sem registrar cabecalho de quem enviou.
  const remetente = typeof p?.['remetente'] === 'string' ? p['remetente'] : p?.['arquivo'];
  if (typeof remetente === 'string' && remetente) {
    await registrarTemplate(alvo, remetente, proposta.mapeamento);
  }
  for (const ev of r) canal.evento(ev, alvo.workspace);
  return r;
}

// Limites da demo publica (rota /api/ingest). Seed e IMAP chamam sem opcoes.
export interface OpcoesIngest {
  limites?: Limites;
  // Uso da sessao antes deste envio (LedgerStore.uso()).
  uso?: { eventos: number; documentos: number };
  // Chamado antes de cada PDF: a extracao usa LLM externo com cota.
  antesDoPdf?: () => void;
}

// Entrada unica: nome+conteudo -> detecta -> parse -> store.
// .eml desembrulha os anexos e joga cada um pelo mesmo caminho.
export async function ingerir(
  store: LedgerStore,
  canal: CanalSSE,
  nome: string,
  conteudo: Buffer,
  opcoes: OpcoesIngest = {},
): Promise<ResumoIngest> {
  const todos: Evento[] = [];
  let pedidoId: string | null = null;
  let revisaoId: number | null = null;
  let docs = 0;
  const { limites } = opcoes;
  const uso = { eventos: opcoes.uso?.eventos ?? 0, documentos: opcoes.uso?.documentos ?? 0 };

  // A conta e por documento, dentro do laco: uma planilha ou um .eml carregam
  // muitos. Planilha e anexos sao contados antes de gravar o primeiro.
  const exigirCabe = (novos: number): void => {
    if (!limites) return;
    if (docs + novos > limites.documentosPorEnvio) {
      throw new ErroRequisicao(413, mensagens.documentosDemais(limites.documentosPorEnvio));
    }
    if (uso.documentos + novos > limites.documentosPorWorkspace || uso.eventos >= limites.eventosPorWorkspace) {
      throw new ErroRequisicao(429, mensagens.sessaoCheia(limites));
    }
  };

  const processar = async (doc: DocData): Promise<void> => {
    exigirCabe(1);
    docs += 1;
    uso.documentos += 1;
    pedidoId ??= doc.pedidoId;
    const r = await processarDoc(store, canal, doc);
    uso.eventos += r.eventos.length;
    todos.push(...r.eventos);
    revisaoId ??= r.revisaoId;
    // T142: doc fiscal gravado alimenta a agenda de contatos pelo fone do
    // endereco; idempotente e nunca sobrescreve contato existente.
    if (r.eventos.length > 0 && (doc.docTipo === 'nfe' || doc.docTipo === 'cte')) {
      await bootstrapContatos(store, doc);
    }
  };

  const processarArquivo = async (nomeArq: string, buf: Buffer, dentroDeEml = false): Promise<void> => {
    switch (detectarTipo(nomeArq, buf)) {
      case 'nfe':
        await processar(parseNFe(buf.toString('utf8')));
        break;
      case 'cte':
        await processar(parseCTe(buf.toString('utf8')));
        break;
      case 'eventoNFe': {
        const doc = parseEventoNFe(buf.toString('utf8'));
        const antes = todos.length;
        await processar(doc);
        // T140: o texto da correcao/justificativa alimenta sinais consultivos,
        // so quando o pedido existe (doc gravou evento: revisao e no-op nao
        // emitem). R-006 intacto: sinal nao declara campo vigiado.
        if (todos.length > antes) {
          const evs = await emitirSinais(store, canal, doc.pedidoId, await extrairSinais(textoDoEvento(doc), doc.fonte));
          uso.eventos += evs.length;
          todos.push(...evs);
        }
        break;
      }
      case 'csv': {
        const linhas = parseCsv(buf.toString('utf8'));
        exigirCabe(linhas.length);
        for (const doc of linhas) await processar(doc);
        break;
      }
      case 'xlsx': {
        // Mesmo caminho do CSV: o parser devolve docs 'planilha' ou um item
        // de revisao (layout desconhecido, formula sem cache, mesclada). O
        // 422 estrutural sobe como ErroParser dentro do parseXlsx. A revisao
        // tambem cobra cota: o exigirCabe vem antes do parse (S1).
        exigirCabe(1);
        const r = await parseXlsx(buf, { nome: nomeArq });
        if (r.docs.length > 0) {
          exigirCabe(r.docs.length);
          for (const doc of r.docs) await processar(doc);
        }
        if (r.revisao) {
          uso.documentos += 1;
          let feito = false;
          const payload = { ...r.revisao.payload };
          const csvCompleto = payload['csvCompleto'];
          if (r.revisao.motivo === 'xlsx_layout_desconhecido' && typeof csvCompleto === 'string') {
            // T124: remetente = nome do arquivo sanitizado (o identificador
            // que atravessa upload, IMAP e seed). Template aprovado do mesmo
            // remetente entra direto, sem LLM e sem fila; fora isso a LLM
            // propoe o mapeamento coluna -> campo e o item carrega a proposta.
            const remetente = nomeAnexoSeguro(nomeArq);
            payload['remetente'] = remetente;
            const linhas = csvParaLinhas(csvCompleto);
            const viaTemplate = await aplicarTemplate(store, remetente, linhas);
            if (viaTemplate !== null && viaTemplate.length > 0) {
              exigirCabe(viaTemplate.length);
              for (const doc of viaTemplate) await processar(doc);
              feito = true;
            } else {
              const cabecalho = Array.isArray(payload['cabecalho']) ? (payload['cabecalho'] as string[]) : [];
              const amostra = linhas.slice(0, 5).map((l) => cabecalho.map((c) => l[c] ?? ''));
              const proposta = await proporMapeamento(cabecalho, amostra);
              if (proposta) payload['proposta'] = proposta;
            }
          }
          if (!feito) {
            revisaoId ??= await store.enfileirarRevisao('planilha', r.revisao.motivo, payload);
          }
        }
        break;
      }
      case 'pdf': {
        exigirCabe(1);
        opcoes.antesDoPdf?.();
        const r = await parsePdf(buf);
        if (r.doc) await processar(r.doc);
        if (r.revisao) {
          uso.documentos += 1;
          revisaoId = await store.enfileirarRevisao('pdf', r.revisao.motivo, r.revisao.payload);
        }
        break;
      }
      case 'eml': {
        if (dentroDeEml) throw new ErroParser('EML dentro de EML nao suportado');
        const lido = await extrairEml(buf);
        const { anexos, corpo } = lido;
        // spec 0010: resposta de cobranca vira claim antes de olhar anexos;
        // .eml sem anexo e sem resposta conhecida segue fora (422 como antes).
        const ehResposta = await processarRespostaEml(store, canal, buf, lido);
        if (anexos.length === 0) {
          if (!ehResposta) throw new ErroParser('EML: sem anexo elegivel (.xml/.csv/.xlsx/.pdf)');
          break; // claim (ou revisao por confianca) ja encerrou o caminho
        }
        exigirCabe(anexos.length);
        // Pedidos que receberam documento neste .eml: o corpo so gera sinal
        // para eles (sinal sem pedido nao existe; o corpo nunca e gravado).
        const pedidosTocados = new Set<string>();
        for (const anexo of anexos) {
          const antes = todos.length;
          await processarArquivo(anexo.nome, anexo.conteudo, true);
          for (const ev of todos.slice(antes)) {
            if ((TIPOS_DOCUMENTO as readonly string[]).includes(ev.tipo)) pedidosTocados.add(ev.pedidoId);
          }
        }
        if (corpo && pedidosTocados.size > 0) {
          const sinais = await extrairSinais(corpo, 'imap');
          for (const pid of pedidosTocados) {
            const evs = await emitirSinais(store, canal, pid, sinais);
            uso.eventos += evs.length;
            todos.push(...evs);
          }
        }
        break;
      }
    }
  };

  await processarArquivo(nome, conteudo);
  return { pedidoId, docs, eventos: todos, revisaoId };
}

export { ErroParser };
