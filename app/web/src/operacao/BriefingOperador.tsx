// Overlay do briefing do operador (padrao "anticipation", spec 0016 formato
// stories): a capa escura com a data, os slides do que aconteceu no dia, o
// que voltou para o analista navegavel ao caso e o convite para o
// assistente. Abre sozinho uma vez por dia quando ha o que contar e por
// botao no painel; a mecanica de stories mora no StoryOverlay compartilhado.

import { useCallback, useEffect, useMemo } from 'react';
import type { ResumoOperador } from './api.ts';
import { comporSlidesBriefing, dataLonga, haQuanto, type SlideBriefing } from './briefing.ts';
import { StoryOverlay, type SlideHistoria } from '../components/StoryOverlay.tsx';

const AVANCO_MS = 8000;
const COMANDO_ASSISTENTE = 'o que o operador fez hoje?';

// Uma vez por dia, chaveada pela data da operacao (nao pela sessao): quem ja
// viu o dia nao e interrompido de novo; dia novo conta historia nova.
export function chaveVistoBriefing(hoje = new Date()): string {
  const d = hoje.toLocaleDateString('pt-BR', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Sao_Paulo' });
  return `forseti:briefing:${d}`;
}

export function jaViuHoje(hoje = new Date()): boolean {
  try {
    return window.localStorage.getItem(chaveVistoBriefing(hoje)) === '1';
  } catch {
    return false;
  }
}

export function marcarVistoHoje(hoje = new Date()): void {
  try {
    window.localStorage.setItem(chaveVistoBriefing(hoje), '1');
  } catch {
    // sem armazenamento: o briefing volta a abrir na proxima visita do dia
  }
}

function CorpoSlide({ slide, agora, desde }: { slide: SlideBriefing; agora: Date; desde: string }) {
  if (slide.tipo === 'capa') {
    return (
      <div className="bf-capa-corpo">
        <p className="bf-capa-titulo" id="bf-titulo">
          {slide.titulo}
        </p>
        <p className="bf-capa-data">{dataLonga(agora)}</p>
      </div>
    );
  }
  return (
    <>
      <div className="bf-slide-cab">
        {slide.kicker && <p className="bf-kicker">{slide.kicker}</p>}
        <p className="bf-atualizado">atualizado {haQuanto(desde, agora)}</p>
      </div>
      <h2 className="bf-titulo" id="bf-titulo">
        {slide.titulo}
      </h2>
      {slide.texto && <p className="bf-texto">{slide.texto}</p>}
      {slide.numeros && (
        <dl className="bf-numeros">
          {slide.numeros.map((n) => (
            <div key={n.rotulo} className="bf-num">
              <dt className="bf-num-rotulo">{n.rotulo}</dt>
              <dd className="bf-num-valor num">{n.valor}</dd>
              {n.ajuda && <dd className="bf-num-ajuda">{n.ajuda}</dd>}
            </div>
          ))}
        </dl>
      )}
      {slide.linhas && (
        <ul className="bf-linhas">
          {slide.linhas.map((l, i) => (
            <li key={i} data-caso={l.casoId ? 'true' : undefined}>
              {l.meta && <span className="num meta">{l.meta}</span>}
              <span>{l.texto}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export interface BriefingOperadorProps {
  resumo: ResumoOperador;
  aberto: boolean;
  aoFechar: () => void;
  aoAbrirCaso: (casoId: string) => void;
  aoAbrirAssistente?: (comando: string) => void;
  aoAnunciar: (texto: string) => void;
}

export function BriefingOperador({
  resumo,
  aberto,
  aoFechar,
  aoAbrirCaso,
  aoAbrirAssistente,
  aoAnunciar,
}: BriefingOperadorProps) {
  const fechar = useCallback(() => {
    marcarVistoHoje();
    aoFechar();
  }, [aoFechar]);

  // Dia marcado ja na abertura: recarregar a pagina no meio da apresentacao
  // nao reabre o briefing na mesma data.
  useEffect(() => {
    if (aberto) marcarVistoHoje();
  }, [aberto]);

  const slides = useMemo<SlideHistoria[]>(() => {
    const agora = new Date();
    return comporSlidesBriefing(resumo).map((s) => {
      const escuro = s.tipo === 'capa' || s.tipo === 'cta';
      const corpo = <CorpoSlide slide={s} agora={agora} desde={resumo.desde} />;
      if (s.tipo === 'cta') {
        return {
          id: s.id,
          titulo: s.titulo,
          escuro,
          corpo,
          acao: {
            texto: 'Pergunte ao assistente',
            aoClicar: () => {
              fechar();
              aoAbrirAssistente?.(COMANDO_ASSISTENTE);
            },
          },
        };
      }
      const casoId = s.linhas?.find((l) => l.casoId)?.casoId;
      return {
        id: s.id,
        titulo: s.titulo,
        escuro,
        corpo,
        acao: casoId
          ? {
              texto: 'Abrir o caso',
              aoClicar: () => {
                fechar();
                aoAbrirCaso(casoId);
              },
            }
          : undefined,
      };
    });
  }, [resumo, fechar, aoAbrirCaso, aoAbrirAssistente]);

  return (
    <StoryOverlay
      aberto={aberto}
      slides={slides}
      aoFechar={fechar}
      textoTeclas="Setas trocam de slide · Enter segue o botão · Esc fecha"
      avancoMs={AVANCO_MS}
      aoAnunciar={aoAnunciar}
      rotuloProgresso="Progresso do briefing"
    />
  );
}
