// Operação do drawer mobile (spec 0037): Fila de Revisão como linha de 44px
// com badge tabular à direita, acima de Agenda — o topo mobile não carrega
// mais botão solto de revisão.
import { IconeAgenda, IconeRevisao } from './icones.tsx';

interface Props {
  revisaoPendentes: number;
  aoAbrirRevisao: () => void;
  aoAbrirAgenda: () => void;
}

export function RailOperacaoMobile({ revisaoPendentes, aoAbrirRevisao, aoAbrirAgenda }: Props) {
  return (
    <div className="rail-mobile-ops">
      <button
        type="button"
        className="rail-op-btn"
        onClick={aoAbrirRevisao}
        aria-label={
          revisaoPendentes > 0
            ? `Fila de revisão, ${revisaoPendentes} ${revisaoPendentes === 1 ? 'pendente' : 'pendentes'}`
            : 'Fila de revisão'
        }
      >
        <IconeRevisao />
        <span>Fila de Revisão</span>
        {revisaoPendentes > 0 && <span className="rail-op-cont num">{revisaoPendentes}</span>}
      </button>
      <button type="button" className="rail-op-btn" onClick={aoAbrirAgenda}>
        <IconeAgenda />
        <span>Agenda de contatos</span>
      </button>
    </div>
  );
}
