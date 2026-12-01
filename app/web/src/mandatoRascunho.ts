// Rascunho da proposta interativa de mandato: sobrevive à troca de rota na
// mesma aba, sem guardar credencial. A chave por pedido evita misturar
// pedidos; a referência de último rascunho alimenta o cartão em Mandatos.

import type {
  EstadoPropostaMandato,
  EtapaWizardMandato,
  PropostaMandatoDados,
} from './components/genui/BlocoPropostaMandato.tsx';
import type { MandatoDetalhe } from './mandatoAutonomia.ts';

export interface RascunhoMandatoIA {
  versao: 1;
  pedidoId: string;
  proposta: PropostaMandatoDados;
  etapa: EtapaWizardMandato;
  estado: EstadoPropostaMandato;
  detalhe: MandatoDetalhe | null;
  atualizadoEm: string;
}

const PREFIXO = 'forseti:mandato-rascunho:v1:';
const CHAVE_ULTIMO = `${PREFIXO}ultimo`;

function storagePadrao(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function chave(pedidoId: string): string {
  return `${PREFIXO}${encodeURIComponent(pedidoId)}`;
}

function rascunhoValido(valor: unknown): RascunhoMandatoIA | null {
  if (!valor || typeof valor !== 'object') return null;
  const r = valor as Partial<RascunhoMandatoIA>;
  if (r.versao !== 1 || typeof r.pedidoId !== 'string' || !r.pedidoId) return null;
  if (!r.proposta || typeof r.proposta !== 'object') return null;
  if (r.etapa !== 1 && r.etapa !== 2 && r.etapa !== 3) return null;
  if (!['proposto', 'criado_pendente_aprovacao', 'aprovado', 'recusado'].includes(String(r.estado))) return null;
  return { ...(r as RascunhoMandatoIA), detalhe: r.detalhe ?? null };
}

export function guardarRascunhoMandato(rascunho: Omit<RascunhoMandatoIA, 'versao' | 'atualizadoEm'>, storage: Storage | null = storagePadrao()): void {
  if (!storage) return;
  const completo: RascunhoMandatoIA = {
    ...rascunho,
    versao: 1,
    atualizadoEm: new Date().toISOString(),
  };
  try {
    storage.setItem(chave(completo.pedidoId), JSON.stringify(completo));
    storage.setItem(CHAVE_ULTIMO, completo.pedidoId);
  } catch {
    // Sem quota ou storage bloqueado: a conversa continua, só sem retomada.
  }
}

export function lerRascunhoMandato(pedidoId: string, storage: Storage | null = storagePadrao()): RascunhoMandatoIA | null {
  if (!storage) return null;
  try {
    const bruto = storage.getItem(chave(pedidoId));
    return bruto ? rascunhoValido(JSON.parse(bruto)) : null;
  } catch {
    return null;
  }
}

export function lerUltimoRascunhoMandato(storage: Storage | null = storagePadrao()): RascunhoMandatoIA | null {
  if (!storage) return null;
  try {
    const pedidoId = storage.getItem(CHAVE_ULTIMO);
    return pedidoId ? lerRascunhoMandato(pedidoId, storage) : null;
  } catch {
    return null;
  }
}

export function limparRascunhoMandato(pedidoId: string, storage: Storage | null = storagePadrao()): void {
  if (!storage) return;
  try {
    storage.removeItem(chave(pedidoId));
    if (storage.getItem(CHAVE_ULTIMO) === pedidoId) storage.removeItem(CHAVE_ULTIMO);
  } catch {
    // Falha de storage não pode impedir a decisão do operador.
  }
}
