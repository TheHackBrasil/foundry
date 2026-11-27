// Leitura defensiva do contrato da demo: os campos de topo são fixos, mas o
// objeto de estado é costurado por outra frente. A UI extrai sem inventar.

import type { DemoAcao, DemoCenarioResposta, DemoPasso, DemoQuota } from './api.ts';

export function estadoInternoDemo(cenario: DemoCenarioResposta | null): Record<string, unknown> | null {
  if (!cenario) return null;
  const interno = cenario.estado['cenario'];
  if (interno !== null && typeof interno === 'object') return interno as Record<string, unknown>;
  return cenario.estado as Record<string, unknown>;
}

export function passosDoCenario(cenario: DemoCenarioResposta | null): DemoPasso[] {
  if (!cenario) return [];
  if (Array.isArray(cenario.passos)) return cenario.passos;
  const interno = estadoInternoDemo(cenario);
  return Array.isArray(interno?.['passos']) ? (interno['passos'] as DemoPasso[]) : [];
}

export function rotuloProximaAcao(acao: DemoAcao | string | null | undefined): string {
  if (!acao) return 'Demonstração concluída';
  if (typeof acao === 'string') return acao;
  return String(acao.titulo ?? acao.etapa ?? 'Próximo passo da demonstração');
}

export function rotuloPasso(passo: DemoPasso, indice: number): string {
  return String(passo.resumo ?? passo.etapa ?? `Passo ${indice + 1} da demonstração`);
}

export function consumoQuota(quota: DemoQuota | undefined, estado: Record<string, unknown> | undefined): string | null {
  if (!quota) return null;
  const consumo = estado?.['consumo'] as Record<string, unknown> | undefined;
  const partes = (['passos', 'documentos', 'eventos'] as const)
    .filter((k) => typeof quota[k] === 'number')
    .map((k) => (typeof consumo?.[k] === 'number' ? `${k} ${consumo[k]}/${quota[k]}` : `${k} até ${quota[k]}`));
  return partes.length > 0 ? partes.join(' · ') : null;
}

export function relogioSimulado(passo: DemoPasso): string | null {
  const r = passo.relogio;
  if (!r) return null;
  const fator = typeof r.fator === 'number' ? `, fator ${r.fator}×` : '';
  return `relógio simulado${fator}`;
}
