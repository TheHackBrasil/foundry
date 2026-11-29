// Historico da entrada (spec 0020, RF1): as mudancas das ultimas 24 horas
// ficam em superficie secundaria. A fila de trabalho dominante e os
// acompanhamentos sao compostos em prioridade.ts; aqui ficam o tipo
// compartilhado e o historico, com deep link especifico por item.
// O compositor deterministico de insights (spec 0016) volta na uniao sem
// a apresentacao temporizada aposentada na spec 0033: ele alimenta a
// sequencia manual que so abre pelo botao "Ver a apresentacao". Sem LLM:
// zero custo e zero latencia de modelo. Insight sem dado suficiente nao
// entra na sequencia.

import type { AlvoFocoGenUI, Metricas, Parte } from '../../shared/model.ts';
import { estimarCusto } from '../../shared/custo.ts';
import { deduplicarPedidos, type PedidoResumo } from './api.ts';
import { chaveCurta, formatarValor, rotuloCampo, rotuloFonte, rotuloParte } from './format.ts';
import { linkCaso, tituloCaso } from './operacao/dominio.ts';
import type { CasoLista, CobrancaLista } from './operacao/dominio.ts';

export interface ItemMesa {
  id: string;
  titulo: string;
  detalhe: string;
  href: string;
  em?: string;
  // Item ligado a exemplo da demonstração: a ação existe, a escrita é da sessão.
  exemplo?: boolean;
}

export type IdInsight = 'divergencias' | 'atraso' | 'tarefas' | 'risco' | 'excecao';

export interface Insight {
  id: IdInsight;
  titulo: string;
  texto: string;
  // Ancora visual do slide: a metrica do insight em texto curto ("12",
  // "80%", "R$ 1,5 mi"), renderizada em corpo gigante na entrada.
  figura: string;
  // Todo insight leva a um pedido (decisao 3 da spec); o foco dentro do
  // painel so existe quando a fonte tem um alvo exato (AlvoFocoGenUI).
  pedidoId: string;
  foco?: AlvoFocoGenUI;
  // A7: agregado financeiro e estimativa declarada, nunca custo medido.
  simulacao?: boolean;
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

const FMT_BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

// Figura de risco curta o bastante para o corpo gigante: cheio ate 9.999,
// compacto acima ("R$ 1,5 mi" em vez de "R$ 1.514.400").
const FMT_BRL_COMPACTO = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const figuraRisco = (total: number): string =>
  total >= 10_000 ? FMT_BRL_COMPACTO.format(total) : FMT_BRL.format(total);

// O pedido sobe em duplicidade quando o visitante reenvia o exemplo na
// propria sessao: vale a copia da sessao, nao a da seed. Sem workspace o
// dedup fica deterministico pela primeira ocorrencia.
function unicos(pedidos: readonly PedidoResumo[]): PedidoResumo[] {
  return deduplicarPedidos(pedidos, pedidos.find((p) => p.daSessao)?.workspaceId);
}

const nomePedido = (resumo: PedidoResumo | undefined, pedidoId: string): string =>
  resumo?.emitente?.trim() || chaveCurta(pedidoId);

const JANELA_MS = 24 * 3_600_000;
const LIMITE_MUDANCAS = 6;

const naJanela = (em: string | undefined, agoraMs: number): em is string =>
  typeof em === 'string' && agoraMs - Date.parse(em) <= JANELA_MS && Date.parse(em) <= agoraMs;

// Urgencia do caso como ancora de deep link e dos insights: contestado pede
// decisao, depois aberto (mais antigo primeiro), depois atribuido;
// resolvido so se nao houver outro. Mesma urgencia da fila da #/operacao.
const URGENCIA: Record<CasoLista['status'], number> = {
  contestado: 0,
  aberto: 1,
  atribuido: 2,
  resolvido: 3,
};

function maisUrgente(casos: readonly CasoLista[]): CasoLista | undefined {
  return [...casos].sort(
    (a, b) => URGENCIA[a.status] - URGENCIA[b.status] || a.abertoEm.localeCompare(b.abertoEm),
  )[0];
}

// O caso que um pedido pede como âncora de deep link: o ativo mais urgente
// quando existe, senão o mais relevante do histórico (mesma urgência da fila).
function casoDoPedido(casos: readonly CasoLista[], pedidoId: string): CasoLista | undefined {
  const mesmos = casos.filter((c) => c.pedidoId === pedidoId);
  return maisUrgente(mesmos.filter((c) => c.status !== 'resolvido')) ?? maisUrgente(mesmos);
}

// Mudanças das últimas 24 horas, da mais recente para a mais antiga.
export function comporMudancas(
  casos: readonly CasoLista[],
  cobrancas: readonly CobrancaLista[],
  agora: string,
): ItemMesa[] {
  const agoraMs = Date.parse(agora);
  const itens: ItemMesa[] = [];
  for (const c of casos) {
    if (naJanela(c.abertoEm, agoraMs)) {
      itens.push({
        id: `aberto-${c.id}`,
        titulo: 'Caso aberto',
        detalhe: `${tituloCaso(c)} no pedido ${chaveCurta(c.pedidoId)}.`,
        href: linkCaso(c.id),
        em: c.abertoEm,
        ...(c.daSessao !== true ? { exemplo: true } : {}),
      });
    }
    if (naJanela(c.resolvidoEm, agoraMs)) {
      itens.push({
        id: `resolvido-${c.id}`,
        titulo: 'Caso resolvido',
        detalhe: `${tituloCaso(c)} no pedido ${chaveCurta(c.pedidoId)}.`,
        href: linkCaso(c.id),
        em: c.resolvidoEm,
        ...(c.daSessao !== true ? { exemplo: true } : {}),
      });
    }
    const resp = c.ultimaRespostaParceiro;
    if (resp && naJanela(resp.em, agoraMs)) {
      itens.push({
        id: `parceiro-${c.id}`,
        titulo: `Parceiro ${resp.acao === 'contestar' ? 'contestou' : 'confirmou'} o caso`,
        detalhe: `${tituloCaso(c)} no pedido ${chaveCurta(c.pedidoId)}.`,
        href: linkCaso(c.id),
        em: resp.em,
        ...(c.daSessao !== true ? { exemplo: true } : {}),
      });
    }
  }
  for (const cb of cobrancas) {
    if (!naJanela(cb.respondidaEm, agoraMs)) continue;
    const caso = cb.casoId ? casos.find((c) => c.id === cb.casoId) : casoDoPedido(casos, cb.pedidoId);
    itens.push({
      id: `cobranca-resp-${cb.id}`,
      titulo: 'Transportadora respondeu a cobrança',
      detalhe: `Pedido ${chaveCurta(cb.pedidoId)}.`,
      href: caso ? linkCaso(caso.id) : '#/casos',
      em: cb.respondidaEm,
      ...(cb.daSessao !== true ? { exemplo: true } : {}),
    });
  }
  return itens
    .sort((a, b) => (b.em ?? '').localeCompare(a.em ?? ''))
    .slice(0, LIMITE_MUDANCAS);
}

function insightDivergencias(pedidos: PedidoResumo[], casos: readonly CasoLista[]): Insight | null {
  const total = pedidos.reduce((acc, p) => acc + (p.divergencias ?? 0), 0);
  if (total === 0) return null;
  const caso = maisUrgente(casos.filter((c) => c.origem === 'divergencia' && c.divergencia));
  const alvoId =
    caso?.pedidoId ??
    [...pedidos].sort((a, b) => (b.divergencias ?? 0) - (a.divergencias ?? 0))[0]!.pedidoId;
  const resumo = pedidos.find((p) => p.pedidoId === alvoId);
  const d = caso?.divergencia;
  const afetados = pedidos.filter((p) => (p.divergencias ?? 0) > 0).length;
  const texto = d
    ? d.tipo === 'mudanca'
      ? `${nomePedido(resumo, alvoId)}: ${rotuloFonte(d.fonteA)} mudou ${rotuloCampo(d.campo)} de versão.`
      : `${nomePedido(resumo, alvoId)}: ${rotuloFonte(d.fonteA)} declara ${formatarValor(d.campo, d.valorA)} em ${rotuloCampo(d.campo)} e ${rotuloFonte(d.fonteB)}, ${formatarValor(d.campo, d.valorB)}.`
    : `${plural(afetados, 'pedido afetado', 'pedidos afetados')} pelas fontes que se contradizem.`;
  return {
    id: 'divergencias',
    titulo: `${total} ${total === 1 ? 'divergência' : 'divergências'} entre as fontes`,
    figura: String(total),
    texto,
    pedidoId: alvoId,
    ...(d
      ? { foco: { tipo: 'divergencia', campo: d.campo, fonteA: d.fonteA, fonteB: d.fonteB } as const }
      : {}),
  };
}

function insightAtraso(pedidos: PedidoResumo[], casos: readonly CasoLista[]): Insight | null {
  const com = pedidos.filter((p) => (p.atrasoDias ?? 0) > 0);
  if (com.length === 0) return null;
  const maior = com.reduce((a, b) => ((b.atrasoDias ?? 0) > (a.atrasoDias ?? 0) ? b : a));
  const dias = maior.atrasoDias ?? 0;
  // Foco na divergencia de previsao quando o caso dela existe; sem caso, o
  // CTA ainda leva ao pedido e o painel mostra a matriz inteira.
  const d = casos.find(
    (c) =>
      c.pedidoId === maior.pedidoId &&
      c.origem === 'divergencia' &&
      c.divergencia?.campo === 'previsaoEntrega',
  )?.divergencia;
  return {
    id: 'atraso',
    titulo: plural(com.length, 'pedido em atraso', 'pedidos em atraso'),
    figura: String(com.length),
    texto: `Em ${nomePedido(maior, maior.pedidoId)}, a distância entre as datas declaradas chega a ${plural(dias, 'dia', 'dias')}.`,
    pedidoId: maior.pedidoId,
    ...(d
      ? { foco: { tipo: 'divergencia', campo: d.campo, fonteA: d.fonteA, fonteB: d.fonteB } as const }
      : {}),
  };
}

function insightTarefas(pedidos: PedidoResumo[], casos: readonly CasoLista[]): Insight | null {
  const total = pedidos.reduce((acc, p) => acc + (p.tarefas ?? 0), 0);
  if (total === 0) return null;
  const alvo = [...pedidos].sort((a, b) => (b.tarefas ?? 0) - (a.tarefas ?? 0))[0]!;
  // Setor com mais casos em aberto ja com dono: e o unico recorte por parte
  // que os GETs de hoje trazem (tarefa individual por setor nao sai na lista).
  const porParte = new Map<Parte, number>();
  for (const c of casos) {
    if (c.donoPapel && c.status !== 'resolvido') {
      porParte.set(c.donoPapel, (porParte.get(c.donoPapel) ?? 0) + 1);
    }
  }
  const lider = [...porParte.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    id: 'tarefas',
    titulo: plural(total, 'tarefa aberta', 'tarefas abertas'),
    figura: String(total),
    texto: lider
      ? `A maioria das decisões em aberto está com ${rotuloParte(lider)}.`
      : 'Cada divergência já gerou a tarefa do setor que decide.',
    pedidoId: alvo.pedidoId,
    ...(lider ? { foco: { tipo: 'parte', parte: lider } as const } : {}),
  };
}

function insightRisco(casos: readonly CasoLista[]): Insight | null {
  const abertos = casos.filter((c) => c.status !== 'resolvido');
  if (abertos.length === 0) return null;
  const estimativas = abertos.map((caso) => ({ caso, est: estimarCusto(caso) }));
  const total = estimativas.reduce((acc, e) => acc + e.est.valor, 0);
  if (!(total > 0)) return null;
  const maior = estimativas.reduce((a, b) => (b.est.valor > a.est.valor ? b : a));
  const d = maior.caso.origem === 'divergencia' ? maior.caso.divergencia : undefined;
  return {
    id: 'risco',
    titulo: `${FMT_BRL.format(total)} em custo de exceção`,
    figura: figuraRisco(total),
    texto: `Estimativa sobre ${plural(abertos.length, 'caso aberto', 'casos abertos')}: doca ociosa, remanejamento e multa por dia de atraso.`,
    pedidoId: maior.caso.pedidoId,
    simulacao: true,
    ...(d
      ? { foco: { tipo: 'divergencia', campo: d.campo, fonteA: d.fonteA, fonteB: d.fonteB } as const }
      : {}),
  };
}

function insightExcecao(
  pedidos: PedidoResumo[],
  casos: readonly CasoLista[],
  metricas: Metricas | null,
): Insight | null {
  if (!metricas || metricas.pedidosComExcecao === 0) return null;
  const alvoId = maisUrgente(casos)?.pedidoId ?? pedidos[0]?.pedidoId;
  if (!alvoId) return null;
  const partes: string[] = [];
  if (metricas.casosAbertos > 0) partes.push(plural(metricas.casosAbertos, 'caso em aberto', 'casos em aberto'));
  if (metricas.casosResolvidos > 0) partes.push(plural(metricas.casosResolvidos, 'resolvido', 'resolvidos'));
  if (metricas.casosContestados > 0) partes.push(plural(metricas.casosContestados, 'contestado', 'contestados'));
  return {
    id: 'excecao',
    titulo: `${Math.round(metricas.taxaExcecao * 100)}% dos pedidos têm exceção`,
    figura: `${Math.round(metricas.taxaExcecao * 100)}%`,
    texto: partes.length > 0 ? `${partes.join(', ')}.` : 'Nenhum caso pede decisão agora.',
    pedidoId: alvoId,
  };
}

// Ordem fixa por prioridade: prova do produto (divergencia), consequencia
// (atraso), trabalho gerado (tarefas), dinheiro (risco) e escala (excecao).
// O insight de sinais fica de fora: Sinal so existe na projecao por pedido
// e fanout de GETs por pedido esta fora de escopo na spec.
export function comporInsights(
  pedidosEntrada: readonly PedidoResumo[],
  casos: readonly CasoLista[],
  metricas: Metricas | null,
): Insight[] {
  const pedidos = unicos(pedidosEntrada);
  const seq: Array<Insight | null> = [
    insightDivergencias(pedidos, casos),
    insightAtraso(pedidos, casos),
    insightTarefas(pedidos, casos),
    insightRisco(casos),
    insightExcecao(pedidos, casos, metricas),
  ];
  return seq.filter((i): i is Insight => i !== null);
}
