// Ciclo de consequencia e decisao operacional (spec 0020, RF6-RF13). Tipos
// compartilhados entre API, store e projecoes; validacao fica explicita.

import type { Parte } from './model.js';

export const CAMPOS_OPERACIONAIS = ['janelaRecebimento', 'responsavel', 'prazoResposta', 'tolerancia'] as const;
export type CampoOperacional = (typeof CAMPOS_OPERACIONAIS)[number];

export type FonteDadoOperacional = 'documento' | 'regra_configurada' | 'confirmacao_humana' | 'desconhecida';

export interface DadoOperacional {
  campo: CampoOperacional;
  valor: unknown;
  fonte: FonteDadoOperacional;
  autor: string | null;
  confirmadoEm: string | null;
  atualizadoEm: string;
}

export const TIPOS_DECISAO = [
  'confirmacao_campo',
  'pedido_correcao',
  'solicitacao_comprovante',
  'encaminhamento_responsavel',
] as const;
export type TipoDecisaoOperacional = (typeof TIPOS_DECISAO)[number];

export type EstadoDecisao = 'registrada' | 'em_andamento' | 'concluida' | 'cancelada';
export type EstadoAcaoSetor = 'pendente' | 'ciente' | 'concluida' | 'cancelada';

export interface DecisaoOperacional {
  id: string;
  workspaceId: string;
  pedidoId: string;
  casoId: string;
  tipo: TipoDecisaoOperacional;
  motivo: string;
  autor: string;
  setor: Parte;
  prazo: string | null;
  estado: EstadoDecisao;
  evidencias: string[];
  campoConfirmado?: CampoOperacional;
  valorConfirmado?: unknown;
  criadoEm: string;
  atualizadoEm: string;
}

export interface AcaoSetor {
  id: string;
  decisaoId: string;
  workspaceId: string;
  pedidoId: string;
  casoId: string;
  setor: Parte;
  autor: string;
  motivo: string;
  prazo: string | null;
  estado: EstadoAcaoSetor;
  evidenciaHash: string | null;
  cienteEm: string | null;
  cientePor: string | null;
  concluidaEm: string | null;
  concluidoPor: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface NovaDecisaoInput {
  tipo: TipoDecisaoOperacional;
  motivo: string;
  autor: string;
  setor: Parte;
  prazo?: string | null;
  evidencias?: string[];
  campoConfirmado?: CampoOperacional;
  valorConfirmado?: unknown;
  acoes?: Array<{ setor: Parte; motivo?: string; prazo?: string | null }>;
}

export function textoObrigatorio(v: unknown, campo: string, max = 500): string {
  if (typeof v !== 'string' || v.trim().length === 0) throw new Error(`${campo} obrigatorio`);
  const s = v.trim();
  if (s.length > max) throw new Error(`${campo} excede ${max} caracteres`);
  return s;
}

export function isoOpcional(v: unknown, campo: string): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) throw new Error(`${campo} invalido`);
  return new Date(v).toISOString();
}

export function validarTipoDecisao(v: unknown): TipoDecisaoOperacional {
  if (typeof v === 'string' && (TIPOS_DECISAO as readonly string[]).includes(v)) return v as TipoDecisaoOperacional;
  throw new Error('tipo de decisao invalido');
}

export function validarCampoOperacional(v: unknown): CampoOperacional {
  if (typeof v === 'string' && (CAMPOS_OPERACIONAIS as readonly string[]).includes(v)) return v as CampoOperacional;
  throw new Error('campo operacional invalido');
}

// Ciencia nunca prova conclusao. Conclusao de acao exige evidencia quando a
// decisao pede comprovante; outros tipos aceitam evidencia opcional.
export function conclusaoExigeEvidencia(tipo: TipoDecisaoOperacional): boolean {
  return tipo === 'solicitacao_comprovante';
}

// ---------------------------------------------------------------------------
// Valores dos campos operacionais (spec 0020, RF6): cada campo tem formato
// proprio e o servidor normaliza/valida — texto arbitrario ou JSON digitado
// pela pessoa nunca e exigido nem aceito no lugar do controle correto.

export interface JanelaOperacional {
  inicio: string | null;
  fim: string | null;
}

export interface ToleranciaOperacional {
  minutos: number;
}

export const UNIDADES_TOLERANCIA = ['minutos', 'horas', 'dias'] as const;
export type UnidadeTolerancia = (typeof UNIDADES_TOLERANCIA)[number];

const MINUTOS_POR_UNIDADE: Record<UnidadeTolerancia, number> = { minutos: 1, horas: 60, dias: 24 * 60 };
// Teto de 90 dias: tolerancia maior e erro de digitacao, nao regra real.
const TOLERANCIA_MAX_MINUTOS = 90 * 24 * 60;

function isoOuNulo(v: unknown, campo: string): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) throw new Error(`${campo} precisa ser data/hora valida`);
  return new Date(v).toISOString();
}

function normalizarJanela(v: unknown): JanelaOperacional {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    throw new Error('janela de recebimento precisa ser um período com início e fim');
  }
  const o = v as Record<string, unknown>;
  const inicio = isoOuNulo(o['inicio'], 'início da janela');
  const fim = isoOuNulo(o['fim'], 'fim da janela');
  if (inicio === null && fim === null) throw new Error('informe ao menos o início ou o fim da janela');
  if (inicio !== null && fim !== null && Date.parse(inicio) >= Date.parse(fim)) {
    throw new Error('o início da janela precisa ser anterior ao fim');
  }
  return { inicio, fim };
}

function normalizarTolerancia(v: unknown): ToleranciaOperacional {
  let minutos: number | null = null;
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (typeof o['minutos'] === 'number' && Number.isFinite(o['minutos'])) {
      minutos = o['minutos'];
    } else if (typeof o['quantidade'] === 'number' && Number.isFinite(o['quantidade'])) {
      const unidade = typeof o['unidade'] === 'string' && (UNIDADES_TOLERANCIA as readonly string[]).includes(o['unidade'])
        ? (o['unidade'] as UnidadeTolerancia)
        : null;
      if (!unidade) throw new Error('unidade da tolerância precisa ser minutos, horas ou dias');
      minutos = o['quantidade'] * MINUTOS_POR_UNIDADE[unidade];
    }
  }
  if (minutos === null || !Number.isFinite(minutos) || minutos <= 0 || minutos > TOLERANCIA_MAX_MINUTOS) {
    throw new Error('tolerância precisa ter quantidade positiva e unidade clara (até 90 dias)');
  }
  return { minutos: Math.round(minutos) };
}

// Normaliza o valor confirmado conforme o campo. Devolve o valor canonico
// que o store persiste e a fila consome; lanca Error com mensagem clara
// quando o formato nao serve — quem chama converte em 400/422.
export function normalizarValorCampoOperacional(campo: CampoOperacional, valor: unknown): unknown {
  switch (campo) {
    case 'janelaRecebimento':
      return normalizarJanela(valor);
    case 'prazoResposta': {
      const iso = isoOuNulo(valor, 'prazo de resposta');
      if (iso === null) throw new Error('prazo de resposta precisa ser data/hora valida');
      return iso;
    }
    case 'tolerancia':
      return normalizarTolerancia(valor);
    case 'responsavel':
      return textoObrigatorio(valor, 'responsável', 160);
  }
}
