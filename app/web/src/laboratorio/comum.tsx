// Peças pequenas compartilhadas pelas telas do laboratório (spec 0021).
// Estado nunca vem só de cor: toda pílula traz texto e o passe/falha traz
// ícone junto (A6, better-accessibility).

import type { ReactNode } from 'react';
import { IconeErro, IconeOk, IconePausa, IconeSemComparacao } from '../components/icones.tsx';
import { rotuloStatus } from './formatoLab.ts';
import type { StatusTentativa } from './modelo.ts';
import { IconeVoltar } from './iconesLab.tsx';

// Trilha de navegação interna do laboratório. O último item é a página atual.
export function TrilhaLab({ partes }: { partes: { rotulo: string; href?: string }[] }) {
  return (
    <nav className="lab-trilha" aria-label="Trilha do laboratório">
      <ol>
        {partes.map((p, i) => {
          const ultimo = i === partes.length - 1;
          return (
            <li key={`${p.rotulo}-${i}`}>
              {i > 0 && <span className="lab-trilha-sep" aria-hidden="true">/</span>}
              {p.href && !ultimo ? (
                <a href={p.href}>{i === 0 && <IconeVoltar />}{p.rotulo}</a>
              ) : (
                <span aria-current={ultimo ? 'page' : undefined}>{p.rotulo}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// Rótulo de dado sintético onipresente (A7): nenhuma tela do laboratório
// deixa o visitante confundir o relatório com fato de produção.
export function PilulaSintetico() {
  return <span className="pilula-sutil">dado sintético</span>;
}

export function PilulaStatus({ status }: { status: StatusTentativa }) {
  const rotulo = rotuloStatus(status);
  if (status === 'concluida') {
    return <span className="pilula-ok"><IconeOk />{rotulo}</span>;
  }
  if (status === 'erro' || status === 'falha_cenario') {
    return <span className="pilula-erro"><IconeErro />{rotulo}</span>;
  }
  if (status === 'timeout' || status === 'abortada_limite') {
    return <span className="pilula-warn"><IconePausa />{rotulo}</span>;
  }
  return <span className="pilula-sutil"><IconeSemComparacao />{rotulo}</span>;
}

// Par rótulo/valor de uma faixa de fatos. Valor ausente vira lacuna visível,
// nunca zero ou traço decorativo.
export function Fato({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="lab-fato">
      <dt className="lab-fato-rotulo">{rotulo}</dt>
      <dd className="lab-fato-valor">{children}</dd>
    </div>
  );
}

export function Lacuna({ texto }: { texto: string }) {
  return <span className="lab-lacuna">{texto}</span>;
}

// Passe ou falha de critério com ícone e texto: a cor é reforço, não carga.
export function SinalPasse({ passou }: { passou: boolean | null }) {
  if (passou === true) {
    return <span className="pilula-ok"><IconeOk />passou</span>;
  }
  if (passou === false) {
    return <span className="pilula-erro"><IconeErro />reprovou</span>;
  }
  return <span className="pilula-sutil"><IconeSemComparacao />não avaliado</span>;
}
