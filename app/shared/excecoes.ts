// Identidade canonica da excecao e consolidacao por projecao (spec 0019,
// RF10-RF14). A mesma excecao — contradicao entre fontes, mudanca de uma
// fonte ou pendencia por tempo — tem uma identidade independente da ordem
// das fontes e da seq do evento que a abriu. A projecao agrupa as
// ocorrencias e as recorrencias do caso principal sem reescrever o ledger:
// o historico duplicado permanece, e aparece aqui consolidado.
//
// Escopo: workspace e pedido fazem parte do agrupamento (a identidade e a
// mesma em qualquer pedido, mas excecoes de pedidos distintos nao se
// fundem). O texto da identidade nao expoe pedido nem workspace.

import { TIPOS_DOCUMENTO, type Caso, type Divergencia, type Evento, type FonteDocumento } from './model.js';

const ordenado = (a: FonteDocumento, b: FonteDocumento): [FonteDocumento, FonteDocumento] =>
  a <= b ? [a, b] : [b, a];

// RF10: contradicao usa campo + tipo + par ORDENADO de fontes (a ordem em
// que as fontes chegaram nao muda a identidade); mudanca usa campo + tipo
// + a unica fonte envolvida; pendencia usa so o motivo.
export function identidadeDaDivergencia(d: Pick<Divergencia, 'campo' | 'fonteA' | 'fonteB' | 'tipo'>): string {
  if (d.tipo === 'mudanca' || d.fonteA === d.fonteB) return `mudanca:${d.campo}:${d.fonteA}`;
  const [a, b] = ordenado(d.fonteA, d.fonteB);
  return `contradicao:${d.campo}:${a}|${b}`;
}

export function identidadeDaPendencia(motivo: string): string {
  return `pendencia:${motivo}`;
}

// Identidade do caso ja projetado; o caso sem divergencia nem motivo (nao
// acontece pela projecao) cai numa identidade de pendencia vazia.
export function identidadeDoCaso(caso: Caso): string {
  if (caso.divergencia) return identidadeDaDivergencia(caso.divergencia);
  return identidadeDaPendencia(caso.pendencia?.motivo ?? '');
}

// Identidade do evento de origem, antes de virar caso — a ingestao usa
// para decidir se a excecao nova e ocorrencia de uma ja ativa (RF12).
export function identidadeDaOrigem(ev: Evento): string | undefined {
  if (ev.tipo === 'divergencia') {
    const p = ev.payload as Partial<Divergencia>;
    if (typeof p.campo !== 'string' || typeof p.fonteA !== 'string' || typeof p.fonteB !== 'string') return undefined;
    return identidadeDaDivergencia({
      campo: p.campo as Divergencia['campo'],
      fonteA: p.fonteA as FonteDocumento,
      fonteB: p.fonteB as FonteDocumento,
      tipo: p.tipo,
    });
  }
  if (ev.tipo === 'pendencia_aberta') {
    const motivo = (ev.payload as { motivo?: unknown }).motivo;
    return typeof motivo === 'string' ? identidadeDaPendencia(motivo) : undefined;
  }
  return undefined;
}

export const CASOS_ATIVOS: ReadonlySet<Caso['status']> = new Set(['aberto', 'atribuido', 'contestado']);

// Excecao consolidada (RF11, RF14): o caso principal e a ocorrencia ativa
// mais antiga quando existe — e o caso que exige acao —; sem ativo, a
// ocorrencia mais recente, so historico. Ocorrencias sao casos abertos por
// evento proprio (historico anterior a consolidacao ou janela entre leitura
// e gravacao); recorrencias sao os eventos caso_recorrencia apontados ao
// caso somados as ocorrencias alem da primeira.
export interface Excecao {
  identidade: string;
  pedidoId: string;
  workspaceId?: string;
  principal: Caso;
  ocorrencias: Caso[];
  recorrencias: number;
  exigeAcao: boolean;
}

export function projetarExcecoes(casos: readonly Caso[]): Excecao[] {
  const grupos = new Map<string, Caso[]>();
  for (const c of casos) {
    // workspaceId quando a rota o conhece: o mesmo pedido em workspaces
    // distintos e outra excecao (a identidade e o texto, o escopo e quem ve).
    const chave = `${c.workspaceId ?? ''} ${c.pedidoId} ${identidadeDoCaso(c)}`;
    const g = grupos.get(chave) ?? [];
    g.push(c);
    grupos.set(chave, g);
  }
  const out: Excecao[] = [];
  for (const ocorrencias of grupos.values()) {
    ocorrencias.sort((a, b) => a.origemSeq - b.origemSeq);
    const ativos = ocorrencias.filter((c) => CASOS_ATIVOS.has(c.status));
    const principal = ativos[0] ?? ocorrencias[ocorrencias.length - 1]!;
    out.push({
      identidade: identidadeDoCaso(principal),
      pedidoId: principal.pedidoId,
      ...(principal.workspaceId ? { workspaceId: principal.workspaceId } : {}),
      principal,
      ocorrencias,
      recorrencias: ocorrencias.reduce((n, c) => n + (c.recorrencias ?? 0), ocorrencias.length - 1),
      exigeAcao: ativos.length > 0,
    });
  }
  return out.sort((a, b) => a.principal.origemSeq - b.principal.origemSeq || a.identidade.localeCompare(b.identidade));
}

// Caso que recebe a proxima ocorrencia da excecao (RF12): a mesma escolha
// do principal — ativo mais antigo, senao o mais recente, que a
// caso_recorrencia reabre. Sem candidato, a ingestao abre caso novo.
export function casoDaExcecao(casos: readonly Caso[], identidade: string): Caso | undefined {
  const mesmos = casos.filter((c) => identidadeDoCaso(c) === identidade).sort((a, b) => a.origemSeq - b.origemSeq);
  if (mesmos.length === 0) return undefined;
  return mesmos.find((c) => CASOS_ATIVOS.has(c.status)) ?? mesmos[mesmos.length - 1];
}

// Pendencia so "volta" num episodio novo (RF12): reabrir o caso resolvido
// exige atividade de documento DEPOIS da resolucao — a mesma parada que
// continua parada nao e recorrencia, e a resolucao manual do episodio vale.
export function pendenciaRecorrente(eventos: readonly Evento[], caso: Caso): boolean {
  if (caso.status !== 'resolvido') return false;
  const resolucaoSeq = eventos
    .filter(
      (e) =>
        e.pedidoId === caso.pedidoId &&
        (e.tipo === 'caso_resolvido' || e.tipo === 'caso_resposta_parceiro') &&
        (e.payload as { casoId?: unknown }).casoId === caso.id,
    )
    .reduce((m, e) => Math.max(m, e.seq ?? 0), 0);
  const doc = new Set<string>(TIPOS_DOCUMENTO as readonly string[]);
  return eventos.some((e) => e.pedidoId === caso.pedidoId && doc.has(e.tipo) && (e.seq ?? 0) > resolucaoSeq);
}
