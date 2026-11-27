// Página Pedidos (spec 0020, RF18): a lista completa dos pedidos como tarefa
// de navegação própria. O pedido individual continua abrindo na torre pelo
// deep link #/pedido/<id>; aqui a pessoa escolhe qual pedido inspecionar.

import type { PedidoResumo } from '../api.ts';
import type { Carga } from '../useTorre.ts';
import { chaveCurta } from '../format.ts';

export function PaginaPedidos({ pedidos }: { pedidos: Carga<PedidoResumo[]> }) {
  if (pedidos.estado === 'carregando') {
    return (
      <section className="pagina-tarefa" aria-labelledby="pedidos-t">
        <h1 id="pedidos-t">Pedidos</h1>
        <p className="meta mesa-carga" role="status">
          <span className="cmd-spinner" aria-hidden="true" /> Carregando pedidos…
        </p>
      </section>
    );
  }
  if (pedidos.estado === 'erro') {
    return (
      <section className="pagina-tarefa" aria-labelledby="pedidos-t">
        <h1 id="pedidos-t">Pedidos</h1>
        <p className="mesa-aviso" role="status">
          Não foi possível ler a lista de pedidos. Tente atualizar a página.
        </p>
      </section>
    );
  }
  const lista = pedidos.dados;
  return (
    <section className="pagina-tarefa" aria-labelledby="pedidos-t">
      <header className="pagina-tarefa-cab">
        <h1 id="pedidos-t">Pedidos</h1>
        <p className="meta">
          {lista.length === 0
            ? 'Nenhum pedido ainda. Envie uma NF-e, CT-e, planilha ou e-mail pela Visão geral.'
            : `${lista.length} ${lista.length === 1 ? 'pedido' : 'pedidos'} nesta instalação. Toque para abrir a visão do pedido.`}
        </p>
      </header>
      {lista.length > 0 && (
        <ul className="fila-itens pagina-pedidos-lista">
          {lista.map((p) => {
            const emitente = p.emitente?.trim() || `Pedido ${chaveCurta(p.pedidoId)}`;
            const divs = p.divergencias ?? 0;
            const selo =
              p.status === 'cancelada'
                ? 'Cancelada'
                : (p.atrasoDias ?? 0) > 0
                  ? `+${p.atrasoDias}d de atraso`
                  : divs > 0
                    ? `${divs} ${divs === 1 ? 'desvio' : 'desvios'}`
                    : 'Consistente';
            return (
              <li key={p.pedidoId}>
                <a className="fila-item" href={`#/pedido/${encodeURIComponent(p.pedidoId)}`}>
                  <span className="fila-item-topo">
                    <span className="fila-item-titulo">{emitente}</span>
                    {p.daSessao !== true && <span className="pilula-sutil">exemplo da demonstração</span>}
                  </span>
                  <span className="fila-item-fatos">
                    <span className="meta num">{selo}</span>
                    <span className="meta num">…{p.pedidoId.slice(-6)}</span>
                  </span>
                  <span className="fila-item-cta">Abrir a visão do pedido</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
