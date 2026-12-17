// Pill inferior de navegação mobile (spec 0037, nav v3 positiva): relevo
// convexo positivo abraçando a esfera da IA (zero recorte negativo), ordem
// simétrica 2+1+2 icon-only sem label fantasma, Indicador deslizante atrás
// da IA e botão de menu como FAB circular flutuante fora da pill. Só existe
// abaixo de 60rem — no desktop a folha a esconde e o topo clássico segue.
import '../nav-inferior.css';
import { Fragment, useId, type ComponentType, type RefObject } from 'react';
import {
  IconeNavCasos,
  IconeNavInicio,
  IconeNavMandatos,
  IconeNavMenu,
  IconeNavPedidos,
  IconePrismaIA,
} from './icones.tsx';

export type AbaNavInferior = 'inicio' | 'pedidos' | 'ia' | 'mandatos' | 'casos' | null;

interface Props {
  abaAtiva: AbaNavInferior;
  revisaoPendentes: number;
  aoAbrirMenu: () => void;
  // Recebe o centro X (viewport) da esfera da IA: é a origem real de onde
  // o sheet do ModalIA nasce (re-remedição P2); sem medida, o modal usa o
  // fallback 50% 100% do CSS.
  aoAbrirModalIA: (origemX?: number) => void;
  recolhida: boolean;
  menuAberto: boolean;
  menuBtnRef?: RefObject<HTMLButtonElement | null>;
}

type IconeNav = ComponentType<{ ativo?: boolean }>;

interface Destino {
  chave: Exclude<AbaNavInferior, 'ia' | null>;
  rotulo: string;
  href: string;
  Icone: IconeNav;
}

// Ordem 2+1+2 ao redor da IA: Início e Pedidos à esquerda, Mandatos (spec
// 0033, antes só no drawer) e Casos à direita.
const ESQUERDA: readonly Destino[] = [
  { chave: 'inicio', rotulo: 'Início', href: '#/', Icone: IconeNavInicio },
  { chave: 'pedidos', rotulo: 'Pedidos', href: '#/pedidos', Icone: IconeNavPedidos },
];
const DIREITA: readonly Destino[] = [
  { chave: 'mandatos', rotulo: 'Mandatos', href: '#/mandatos', Icone: IconeNavMandatos },
  { chave: 'casos', rotulo: 'Casos', href: '#/casos', Icone: IconeNavCasos },
];

// Contorno do relevo positivo convexo (proposta v3 aprovada): asas retas com
// concordância tangente G2 encontrando o domo que abraça a esfera da IA.
// 390px: asas 300x52 (y local 12..64), domo R=29, G2=16 a partir de x=119,41.
// 320px: asas 248x48, domo R=26,5, G2=13 a partir de x=95,65.
const PATH_390 =
  'M 26,12 L 119.41,12 A 16,16 0 0 0 130.28,7.73 A 29,29 0 0 1 169.72,7.73 A 16,16 0 0 0 180.59,12 L 274,12 A 26,26 0 0 1 300,38 A 26,26 0 0 1 274,64 L 26,64 A 26,26 0 0 1 0,38 A 26,26 0 0 1 26,12 Z';
const SPEC_390 =
  'M 26,13 L 119.41,13 A 17,17 0 0 0 130.96,8.47 A 28,28 0 0 1 169.04,8.47 A 17,17 0 0 0 180.59,13 L 274,13';
const PATH_320 =
  'M 24,12 L 95.65,12 A 13,13 0 0 0 104.98,8.05 A 26.5,26.5 0 0 1 143.02,8.05 A 13,13 0 0 0 152.35,12 L 224,12 A 24,24 0 0 1 248,36 A 24,24 0 0 1 224,60 L 24,60 A 24,24 0 0 1 0,36 A 24,24 0 0 1 24,12 Z';
const SPEC_320 =
  'M 24,13 L 95.65,13 A 14,14 0 0 0 105.69,8.75 A 25.5,25.5 0 0 1 142.31,8.75 A 14,14 0 0 0 152.35,13 L 224,13';

function SlotLink({ destino, ativo }: { destino: Destino; ativo: boolean }) {
  const { chave, rotulo, href, Icone } = destino;
  return (
    <a
      key={chave}
      href={href}
      className="navi-slot"
      data-ativo={ativo ? 'true' : 'false'}
      aria-current={ativo ? 'page' : undefined}
      aria-label={rotulo}
    >
      <Icone ativo={ativo} />
    </a>
  );
}

export function NavInferior({
  abaAtiva,
  revisaoPendentes,
  aoAbrirMenu,
  aoAbrirModalIA,
  recolhida,
  menuAberto,
  menuBtnRef,
}: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const iaAtiva = abaAtiva === 'ia';
  return (
    <nav
      className="navi"
      data-recolhida={recolhida ? 'true' : 'false'}
      aria-label="Navegação principal"
    >
      <div className="navi-pill" data-aba={abaAtiva ?? 'nenhuma'}>
        <span className="navi-sombra" aria-hidden="true" />
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
          <defs>
            <clipPath id={`${uid}-clip390`}>
              <path d={PATH_390} />
            </clipPath>
            <clipPath id={`${uid}-clip320`}>
              <path d={PATH_320} />
            </clipPath>
          </defs>
        </svg>
        <div
          className="navi-vidro navi-vidro-320"
          style={{ clipPath: `url(#${uid}-clip320)` }}
        />
        <div
          className="navi-vidro navi-vidro-390"
          style={{ clipPath: `url(#${uid}-clip390)` }}
        />
        <svg
          className="navi-rim navi-rim-320"
          viewBox="0 0 248 60"
          aria-hidden="true"
          focusable="false"
        >
          <path className="navi-rim-externo" d={PATH_320} />
          <path className="navi-rim-espec" d={SPEC_320} />
        </svg>
        <svg
          className="navi-rim navi-rim-390"
          viewBox="0 0 300 64"
          aria-hidden="true"
          focusable="false"
        >
          <path className="navi-rim-externo" d={PATH_390} />
          <path className="navi-rim-espec" d={SPEC_390} />
        </svg>

        <div className="navi-faixa">
          <span className="navi-indicador" aria-hidden="true" />
          <span aria-hidden="true" />
          {ESQUERDA.map((destino, indice) => (
            <Fragment key={destino.chave}>
              <SlotLink destino={destino} ativo={abaAtiva === destino.chave} />
              {indice === 0 ? <span aria-hidden="true" /> : null}
            </Fragment>
          ))}
          <span aria-hidden="true" />
          <button
            type="button"
            className="navi-ia"
            data-ativo={iaAtiva ? 'true' : 'false'}
            aria-current={iaAtiva ? 'page' : undefined}
            aria-label="Assistente IA"
            onClick={(e) => {
              const ret = e.currentTarget.getBoundingClientRect();
              aoAbrirModalIA(ret.left + ret.width / 2);
            }}
          >
            <IconePrismaIA />
          </button>
          <span aria-hidden="true" />
          {DIREITA.map((destino, indice) => (
            <Fragment key={destino.chave}>
              <SlotLink destino={destino} ativo={abaAtiva === destino.chave} />
              {indice === 0 ? <span aria-hidden="true" /> : null}
            </Fragment>
          ))}
          <span aria-hidden="true" />
        </div>
      </div>

      <button
        ref={menuBtnRef}
        type="button"
        className="navi-menu-fab"
        aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={menuAberto}
        aria-controls="painel-lateral"
        onClick={aoAbrirMenu}
      >
        <IconeNavMenu />
        {revisaoPendentes > 0 && (
          <span
            className="navi-ponto"
            role="status"
            aria-label={`${revisaoPendentes} ${revisaoPendentes === 1 ? 'revisão pendente' : 'revisões pendentes'}`}
          />
        )}
      </button>
    </nav>
  );
}
