// Faixa de canais do caso (spec 0032, RF5): ícone + nome por canal que o
// operador pode usar na parte dona, cinza com o motivo quando bloqueado,
// marcador 1º no canal preferido da transportadora e "usado"/"previsto"
// quando a linha do tempo ou os planos mostram. O motivo NÃO mora só no
// tooltip: cada chip é um botão que abre a linha de detalhe embaixo —
// teclado e toque alcançam a mesma informação do hover.
//
// Quando a rota do servidor responde, a faixa diz disponibilidade
// verificada. Quando a tela derivou da agenda (rota ausente ou falha
// transitória), o cabeçalho diz "contatos da agenda" e cada canal livre
// carrega a etiqueta "agenda": cadastro não é autorização de contato.

import { useState, type ReactElement } from 'react';
import { rotuloParte } from '../format.ts';
import type { CanaisDoCaso } from './canais.ts';
import { dicaDoCanal, ROTULO_CANAL } from './canais.ts';
import { IconeChat, IconeEnvelope, IconePortal, IconeTelefone } from './icones.tsx';

const ICONE_DO_CANAL: Record<string, () => ReactElement> = {
  email: IconeEnvelope,
  whatsapp: IconeChat,
  ligacao: IconeTelefone,
  portal: IconePortal,
};

export interface FaixaCanaisProps {
  canais: CanaisDoCaso;
  // true: a faixa veio da agenda local, não da rota do servidor — a cópia
  // diz contato cadastrado/bloqueado, nunca disponibilidade certificada.
  derivada?: boolean;
}

export function FaixaCanais({ canais, derivada = false }: FaixaCanaisProps) {
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const nenhumUsavel = canais.canais.every((c) => !c.disponivel);
  const selecionado = detalhe ? canais.canais.find((c) => c.canal === detalhe) : undefined;
  return (
    <div
      className="op-canais"
      aria-label={derivada ? 'Contatos da agenda para a parte dona do caso' : 'Canais que o operador pode usar neste caso'}
    >
      <span className="meta op-canais-parte">
        {derivada ? (
          <>Contatos da agenda de <strong>{rotuloParte(canais.parte)}</strong>:</>
        ) : (
          <>Cobre a parte <strong>{rotuloParte(canais.parte)}</strong> por:</>
        )}
      </span>
      {canais.canais.map((c) => {
        const dica = dicaDoCanal(c, canais.preferido, derivada);
        const Icone = ICONE_DO_CANAL[c.canal] ?? IconeEnvelope;
        const aberto = detalhe === c.canal;
        return (
          <button
            key={c.canal}
            type="button"
            className={`op-canal${c.disponivel ? '' : ' op-canal--off'}`}
            title={dica}
            aria-expanded={aberto}
            onClick={() => setDetalhe(aberto ? null : c.canal)}
          >
            <Icone />
            <span className="op-canal-nome">{ROTULO_CANAL[c.canal] ?? c.canal}</span>
            {c.usado && <span className="op-canal-estado">usado</span>}
            {!c.usado && c.previsto && <span className="op-canal-estado">previsto</span>}
            {derivada && c.disponivel && <span className="op-canal-estado">agenda</span>}
            {canais.preferido === c.canal && <span className="op-canal-pref">1º</span>}
          </button>
        );
      })}
      {selecionado && (
        <p className="meta op-canais-info" id="op-canais-info" role="note">
          {dicaDoCanal(selecionado, canais.preferido, derivada)}
        </p>
      )}
      {nenhumUsavel && (
        <span className="meta op-canais-vazio">
          {derivada
            ? `a agenda não tem contato usável da parte ${rotuloParte(canais.parte)}.`
            : `a parte ${rotuloParte(canais.parte)} não tem canal usável — o operador escala direto para você.`}
        </span>
      )}
    </div>
  );
}
