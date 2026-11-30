import { MENSAGEM_ESCRITA_DESABILITADA } from '../api.ts';
import { IconeErro, IconeFechar } from './icones.tsx';

export interface AvisoEstadoDemoProps {
  escritaDesabilitada: boolean;
  avisoLimite429: string | null;
  aoFecharLimite429?: () => void;
}

// Faixa discreta e acessível no topo da coluna principal para o kill-switch
// (MAX_WRITING_WORKSPACES=0) e para respostas HTTP 429 (limite temporário).
// Mostra no máximo um aviso por vez, priorizando o alerta 429 recente.
export function AvisoEstadoDemo({
  escritaDesabilitada,
  avisoLimite429,
  aoFecharLimite429,
}: AvisoEstadoDemoProps) {
  const limite = avisoLimite429?.trim() || null;
  if (!limite && !escritaDesabilitada) return null;

  if (limite) {
    return (
      <div className="aviso-demo-faixa" data-tipo="limite" role="alert">
        <div className="aviso-demo-conteudo">
          <IconeErro />
          <p className="aviso-demo-texto">
            <strong className="aviso-demo-rotulo">Limite temporário atingido</strong>{' '}
            <span>{limite}</span>
          </p>
        </div>
        {aoFecharLimite429 && (
          <button
            type="button"
            className="aviso-demo-fechar"
            aria-label="Fechar aviso de limite da demonstração"
            onClick={aoFecharLimite429}
          >
            <IconeFechar />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="aviso-demo-faixa" data-tipo="leitura" role="status" aria-live="polite">
      <div className="aviso-demo-conteudo">
        <p className="aviso-demo-texto">
          <strong className="aviso-demo-rotulo">Modo somente leitura</strong>{' '}
          <span>{MENSAGEM_ESCRITA_DESABILITADA}</span>
        </p>
      </div>
    </div>
  );
}
