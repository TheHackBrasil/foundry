// Semantica de entrega (spec 0020): declaracao, ciencia e comprovacao sao
// fatos distintos. Nenhum deles e reescrito; a projecao le a trilha.

import type { CamposObservados, Evento } from './model.js';
import { documentoComprovaEntrega } from './evidencia.js';

export interface EstadoEntrega {
  declarada: boolean;
  declaradaEm: string | null;
  ciencia: boolean;
  cienciaEm: string | null;
  comprovada: boolean;
  comprovadaEm: string | null;
  evidenciaHash: string | null;
  comprovantePendente: boolean;
  // O documento pertence ao pedido; a validacao probatoria pertence ao caso.
  // Um candidato documental existente nunca fecha nem comprova outro caso.
  documentoProbatorioPedido: boolean;
  documentoProbatorioPendenteVinculo: boolean;
}

function campos(ev: Evento): CamposObservados {
  return ((ev.payload as { campos?: CamposObservados }).campos ?? {}) as CamposObservados;
}

export function eventoDeclaraEntrega(ev: Evento): boolean {
  return campos(ev).status === 'entregue';
}

export function eventoComprovanteValido(ev: Evento, casoId?: string): boolean {
  if (ev.tipo !== 'comprovante_vinculado') return false;
  const p = ev.payload as { casoId?: unknown; valido?: unknown; evidenciaHash?: unknown };
  return (
    p.valido === true &&
    typeof p.evidenciaHash === 'string' &&
    /^[0-9a-f]{64}$/.test(p.evidenciaHash) &&
    (casoId === undefined || p.casoId === casoId)
  );
}

// Ciencia e so o registro de que alguem ficou ciente. Confirmacao do parceiro
// tambem e ciencia/declaracao, nunca prova documental.
export function estadoEntrega(eventos: readonly Evento[], casoId: string): EstadoEntrega {
  let declaradaEm: string | null = null;
  let cienciaEm: string | null = null;
  let comprovadaEm: string | null = null;
  let evidenciaHash: string | null = null;
  for (const ev of eventos) {
    const p = ev.payload as { casoId?: unknown; evidenciaHash?: unknown };
    if (eventoDeclaraEntrega(ev)) declaradaEm ??= ev.ts;
    if ((ev.tipo === 'acao_ciencia' || ev.tipo === 'caso_resposta_parceiro') && p.casoId === casoId) cienciaEm ??= ev.ts;
    if (eventoComprovanteValido(ev, casoId)) {
      comprovadaEm ??= ev.ts;
      evidenciaHash ??= typeof p.evidenciaHash === 'string' ? p.evidenciaHash : null;
    }
  }
  const documentoProbatorioPedido = eventos.some(documentoComprovaEntrega);
  return {
    declarada: declaradaEm !== null,
    declaradaEm,
    ciencia: cienciaEm !== null,
    cienciaEm,
    comprovada: comprovadaEm !== null,
    comprovadaEm,
    evidenciaHash,
    comprovantePendente: declaradaEm !== null && comprovadaEm === null,
    documentoProbatorioPedido,
    documentoProbatorioPendenteVinculo: documentoProbatorioPedido && comprovadaEm === null,
  };
}

export function entregaComprovadaAntes(eventos: readonly Evento[], casoId: string, seqExclusiva: number): boolean {
  return eventos.some((ev) => (ev.seq ?? 0) < seqExclusiva && eventoComprovanteValido(ev, casoId));
}
