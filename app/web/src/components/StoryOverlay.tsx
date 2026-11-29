// Shell de apresentacao em "stories" (padrao anticipation da Origin): veu
// escurecido, cartao alto central, marca, tracos de progresso clicaveis, X,
// setas laterais, avanco automatico pausavel, teclado completo e trap de
// foco. Os conteudos vem do chamador — aqui so mora a mecanica.
//
// Usado pelo briefing do operador (operacao/BriefingOperador.tsx) e pela
// entrada de insights (components/EntradaInsights.tsx): mesma camada de
// apresentacao, conteudos diferentes. prefers-reduced-motion: sem autoplay
// e transicoes suavizadas via CSS.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useMovimentoReduzido } from '../shaders/index.ts';
import { IconePausa, IconeRetomar, IconeSeta } from './icones.tsx';
import '../briefing.css';

export interface SlideHistoria {
  id: string;
  // Titulo curto do slide para o aria das barras e o anuncio na regiao viva.
  titulo: string;
  // true: capa/cta no gradiente do monolito (data-escuro no cartao).
  escuro?: boolean;
  corpo: ReactNode;
  // Botao principal do rodape; sem ele, Enter avanca (ou fecha no ultimo).
  acao?: { texto: string; aoClicar: () => void };
}

export interface StoryOverlayProps {
  aberto: boolean;
  slides: SlideHistoria[];
  aoFechar: () => void;
  // Texto do rodape de ajuda do teclado.
  textoTeclas: string;
  // Milissegundos por slide no avanco automatico (0 desliga).
  avancoMs?: number;
  aoAnunciar: (texto: string) => void;
  // Rotulo da regiao "progresso" para leitor de tela.
  rotuloProgresso: string;
}

export function StoryOverlay({
  aberto,
  slides,
  aoFechar,
  textoTeclas,
  avancoMs = 8000,
  aoAnunciar,
  rotuloProgresso,
}: StoryOverlayProps) {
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

  // Abertura: guarda quem tinha foco para devolver no fechar, reinicia a
  // sequencia e leva o foco ao botao de fechar.
  useEffect(() => {
    if (!aberto) return;
    focoAntesRef.current = document.activeElement as HTMLElement | null;
    setIdx(0);
    setPausado(false);
    fecharRef.current?.focus();
  }, [aberto]);

  // Avanco automatico pausavel; reduced-motion nao autoplay.
  useEffect(() => {
    if (!aberto || reduzido || pausado || total <= 1 || noUltimo || avancoMs <= 0) return;
    const t = window.setTimeout(() => setIdx((i) => Math.min(i + 1, total - 1)), avancoMs);
    return () => window.clearTimeout(t);
  }, [aberto, reduzido, pausado, idxEfetivo, total, noUltimo, avancoMs]);

  // Cada slide anunciado uma vez na regiao viva da torre.
  useEffect(() => {
    if (!aberto || !atual) return;
    const chave = `${idxEfetivo}:${atual.id}`;
    if (anunciadoRef.current === chave) return;
    anunciadoRef.current = chave;
    aoAnunciar(`Slide ${idxEfetivo + 1} de ${total}: ${atual.titulo}.`);
  }, [aberto, atual, idxEfetivo, total, aoAnunciar]);

  // Teclado capturado no documento enquanto aberto; Tab fica no cartao.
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
    };
    document.addEventListener('keydown', aoTecla, true);
    return () => document.removeEventListener('keydown', aoTecla, true);
  }, [aberto, idxEfetivo, total, irPara, fechar, seguir]);

  if (!aberto || !atual) return null;

  return (
    <div className="bf-veu" data-testid="bf-veu">
      <div
        ref={cartaoRef}
        className="bf-cartao"
        data-escuro={atual.escuro ? 'true' : undefined}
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
            <svg viewBox="0 0 16 16" width="16" height="16" focusable="false" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="bf-corpo" key={atual.id}>
          {atual.corpo}
        </div>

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
