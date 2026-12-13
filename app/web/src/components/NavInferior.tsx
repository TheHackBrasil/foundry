// Pill inferior de navegação mobile (spec 0037): Liquid Glass em CSS puro,
// slots de largura fixa e igual, label visível só na aba ativa, menu na
// ponta direita com ponto lavanda de revisão pendente. Só existe abaixo de
// 60rem — no desktop a folha a esconde e o topo clássico segue soberano.
import '../nav-inferior.css';
import {
  IconeMesa,
  IconeMenu,
  IconePedidos,
  IconePrismaIA,
} from './icones.tsx';
import { IconeOperacao } from '../operacao/icones.tsx';

export type AbaNavInferior = 'inicio' | 'casos' | 'pedidos' | 'ia' | null;

import type { RefObject } from 'react';

interface Props {
  abaAtiva: AbaNavInferior;
  revisaoPendentes: number;
  aoAbrirMenu: () => void;
  aoAbrirModalIA: () => void;
  recolhida: boolean;
  menuAberto: boolean;
  menuBtnRef?: RefObject<HTMLButtonElement | null>;
}

const DESTINOS = [
  { chave: 'inicio', rotulo: 'Início', href: '#/', Icone: IconeMesa },
  { chave: 'casos', rotulo: 'Casos', href: '#/casos', Icone: IconeOperacao },
  { chave: 'pedidos', rotulo: 'Pedidos', href: '#/pedidos', Icone: IconePedidos },
] as const;

export function NavInferior({
  abaAtiva,
  revisaoPendentes,
  aoAbrirMenu,
  aoAbrirModalIA,
  recolhida,
  menuAberto,
  menuBtnRef,
}: Props) {
  return (
    <nav
      className="navi"
      data-recolhida={recolhida ? 'true' : 'false'}
      aria-label="Navegação principal"
    >
      <div className="navi-pill">
        {DESTINOS.map(({ chave, rotulo, href, Icone }) => {
          const ativo = abaAtiva === chave;
          return (
            <a
              key={chave}
              href={href}
              className="navi-slot"
              data-ativo={ativo ? 'true' : 'false'}
              aria-current={ativo ? 'page' : undefined}
              aria-label={rotulo}
            >
              <Icone />
              {ativo && <span className="navi-label">{rotulo}</span>}
              {!ativo && <span className="navi-label navi-label-fantasma" aria-hidden="true">{rotulo}</span>}
            </a>
          );
        })}

        <button
          type="button"
          className="navi-slot"
          data-ativo={abaAtiva === 'ia' ? 'true' : 'false'}
          aria-current={abaAtiva === 'ia' ? 'page' : undefined}
          aria-label="Assistente IA"
          onClick={aoAbrirModalIA}
        >
          <IconePrismaIA />
          {abaAtiva === 'ia' && <span className="navi-label">IA</span>}
          {abaAtiva !== 'ia' && <span className="navi-label navi-label-fantasma" aria-hidden="true">IA</span>}
        </button>

        <span className="navi-divisor" aria-hidden="true" />

        <button
          ref={menuBtnRef}
          type="button"
          className="navi-slot navi-menu"
          aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={menuAberto}
          aria-controls="painel-lateral"
          onClick={aoAbrirMenu}
        >
          <IconeMenu />
          {revisaoPendentes > 0 && (
            <span
              className="navi-ponto"
              role="status"
              aria-label={`${revisaoPendentes} ${revisaoPendentes === 1 ? 'revisão pendente' : 'revisões pendentes'}`}
            />
          )}
          <span className="navi-label navi-label-fantasma" aria-hidden="true">Menu</span>
        </button>
      </div>
    </nav>
  );
}
