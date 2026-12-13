// Wrapper React do Prisma Acústico Mineral (spec 0037): zero re-render por
// quadro — o componente monta o motor uma vez e passa estado/tema/movimento
// por refs de instância. Fallback SVG estático em prefers-reduced-motion e
// quando o WebGL não sobe ou o contexto se perde.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import {
  criarVisualizadorAudio,
  type EstadoVisualizadorAudio,
  type EnquadramentoVisualizadorAudio,
  type VisualizadorAudioInstancia,
} from './visualizadorAudioMotor.ts';

export interface VisualizadorAudioShaderProps {
  estado: EstadoVisualizadorAudio;
  enquadramento: EnquadramentoVisualizadorAudio;
  analyserRef?: RefObject<AnalyserNode | null>;
  energiaRef?: RefObject<number>;
  movimentoReduzido?: boolean;
  className?: string;
}

function temaAtual(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.tema === 'dark' ? 'dark' : 'light';
}

function ehCoarseOuEstreito(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 59.99rem)').matches
  );
}

// Cartaz estático do prisma: orbe mineral com 4 fitas harmônicas — a mesma
// leitura do shader em repouso, desenhada em SVG para quem pediu menos
// movimento ou cujo WebGL não está disponível.
function FallbackEstatico({ enquadramento }: { enquadramento: EnquadramentoVisualizadorAudio }) {
  const fitas = [0.32, 0.44, 0.56, 0.68];
  return (
    <svg
      className="vas-fallback"
      viewBox={enquadramento === 'modal' ? '0 0 342 156' : '0 0 340 112'}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="vas-orbe" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="var(--change)" stopOpacity="0.34" />
          <stop offset="62%" stopColor="var(--cord)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--cord)" stopOpacity="0" />
        </radialGradient>
      </defs>
      {fitas.map((y, i) => (
        <path
          key={i}
          d={`M0 ${y * 100} C 90 ${y * 100 - 8 - i * 2}, 250 ${y * 100 + 8 + i * 2}, 342 ${y * 100 - 4}`}
          fill="none"
          stroke={i % 2 === 0 ? 'var(--change)' : 'var(--ok)'}
          strokeOpacity={0.34 - i * 0.05}
          strokeWidth={1.6 - i * 0.2}
          strokeLinecap="round"
        />
      ))}
      <circle cx="50%" cy="50%" r="30%" fill="url(#vas-orbe)" />
    </svg>
  );
}

export interface VisualizadorAudioHandle {
  /** Pulso de stream (chunk de texto/bloco chegando): alimenta a correnteza
      de gotículas sem provocar re-render. */
  pulse: (forca?: number) => void;
}

export const VisualizadorAudioShader = forwardRef<VisualizadorAudioHandle, VisualizadorAudioShaderProps>(function VisualizadorAudioShader({
  estado,
  enquadramento,
  analyserRef,
  energiaRef,
  movimentoReduzido = false,
  className,
}: VisualizadorAudioShaderProps, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const instanciaRef = useRef<VisualizadorAudioInstancia | null>(null);
  const [semWebgl, setSemWebgl] = useState(false);

  // Montagem única: o motor cuida de observers, FPS e contexto.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || movimentoReduzido) return;
    const instancia = criarVisualizadorAudio({
      canvas,
      layout: enquadramento,
      theme: temaAtual(),
      state: estado,
      mobileProfile: ehCoarseOuEstreito(),
      reducedMotion: false,
      getAnalyser: () => analyserRef?.current ?? null,
      getEnergia: () => energiaRef?.current ?? 0,
      onContextChange: (situacao) => {
        if (situacao === 'unsupported' || situacao === 'error') setSemWebgl(true);
        if (situacao === 'lost') setSemWebgl(true);
        if (situacao === 'ready') setSemWebgl(false);
      },
    });
    instanciaRef.current = instancia;
    return () => {
      instancia.destroy();
      instanciaRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movimentoReduzido]);

  useImperativeHandle(ref, () => ({
    pulse: (forca?: number) => instanciaRef.current?.pulseStream(forca),
  }));

  // Mudanças de estado/tema chegam por instância, sem re-render.
  useEffect(() => {
    instanciaRef.current?.setState(estado);
  }, [estado]);

  useEffect(() => {
    instanciaRef.current?.setLayout(enquadramento);
  }, [enquadramento]);

  useEffect(() => {
    const instancia = instanciaRef.current;
    if (!instancia) return;
    instancia.setTheme(temaAtual());
    const alvo = document.documentElement;
    const observer = new MutationObserver(() => instancia.setTheme(temaAtual()));
    observer.observe(alvo, { attributes: true, attributeFilter: ['data-tema'] });
    return () => observer.disconnect();
  }, []);

  if (movimentoReduzido || semWebgl) {
    return (
      <div className={`vas${className ? ` ${className}` : ''}`} data-fallback="true">
        <FallbackEstatico enquadramento={enquadramento} />
      </div>
    );
  }

  return (
    <div className={`vas${className ? ` ${className}` : ''}`}>
      <canvas ref={canvasRef} className="vas-canvas" aria-hidden="true" />
    </div>
  );
});
