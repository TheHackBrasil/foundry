// Dossie legivel do caso (spec 0020, RF23-RF28): separa narrativa humana,
// fontes e valores declarados, decisoes com autor, documentos e pendencias
// da trilha tecnica de integridade. Compartilhamento e somente leitura e o
// objeto inteiro passa por fronteira explicita: campos de texto livre sao
// redigidos (e-mail e telefone viram marcadores), payloads com contato,
// segredo ou transcricao sao omitidos inteiros, e nenhum token atravessa.
// Hash comprova integridade da trilha, nunca veracidade do conteudo.

import type { AcaoSetor, DecisaoOperacional } from './decisao.js';
import { verificarCadeia, type VerificacaoCadeia } from './chain.js';
import { estadoEntrega, type EstadoEntrega } from './entrega.js';
import { payloadPublico } from './comprovante.js';
import { documentoComprovaEntrega, camposDoDocumento, eventoEDocumento } from './evidencia.js';
import { CAMPOS_VIGIADOS, FONTES_DOCUMENTO, TIPOS_DOCUMENTO, type CamposObservados, type Caso, type Evento, type Parte } from './model.js';

export interface EventoDossie {
  seq: number;
  tipo: string;
  ts: string;
  hash: string;
  prevHash: string;
  resumo: string;
  payload?: Record<string, unknown>;
  payloadOmitido?: true;
}

// Visao de decisao/acao do dossie: somente os campos permitidos na fronteira
// de leitura. Ids internos de workspace nunca sao necessarios aqui.
export interface DecisaoDossie {
  id: string;
  tipo: DecisaoOperacional['tipo'];
  motivo: string;
  autor: string;
  setor: Parte;
  prazo: string | null;
  estado: DecisaoOperacional['estado'];
  evidencias: string[];
  campoConfirmado?: DecisaoOperacional['campoConfirmado'];
  valorConfirmado?: unknown;
  criadoEm: string;
}

export interface AcaoDossie {
  id: string;
  decisaoId: string;
  setor: Parte;
  autor: string;
  motivo: string;
  prazo: string | null;
  estado: AcaoSetor['estado'];
  evidenciaHash: string | null;
  cienteEm: string | null;
  cientePor: string | null;
  concluidaEm: string | null;
  concluidoPor: string | null;
}

// Declaracao de um documento recebido: quem disse, o que e quando — a base
// da leitura "fontes e valores" do dossie. Campos vigiados sao operacionais
// (status, datas, peso, volumes), nunca texto livre de contato.
export interface DeclaracaoDossie {
  seq: number;
  tipo: string;
  fonte: string;
  ts: string;
  campos: CamposObservados;
  comprovaEntrega: boolean;
}

export interface DocumentoDossie {
  seq: number;
  tipo: string;
  fonte: string;
  ts: string;
  rotulo: string;
}

export interface DossieCaso {
  caso: Caso;
  problema: string;
  narrativa: string[];
  declaracoes: DeclaracaoDossie[];
  documentos: DocumentoDossie[];
  pendencias: string[];
  entrega: EstadoEntrega;
  integridade: {
    cadeia: VerificacaoCadeia;
    veracidade: 'nao_comprovada_pela_integridade';
    explicacao: string;
  };
  decisoes: DecisaoDossie[];
  acoes: AcaoDossie[];
  trilha: EventoDossie[];
}

const RE_EMAIL = /[^\s@<>"',;:()]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const RE_TELEFONE = /(?<!\d)(?:\+\d{1,3}[\s.-]?)?\(?\d{2}\)?[\s.-]?\d{4,5}[\s.-]?\d{4}(?!\d)/g;

// Redacao de texto livre na fronteira publica: e-mail e telefone viram
// marcadores, o resto da frase sobrevive. Nao e classificador de segredo —
// segredo e contato estruturado nem entram no DTO, ficam fora por desenho.
export function redigirTextoPublico(texto: string): string {
  return texto.replace(RE_EMAIL, '[e-mail redigido]').replace(RE_TELEFONE, '[telefone redigido]');
}

function contemChaveSensivel(valor: unknown): boolean {
  if (Array.isArray(valor)) return valor.some(contemChaveSensivel);
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>).some(([k, v]) => {
      const chave = k.toLowerCase();
      return ['token', 'segredo', 'senha', 'authorization'].some((sensivel) => chave.includes(sensivel)) || contemChaveSensivel(v);
    });
  }
  return false;
}

// Redacao estrutural: remove chaves secretas e reusa o filtro de contato do
// comprovante. Quando resta qualquer segredo, o payload inteiro e omitido —
// redacao parcial de hash não autoriza escrita e ainda vaza contexto.
export function payloadCompartilhavel(ev: Pick<Evento, 'tipo' | 'payload'>): Record<string, unknown> | null {
  if (!payloadPublico(ev) || contemChaveSensivel(ev.payload)) return null;
  return ev.payload;
}

function resumoEvento(ev: Evento): string {
  const p = ev.payload as { casoId?: unknown; motivo?: unknown; campo?: unknown; setor?: unknown };
  switch (ev.tipo) {
    case 'divergencia': return `Divergência registrada em ${String(p.campo ?? 'campo desconhecido')}.`;
    case 'pendencia_aberta': return `Pendência aberta: ${rotuloMotivoPendencia(String(p.motivo ?? 'motivo desconhecido'))}.`;
    case 'caso_atribuido': return 'Caso atribuído a um responsável.';
    case 'caso_resolvido': return 'Caso concluído.';
    case 'caso_reaberto': return 'Caso reaberto.';
    case 'caso_resposta_parceiro': return 'Resposta do parceiro registrada.';
    case 'decisao_registrada': return `Decisão humana registrada para ${String(p.setor ?? 'setor desconhecido')}.`;
    case 'decisao_concluida': return 'Decisão humana concluída.';
    case 'decisao_cancelada': return 'Decisão humana cancelada.';
    case 'acao_setor': return `Ação operacional criada para ${String(p.setor ?? 'setor desconhecido')}.`;
    case 'acao_ciencia': return 'Ciência da ação registrada.';
    case 'acao_concluida': return 'Ação concluída com evidência registrada quando exigida.';
    case 'comprovante_vinculado': return 'Comprovante válido vinculado ao caso.';
    default: return `Evento ${ev.tipo} registrado.`;
  }
}

// Motivos de pendencia em linguagem de operacao; codigo desconhecido passa
// cru porque a honestidade do rotulo vale mais que a aparencia.
export function rotuloMotivoPendencia(motivo: string): string {
  switch (motivo) {
    case 'entrega_sem_confirmacao': return 'entrega declarada sem comprovante';
    case 'sem_atualizacao': return 'sem atualização da transportadora';
    default: return motivo.replaceAll('_', ' ');
  }
}

export function problemaDoCaso(caso: Caso): string {
  if (caso.origem === 'divergencia') return `Divergência em ${caso.divergencia?.campo ?? 'campo desconhecido'}`;
  return `Pendência: ${rotuloMotivoPendencia(caso.pendencia?.motivo ?? 'motivo desconhecido')}`;
}

const ROTULO_DOC: Record<string, string> = {
  nfe: 'NF-e',
  cte: 'CT-e',
  cce: 'Carta de correção',
  cancelamento: 'Cancelamento',
  planilha: 'Planilha operacional',
  pdf: 'Documento PDF',
  status_declarado: 'Declaração de status',
};

function fonteDoDocumento(ev: Evento): string {
  const fonte = (ev.payload as { fonte?: unknown }).fonte;
  // Fonte e vocabulario fechado, nao texto livre. Valor inesperado vira
  // 'desconhecida' em vez de atravessar uma string potencialmente sensivel.
  return typeof fonte === 'string' && (FONTES_DOCUMENTO as readonly string[]).includes(fonte) ? fonte : 'desconhecida';
}

// Campos declarados no dossie publico sao DTO explicito dos campos
// operacionais vigiados. Mesmo que um evento malformado traga chave extra em
// `campos`, ela nao atravessa; strings operacionais passam pela mesma
// redacao de contato do restante do dossie.
function camposDoDossie(campos: CamposObservados, compartilhado: boolean): CamposObservados {
  if (!compartilhado) return campos;
  const out: CamposObservados = {};
  for (const campo of CAMPOS_VIGIADOS) {
    const valor = campos[campo];
    if (valor === undefined) continue;
    if (campo === 'pesoTotal' || campo === 'volumes') {
      if (typeof valor === 'number' && Number.isFinite(valor)) out[campo] = valor;
    } else if (typeof valor === 'string') {
      out[campo] = redigirTextoPublico(valor);
    }
  }
  return out;
}

function declaracoesDoDossie(eventos: readonly Evento[], compartilhado: boolean): DeclaracaoDossie[] {
  const docs = new Set<string>(TIPOS_DOCUMENTO);
  return eventos
    .filter((ev) => docs.has(ev.tipo))
    .map((ev) => ({
      seq: ev.seq ?? 0,
      tipo: ev.tipo,
      fonte: fonteDoDocumento(ev),
      ts: ev.ts,
      campos: camposDoDossie(camposDoDocumento(ev), compartilhado),
      comprovaEntrega: documentoComprovaEntrega(ev),
    }));
}

function documentosDoDossie(eventos: readonly Evento[]): DocumentoDossie[] {
  return eventos.filter(eventoEDocumento).map((ev) => ({
    seq: ev.seq ?? 0,
    tipo: ev.tipo,
    fonte: fonteDoDocumento(ev),
    ts: ev.ts,
    rotulo: ROTULO_DOC[ev.tipo] ?? `Documento ${ev.tipo}`,
  }));
}

// Pendencias em linguagem de operacao: o que ainda falta para o caso andar.
function pendenciasDoDossie(
  caso: Caso,
  entrega: EstadoEntrega,
  decisoes: readonly DecisaoDossie[],
  acoes: readonly AcaoDossie[],
): string[] {
  if (caso.status === 'resolvido') return [];
  const out: string[] = [];
  if (entrega.comprovantePendente) {
    out.push(
      entrega.documentoProbatorioPendenteVinculo
        ? 'Comprovante de entrega pendente neste caso: existe documento no pedido, ainda não vinculado/validado neste caso.'
        : 'Comprovante de entrega pendente: ainda não há documento recebido neste pedido apto a ser validado como prova.',
    );
  }
  const pendentes = decisoes.filter((d) => d.estado === 'registrada' || d.estado === 'em_andamento');
  if (pendentes.length > 0) out.push(pendentes.length === 1 ? 'Há uma decisão humana pendente.' : `Há ${pendentes.length} decisões humanas pendentes.`);
  for (const a of acoes.filter((x) => x.estado === 'pendente' || x.estado === 'ciente')) {
    out.push(`Ação ${a.estado === 'ciente' ? 'com ciência registrada, aguardando conclusão' : 'pendente'} para ${a.setor}: ${a.motivo}`);
  }
  return out;
}

function paraDecisaoDossie(d: DecisaoOperacional, redigir: (s: string) => string): DecisaoDossie {
  const out: DecisaoDossie = {
    id: d.id,
    tipo: d.tipo,
    motivo: redigir(d.motivo),
    autor: redigir(d.autor),
    setor: d.setor,
    prazo: d.prazo,
    estado: d.estado,
    evidencias: [...d.evidencias],
    criadoEm: d.criadoEm,
  };
  if (d.campoConfirmado) out.campoConfirmado = d.campoConfirmado;
  if (d.valorConfirmado !== undefined) out.valorConfirmado = typeof d.valorConfirmado === 'string' ? redigir(d.valorConfirmado) : d.valorConfirmado;
  return out;
}

function paraAcaoDossie(a: AcaoSetor, redigir: (s: string) => string): AcaoDossie {
  return {
    id: a.id,
    decisaoId: a.decisaoId,
    setor: a.setor,
    autor: redigir(a.autor),
    motivo: redigir(a.motivo),
    prazo: a.prazo,
    estado: a.estado,
    evidenciaHash: a.evidenciaHash,
    cienteEm: a.cienteEm,
    cientePor: a.cientePor === null ? null : redigir(a.cientePor),
    concluidaEm: a.concluidaEm,
    concluidoPor: a.concluidoPor === null ? null : redigir(a.concluidoPor),
  };
}

// Caso na fronteira publica: mesma forma, texto livre redigido. O token do
// parceiro nunca entra na projecao, entao nao ha o que vazar por aqui.
function casoCompartilhavel(caso: Caso): Caso {
  const c: Caso = { ...caso };
  // A rota injeta workspaceId na projecao interna para autorizacao. Na copia
  // compartilhavel ele sai antes de qualquer serializacao: id interno nao e
  // dado do caso e nao pertence a fronteira publica.
  delete c.workspaceId;
  if (c.resolucao !== undefined) c.resolucao = redigirTextoPublico(c.resolucao);
  if (c.pendencia?.detalhe !== undefined) c.pendencia = { motivo: c.pendencia.motivo, detalhe: redigirTextoPublico(c.pendencia.detalhe) };
  if (c.ultimaRespostaParceiro?.texto !== undefined) {
    c.ultimaRespostaParceiro = { ...c.ultimaRespostaParceiro, texto: redigirTextoPublico(c.ultimaRespostaParceiro.texto) };
  }
  if (c.divergencia) {
    c.divergencia = {
      ...c.divergencia,
      valorA: typeof c.divergencia.valorA === 'string' ? redigirTextoPublico(c.divergencia.valorA) : c.divergencia.valorA,
      valorB: typeof c.divergencia.valorB === 'string' ? redigirTextoPublico(c.divergencia.valorB) : c.divergencia.valorB,
    };
  }
  return c;
}

export function montarDossie(input: {
  caso: Caso;
  eventos: Evento[];
  decisoes: DecisaoOperacional[];
  acoes: AcaoSetor[];
  compartilhado?: boolean;
}): DossieCaso {
  const redigir = input.compartilhado ? redigirTextoPublico : (s: string): string => s;
  const trilha = input.eventos.map((ev) => {
    const payload = input.compartilhado ? payloadCompartilhavel(ev) : ev.payload;
    return {
      seq: ev.seq ?? 0,
      tipo: ev.tipo,
      ts: ev.ts,
      hash: ev.hash,
      prevHash: ev.prevHash,
      resumo: redigir(resumoEvento(ev)),
      ...(payload ? { payload } : { payloadOmitido: true as const }),
    };
  });
  const entrega = estadoEntrega(input.eventos, input.caso.id);
  const decisoes = input.decisoes.map((d) => paraDecisaoDossie(d, redigir));
  const acoes = input.acoes.map((a) => paraAcaoDossie(a, redigir));
  const caso = input.compartilhado ? casoCompartilhavel(input.caso) : input.caso;
  return {
    caso,
    problema: problemaDoCaso(caso),
    narrativa: trilha
      .filter((e) => ['divergencia', 'pendencia_aberta', 'caso_atribuido', 'caso_resolvido', 'caso_reaberto', 'decisao_registrada', 'acao_concluida', 'comprovante_vinculado'].includes(e.tipo))
      .map((e) => `${e.ts}: ${e.resumo}`),
    declaracoes: declaracoesDoDossie(input.eventos, input.compartilhado === true),
    documentos: documentosDoDossie(input.eventos),
    pendencias: pendenciasDoDossie(caso, entrega, decisoes, acoes).map(redigir),
    entrega,
    integridade: {
      cadeia: verificarCadeia(input.eventos),
      veracidade: 'nao_comprovada_pela_integridade',
      explicacao: 'Hash e âncora comprovam que a trilha não foi alterada; não comprovam que a declaração era verdadeira.',
    },
    decisoes,
    acoes,
    trilha,
  };
}
