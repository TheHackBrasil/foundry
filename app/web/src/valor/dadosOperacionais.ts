// Controles dos dados operacionais (spec 0020, RF6): cada campo tem formato
// proprio e a pessoa nunca digita JSON nem texto arbitrario no lugar do
// controle correto. Estas funcoes puras montam o valor que a API normaliza
// e descrevem o valor persistido em linguagem de operacao.

import type { CampoOperacional } from '../../../shared/decisao.ts';

export interface EstadoControlesCampo {
  inicioJanela: string;
  fimJanela: string;
  prazoResposta: string;
  toleranciaQuantidade: string;
  toleranciaUnidade: 'minutos' | 'horas' | 'dias';
  responsavel: string;
}

export const estadoInicialControles: EstadoControlesCampo = {
  inicioJanela: '',
  fimJanela: '',
  prazoResposta: '',
  toleranciaQuantidade: '',
  toleranciaUnidade: 'minutos',
  responsavel: '',
};

function isoDeInputLocal(v: string): string | null {
  if (!v) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

// Devolve o valor confirmado pronto para a API ou uma mensagem de erro em
// portugues quando o controle esta incompleto. O servidor valida de novo —
// aqui a funcao e so montagem honesta do controle.
export function montarValorConfirmado(
  campo: CampoOperacional,
  controles: EstadoControlesCampo,
): { ok: true; valor: unknown } | { ok: false; erro: string } {
  switch (campo) {
    case 'janelaRecebimento': {
      const inicio = isoDeInputLocal(controles.inicioJanela);
      const fim = isoDeInputLocal(controles.fimJanela);
      if (!inicio && !fim) return { ok: false, erro: 'Informe ao menos o início ou o fim da janela de recebimento.' };
      if ((controles.inicioJanela && !inicio) || (controles.fimJanela && !fim)) return { ok: false, erro: 'Data da janela inválida.' };
      return { ok: true, valor: { inicio, fim } };
    }
    case 'prazoResposta': {
      const prazo = isoDeInputLocal(controles.prazoResposta);
      if (!prazo) return { ok: false, erro: 'Informe a data e hora do prazo de resposta operacional.' };
      return { ok: true, valor: prazo };
    }
    case 'tolerancia': {
      const quantidade = Number(controles.toleranciaQuantidade);
      if (!Number.isFinite(quantidade) || quantidade <= 0) return { ok: false, erro: 'Informe a quantidade da tolerância com a unidade ao lado.' };
      return { ok: true, valor: { quantidade, unidade: controles.toleranciaUnidade } };
    }
    case 'responsavel': {
      const nome = controles.responsavel.trim();
      if (!nome) return { ok: false, erro: 'Informe o nome do responsável operacional.' };
      return { ok: true, valor: nome };
    }
  }
}

function momentoCurto(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

// Leitura dos dados conhecidos: janela vira periodo, tolerancia vira tempo
// com unidade, nunca "[object Object]" nem JSON cru.
export function descreverDadoOperacional(campo: CampoOperacional, valor: unknown): string {
  if (valor === null || valor === undefined) return 'desconhecido';
  if (campo === 'janelaRecebimento' && typeof valor === 'object' && !Array.isArray(valor)) {
    const o = valor as { inicio?: unknown; fim?: unknown };
    const inicio = typeof o.inicio === 'string' ? momentoCurto(o.inicio) : null;
    const fim = typeof o.fim === 'string' ? momentoCurto(o.fim) : null;
    if (inicio && fim) return `das ${inicio} às ${fim}`;
    if (inicio) return `a partir das ${inicio}`;
    if (fim) return `até as ${fim}`;
    return 'desconhecido';
  }
  if (campo === 'tolerancia' && typeof valor === 'object' && !Array.isArray(valor)) {
    const o = valor as { minutos?: unknown };
    if (typeof o.minutos === 'number' && Number.isFinite(o.minutos)) {
      if (o.minutos % (24 * 60) === 0) return `${o.minutos / (24 * 60)} ${o.minutos === 24 * 60 ? 'dia' : 'dias'}`;
      if (o.minutos % 60 === 0) return `${o.minutos / 60} ${o.minutos === 60 ? 'hora' : 'horas'}`;
      return `${o.minutos} minutos`;
    }
  }
  if (campo === 'prazoResposta' && typeof valor === 'string') return momentoCurto(valor);
  if (typeof valor === 'string') return valor;
  return 'desconhecido';
}

export interface DocumentoSelecionavel {
  hash: string;
  seq: number;
  tipo: string;
  fonte: string | null;
  ts: string;
  statusDeclarado: string | null;
  serveComprovanteEntrega: boolean;
}

const ROTULO_TIPO_DOC: Record<string, string> = {
  nfe: 'NF-e',
  cte: 'CT-e',
  cce: 'Carta de correção',
  cancelamento: 'Cancelamento',
  planilha: 'Planilha operacional',
  pdf: 'Documento PDF',
  status_declarado: 'Declaração de status',
};

const ROTULO_FONTE_DOC: Record<string, string> = {
  nfe: 'NF-e recebida',
  cte: 'CT-e recebido',
  cce: 'carta de correção',
  planilha: 'planilha',
  pdf: 'PDF enviado',
  imap: 'e-mail',
  manual: 'registro manual',
  email_transportadora: 'e-mail da transportadora',
  whatsapp_transportadora: 'WhatsApp da transportadora',
  ligacao_transportadora: 'ligação da transportadora',
};

// Rotulo da opcao de selecao: nome/tipo/fonte/data do documento, nunca os
// 64 caracteres do hash como primeira leitura.
export function rotuloDocumentoSelecionavel(doc: DocumentoSelecionavel): string {
  const tipo = ROTULO_TIPO_DOC[doc.tipo] ?? doc.tipo;
  const fonte = doc.fonte ? (ROTULO_FONTE_DOC[doc.fonte] ?? doc.fonte) : 'fonte desconhecida';
  const status = doc.statusDeclarado ? ` · declara ${doc.statusDeclarado.replaceAll('_', ' ')}` : '';
  return `${tipo} · ${fonte} · ${momentoCurto(doc.ts)}${status}`;
}
