// Replay gravado da tentativa (spec 0021, RF13/RF14, T042): passos de
// evidência percorridos um a um, sempre marcados como replay. Nada aqui
// executa de novo: os botões só navegam na sequência já registrada.

import { useEffect, useRef, useState } from 'react';
import { rotuloClassificacao, rotuloVisibilidade } from './formatoLab.ts';
import type { Evidencia } from './modelo.ts';
import { visivelAoAgente } from './organizar.ts';
import { IconePasso } from './iconesLab.tsx';

function rotuloPapel(ev: Evidencia): string {
  return rotuloVisibilidade(ev.classificacao, visivelAoAgente(ev));
}

function tituloPasso(ev: Evidencia, indice: number): string {
  if (ev.titulo) return ev.titulo;
  if (ev.origem === 'conversa') return `Declaração em conversa ${indice + 1}`;
  if (ev.origem === 'ledger') return `Registro no ledger ${indice + 1}`;
  if (ev.origem === 'canal_sintetico') return `Efeito no canal sintético ${indice + 1}`;
  return `Passo ${indice + 1}`;
}

export function ReplayEvidencias({ evidencias, idBase }: { evidencias: Evidencia[]; idBase: string }) {
  const [passo, setPasso] = useState(0);
  const artigoRef = useRef<HTMLDivElement | null>(null);
  const focoPendenteRef = useRef(false);

  useEffect(() => {
    if (focoPendenteRef.current) {
      focoPendenteRef.current = false;
      artigoRef.current?.focus({ preventScroll: true });
    }
  }, [passo]);

  if (evidencias.length === 0) {
    return (
      <p className="meta">
        Esta execução não tem etapas de evidência registradas no relatório.
      </p>
    );
  }

  const total = evidencias.length;
  const atual = evidencias[Math.min(passo, total - 1)];

  const irPara = (destino: number, focar: boolean) => {
    focoPendenteRef.current = focar;
    setPasso(Math.max(0, Math.min(total - 1, destino)));
  };

  if (!atual) return null;

  return (
    <div className="lab-replay" id={`${idBase}-replay`}>
      <div className="lab-replay-aviso" role="note">
        <strong>Replay gravado.</strong> Sequência de evidências registrada durante a execução:
        percorrer os passos não executa o agente de novo.
      </div>

      <div className="lab-replay-controles">
        <button
          type="button"
          className="botao-sutil"
          disabled={passo === 0}
          onClick={() => irPara(passo - 1, true)}
        >
          Passo anterior
        </button>
        <span className="meta num">
          Passo {passo + 1} de {total}
        </span>
        <button
          type="button"
          className="botao-sutil"
          disabled={passo >= total - 1}
          onClick={() => irPara(passo + 1, true)}
        >
          Próximo passo
        </button>
      </div>

      <ol className="lab-replay-passos" aria-label="Passos do replay">
        {evidencias.map((ev, i) => (
          <li key={`${ev.seq ?? 's'}-${i}`}>
            <button
              type="button"
              className="lab-replay-passo-btn"
              aria-current={i === passo ? 'step' : undefined}
              onClick={() => irPara(i, true)}
            >
              <IconePasso />
              <span className="lab-replay-passo-titulo">
                {tituloPasso(ev, i)}
              </span>
              <span className={`lab-replay-marcador lab-classe-${ev.classificacao}`} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>

      <div
        ref={artigoRef}
        tabIndex={-1}
        className="lab-replay-passo"
        aria-label={`Passo ${passo + 1} de ${total}`}
      >
        <p className="lab-replay-passo-topo">
          <span className={`pilula-neutra lab-classe-pilula lab-classe-${atual.classificacao}`}>
            {rotuloClassificacao(atual.classificacao)}
          </span>
          <span className="pilula-sutil">{rotuloPapel(atual)}</span>
          {atual.origem && <span className="pilula-sutil">origem: {atual.origem}</span>}
        </p>
        <h4 className="lab-replay-passo-nome">{tituloPasso(atual, passo)}</h4>
        <p className="lab-replay-passo-texto">{atual.texto}</p>
        {atual.ref && <p className="meta mono lab-ref">ref: {atual.ref}</p>}
      </div>
    </div>
  );
}
