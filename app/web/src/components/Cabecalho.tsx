import type { Contato } from '../../../shared/model.ts';
import type { PedidoResumo } from '../api.ts';
import type { Tema } from '../tema.ts';
import type { RotaTorre } from '../useTorre.ts';
import { BuscaUniversal } from './BuscaUniversal.tsx';
import {
  IconeAgenda,
  IconeRevisao,
} from './icones.tsx';
import { Marca } from './Marca.tsx';

interface Props {
  rota: RotaTorre;
  pedidoId: string | null;
  pedidos: readonly PedidoResumo[];
  contatos: readonly Contato[];
  revisaoPendentes: number;
  aoAbrirRevisao: () => void;
  aoAbrirAgenda: () => void;
  aoAbrirAssistente: (comando?: string) => void;
  buscaSuspensa?: boolean;
  tema: Tema;
}

// Barra superior (spec 0037): no mobile ficou só a marca e a busca — menu,
// revisão e atalho de rota migraram para a pill inferior e o drawer; no
// desktop os controles clássicos seguem, exceto o tema, que agora vive
// exclusivamente no rodapé do rail lateral.
export function Cabecalho({
  rota,
  pedidoId,
  pedidos,
  contatos,
  revisaoPendentes,
  aoAbrirRevisao,
  aoAbrirAgenda,
  aoAbrirAssistente,
  buscaSuspensa = false,
  tema,
}: Props) {
  const hrefTorre = pedidoId ? `#/pedido/${encodeURIComponent(pedidoId)}` : '#/';

  return (
    <header className="topo">
      <div className="topo-esq">
        <a href={hrefTorre} className="topo-marca-mobile topo-so-mobile" aria-label="Forseti · Visão geral">
          <Marca tema={tema} />
          <span className="topo-nome-mobile">Forseti</span>
        </a>

        <div className="topo-ops topo-so-desktop">
          <button
            type="button"
            className="topo-btn"
            onClick={aoAbrirRevisao}
            data-tour="revisao"
            aria-label={
              revisaoPendentes > 0
                ? `Fila de revisão, ${revisaoPendentes} ${revisaoPendentes === 1 ? 'pendente' : 'pendentes'}`
                : 'Fila de revisão'
            }
          >
            <IconeRevisao />
            <span>Revisão</span>
            {revisaoPendentes > 0 && (
              <span className="topo-cont num">{revisaoPendentes}</span>
            )}
          </button>
          <button type="button" className="topo-btn" onClick={aoAbrirAgenda} data-tour="agenda">
            <IconeAgenda />
            <span>Agenda</span>
          </button>
        </div>
      </div>

      <div className="topo-centro">
        <BuscaUniversal
          pedidos={pedidos}
          contatos={contatos}
          rota={rota}
          aoAbrirAgenda={aoAbrirAgenda}
          aoPerguntarIA={aoAbrirAssistente}
          atalhosSuspensos={buscaSuspensa}
        />
      </div>

      <div className="topo-acoes topo-so-desktop">
        {/* Espaço reservado: os controles desktop futuros entram aqui; o
            seletor de tema não volta — vive no rodapé do rail (spec 0037). */}
      </div>
    </header>
  );
}
