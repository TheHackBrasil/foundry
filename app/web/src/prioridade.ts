// Fila de trabalho da entrada (spec 0020, RF1-RF5): composição pura e
// determinística sobre os GETs que a torre já usa, sem endpoint novo.
// A regra de prioridade é documentada aqui e na spec: primeiro o que
// depende de decisão humana com prazo vencido, depois prazos vencidos sem
// decisão pendente, depois decisões sem prazo vencido. Campo ausente é
// desconhecido e nunca vira urgência inventada: sem fonte de prazo, o
// motivo cita só o que existe.

import type { ItemRevisao } from '../../shared/model.ts';
import type { OrigemWorkspace } from '../../shared/namespaces.ts';
import type { PlanoContatoProjetado } from '../../shared/casos.ts';
import type { PedidoResumo } from './api.ts';
import { chaveCurta, formatarMomento, rotuloParte } from './format.ts';
import {
  linkCaso,
  linkCasoAlvo,
  linkRevisao,
  tituloCaso,
  type CasoLista,
  type CobrancaLista,
  type CompromissoLista,
} from './operacao/dominio.ts';
import { rotuloMotivo } from './components/DrawerRevisao.tsx';
import { rotuloCanalOperador } from './operacao/operador.ts';
import type { ItemMesa } from './insights.ts';

// --- Tipos públicos ---

export type NivelPrioridade =
  // Decisão humana pendente cujo prazo conhecido já venceu.
  | 'decisao_vencida'
  // Prazo vencido sem decisão pendente (retorno prometido, cobrança expirada).
  | 'prazo_vencido'
  // Decisão humana pendente sem prazo vencido conhecido. Dentro do nível,
  // quem tem prazo mais cedo vem primeiro; desconhecido vai para o fim.
  | 'decisao';

export interface PrazoItem {
  rotulo: string;
  em: string;
  vencido: boolean;
  proximo: boolean;
}

export interface ItemTrabalho {
  id: string;
  casoId: string | null;
  pedidoId: string | null;
  // Problema em linguagem de trabalho: o que está errado ou espera ação.
  titulo: string;
  detalhe: string;
  // Emitente ou destinatário quando o resumo do pedido traz; null é
  // desconhecido e a tela não inventa.
  empresa: string | null;
  prazo: PrazoItem | null;
  responsavel: string | null;
  ultimaAcao: string | null;
  // Por que o item está nesta posição, em uma frase verificável.
  motivoPrioridade: string;
  cta: { rotulo: string; href: string };
  nivel: NivelPrioridade;
  exemplo: boolean;
  proveniencia?: OrigemWorkspace;
}

export interface AvisoConfig {
  titulo: string;
  detalhe: string;
  quantas: number;
  cta: { rotulo: string; href: string };
}

export interface EntradasFila {
  casos: readonly CasoLista[];
  cobrancas: readonly CobrancaLista[];
  compromissos: readonly CompromissoLista[];
  revisao: readonly ItemRevisao[];
  planosPorCaso: ReadonlyMap<string, readonly PlanoContatoProjetado[]>;
  // Resumo dos pedidos para empresa/destino; sem eles empresa fica null.
  pedidos?: readonly PedidoResumo[];
  // Âncora de tempo injetável: teste determinístico, produção passa agora.
  agora: string;
}

export interface FilaTrabalho {
  fila: ItemTrabalho[];
  acompanhamentos: ItemMesa[];
  avisoConfig: AvisoConfig | null;
}

export const JANELA_PROXIMO_MS = 24 * 3_600_000;

// --- tempo ---

const parseMs = (iso: string): number => {
  const normalizado = (iso.includes('T') ? iso : iso.replace(' ', 'T')).replace(/([+-]\d{2})$/, '$1:00');
  return Date.parse(normalizado);
};

// Distância humana de um instante vencido: "há 2 dias", "há 5 horas".
export function atrasoTexto(em: string, agora: string): string {
  const diff = parseMs(agora) - parseMs(em);
  if (!Number.isFinite(diff) || diff < 0) return '';
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

function prazoDe(rotulo: string, em: string, agoraMs: number): PrazoItem {
  const emMs = parseMs(em);
  return {
    rotulo,
    em,
    vencido: emMs < agoraMs,
    proximo: emMs >= agoraMs && emMs - agoraMs <= JANELA_PROXIMO_MS,
  };
}

// --- dados auxiliares ---

const ROTULO_ORIGEM_ITEM: Record<string, string> = {
  imap: 'e-mail',
  operador: 'operador',
  planilha: 'planilha',
  pdf: 'PDF',
  nfe: 'NF-e',
  cte: 'CT-e',
};

const origemDoItem = (item: ItemRevisao): string => ROTULO_ORIGEM_ITEM[item.origem] ?? item.origem;

const pedidoDoItemRevisao = (item: ItemRevisao): string | null => {
  const p = item.payload?.['pedidoId'];
  return typeof p === 'string' && p ? p : null;
};

// O caso que ancora o deep link de um pedido: o ativo mais urgente quando
// existe, senão o mais relevante do histórico.
const URGENCIA: Record<CasoLista['status'], number> = {
  contestado: 0,
  aberto: 1,
  atribuido: 2,
  resolvido: 3,
};

function casoDoPedido(casos: readonly CasoLista[], pedidoId: string): CasoLista | undefined {
  const mesmos = casos.filter((c) => c.pedidoId === pedidoId);
  const ordenados = [...mesmos].sort(
    (a, b) => URGENCIA[a.status] - URGENCIA[b.status] || a.abertoEm.localeCompare(b.abertoEm),
  );
  return ordenados.find((c) => c.status !== 'resolvido') ?? ordenados[0];
}

function empresaDoPedido(pedidos: readonly PedidoResumo[] | undefined, pedidoId: string | null): string | null {
  if (!pedidoId || !pedidos) return null;
  const p = pedidos.find((x) => x.pedidoId === pedidoId);
  return p?.emitente?.trim() || p?.destinatario?.trim() || null;
}

function responsavelDoCaso(caso: CasoLista | undefined): string | null {
  return caso?.donoPapel ? rotuloParte(caso.donoPapel) : null;
}

// --- falha repetida de configuração (RF4) ---
// Só entra o que os dados provam ser configuração: cobrança pendente_envio é
// "SMTP não configurado", erro de infraestrutura da instalação, não decisão
// de operação. Repetida (2+), vira um aviso consolidado e sai da fila;
// sozinha, fica como item porque a correção pode ser pontual.

export function avisoConfiguracaoConsolidado(cobrancas: readonly CobrancaLista[]): AvisoConfig | null {
  const paradas = cobrancas.filter((c) => c.status === 'pendente_envio');
  if (paradas.length < 2) return null;
  return {
    titulo: 'Envio de e-mail parado nesta instalação',
    detalhe:
      `${paradas.length} cobranças esperam a configuração de SMTP do servidor. ` +
      'A correção é na instalação, não na fila; depois dela, reenvie cada cobrança na página de casos.',
    quantas: paradas.length,
    cta: { rotulo: 'Ver as cobranças', href: '#/casos' },
  };
}

const cobrancaNoAvisoConfig = (cobrancas: readonly CobrancaLista[]): ReadonlySet<number> => {
  const paradas = cobrancas.filter((c) => c.status === 'pendente_envio');
  if (paradas.length < 2) return new Set();
  return new Set(paradas.map((c) => c.id));
};

// --- construtores de item ---

function itemRevisao(ent: EntradasFila, item: ItemRevisao): ItemTrabalho {
  const pid = pedidoDoItemRevisao(item);
  const caso = pid ? casoDoPedido(ent.casos, pid) : undefined;
  const rotulo = rotuloMotivo(item.motivo);
  return {
    id: `revisao-${item.id}`,
    casoId: caso?.id ?? null,
    pedidoId: pid,
    titulo: `Revisar ${origemDoItem(item)}: ${rotulo.charAt(0).toLowerCase()}${rotulo.slice(1)}`,
    detalhe: pid
      ? `Pedido ${chaveCurta(pid)} aguarda sua decisão.`
      : 'Documento fora de pedido aguarda sua decisão.',
    empresa: empresaDoPedido(ent.pedidos, pid),
    prazo: null,
    responsavel: responsavelDoCaso(caso),
    ultimaAcao: `Entrou na fila em ${formatarMomento(item.ts)}`,
    motivoPrioridade: 'Decisão humana pendente; nenhum prazo conhecido.',
    cta: {
      rotulo: 'Abrir a revisão',
      href: caso ? linkCasoAlvo(caso.id, 'revisao', item.id) : linkRevisao(item.id),
    },
    nivel: 'decisao',
    exemplo: caso !== undefined && caso.daSessao !== true,
  };
}

const VERBO_PLANO: Record<string, string> = {
  whatsapp: 'mandar WhatsApp',
  ligacao: 'ligar',
};

function itemPlano(
  ent: EntradasFila,
  caso: CasoLista | undefined,
  pl: PlanoContatoProjetado,
  agoraMs: number,
): ItemTrabalho {
  const canal = VERBO_PLANO[pl.canal] ?? `usar ${rotuloCanalOperador(pl.canal).toLowerCase()}`;
  const prazo = pl.prazo ? prazoDe('Decisão do plano até', pl.prazo, agoraMs) : null;
  const vencido = prazo?.vencido === true;
  const casoId = typeof pl.casoId === 'string' ? pl.casoId : caso?.id;
  const pedidoId = caso?.pedidoId ?? pl.pedidoId;
  return {
    id: `plano-${pl.planoId}`,
    casoId: casoId ?? null,
    pedidoId,
    titulo: `Aprovar plano: o operador quer ${canal} para a transportadora`,
    detalhe: `${caso ? tituloCaso(caso) : `Pedido ${chaveCurta(pl.pedidoId)}`} — versão ${pl.versao} espera sua decisão.`,
    empresa: empresaDoPedido(ent.pedidos, pedidoId),
    prazo,
    responsavel: responsavelDoCaso(caso),
    ultimaAcao: `Plano proposto em ${formatarMomento(pl.atualizadoEm)}`,
    motivoPrioridade:
      prazo === null
        ? 'Decisão humana pendente; nenhum prazo conhecido.'
        : vencido
          ? `Decisão pendente com prazo vencido ${atrasoTexto(prazo.em, ent.agora)}.`
          : prazo.proximo
            ? 'Decisão pendente com prazo vencendo nas próximas 24 horas.'
            : 'Decisão humana pendente dentro do prazo.',
    cta: {
      rotulo: 'Ver o plano',
      href: casoId ? linkCasoAlvo(casoId, 'plano', pl.planoId) : '#/casos',
    },
    nivel: vencido ? 'decisao_vencida' : 'decisao',
    exemplo: caso !== undefined && caso.daSessao !== true,
  };
}

function itemContestacao(ent: EntradasFila, c: CasoLista): ItemTrabalho {
  return {
    id: `contestado-${c.id}`,
    casoId: c.id,
    pedidoId: c.pedidoId,
    titulo: 'Parceiro contestou o caso',
    detalhe: `${tituloCaso(c)} no pedido ${chaveCurta(c.pedidoId)}.`,
    empresa: empresaDoPedido(ent.pedidos, c.pedidoId),
    prazo: null,
    responsavel: responsavelDoCaso(c),
    ultimaAcao: c.ultimaRespostaParceiro
      ? `Contestação chegou em ${formatarMomento(c.ultimaRespostaParceiro.em)}`
      : null,
    motivoPrioridade: 'A transportadora contestou: a decisão é humana, sem prazo conhecido.',
    cta: { rotulo: 'Ver a contestação', href: linkCaso(c.id) },
    nivel: 'decisao',
    exemplo: c.daSessao !== true,
  };
}

const ROTULO_DECISAO_COBRANCA: Record<string, { titulo: string; acao: string }> = {
  pendente: { titulo: 'Cobrança de status aguardando envio', acao: 'Decidir a cobrança' },
  pendente_envio: { titulo: 'Cobrança sem e-mail configurado para sair', acao: 'Abrir a cobrança' },
  erro_envio: { titulo: 'Cobrança que falhou no envio', acao: 'Reenviar a cobrança' },
};

function itemCobrancaAcao(ent: EntradasFila, cb: CobrancaLista): ItemTrabalho | null {
  const rotulos = ROTULO_DECISAO_COBRANCA[cb.status];
  if (!rotulos) return null;
  const caso = cb.casoId ? ent.casos.find((c) => c.id === cb.casoId) : casoDoPedido(ent.casos, cb.pedidoId);
  return {
    id: `cobranca-${cb.id}`,
    casoId: caso?.id ?? null,
    pedidoId: cb.pedidoId,
    titulo: rotulos.titulo,
    detalhe: `Pedido ${chaveCurta(cb.pedidoId)}${cb.motivo ? ` — ${cb.motivo}` : ''}.`,
    empresa: empresaDoPedido(ent.pedidos, cb.pedidoId),
    prazo: null,
    responsavel: responsavelDoCaso(caso),
    ultimaAcao: `Cobrança criada em ${formatarMomento(cb.criadaEm)}`,
    motivoPrioridade: 'Ação pendente sem prazo conhecido.',
    cta: { rotulo: rotulos.acao, href: caso ? linkCaso(caso.id) : '#/casos' },
    nivel: 'decisao',
    exemplo: cb.daSessao !== true,
  };
}

function itemCompromisso(ent: EntradasFila, cp: CompromissoLista, agoraMs: number): ItemTrabalho | null {
  if (cp.encerradoEm) return null;
  const prazo = prazoDe('Retorno prometido até', cp.venceEm, agoraMs);
  // Não vencido e não tratado: é acompanhamento, não trabalho.
  if (!prazo.vencido) return null;
  // O operador já escalou por este compromisso: ele segue no acompanhamento.
  if (cp.consumidoEm) return null;
  const caso = cp.casoId ? ent.casos.find((c) => c.id === cp.casoId) : casoDoPedido(ent.casos, cp.pedidoId);
  const onde = caso ? `${tituloCaso(caso)} no pedido ${chaveCurta(cp.pedidoId)}` : `Pedido ${chaveCurta(cp.pedidoId)}`;
  return {
    id: `compromisso-${cp.id}`,
    casoId: caso?.id ?? null,
    pedidoId: cp.pedidoId,
    titulo: 'Retorno prometido vencido',
    detalhe: `${onde} — retorno prometido para ${formatarMomento(cp.venceEm)}.`,
    empresa: empresaDoPedido(ent.pedidos, cp.pedidoId),
    prazo,
    responsavel: responsavelDoCaso(caso),
    ultimaAcao: `Promessa feita em ${formatarMomento(cp.prometidoEm)}`,
    motivoPrioridade: `Prazo vencido ${atrasoTexto(cp.venceEm, ent.agora)}: a transportadora não retornou.`,
    cta: { rotulo: 'Ver o caso', href: caso ? linkCaso(caso.id) : '#/casos' },
    nivel: 'prazo_vencido',
    exemplo: cp.daSessao !== true,
  };
}

function itemCobrancaExpirada(ent: EntradasFila, cb: CobrancaLista, agoraMs: number): ItemTrabalho | null {
  if (cb.status !== 'expirada') return null;
  const caso = cb.casoId ? ent.casos.find((c) => c.id === cb.casoId) : casoDoPedido(ent.casos, cb.pedidoId);
  const prazo = prazoDe('Resposta esperada até', cb.expiraEm, agoraMs);
  return {
    id: `cobranca-expirada-${cb.id}`,
    casoId: caso?.id ?? null,
    pedidoId: cb.pedidoId,
    titulo: 'Cobrança expirou sem resposta',
    detalhe: `Pedido ${chaveCurta(cb.pedidoId)} — resposta esperada até ${formatarMomento(cb.expiraEm)}.`,
    empresa: empresaDoPedido(ent.pedidos, cb.pedidoId),
    prazo,
    responsavel: responsavelDoCaso(caso),
    ultimaAcao: cb.enviadaEm ? `Cobrança enviada em ${formatarMomento(cb.enviadaEm)}` : null,
    motivoPrioridade: prazo.vencido
      ? `Prazo vencido ${atrasoTexto(cb.expiraEm, ent.agora)} sem resposta da transportadora.`
      : 'Cobrança marcada como expirada pelo servidor, sem resposta da transportadora.',
    cta: { rotulo: 'Ver o caso', href: caso ? linkCaso(caso.id) : '#/casos' },
    nivel: 'prazo_vencido',
    exemplo: cb.daSessao !== true,
  };
}

// Caso aberto ou atribuído da fila de exceções: o trabalho existe mesmo sem
// item mais específico. Cede lugar quando outro item já cobre o mesmo caso.
function itemCasoAberto(ent: EntradasFila, c: CasoLista): ItemTrabalho {
  return {
    id: `caso-${c.id}`,
    casoId: c.id,
    pedidoId: c.pedidoId,
    titulo: tituloCaso(c),
    detalhe: `Caso ${c.origem === 'pendencia' ? 'de pendência' : 'de divergência'} aberto no pedido ${chaveCurta(c.pedidoId)}.`,
    empresa: empresaDoPedido(ent.pedidos, c.pedidoId),
    prazo: null,
    responsavel: responsavelDoCaso(c),
    ultimaAcao: `Aberto em ${formatarMomento(c.abertoEm)}`,
    motivoPrioridade: 'Caso aberto aguardando encaminhamento; nenhum prazo conhecido.',
    cta: { rotulo: 'Abrir o caso', href: linkCaso(c.id) },
    nivel: 'decisao',
    exemplo: c.daSessao !== true,
  };
}

// --- acompanhamento (superfície secundária) ---

function acompanhamentos(ent: EntradasFila, agoraMs: number): ItemMesa[] {
  const itens: ItemMesa[] = [];
  for (const cb of ent.cobrancas) {
    if (cb.status !== 'enviada') continue;
    const caso = cb.casoId ? ent.casos.find((c) => c.id === cb.casoId) : casoDoPedido(ent.casos, cb.pedidoId);
    itens.push({
      id: `cobranca-enviada-${cb.id}`,
      titulo: 'Cobrança enviada, resposta esperada',
      detalhe: `Pedido ${chaveCurta(cb.pedidoId)} — resposta até ${formatarMomento(cb.expiraEm)}.`,
      href: caso ? linkCaso(caso.id) : '#/casos',
      em: cb.enviadaEm ?? cb.criadaEm,
      ...(cb.daSessao !== true ? { exemplo: true } : {}),
    });
  }
  for (const cp of ent.compromissos) {
    if (cp.encerradoEm) continue;
    const vencido = parseMs(cp.venceEm) < agoraMs;
    if (vencido && !cp.consumidoEm) continue; // virou trabalho na fila dominante
    const caso = cp.casoId ? ent.casos.find((c) => c.id === cp.casoId) : casoDoPedido(ent.casos, cp.pedidoId);
    const onde = caso ? `${tituloCaso(caso)} no pedido ${chaveCurta(cp.pedidoId)}` : `Pedido ${chaveCurta(cp.pedidoId)}`;
    itens.push({
      id: `compromisso-${cp.id}`,
      titulo: vencido ? 'Retorno vencido, operador escalando' : 'Retorno prometido pela transportadora',
      detalhe: `${onde} — retorno prometido para ${formatarMomento(cp.venceEm)}.`,
      href: caso ? linkCaso(caso.id) : '#/casos',
      em: cp.venceEm,
      ...(cp.daSessao !== true ? { exemplo: true } : {}),
    });
  }
  for (const [casoId, planos] of ent.planosPorCaso) {
    const caso = ent.casos.find((c) => c.id === casoId);
    for (const pl of planos) {
      if (pl.estado !== 'aprovado' && pl.estado !== 'iniciado' && pl.estado !== 'aceito') continue;
      const rotulo =
        pl.estado === 'aceito'
          ? 'Contato aceito pelo fornecedor'
          : pl.estado === 'iniciado'
            ? 'Contato em andamento'
            : 'Contato aprovado, na fila do operador';
      itens.push({
        id: `plano-andamento-${pl.planoId}`,
        titulo: `${rotulo} (${rotuloCanalOperador(pl.canal)})`,
        detalhe: caso ? `${tituloCaso(caso)} no pedido ${chaveCurta(caso.pedidoId)}.` : `Pedido ${chaveCurta(pl.pedidoId)}.`,
        href: linkCasoAlvo(casoId, 'plano', pl.planoId),
        em: pl.atualizadoEm,
      });
    }
  }
  return itens.sort((a, b) => (b.em ?? '').localeCompare(a.em ?? ''));
}

// --- composição ---

const ORDEM_NIVEL: Record<NivelPrioridade, number> = {
  decisao_vencida: 0,
  prazo_vencido: 1,
  decisao: 2,
};

// Ordenação determinística: nível, prazo mais antigo primeiro (desconhecido
// por último dentro do nível), entrada mais recente primeiro e id estável
// como desempate final. Sem aleatoriedade nem data de composição.
export function ordenarFila(itens: readonly ItemTrabalho[]): ItemTrabalho[] {
  return [...itens].sort((a, b) => {
    const dif = ORDEM_NIVEL[a.nivel] - ORDEM_NIVEL[b.nivel];
    if (dif !== 0) return dif;
    const pa = a.prazo?.em ?? '￿';
    const pb = b.prazo?.em ?? '￿';
    if (pa !== pb) return pa.localeCompare(pb);
    return a.id.localeCompare(b.id);
  });
}

export function comporFilaTrabalho(ent: EntradasFila): FilaTrabalho {
  const agoraMs = parseMs(ent.agora);
  const noAviso = cobrancaNoAvisoConfig(ent.cobrancas);
  const itens: ItemTrabalho[] = [];
  // Casos cobertos por itens mais específicos não entram como caso genérico.
  const casosCobertos = new Set<string>();

  for (const item of ent.revisao) {
    if (item.status !== 'pendente') continue;
    const trabalho = itemRevisao(ent, item);
    if (trabalho.casoId) casosCobertos.add(trabalho.casoId);
    itens.push(trabalho);
  }

  for (const [casoId, planos] of ent.planosPorCaso) {
    const caso = ent.casos.find((c) => c.id === casoId);
    for (const pl of planos) {
      if (pl.estado !== 'proposto') continue;
      casosCobertos.add(casoId);
      itens.push(itemPlano(ent, caso, pl, agoraMs));
    }
  }

  for (const c of ent.casos) {
    if (c.status !== 'contestado') continue;
    casosCobertos.add(c.id);
    itens.push(itemContestacao(ent, c));
  }

  for (const cb of ent.cobrancas) {
    if (noAviso.has(cb.id)) continue;
    const trabalho = itemCobrancaAcao(ent, cb);
    if (trabalho) {
      if (trabalho.casoId) casosCobertos.add(trabalho.casoId);
      itens.push(trabalho);
    }
    const expirada = itemCobrancaExpirada(ent, cb, agoraMs);
    if (expirada) {
      if (expirada.casoId) casosCobertos.add(expirada.casoId);
      itens.push(expirada);
    }
  }

  for (const cp of ent.compromissos) {
    const trabalho = itemCompromisso(ent, cp, agoraMs);
    if (trabalho) {
      if (trabalho.casoId) casosCobertos.add(trabalho.casoId);
      itens.push(trabalho);
    }
  }

  for (const c of ent.casos) {
    if (c.status === 'resolvido' || c.status === 'contestado') continue;
    if (casosCobertos.has(c.id)) continue;
    itens.push(itemCasoAberto(ent, c));
  }

  return {
    fila: ordenarFila(itens),
    acompanhamentos: acompanhamentos(ent, agoraMs),
    avisoConfig: avisoConfiguracaoConsolidado(ent.cobrancas),
  };
}
