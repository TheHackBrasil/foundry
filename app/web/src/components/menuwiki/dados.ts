// Logica pura dos itens wiki (spec 0014, THE-20; recorte na spec 0033, RF2):
// constroi linhas a partir de dados reais (pedidos, agenda e versoes) para a
// lista do rail e para a busca universal, e guarda o filtro local usado pela
// paleta. Resumo e selo saem de campos do contrato; quando o campo falta, a
// linha nao sai (A7). O indice de secoes dobraveis, o modo compacto e as
// persistencias sem consumidor foram aposentados com o MenuWiki antigo.
import {
  PARTES,
  type Contato,
  type VersaoPedido,
} from '../../../../shared/model.ts';
import type { PedidoResumo } from '../../api.ts';
import {
  chaveCurta,
  formatarMomento,
  rotuloCanalContato,
  rotuloFonte,
  rotuloParte,
} from '../../format.ts';
import type { RotaTorre } from '../../useTorre.ts';

// Rotulos das secoes de dados que a busca universal filtra; a secao 'regras'
// morreu com o indice lateral (spec 0033, RF2).
export type SecaoId = 'pedidos' | 'parceiros' | 'documentos';

export const TITULO_SECAO: Record<SecaoId, string> = {
  pedidos: 'Pedidos',
  parceiros: 'Parceiros',
  documentos: 'Documentos',
};

// Tons mapeiam para as classes rail-badge-* ja medidas em contraste sobre o
// monolito; 'sutil' e o unico tom novo (rail-soft) e vive em menuwiki.css.
export type SeloTom = 'ok' | 'warn' | 'coord' | 'erro' | 'sutil';

export interface SeloWiki {
  texto: string;
  tom: SeloTom;
  mono?: boolean;
}

export interface ItemWiki {
  id: string;
  titulo: string;
  resumo?: string;
  selo?: SeloWiki;
  href?: string;
  pedidoId?: string;
  tituloCompleto?: string;
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

// Mesma precedencia do selo operacional da lista anterior: cancelada, atraso,
// desvios, confere. O tom 'coord' e a lavanda de coordenacao do brandbook.
export function seloPedido(p: PedidoResumo): SeloWiki {
  if (p.status === 'cancelada') {
    return { texto: 'Cancelada', tom: 'erro' };
  }
  if (typeof p.atrasoDias === 'number' && p.atrasoDias > 0) {
    return { texto: `+${p.atrasoDias}d`, tom: 'coord', mono: true };
  }
  const divs = p.divergencias ?? 0;
  if (divs > 0) {
    return { texto: plural(divs, 'desvio', 'desvios'), tom: 'coord', mono: true };
  }
  return { texto: 'Confere', tom: 'ok' };
}

export function hrefPedido(rota: RotaTorre, pedidoId: string): string {
  return rota === 'ia'
    ? `#/ia/${encodeURIComponent(pedidoId)}`
    : `#/pedido/${encodeURIComponent(pedidoId)}`;
}

export function itemPedido(p: PedidoResumo, rota: RotaTorre): ItemWiki {
  const emitente = p.emitente?.trim();
  const destinatario = p.destinatario?.trim();
  return {
    id: `pedido:${p.pedidoId}`,
    titulo: emitente ?? chaveCurta(p.pedidoId),
    tituloCompleto: emitente ? `${emitente} · ${p.pedidoId}` : p.pedidoId,
    resumo: destinatario ? `→ ${destinatario}` : formatarMomento(p.ultimoEm),
    selo: seloPedido(p),
    href: hrefPedido(rota, p.pedidoId),
    pedidoId: p.pedidoId,
  };
}

// Rotulos de fonte do contato, mesmos do DrawerAgenda.
const ROTULO_FONTE_CONTATO = new Map<Contato['fonte'], string>([
  ['manual', 'Manual'],
  ['documento', 'NF-e/CT-e'],
  ['seed', 'Exemplo'],
]);

export function itemContato(c: Contato): ItemWiki {
  const origem = ROTULO_FONTE_CONTATO.get(c.fonte) ?? c.fonte;
  return {
    id: `contato:${c.parte}:${c.destino}`,
    titulo: c.nome,
    tituloCompleto: `${c.nome} · ${rotuloParte(c.parte)} · ${rotuloCanalContato(c.canal)} · ${c.destino}`,
    resumo: `${rotuloParte(c.parte)} · ${rotuloCanalContato(c.canal)}`,
    // Contato de exemplo e dado ficticio: o selo diz isso em vez de esconder.
    selo: c.fonte === 'seed' ? { texto: origem, tom: 'sutil' } : undefined,
  };
}

export function itensContatos(contatos: readonly Contato[]): ItemWiki[] {
  const ordem = new Map<Contato['parte'], number>(PARTES.map((p, i) => [p, i]));
  return [...contatos]
    .sort((a, b) => (ordem.get(a.parte) ?? PARTES.length) - (ordem.get(b.parte) ?? PARTES.length))
    .map(itemContato);
}

// Uma versao da projecao equivale a um documento recebido (RF18): e o
// inventario real de documentos por pedido.
export function itemDocumento(
  v: VersaoPedido,
  emitente: string | null,
  rota: RotaTorre,
): ItemWiki {
  const fonte = rotuloFonte(v.fonte);
  return {
    id: `doc:${v.pedidoId}:${v.versao}`,
    titulo: emitente ? `${fonte} · ${emitente}` : fonte,
    tituloCompleto: `${fonte} · ${v.pedidoId}`,
    resumo: `${formatarMomento(v.geradaEm)} · ${chaveCurta(v.pedidoId)}`,
    href: hrefPedido(rota, v.pedidoId),
    pedidoId: v.pedidoId,
  };
}

export function itensDocumentos(
  entradas: readonly { pedido: PedidoResumo; versoes: readonly VersaoPedido[] }[],
  rota: RotaTorre,
  limite = 20,
): ItemWiki[] {
  return entradas
    .flatMap(({ pedido, versoes }) =>
      versoes.map((v) => ({ v, emitente: pedido.emitente?.trim() || null })),
    )
    .sort((a, b) => b.v.geradaEm.localeCompare(a.v.geradaEm))
    .slice(0, limite)
    .map(({ v, emitente }) => itemDocumento(v, emitente, rota));
}

// Filtro local: compara com titulo, resumo e texto do selo, sem acento e sem
// caixa. Digitar "desvio" ou "cancelada" reproduce o recorte do antigo botao
// Conflitos dentro da busca unica.
export function normalizarConsulta(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}
