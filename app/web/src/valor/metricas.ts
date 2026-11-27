// Drill-down auditável: o servidor ainda emite rotas no alias histórico
// #/operacao?pedido=...&caso=...; a web publica o formato canônico de casos.

import type { MetricaAuditavel } from '../../../shared/metricas-operacionais.ts';
import { linkCaso } from '../operacao/dominio.ts';

export function rotaDrilldownCanonico(rota: string): string {
  if (!rota.startsWith('#/operacao?') && !rota.startsWith('#/casos?')) return rota;
  const q = rota.slice(rota.indexOf('?') + 1);
  const params = new URLSearchParams(q);
  const caso = params.get('caso');
  if (caso) return linkCaso(caso);
  const pedido = params.get('pedido');
  if (pedido) return `#/pedido/${encodeURIComponent(pedido)}`;
  return '#/casos';
}

export function rotuloOrigem(origem: 'real' | 'seed' | 'demonstracao'): string {
  if (origem === 'real') return 'real';
  if (origem === 'seed') return 'exemplo público';
  return 'demonstração sintética';
}

export function proporComposicaoVisivel(metrica: MetricaAuditavel, limite = 8): { visiveis: MetricaAuditavel['composicao']; restantes: number } {
  const visiveis = metrica.composicao.slice(0, limite);
  return { visiveis, restantes: Math.max(0, metrica.composicao.length - visiveis.length) };
}
