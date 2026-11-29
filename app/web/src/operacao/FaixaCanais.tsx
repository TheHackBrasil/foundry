// Faixa de canais do caso (spec 0032, RF5): ícone + nome por canal que o
// operador pode usar na parte dona, cinza com o motivo quando bloqueado,
// marcador 1º no canal preferido da transportadora e "usado"/"previsto"
// quando a linha do tempo ou os planos mostram. Canais são operacionais —
// o texto nunca promete contato: quem decide é a política na hora do efeito.

import type { ReactElement } from 'react';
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
  // true: a faixa veio da agenda local, não da rota do servidor — o tooltip
  // diz "contato na agenda" em vez de certificar disponibilidade.
  derivada?: boolean;
}

export function FaixaCanais({ canais, derivada = false }: FaixaCanaisProps) {
  const nenhumUsavel = canais.canais.every((c) => !c.disponivel);
  return (
    <div className="op-canais" aria-label="Canais que o operador pode usar neste caso">
      <span className="meta op-canais-parte">
        Cobre a parte <strong>{rotuloParte(canais.parte)}</strong> por:
      </span>
      {canais.canais.map((c) => {
        const dica = dicaDoCanal(c, canais.preferido, derivada);
        const Icone = ICONE_DO_CANAL[c.canal] ?? IconeEnvelope;
        return (
          <span
            key={c.canal}
            className={`op-canal${c.disponivel ? '' : ' op-canal--off'}`}
            title={dica}
            aria-label={dica}
          >
            <Icone />
            <span className="op-canal-nome">{ROTULO_CANAL[c.canal] ?? c.canal}</span>
            {c.usado && <span className="op-canal-estado">usado</span>}
            {!c.usado && c.previsto && <span className="op-canal-estado">previsto</span>}
            {canais.preferido === c.canal && <span className="op-canal-pref">1º</span>}
          </span>
        );
      })}
      {nenhumUsavel && (
        <span className="meta op-canais-vazio">
          a parte {rotuloParte(canais.parte)} não tem canal usável — o operador escala direto para você.
        </span>
      )}
    </div>
  );
}
