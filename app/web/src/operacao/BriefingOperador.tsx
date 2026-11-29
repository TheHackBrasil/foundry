// Overlay do briefing do operador (padrao "anticipation", spec 0016 formato
// stories): a capa escura com a data, os slides do que aconteceu no dia, o
// que voltou para o analista navegavel ao caso e o convite para o
// assistente. Abre sozinho uma vez por dia quando ha o que contar e por
// botao no painel; teclado completo e prefers-reduced-motion sem autoplay.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ResumoOperador } from './api.ts';
import { comporSlidesBriefing, dataLonga, haQuanto, type SlideBriefing } from './briefing.ts';
import { useMovimentoReduzido } from '../shaders/index.ts';
import { IconePausa, IconeRetomar, IconeSeta } from '../components/icones.tsx';
import '../briefing.css';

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

function marcarVistoHoje(hoje = new Date()): void {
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
  const slides = useMemo(() => comporSlidesBriefing(resumo), [resumo]);
  const [idx, setIdx] = useState(0);
  const [pausado, setPausado] = useState(false);
  const reduzido = useMovimentoReduzido();
  const fecharRef = useRef<HTMLButtonElement | null>(null);
  const cartaoRef = useRef<HTMLDivElement | null>(null);
  const anunciadoRef = useRef<string | null>(null);
  const focoAntesRef = useRef<HTMLElement | null>(null);

  const total = slides.length;
  const idxEfetivo = Math.min(idx, Math.max(0, total - 1));
  const atual = slides[idxEfetivo];
  const noUltimo = idxEfetivo === total - 1;
  const noEscuro = atual?.tipo === 'capa' || atual?.tipo === 'cta';

  const fechar = useCallback(() => {
    marcarVistoHoje();
    aoFechar();
    focoAntesRef.current?.focus();
  }, [aoFechar]);

  const irPara = useCallback(
    (n: number) => {
      setPausado(true);
      setIdx(Math.max(0, Math.min(n, total - 1)));
    },
    [total],
  );

  const abrirCasoAtual = useCallback(() => {
    const casoId = atual?.linhas?.find((l) => l.casoId)?.casoId;
    if (casoId) {
      fechar();
      aoAbrirCaso(casoId);
      return true;
    }
    return false;
  }, [atual, fechar, aoAbrirCaso]);

  const seguirCta = useCallback(() => {
    if (atual?.tipo === 'cta') {
      fechar();
      if (aoAbrirAssistente) aoAbrirAssistente(COMANDO_ASSISTENTE);
      return;
    }
    if (!abrirCasoAtual() && !noUltimo) irPara(idxEfetivo + 1);
    else if (noUltimo) fechar();
  }, [atual, abrirCasoAtual, aoAbrirAssistente, fechar, irPara, idxEfetivo, noUltimo]);

  // Abertura: guarda quem tinha foco para devolver no fechar, marca o dia e
  // leva o foco ao botao de fechar (controle sempre alcançavel).
  useEffect(() => {
    if (!aberto) return;
    focoAntesRef.current = document.activeElement as HTMLElement | null;
    marcarVistoHoje();
    setIdx(0);
    setPausado(false);
    fecharRef.current?.focus();
    aoAnunciar('Briefing do operador aberto. Setas trocam de slide, Esc fecha.');
  }, [aberto, aoAnunciar]);

  // Avanco automatico pausavel; reduced-motion nao autoplay.
  useEffect(() => {
    if (!aberto || reduzido || pausado || total <= 1 || noUltimo) return;
    const t = window.setTimeout(() => setIdx((i) => Math.min(i + 1, total - 1)), AVANCO_MS);
    return () => window.clearTimeout(t);
  }, [aberto, reduzido, pausado, idxEfetivo, total, noUltimo]);

  // Cada slide anunciado uma vez na regiao viva da torre.
  useEffect(() => {
    if (!aberto || !atual) return;
    const chave = `${idxEfetivo}:${atual.id}`;
    if (anunciadoRef.current === chave) return;
    anunciadoRef.current = chave;
    aoAnunciar(`Slide ${idxEfetivo + 1} de ${total}: ${atual.titulo}.`);
  }, [aberto, atual, idxEfetivo, total, aoAnunciar]);

  // Teclado no documento enquanto aberto: setas trocam, Enter segue o alvo
  // do slide, Esc fecha. Tab fica dentro do cartao (trap leve).
  useEffect(() => {
    if (!aberto) return;
    const aoTecla = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          irPara(idxEfetivo + 1);
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          irPara(idxEfetivo - 1);
          break;
        case 'Home':
          e.preventDefault();
          irPara(0);
          break;
        case 'End':
          e.preventDefault();
          irPara(total - 1);
          break;
        case 'Escape':
          e.preventDefault();
          fechar();
          break;
        case 'Enter': {
          const alvo = e.target as HTMLElement | null;
          if (alvo?.closest('button, a')) break;
          e.preventDefault();
          seguirCta();
          break;
        }
        case 'Tab': {
          const cartao = cartaoRef.current;
          if (!cartao) break;
          const focaveis = Array.from(
            cartao.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])'),
          ).filter((el) => !el.hasAttribute('disabled'));
          const primeiro = focaveis[0];
          const ultimo = focaveis[focaveis.length - 1];
          if (!primeiro || !ultimo) break;
          const ativo = document.activeElement as HTMLElement | null;
          if (e.shiftKey && (ativo === primeiro || !cartao.contains(ativo))) {
            e.preventDefault();
            ultimo.focus();
          } else if (!e.shiftKey && (ativo === ultimo || !cartao.contains(ativo))) {
            e.preventDefault();
            primeiro.focus();
          }
          break;
        }
      }
    };
    document.addEventListener('keydown', aoTecla, true);
    return () => document.removeEventListener('keydown', aoTecla, true);
  }, [aberto, idxEfetivo, total, irPara, fechar, seguirCta]);

  if (!aberto || !atual) return null;

  return (
    <div className="bf-veu" data-testid="bf-veu">
      <div
        ref={cartaoRef}
        className="bf-cartao"
        data-escuro={noEscuro ? 'true' : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bf-titulo"
        aria-describedby="bf-teclas"
      >
        <div className="bf-topo">
          <span className="bf-marca" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
              <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="8" cy="8" r="2.4" fill="currentColor" />
            </svg>
          </span>
          <ol className="bf-progresso" aria-label="Progresso do briefing">
            {slides.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="bf-seg"
                  data-ativa={i === idxEfetivo ? 'true' : undefined}
                  data-feita={i < idxEfetivo ? 'true' : undefined}
                  data-pausada={i === idxEfetivo && (pausado || reduzido) ? 'true' : undefined}
                  aria-label={`Slide ${i + 1} de ${total}: ${s.titulo}`}
                  aria-current={i === idxEfetivo ? 'true' : undefined}
                  onClick={() => irPara(i)}
                >
                  <span className="bf-seg-trilho">
                    <span className="bf-seg-barra" style={{ '--avanco': `${AVANCO_MS}ms` } as CSSProperties} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <button ref={fecharRef} type="button" className="bf-x" aria-label="Fechar briefing" onClick={fechar}>
            <svg viewBox="0 0 16 16" width="16" height="16" focusable="false" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="bf-corpo" key={atual.id}>
          <CorpoSlide slide={atual} agora={new Date()} desde={resumo.desde} />
        </div>

        <div className="bf-acoes">
          {atual.tipo === 'cta' ? (
            <button type="button" className="botao bf-cta" onClick={seguirCta}>
              <span>Pergunte ao assistente</span>
              <IconeSeta />
            </button>
          ) : atual.linhas?.some((l) => l.casoId) ? (
            <button type="button" className="botao bf-cta" onClick={seguirCta}>
              <span>Abrir o caso</span>
              <IconeSeta />
            </button>
          ) : noUltimo ? (
            <button type="button" className="botao bf-cta" onClick={fechar}>
              <span>Ver a operação</span>
              <IconeSeta />
            </button>
          ) : null}
          <div className="bf-nav">
            {!reduzido && (
              <button
                type="button"
                className="bf-seta-lado"
                aria-label={pausado ? 'Retomar avanço automático' : 'Pausar avanço automático'}
                onClick={() => setPausado((p) => !p)}
              >
                {pausado ? <IconeRetomar /> : <IconePausa />}
              </button>
            )}
            <button
              type="button"
              className="bf-seta-lado"
              aria-label="Slide anterior"
              disabled={idxEfetivo === 0}
              onClick={() => irPara(idxEfetivo - 1)}
            >
              <span className="insights-flip">
                <IconeSeta />
              </span>
            </button>
            <button
              type="button"
              className="bf-seta-lado"
              aria-label="Próximo slide"
              disabled={noUltimo}
              onClick={() => irPara(idxEfetivo + 1)}
            >
              <IconeSeta />
            </button>
          </div>
        </div>
        <p id="bf-teclas" className="bf-teclas">
          Setas trocam de slide · Enter segue o botão · Esc fecha
        </p>
      </div>
    </div>
  );
}
