// Shell de apresentação em "stories" (spec 0032, padrão anticipation): véu
// escurecido, cartão alto central, marca, traços de progresso clicáveis, X,
// setas laterais, avanço automático pausável, teclado completo e trap de
// foco. Os conteúdos vêm do chamador — aqui só mora a mecânica.
//
// Usado pelo briefing do operador (operacao/BriefingOperador.tsx). Entrada
// e saída passam por usePresencaAnimada, a mesma coreografia das gavetas;
// prefers-reduced-motion desliga o autoplay e suaviza as transições no CSS.
// O chamador remonta o overlay por `key` a cada abertura: a sequência nasce
// zerada e a animação de entrada replaya sozinha, sem efeito de reset.

import { useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useMovimentoReduzido } from '../shaders/index.ts';
import { usePresencaAnimada } from '../usePresencaAnimada.ts';
import { useFocoInicialDialogo } from '../useFocoInicialDialogo.ts';
import { IconeFechar, IconePausa, IconeRetomar, IconeSeta } from './icones.tsx';
import '../briefing.css';

export interface SlideHistoria {
  id: string;
  // Título curto do slide para o aria das barras e o anúncio na região viva.
  titulo: string;
  // true: capa/cta no gradiente do monólito (data-escuro no cartão).
  escuro?: boolean;
  corpo: ReactNode;
  // Botão principal do rodapé; sem ele, Enter avança (ou fecha no último).
  acao?: { texto: string; aoClicar: () => void };
}

export interface StoryOverlayProps {
  aberto: boolean;
  slides: SlideHistoria[];
  aoFechar: () => void;
  // Texto do rodapé de ajuda do teclado.
  textoTeclas: string;
  // Milissegundos por slide no avanço automático (0 desliga).
  avancoMs?: number;
  // Rótulo da região "progresso" para leitor de tela.
  rotuloProgresso: string;
}

export function StoryOverlay({
  aberto,
  slides,
  aoFechar,
  textoTeclas,
  avancoMs = 8000,
  rotuloProgresso,
}: StoryOverlayProps) {
  const [idx, setIdx] = useState(0);
  const [pausado, setPausado] = useState(false);
  const reduzido = useMovimentoReduzido();
  const { montado, fase } = usePresencaAnimada(aberto, 180);
  const fecharRef = useRef<HTMLButtonElement | null>(null);
  const cartaoRef = useRef<HTMLDivElement | null>(null);
  const focoAntesRef = useRef<HTMLElement | null>(null);

  // Guarda quem tinha foco para devolver no fechar. Só escreve ref — o
  // rAF de useFocoInicialDialogo corre depois e não interfere. Se algum
  // chamador reabrir sem remontar, a transição para aberto recaptura.
  useEffect(() => {
    if (aberto) focoAntesRef.current = document.activeElement as HTMLElement | null;
  }, [aberto]);

  // Foco inicial no X assim que o cartão existe de verdade na tela.
  useFocoInicialDialogo(montado && fase !== 'saindo', cartaoRef, fecharRef);

  const total = slides.length;
  const idxEfetivo = Math.min(idx, Math.max(0, total - 1));
  const atual = slides[idxEfetivo];
  const noUltimo = idxEfetivo === total - 1;

  const fechar = useCallback(() => {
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

  const seguir = useCallback(() => {
    if (atual?.acao) {
      atual.acao.aoClicar();
      return;
    }
    if (!noUltimo) irPara(idxEfetivo + 1);
    else fechar();
  }, [atual, fechar, irPara, idxEfetivo, noUltimo]);

  // Avanço automático pausável; reduced-motion não autoplay e a saída não
  // deixa o índice correr atrás do cartão desmontado.
  useEffect(() => {
    if (!aberto || reduzido || pausado || total <= 1 || noUltimo || avancoMs <= 0) return;
    const t = window.setTimeout(() => setIdx((i) => Math.min(i + 1, total - 1)), avancoMs);
    return () => window.clearTimeout(t);
  }, [aberto, reduzido, pausado, idxEfetivo, total, noUltimo, avancoMs]);

  // Teclado capturado no documento enquanto aberto; Tab fica no cartão.
  // Effect Event lê sempre índice e callbacks frescos sem re-inscrever o
  // listener a cada troca de slide.
  const aoTecla = useEffectEvent((e: KeyboardEvent) => {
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
        seguir();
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
  });
  useEffect(() => {
    if (!aberto) return;
    // Effect Event não vai nas deps nem direto no listener: quem o DOM
    // chama é a casca, e ela invoca aoTecla sempre com o render mais novo.
    const ouvinte = (e: KeyboardEvent) => aoTecla(e);
    document.addEventListener('keydown', ouvinte, true);
    return () => document.removeEventListener('keydown', ouvinte, true);
  }, [aberto]);

  if (!montado || !atual) return null;

  return (
    <div className="bf-veu" data-fase={fase} data-testid="bf-veu">
      <div
        ref={cartaoRef}
        className="bf-cartao"
        data-escuro={atual.escuro ? 'true' : undefined}
        data-fase={fase}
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
          <ol className="bf-progresso" aria-label={rotuloProgresso}>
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
                    <span className="bf-seg-barra" style={{ '--avanco': `${avancoMs}ms` } as CSSProperties} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <button ref={fecharRef} type="button" className="bf-x" aria-label="Fechar apresentação" onClick={fechar}>
            <IconeFechar />
          </button>
        </div>

        <div className="bf-corpo" key={atual.id}>
          {atual.corpo}
        </div>

        {/* O slide atual sai anunciado na região viva própria do overlay:
            o texto muda a cada troca e o leitor de tela fala uma vez. */}
        <p className="bf-live" role="status" aria-atomic="true">
          Slide {idxEfetivo + 1} de {total}: {atual.titulo}.
        </p>

        <div className="bf-acoes">
          {atual.acao ? (
            <button type="button" className="botao bf-cta" onClick={atual.acao.aoClicar}>
              <span>{atual.acao.texto}</span>
              <IconeSeta />
            </button>
          ) : noUltimo ? (
            <button type="button" className="botao bf-cta" onClick={fechar}>
              <span>Fechar</span>
              <IconeSeta />
            </button>
          ) : null}
          <div className="bf-nav">
            {!reduzido && avancoMs > 0 && total > 1 && (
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
              <span className="bf-flip">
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
          {textoTeclas}
        </p>
      </div>
    </div>
  );
}
