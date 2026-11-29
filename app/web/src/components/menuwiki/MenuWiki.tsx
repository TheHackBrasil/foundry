// Lista de pedidos do rail (spec 0033, RF2): substitui o indice wiki de
// secoes dobraveis. Parceiros, documentos e regras duplicavam superficies
// proprias e forcavam GETs de versoes por pedido no shell; o que fica e a
// lista contextual de pedidos. Mantem o contrato do antigo PedidoLista:
// href por rota, aria-current no selecionado, retry no erro e
// aoSelecionarMobile em todo item.
import { useId } from 'react';
import type { PedidoResumo } from '../../api.ts';
import type { Carga, RotaTorre } from '../../useTorre.ts';
import { itemPedido, type SeloWiki } from './dados.ts';
import '../../menuwiki.css';

export interface MenuWikiProps {
  pedidos: Carga<PedidoResumo[]>;
  selecionado: string | null;
  rota: RotaTorre;
  aoTentarDeNovo: () => void;
  aoSelecionarMobile?: () => void;
}

const LISTA_VAZIA: readonly PedidoResumo[] = [];

const CLASSE_SELO: Record<SeloWiki['tom'], string> = {
  ok: 'rail-badge-ok',
  warn: 'rail-badge-warn',
  coord: 'rail-badge-coord',
  erro: 'rail-badge-erro',
  sutil: 'mw-selo-sutil',
};

export function MenuWiki({
  pedidos,
  selecionado,
  rota,
  aoTentarDeNovo,
  aoSelecionarMobile,
}: MenuWikiProps) {
  const baseId = useId();
  const lista = pedidos.estado === 'ok' ? pedidos.dados : LISTA_VAZIA;

  return (
    <section className="mw" aria-labelledby={`${baseId}-titulo`}>
      <h2 id={`${baseId}-titulo`}>Pedidos</h2>

      {pedidos.estado === 'carregando' && <p className="mw-vazio">Carregando pedidos…</p>}

      {pedidos.estado === 'erro' && (
        <div className="aviso-erro" role="alert">
          <p>Não foi possível carregar os pedidos: {pedidos.mensagem}</p>
          <button type="button" className="botao" onClick={aoTentarDeNovo}>
            Tentar de novo
          </button>
        </div>
      )}

      {pedidos.estado === 'ok' && lista.length === 0 && (
        <p className="mw-vazio">
          Nenhum pedido ainda. Envie uma NF-e em XML para criar o primeiro.
        </p>
      )}

      {lista.length > 0 && (
        <ul className="mw-itens">
          {lista.map((p) => {
            const item = itemPedido(p, rota);
            return (
              <li key={item.id}>
                <a
                  className="mw-item mw-item-link"
                  href={item.href}
                  title={item.tituloCompleto}
                  aria-current={item.pedidoId === selecionado ? 'page' : undefined}
                  onClick={aoSelecionarMobile}
                >
                  <span className="mw-item-topo">
                    <span className="mw-item-titulo">{item.titulo}</span>
                    {item.selo && (
                      <span
                        className={`rail-badge num ${item.selo.mono ? 'mono ' : ''}${CLASSE_SELO[item.selo.tom]}`}
                      >
                        {item.selo.texto}
                      </span>
                    )}
                  </span>
                  {item.resumo && <span className="mw-item-sub">{item.resumo}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
