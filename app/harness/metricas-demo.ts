// Separacao de metricas por origem (spec 0020, T022): funcao pura da
// harness para provar que namespace demo nao entra em resultado operacional
// real. A seed publica fica em faixa propria, como decidido na integracao.

import { metricasDosCasos } from '../shared/casos.js';
import type { Caso, Metricas } from '../shared/model.js';
import { ehNamespaceDemo } from './namespace-demo.js';

export type OrigemMetrica = 'real' | 'demonstracao' | 'seed_publica' | 'desconhecida';

export function origemDoWorkspace(workspace: string | undefined, seedWorkspace = 'seed'): OrigemMetrica {
  if (workspace === undefined || workspace.trim() === '') return 'desconhecida';
  if (ehNamespaceDemo(workspace)) return 'demonstracao';
  if (workspace === seedWorkspace) return 'seed_publica';
  return 'real';
}

export interface CasosPorOrigem {
  real: Caso[];
  demonstracao: Caso[];
  seed_publica: Caso[];
  desconhecida: Caso[];
}

/** Agrupa sem descartar caso sem workspace: origem desconhecida nunca vira real. */
export function separarCasosPorOrigem(casos: readonly Caso[], seedWorkspace = 'seed'): CasosPorOrigem {
  const out: CasosPorOrigem = { real: [], demonstracao: [], seed_publica: [], desconhecida: [] };
  for (const caso of casos) out[origemDoWorkspace(caso.workspaceId, seedWorkspace)].push(caso);
  return out;
}

export interface MetricasAuditaveisPorOrigem {
  origem: OrigemMetrica;
  metricas: Metricas;
  /** Drill-down minimo: os casos que compoem a metrica e a seq de origem. */
  casos: Array<{ casoId: string; pedidoId: string; origemSeq: number }>;
}

/** Calcula metricas reproduziveis por origem. O denominador vem por origem. */
export function metricasPorOrigem(
  casos: readonly Caso[],
  totalPedidosPorOrigem: Partial<Record<OrigemMetrica, number>>,
  seedWorkspace = 'seed',
): MetricasAuditaveisPorOrigem[] {
  const grupos = separarCasosPorOrigem(casos, seedWorkspace);
  return (Object.keys(grupos) as OrigemMetrica[]).map((origem) => ({
    origem,
    metricas: metricasDosCasos(grupos[origem], totalPedidosPorOrigem[origem] ?? 0),
    casos: grupos[origem].map((caso) => ({ casoId: caso.id, pedidoId: caso.pedidoId, origemSeq: caso.origemSeq })),
  }));
}
