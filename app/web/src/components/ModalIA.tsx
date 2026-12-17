// Modal dedicado da IA (spec 0037): bottom sheet mobile na família visual
// da paleta de busca. Digitar ou Falar terminam no mesmo caminho já
// existente — abrirAssistente(comando, pedidoId) navega para #/ia e
// auto-executa; o modal é só o portão de entrada polegar-friendly.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { PedidoResumo } from '../api.ts';
import { useVoz } from '../useVoz.ts';
import { usePresencaAnimada } from '../usePresencaAnimada.ts';
import { useFocoInicialDialogo } from '../useFocoInicialDialogo.ts';
import { focoElementos } from '../focoDialogo.ts';
import '../modal-ia.css';
import { IconeFechar, IconeMic, IconeParar, IconePrismaIA } from './icones.tsx';
import { VisualizadorAudioShader } from './VisualizadorAudioShader.tsx';

interface Props {
  aberto: boolean;
  // Centro X (viewport, px) do botão que abriu o modal, quando há gatilho
  // medido (esfera da pill). Ausente, o sheet usa o fallback 50% 100%.
  originX?: number;
  aoFechar: () => void;
  pedidos: readonly PedidoResumo[];
  pedidoId: string | null;
  aoAbrirAssistente: (comando?: string, pedidoId?: string) => void;
}

type ModoModal = 'digitar' | 'falar';

// Contrato puro do envio (spec 0037): texto aparado vira comando do
// assistente no pedido em contexto; vazio não envia coisa nenhuma.
export function prepararEnvioModalIA(
  texto: string,
  pedidoId: string | null,
): { comando: string; pedidoId?: string } | null {
  const limpo = texto.trim();
  if (!limpo) return null;
  return { comando: limpo, ...(pedidoId ? { pedidoId } : {}) };
}

// Origem do sheet dentro do próprio painel: o gatilho chega em X da
// viewport e o transform-origin do .mia é relativo à caixa do .mia, então
// desconta a borda esquerda do painel e prende o resultado à largura dele
// (cartão desktop centrado é mais estreito que a viewport).
export function origemRelativaModalIA(
  origemViewportX: number | undefined,
  painelLeft: number,
  painelWidth: number,
): number | undefined {
  if (origemViewportX === undefined || !Number.isFinite(origemViewportX) || !(painelWidth > 0)) {
    return undefined;
  }
  return Math.min(Math.max(origemViewportX - painelLeft, 0), painelWidth);
}

const CHIPS_SUGESTAO = [
  'Resumir a situação do pedido',
  'Quais são as pendências agora?',
  'Montar a mensagem para a parte',
  'Comparar versões em divergência',
] as const;

const SAIDA_MS = 180;

export function ModalIA({ aberto, originX, aoFechar, pedidos, pedidoId, aoAbrirAssistente }: Props) {
  const presenca = usePresencaAnimada(aberto, SAIDA_MS);
  const painelRef = useRef<HTMLDivElement | null>(null);
  const campoRef = useRef<HTMLTextAreaElement | null>(null);
  const [origemRelativa, setOrigemRelativa] = useState<number | undefined>(undefined);

  // Mede o painel em layout (offset*, sem o transform da entrada) antes da
  // pintura: converte o X do gatilho em origem local do sheet. Sem gatilho,
  // a variável fica ausente e o CSS cai no fallback 50% 100%.
  useLayoutEffect(() => {
    const painel = painelRef.current;
    if (!aberto || !presenca.montado || !painel || originX === undefined) {
      setOrigemRelativa(undefined);
      return;
    }
    const veuLeft = painel.offsetParent?.getBoundingClientRect().left ?? 0;
    setOrigemRelativa(origemRelativaModalIA(originX, veuLeft + painel.offsetLeft, painel.offsetWidth));
  }, [aberto, presenca.montado, originX]);
  useFocoInicialDialogo(aberto && presenca.montado, painelRef, campoRef);

  const [modo, setModo] = useState<ModoModal>('digitar');
  const [texto, setTexto] = useState('');
  const textoPreVozRef = useRef('');

  const voz = useVoz({
    aoTranscrever: (trecho) => {
      const base = textoPreVozRef.current;
      setTexto(base ? `${base} ${trecho}` : trecho);
    },
    aoConcluir: (textoFinal) => {
      const base = textoPreVozRef.current;
      setTexto(base ? `${base} ${textoFinal}` : textoFinal);
    },
  });

  // Escape fecha, Tab cicla dentro do painel (mesma armadilha dos drawers
  // da casa) e o foco volta a quem abriu — o shell inteiro fica inerte
  // enquanto o modal está aberto (composição em App.tsx).
  useEffect(() => {
    if (!aberto) return;
    const acionadorAnterior =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const aoTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        aoFechar();
        return;
      }
      if (e.key === 'Tab' && painelRef.current) {
        const focaveis = focoElementos(painelRef.current);
        if (focaveis.length === 0) return;
        const primeiro = focaveis[0];
        const ultimo = focaveis.at(-1);
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo?.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro?.focus();
        }
      }
    };
    document.addEventListener('keydown', aoTecla);
    return () => {
      document.removeEventListener('keydown', aoTecla);
      document.body.style.overflow = prevOverflow;
      acionadorAnterior?.focus({ preventScroll: true });
    };
  }, [aberto, aoFechar]);

  // Trocar de aba ou fechar interrompe a escuta — o canal de microfone
  // nunca fica aberto fora da aba Falar nem com o modal fora da tela.
  useEffect(() => {
    if ((!aberto || modo !== 'falar') && voz.ouvindo) voz.cancelar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, modo]);

  const pedidoAtual = pedidoId ? pedidos.find((p) => p.pedidoId === pedidoId) : undefined;
  const rotuloContexto = pedidoAtual
    ? [pedidoAtual.emitente, pedidoAtual.destinatario].filter(Boolean).join(' × ') || pedidoAtual.pedidoId
    : 'Todos os pedidos';

  const enviar = () => {
    const pacote = prepararEnvioModalIA(texto, pedidoId);
    if (!pacote) return;
    if (voz.ouvindo) voz.cancelar();
    aoAbrirAssistente(pacote.comando, pacote.pedidoId);
    setTexto('');
    aoFechar();
  };

  const irDireto = () => {
    if (voz.ouvindo) voz.cancelar();
    aoAbrirAssistente(undefined, pedidoId ?? undefined);
    aoFechar();
  };

  const alternarVoz = () => {
    if (!voz.ouvindo) {
      textoPreVozRef.current = texto.trim();
    }
    voz.alternar();
  };

  const hrefIA = pedidoId ? `#/ia/${encodeURIComponent(pedidoId)}` : '#/ia';

  if (!presenca.montado) return null;

  const micIndisponivel = !voz.suportado;

  const painel = (
    <div
      className="mia-veu"
      data-fase={presenca.fase}
      onClick={(e) => {
        if (e.target === e.currentTarget) aoFechar();
      }}
    >
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Perguntar ao assistente IA"
        className="mia"
        data-fase={presenca.fase}
        style={
          origemRelativa !== undefined
            ? ({ '--mia-origin-x': `${origemRelativa}px` } as CSSProperties)
            : undefined
        }
      >
        <div className="mia-topo">
          <span className="mia-contexto" title={rotuloContexto}>
            <IconePrismaIA />
            <span className="mia-contexto-rotulo">{rotuloContexto}</span>
          </span>
          <button type="button" className="mia-fechar" aria-label="Fechar" onClick={aoFechar}>
            <IconeFechar />
          </button>
        </div>

        <div className="mia-segmento" role="tablist" aria-label="Modo de entrada">
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'digitar'}
            className="mia-seg-btn"
            data-ativo={modo === 'digitar' ? 'true' : 'false'}
            onClick={() => setModo('digitar')}
          >
            Digitar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'falar'}
            className="mia-seg-btn"
            data-ativo={modo === 'falar' ? 'true' : 'false'}
            disabled={micIndisponivel}
            title={micIndisponivel ? 'Reconhecimento de voz indisponível neste navegador' : undefined}
            onClick={() => setModo('falar')}
          >
            Falar
          </button>
        </div>

        {modo === 'digitar' ? (
          <div className="mia-corpo">
            <textarea
              ref={campoRef}
              className="mia-texto"
              rows={3}
              placeholder="Pergunte sobre pedidos, prazos ou divergências…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  enviar();
                }
              }}
            />
            <div className="mia-chips">
              {CHIPS_SUGESTAO.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="mia-chip"
                  onClick={() => {
                    setTexto(chip);
                    campoRef.current?.focus();
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mia-cta"
              disabled={!texto.trim()}
              onClick={enviar}
            >
              Abrir na IA
            </button>
          </div>
        ) : (
          <div className="mia-corpo">
            <div className="mia-voz-palco">
              <VisualizadorAudioShader
                estado={voz.ouvindo ? 'listening' : 'idle'}
                enquadramento="modal"
                analyserRef={voz.analyserRef}
                energiaRef={voz.energiaRef}
                movimentoReduzido={voz.movimentoReduzido}
              />
            </div>
            {voz.erro && (
              <p className="mia-voz-erro" role="alert">{voz.erro}</p>
            )}
            <textarea
              className="mia-texto mia-texto-voz"
              rows={2}
              placeholder="A transcrição aparece aqui — edite antes de enviar."
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              aria-label="Transcrição editável"
            />
            <div className="mia-voz-acoes">
              <button
                type="button"
                className="mia-voz-btn"
                data-ouvindo={voz.ouvindo ? 'true' : 'false'}
                onClick={alternarVoz}
                aria-pressed={voz.ouvindo}
              >
                {voz.ouvindo ? <IconeParar /> : <IconeMic />}
                <span>{voz.ouvindo ? 'Parar' : 'Falar'}</span>
              </button>
              <button
                type="button"
                className="mia-cta mia-cta-voz"
                disabled={!texto.trim()}
                onClick={enviar}
              >
                Enviar para IA
              </button>
            </div>
          </div>
        )}

        <div className="mia-rodape">
          <a
            href={hrefIA}
            className="mia-link-direto"
            onClick={(e) => {
              e.preventDefault();
              irDireto();
            }}
          >
            Ir direto para a página da IA
          </a>
        </div>
      </div>
    </div>
  );

  return createPortal(painel, document.body);
}
