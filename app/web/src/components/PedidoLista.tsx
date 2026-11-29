import type { PedidoResumo } from '../api.ts';
import type { Carga, RotaTorre } from '../useTorre.ts';
import { MenuWiki } from './menuwiki/MenuWiki.tsx';

interface Props {
  pedidos: Carga<PedidoResumo[]>;
  selecionado: string | null;
  rota: RotaTorre;
  aoTentarDeNovo: () => void;
  aoSelecionarMobile?: () => void;
}

// Mount do rail em App.tsx (spec 0014, THE-20): o nome e as props ficam;
// a lista de pedidos vive em components/menuwiki/ (spec 0033, RF2).
export function PedidoLista(props: Props) {
  return <MenuWiki {...props} />;
}
