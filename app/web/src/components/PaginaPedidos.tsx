// Página Pedidos (spec 0020, RF18): a lista completa dos pedidos como tarefa
// de navegação própria. O pedido individual continua abrindo na torre pelo
// deep link #/pedido/<id>; aqui a pessoa escolhe qual pedido inspecionar.

import type { PedidoResumo } from '../api.ts';
import type { Carga } from '../useTorre.ts';
import { chaveCurta, formatarMomento } from '../format.ts';
import { IconeSeta } from './icones.tsx';
import '../insights.css';

export function PaginaPedidos({ pedidos }: { pedidos: Carga<PedidoResumo[]> }) {
  if (pedidos.estado === 'carregando') {
    return (
      <section className="pagina-tarefa" aria-labelledby="pedidos-t">
        <header className="pagina-tarefa-cab">
          <div className="pagina-tarefa-cab-texto">
            <h1 id="pedidos-t">Pedidos</h1>
          </div>
        </header>
        <p className="meta mesa-carga" role="status">
          <span className="cmd-spinner" aria-hidden="true" /> Carregando pedidos…
        </p>
      </section>
    );
  }
  if (pedidos.estado === 'erro') {
    return (
      <section className="pagina-tarefa" aria-labelledby="pedidos-t">
        <header className="pagina-tarefa-cab">
          <div className="pagina-tarefa-cab-texto">
            <h1 id="pedidos-t">Pedidos</h1>
          </div>
        </header>
        <p className="mesa-aviso" role="status">
          Não foi possível ler a lista de pedidos. Tente atualizar a página.
        </p>
      </section>
    );
  }

  const lista = pedidos.dados;
  const todosExemplo = lista.length > 0 && lista.every((p) => p.daSessao !== true);

  return (
    <section className="pagina-tarefa" aria-labelledby="pedidos-t">
      <header className="pagina-tarefa-cab">
        <div className="pagina-tarefa-cab-texto">
          <h1 id="pedidos-t">Pedidos</h1>
          <p className="meta">
            {lista.length === 0
              ? 'Nenhum pedido ainda. Envie uma NF-e, CT-e, planilha ou e-mail para começar.'
              : `${lista.length} ${lista.length === 1 ? 'pedido monitorado' : 'pedidos monitorados'}${todosExemplo ? ' · exemplos públicos' : ''}. Selecione um pedido para abrir a conciliação completa.`}
          </p>
        </div>
      </header>

      {lista.length > 0 && (
        <div className="pedidos-tabela-wrap">
          <div className="pedidos-tabela-cab" aria-hidden="true">
            <span>Pedido e rota</span>
            <span>Situação</span>
            <span>Chave e registro</span>
          </div>
          <ul className="pedidos-lista">
            {lista.map((p) => {
              const emitente = p.emitente?.trim() || `Pedido ${chaveCurta(p.pedidoId)}`;
              const divs = p.divergencias ?? 0;
              const tom =
                p.status === 'cancelada'
                  ? 'erro'
                  : (p.atrasoDias ?? 0) > 0
                    ? 'warn'
                    : divs > 0
                      ? 'change'
                      : 'ok';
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
                  <a className="pedido-linha" href={`#/pedido/${encodeURIComponent(p.pedidoId)}`}>
                    <div className="pedido-linha-id">
                      <span className="pedido-linha-nome">
                        <span>{emitente}</span>
                        {!todosExemplo && p.daSessao !== true && (
                          <span className="mesa-origem-nota">Exemplo</span>
                        )}
                      </span>
                      {p.destinatario && (
                        <span className="pedido-linha-dest meta">→ {p.destinatario}</span>
                      )}
                    </div>

                    <div className="pedido-linha-estado">
                      <span className="pedido-estado-tag num" data-tom={tom}>
                        {selo}
                      </span>
                      {divs > 0 && (p.atrasoDias ?? 0) > 0 && (
                        <span className="meta num">
                          {divs} {divs === 1 ? 'desvio' : 'desvios'}
                        </span>
                      )}
                    </div>

                    <div className="pedido-linha-meta">
                      <span className="mono num pedido-linha-cod">…{p.pedidoId.slice(-6)}</span>
                      {p.ultimoEm && (
                        <time className="meta num" dateTime={p.ultimoEm}>
                          {formatarMomento(p.ultimoEm)}
                        </time>
                      )}
                      <span className="pedido-linha-seta" aria-hidden="true">
                        <IconeSeta />
                      </span>
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
