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
