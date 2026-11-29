// Entrada de insights (spec 0016): sequencia curta estilo "stories" no
// overlay compartilhado (StoryOverlay, mesmo do briefing do operador), um
// insight por vez, computada dos GETs existentes — a porta de entrada que
// prova valor em segundos para quem nao conhece o produto. A lista de
// pedidos fica por tras do veu; "Rever a apresentacao" reabre quando quiser.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AlvoFocoGenUI, Metricas } from '../../../shared/model.ts';
import type { PedidoResumo } from '../api.ts';
import { comporInsights } from '../insights.ts';
import { chaveCurta } from '../format.ts';
import { listarCasos, listarMetricas } from '../operacao/api.ts';
import type { CasoLista } from '../operacao/dominio.ts';
import { StoryOverlay, type SlideHistoria } from './StoryOverlay.tsx';
import { IconeMais } from './icones.tsx';
import '../insights.css';

export interface EntradaInsightsProps {
  pedidos: PedidoResumo[];
  // Mesmo criterio do bloco original: lista ok e vazia vira "Nada para mostrar".
  vazio: boolean;
  // true enquanto a primeira carga de pedidos nao chegou.
  aguardando: boolean;
  // Sobe a cada evento SSE: a sequencia re-agrega junto com o resto da torre.
  pulsoEventoSeq: number;
  aoAbrirPedido: (pedidoId: string, foco?: AlvoFocoGenUI) => void;
  aoEnviarDocumento: () => void;
  aoAnunciar: (texto: string) => void;
}

// Quem ja viu a sequencia nesta sessao cai direto na lista (sessionStorage:
// a cada visita nova a apresentacao volta). Chave versionada como o resto.
const CHAVE_VISTO = 'forseti:insights:v1';

function jaViu(): boolean {
  try {
    return window.sessionStorage.getItem(CHAVE_VISTO) === '1';
  } catch {
    return false;
  }
}

function marcarVisto(): void {
  try {
    window.sessionStorage.setItem(CHAVE_VISTO, '1');
  } catch {
    // sem armazenamento: a apresentacao volta na proxima navegacao interna
  }
}

const AVANCO_MS = 7000;

// Lista da torre: titulo, dica, ate 8 pedidos com selo, botao de envio e o
// atalho para rever a apresentacao quando ha insights compostos.
function EstadoVazio({
  vazio,
  pedidos,
  aoEnviarDocumento,
  aoRever,
}: {
  vazio: boolean;
  pedidos: PedidoResumo[];
  aoEnviarDocumento: () => void;
  aoRever?: () => void;
}) {
  return (
    <section aria-labelledby="vazio-titulo" className="vazio">
      <h1 id="vazio-titulo">{vazio ? 'Nada para mostrar ainda' : 'Escolha um pedido'}</h1>
      <p className="dica">
        Envie uma NF-e, CT-e, planilha ou e-mail. O Forseti compara o que cada fonte
        declara, aponta divergências e gera tarefas por setor.
      </p>
      {pedidos.length > 0 && (
        <nav aria-label="Pedidos disponíveis" style={{ width: '100%' }}>
          <ul className="vazio-pedidos">
            {pedidos.slice(0, 8).map((p) => {
              const emitente = p.emitente?.trim() || chaveCurta(p.pedidoId);
              const divs = p.divergencias ?? 0;
              const selo =
                p.status === 'cancelada'
                  ? 'Cancelada'
                  : (p.atrasoDias ?? 0) > 0
                    ? `+${p.atrasoDias}d de atraso`
                    : divs > 0
                      ? `${divs} ${divs === 1 ? 'desvio' : 'desvios'}`
                      : 'Consistente';
              return (
                <li key={p.pedidoId}>
                  <a href={`#/pedido/${encodeURIComponent(p.pedidoId)}`} className="vazio-pedido">
                    <span className="vazio-pedido-nome">{emitente}</span>
                    <span className="vazio-pedido-meta num">
                      {selo} · …{p.pedidoId.slice(-6)}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {pedidos.length > 8 && (
            <p className="dica vazio-pedidos-extra">
              Mais {pedidos.length - 8} pedidos na lista lateral.
            </p>
          )}
        </nav>
      )}
      <div className="vazio-acoes">
        <button type="button" className="botao vazio-acao" onClick={aoEnviarDocumento}>
          <IconeMais />
          <span>Enviar documento</span>
        </button>
        {aoRever && (
          <button type="button" className="botao-sutil vazio-rever" onClick={aoRever}>
            Rever a apresentação
          </button>
        )}
      </div>
    </section>
  );
}

export function EntradaInsights({
  pedidos,
  vazio,
  aguardando,
  pulsoEventoSeq,
  aoAbrirPedido,
  aoEnviarDocumento,
  aoAnunciar,
}: EntradaInsightsProps) {
  const [apresentando, setApresentando] = useState(() => !jaViu());
  const [dados, setDados] = useState<{ casos: CasoLista[]; metricas: Metricas | null } | null>(null);
  const fetchSeq = useRef(0);

  // Casos e metricas entram no compositor; falha de um GET derruba so os
  // insights que dependem dele (carga parcial, degradacao por fonte). Os
  // dados buscam sempre: o botao "Rever a apresentacao" precisa saber que
  // ha o que mostrar mesmo depois de a sequencia encerrar.
  useEffect(() => {
    let vivo = true;
    const seq = ++fetchSeq.current;
    void Promise.allSettled([listarCasos(), listarMetricas()]).then(([rCasos, rMetricas]) => {
      if (!vivo || seq !== fetchSeq.current) return;
      setDados({
        casos: rCasos.status === 'fulfilled' ? rCasos.value.casos : [],
        metricas: rMetricas.status === 'fulfilled' ? rMetricas.value.metricas : null,
      });
    });
    return () => {
      vivo = false;
    };
  }, [pulsoEventoSeq]);

  const insights = useMemo(
    () => (dados ? comporInsights(pedidos, dados.casos, dados.metricas) : null),
    [pedidos, dados],
  );
  const temApresentacao = !!insights?.length;

  const fechar = useCallback(() => {
    marcarVisto();
    setApresentando(false);
    aoAnunciar('Apresentação encerrada. A lista de pedidos está visível.');
  }, [aoAnunciar]);

  const reabrir = useCallback(() => {
    setApresentando(true);
    aoAnunciar('Apresentação reaberta. Setas trocam de slide, Esc fecha.');
  }, [aoAnunciar]);

  const slides = useMemo<SlideHistoria[]>(
    () =>
      (insights ?? []).map((it) => ({
        id: it.id,
        titulo: it.titulo,
        corpo: (
          <>
            <div className="bf-slide-cab">
              <p className="bf-kicker">O que o Forseti já viu</p>
            </div>
            <h2 className="bf-titulo" id="bf-titulo">
              {it.titulo}
            </h2>
            <p className="bf-texto">{it.texto}</p>
            {it.simulacao && <span className="pilula-sutil insights-sim">simulação</span>}
          </>
        ),
        acao: {
          texto: 'Ver no pedido',
          aoClicar: () => {
            marcarVisto();
            setApresentando(false);
            aoAbrirPedido(it.pedidoId, it.foco);
          },
        },
      })),
    [insights, aoAbrirPedido],
  );

  return (
    <>
      {aguardando && !insights ? (
        <p className="meta insights-carga">Carregando…</p>
      ) : (
        <EstadoVazio
          vazio={vazio}
          pedidos={pedidos}
          aoEnviarDocumento={aoEnviarDocumento}
          aoRever={temApresentacao ? reabrir : undefined}
        />
      )}
      <StoryOverlay
        aberto={apresentando && temApresentacao}
        slides={slides}
        aoFechar={fechar}
        textoTeclas="Setas trocam de insight · Enter abre o pedido · Esc pula"
        avancoMs={AVANCO_MS}
        aoAnunciar={aoAnunciar}
        rotuloProgresso="Progresso da apresentação"
      />
    </>
  );
}
