// Historico da entrada (spec 0020, RF1): as mudancas das ultimas 24 horas
// ficam em superficie secundaria. O compositor da apresentacao temporizada
// foi aposentado na spec 0033 (RF3); a fila de trabalho dominante e os
// acompanhamentos sao compostos em prioridade.ts. Aqui ficam o tipo
// compartilhado e o historico, com deep link especifico por item.

import { linkCaso, tituloCaso } from './operacao/dominio.ts';
import type { CasoLista, CobrancaLista } from './operacao/dominio.ts';
import { chaveCurta } from './format.ts';

export interface ItemMesa {
  id: string;
  titulo: string;
  detalhe: string;
  href: string;
  em?: string;
  // Item ligado a exemplo da demonstração: a ação existe, a escrita é da sessão.
  exemplo?: boolean;
}

const JANELA_MS = 24 * 3_600_000;
const LIMITE_MUDANCAS = 6;

const naJanela = (em: string | undefined, agoraMs: number): em is string =>
  typeof em === 'string' && agoraMs - Date.parse(em) <= JANELA_MS && Date.parse(em) <= agoraMs;

// Urgencia do caso como ancora de deep link: contestado pede decisao, depois
// aberto (mais antigo primeiro), depois atribuido; resolvido so se nao
// houver outro. Mesma urgencia da fila da #/operacao.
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
