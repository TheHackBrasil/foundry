// Briefing do operador (spec 0032, RF5): o resumo do dia num overlay
// stories — capa, atividade, fila que voltou para o analista, decisões
// narradas, resolução com custo e convite ao assistente. Abre SÓ por ação
// explícita (o botão "Resumo do operador" na página): sem auto-abertura,
// sem marcação de visto no navegador, sem notificações. Linhas com caso
// navegam direto para o caso e fecham o overlay.

import { useCallback, useMemo } from 'react';
import type { Carga } from '../useTorre.ts';
import type { ResumoOperador } from './api.ts';
import { briefingTemConteudo, comporSlidesBriefing, dataLonga, horaDe, type LinhaBriefing, type SlideBriefing } from './briefing.ts';
import { StoryOverlay, type SlideHistoria } from '../components/StoryOverlay.tsx';

const AVANCO_MS = 8000;
const COMANDO_ASSISTENTE = 'o que o operador fez hoje?';

interface CorpoSlideProps {
  slide: SlideBriefing;
  agora: Date;
  desde: string;
  aoAbrirCaso: (casoId: string) => void;
}

function CorpoSlide({ slide, agora, desde, aoAbrirCaso }: CorpoSlideProps) {
  if (slide.tipo === 'capa') {
    return (
      <div className="bf-capa-corpo">
        <p className="bf-capa-titulo" id="bf-titulo">
          {slide.titulo}
        </p>
        <p className="bf-capa-data">{dataLonga(agora)}</p>
        {/* Fronteira do resumo quando o servidor a declara (trilha legada;
            mandatos fora) — frase dele, verbatim, nunca soma inventada. */}
        {slide.texto && <p className="bf-capa-escopo">{slide.texto}</p>}
      </div>
    );
  }
  const linha = (l: LinhaBriefing) => (
    <li key={l.chave} data-caso={l.casoId ? 'true' : undefined}>
      {l.meta && <span className="num meta">{l.meta}</span>}
      {l.casoId ? (
        <button type="button" className="bf-linha-caso" onClick={() => aoAbrirCaso(l.casoId!)}>
          <span>{l.texto}</span>
          <span className="bf-linha-abrir">abrir caso →</span>
        </button>
      ) : (
        <span>{l.texto}</span>
      )}
    </li>
  );
  return (
    <>
      <div className="bf-slide-cab">
        {slide.kicker && <p className="bf-kicker">{slide.kicker}</p>}
        {/* desde é o início do período do resumo, não a hora da consulta. */}
        <p className="bf-atualizado">desde {horaDe(desde)}</p>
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
      {slide.linhas && <ul className="bf-linhas">{slide.linhas.map(linha)}</ul>}
    </>
  );
}

export interface BriefingOperadorProps {
  aberto: boolean;
  carga: Carga<ResumoOperador>;
  aoFechar: () => void;
  aoTentarDeNovo: () => void;
  aoAbrirCaso: (casoId: string) => void;
  // Opcional: o slide final convida para o assistente com comando pronto.
  aoAbrirAssistente?: (comando: string) => void;
}

export function BriefingOperador({
  aberto,
  carga,
  aoFechar,
  aoTentarDeNovo,
  aoAbrirCaso,
  aoAbrirAssistente,
}: BriefingOperadorProps) {
  const abrirCaso = useCallback(
    (casoId: string) => {
      aoFechar();
      aoAbrirCaso(casoId);
    },
    [aoFechar, aoAbrirCaso],
  );

  const slides = useMemo<SlideHistoria[]>(() => {
    const agora = new Date();
    // Leitura em curso ou falha: um slide honesto em vez de números
    // inventados. Erro sai com a mensagem crua — quem opera precisa saber
    // que o resumo não chegou, não uma versão polida do problema.
    if (carga.estado === 'carregando') {
      return [
        {
          id: 'carregando',
          titulo: 'Lendo o resumo do dia…',
          corpo: (
            <div className="bf-capa-corpo">
              <p className="bf-capa-titulo" id="bf-titulo">Lendo o resumo do dia…</p>
              <p className="bf-capa-data">{dataLonga(agora)}</p>
            </div>
          ),
        },
      ];
    }
    if (carga.estado === 'erro') {
      return [
        {
          id: 'erro',
          titulo: 'O resumo do operador ainda não chegou',
          corpo: (
            <>
              <div className="bf-slide-cab">
                <p className="bf-kicker">Resumo do operador</p>
              </div>
              <h2 className="bf-titulo" id="bf-titulo">O resumo do operador ainda não chegou</h2>
              <p className="bf-texto">
                A leitura falhou e nada foi inventado no lugar: {carga.mensagem}
              </p>
            </>
          ),
          acao: { texto: 'Tentar de novo', aoClicar: aoTentarDeNovo },
        },
      ];
    }
    const resumo = carga.dados;
    // Dia zerado é resposta honesta, não silêncio: capa + um slide dizendo
    // que o operador ainda não trabalhou, com o convite ao assistente.
    const base = comporSlidesBriefing(resumo);
    const slidesBase = briefingTemConteudo(resumo)
      ? base
      : [
          base[0]!,
          {
            id: 'vazio',
            tipo: 'atividade' as const,
            kicker: 'Enquanto você estava fora',
            titulo: 'O operador ainda não trabalhou hoje',
            texto: 'Quando ele assumir um caso, o que fez e o que voltar para você aparecem aqui.',
          },
          base[base.length - 1]!,
        ];
    return slidesBase.map((s) => {
      const escuro = s.tipo === 'capa' || s.tipo === 'cta';
      const corpo = <CorpoSlide slide={s} agora={agora} desde={resumo.desde} aoAbrirCaso={abrirCaso} />;
      if (s.tipo === 'cta') {
        return {
          id: s.id,
          titulo: s.titulo,
          escuro,
          corpo,
          acao: {
            texto: 'Pergunte ao assistente',
            aoClicar: () => {
              aoFechar();
              aoAbrirAssistente?.(COMANDO_ASSISTENTE);
            },
          },
        };
      }
      return { id: s.id, titulo: s.titulo, escuro, corpo };
    });
  }, [carga, abrirCaso, aoFechar, aoAbrirAssistente, aoTentarDeNovo]);

  return (
    <StoryOverlay
      aberto={aberto}
      slides={slides}
      aoFechar={aoFechar}
      textoTeclas="Setas trocam de slide · Enter segue o botão · Esc fecha"
      avancoMs={AVANCO_MS}
      rotuloProgresso="Progresso do briefing"
    />
  );
}
