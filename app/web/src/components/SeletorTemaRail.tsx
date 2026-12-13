// Seletor Claro/Escuro do rodapé do rail (spec 0037): o tema vive
// exclusivamente aqui, em todas as larguras — o topo não tem mais controle.
import type { Tema } from '../tema.ts';
import { IconeLua, IconeSol } from './icones.tsx';

interface Props {
  tema: Tema;
  aoTema: (tema: Tema) => void;
}

export function SeletorTemaRail({ tema, aoTema }: Props) {
  return (
    <div className="rail-tema" role="group" aria-label="Tema" data-tema-ativo={tema}>
      <span className="rail-tema-pill" aria-hidden="true" />
      <button type="button" aria-label="Usar tema claro" aria-pressed={tema === 'light'} onClick={() => aoTema('light')}>
        <IconeSol />
        <span>Claro</span>
      </button>
      <button type="button" aria-label="Usar tema escuro" aria-pressed={tema === 'dark'} onClick={() => aoTema('dark')}>
        <IconeLua />
        <span>Escuro</span>
      </button>
    </div>
  );
}
