// Entrada permanente (spec 0016 + spec 0019, RF15-RF18): a mesa de trabalho
// mostra decisões que esperam um humano, acompanhamentos em curso do
// operador/cobranças e o que mudou nas últimas 24 horas — tudo composto
// client-side dos GETs existentes, com deep link específico por item.
// A apresentação de insights (stories) continua acessível por ação
// explícita e abre num painel sobre a mesa, que nunca some da tela.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { AlvoFocoGenUI, ItemRevisao, Metricas } from '../../../shared/model.ts';
import type { PlanoContatoProjetado } from '../../../shared/casos.ts';
import { CASOS_ATIVOS } from '../../../shared/excecoes.ts';
import type { PedidoResumo } from '../api.ts';
import { listarRevisao } from '../apiOps.ts';
import { comporInsights, comporMesa, type Insight, type ItemMesa } from '../insights.ts';
import { chaveCurta, formatarMomento } from '../format.ts';
import { listarCasos, listarCobrancas, listarCompromissos, listarMetricas, listarPlanos } from '../operacao/api.ts';
import type { CasoLista, CobrancaLista, CompromissoLista } from '../operacao/dominio.ts';
import { useMovimentoReduzido } from '../shaders/index.ts';
import { IconeMais, IconePausa, IconeRetomar, IconeSeta } from './icones.tsx';
import '../insights.css';

export interface EntradaInsightsProps {
  pedidos: PedidoResumo[];
  // Mesmo criterio do bloco original: lista ok e vazia vira estado vazio.
  vazio: boolean;
  // true enquanto a primeira carga de pedidos nao chegou.
  aguardando: boolean;
  // Sobe a cada evento SSE: a mesa recompõe junto com o resto da torre.
  pulsoEventoSeq: number;
  aoAbrirPedido: (pedidoId: string, foco?: AlvoFocoGenUI) => void;
  aoEnviarDocumento: () => void;
  aoAnunciar: (texto: string) => void;
}

// Quem ja viu a apresentação nesta sessao ganha o rótulo "Rever" no botão
// (sessionStorage). A mesa nunca depende dele: é permanente por padrão.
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
    // sem armazenamento: o rótulo volta a "Ver" na próxima navegação interna
  }
}

const AVANCO_MS = 7000;
// Fanout de planos: um GET por caso ativo da sessão, limitado para a mesa
// não virar metralhadora de requisições numa sessão comprida.
const LIMITE_PLANOS_MESA = 12;

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

// Carga por fonte: erro guarda a mensagem; ok depois de uma falha mantém o
// último dado bom com aviso explícito (parcial visível, não silencioso).
type Fonte<T> =
  | { estado: 'carregando' }
  | { estado: 'erro'; mensagem: string }
  | { estado: 'ok'; dados: T; aviso?: string };

function paraFonte<T>(r: PromiseSettledResult<T>, prev: Fonte<T>): Fonte<T> {
  if (r.status === 'fulfilled') return { estado: 'ok', dados: r.value };
  const mensagem = mensagemDe(r.reason);
  if (prev.estado === 'ok') {
    return { ...prev, aviso: `Atualização falhou (${mensagem}); mostrando os dados anteriores.` };
  }
  return { estado: 'erro', mensagem };
}

interface FontesMesa {
  casos: Fonte<CasoLista[]>;
  metricas: Fonte<Metricas>;
  cobrancas: Fonte<CobrancaLista[]>;
  compromissos: Fonte<CompromissoLista[]>;
  revisao: Fonte<ItemRevisao[]>;
  planos: Fonte<Map<string, PlanoContatoProjetado[]>>;
}

const ROTULO_FONTE: Record<keyof FontesMesa, string> = {
  casos: 'a fila de casos',
  metricas: 'as métricas',
  cobrancas: 'as cobranças',
  compromissos: 'os compromissos de retorno',
  revisao: 'a fila de revisão',
  planos: 'os planos de contato',
};

// Item da mesa: todo acionável é um <a> com deep link específico — abre,
// recarrega e compartilha como link de verdade (RF16/RF19).
export function ItemMesaLinha({ item }: { item: ItemMesa }) {
  return (
    <li>
      <a className="mesa-item" href={item.href}>
        <span className="mesa-item-topo">
          <span className="mesa-item-titulo">{item.titulo}</span>
          {item.exemplo && <span className="pilula-sutil">exemplo</span>}
        </span>
        <span className="mesa-item-detalhe meta">{item.detalhe}</span>
        {item.em && (
          <time className="meta mono" dateTime={item.em}>
            {formatarMomento(item.em)}
          </time>
        )}
      </a>
    </li>
  );
}

function SecaoMesa({
  titulo,
  itens,
  fontes,
  fontesMesa,
  vazio,
  carregandoNota,
}: {
  titulo: string;
  itens: ItemMesa[];
  fontes: Array<keyof FontesMesa>;
  fontesMesa: FontesMesa;
  vazio: string;
  carregandoNota: string;
}) {
  const carregando = fontes.some((f) => fontesMesa[f].estado === 'carregando') && itens.length === 0;
  const falhas = fontes
    .map((f) => ({ nome: ROTULO_FONTE[f], f: fontesMesa[f] }))
    .filter(({ f }) => f.estado === 'erro' || (f.estado === 'ok' && f.aviso))
    .map(({ nome, f }) =>
      f.estado === 'erro'
        ? `Não foi possível ler ${nome}.`
        : f.estado === 'ok' && f.aviso
          ? `${nome}: ${f.aviso}`
          : '',
    );

  return (
    <section className="mesa-sec" aria-label={titulo}>
      <h2 className="mesa-sec-t">{titulo}</h2>
      {falhas.map((f) => (
        <p key={f} className="mesa-aviso" role="status">
          {f}
        </p>
      ))}
      {carregando && (
        <p className="meta mesa-carga" role="status">
          <span className="cmd-spinner" aria-hidden="true" /> {carregandoNota}
        </p>
      )}
      {!carregando && itens.length === 0 && <p className="meta">{vazio}</p>}
      {itens.length > 0 && (
        <ul className="mesa-itens">
          {itens.map((i) => (
            <ItemMesaLinha key={i.id} item={i} />
          ))}
        </ul>
      )}
    </section>
  );
}

// A apresentação de insights inteira: abre por ação explícita sobre a mesa,
// com o mesmo ritmo de stories (autoplay pausável, teclado, reduced-motion).
function ApresentacaoInsights({
  insights,
  aoAbrirPedido,
  aoEncerrar,
  aoAnunciar,
}: {
  insights: Insight[];
  aoAbrirPedido: (pedidoId: string, foco?: AlvoFocoGenUI) => void;
  aoEncerrar: () => void;
  aoAnunciar: (texto: string) => void;
}) {
  const [idx, setIdx] = useState(0);
  const [pausado, setPausado] = useState(false);
  const reduzido = useMovimentoReduzido();
  const anunciadoRef = useRef<string | null>(null);

  const total = insights.length;
  const idxEfetivo = Math.min(idx, Math.max(0, total - 1));
  const atual = insights[idxEfetivo];
  const noUltimo = idxEfetivo === total - 1;

  const irPara = useCallback(
    (n: number) => {
      setPausado(true);
      setIdx(Math.max(0, Math.min(n, total - 1)));
    },
    [total],
  );

  const abrirAtual = useCallback(() => {
    if (!atual) return;
    aoAbrirPedido(atual.pedidoId, atual.foco);
  }, [atual, aoAbrirPedido]);

  useEffect(() => {
    if (reduzido || pausado || total <= 1 || noUltimo) return;
    const t = window.setTimeout(() => setIdx((i) => Math.min(i + 1, total - 1)), AVANCO_MS);
    return () => window.clearTimeout(t);
  }, [reduzido, pausado, idxEfetivo, total, noUltimo]);

  useEffect(() => {
    if (!atual) return;
    const chave = `${idxEfetivo}:${atual.id}`;
    if (anunciadoRef.current === chave) return;
    anunciadoRef.current = chave;
    aoAnunciar(`Insight ${idxEfetivo + 1} de ${total}: ${atual.titulo}.`);
  }, [atual, idxEfetivo, total, aoAnunciar]);

  useEffect(() => {
    if (total === 0) return;
    const aoTecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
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
          aoEncerrar();
          break;
        case 'Enter':
          if (alvo?.closest('button, a, summary, [role="button"], [role="link"]')) break;
          e.preventDefault();
          abrirAtual();
          break;
      }
    };
    document.addEventListener('keydown', aoTecla);
    return () => document.removeEventListener('keydown', aoTecla);
  }, [total, idxEfetivo, irPara, aoEncerrar, abrirAtual]);

  return (
    <section className="insights" aria-labelledby="insights-titulo" aria-describedby="insights-teclas">
      <div className="insights-topo">
        <ol className="insights-progresso" aria-label="Progresso da apresentação">
          {insights.map((it, i) => (
            <li key={it.id}>
              <button
                type="button"
                className="insights-seg"
                data-ativa={i === idxEfetivo ? 'true' : undefined}
                data-feita={i < idxEfetivo ? 'true' : undefined}
                data-pausada={i === idxEfetivo && (pausado || reduzido) ? 'true' : undefined}
                aria-label={`Insight ${i + 1} de ${total}: ${it.titulo}`}
                aria-current={i === idxEfetivo ? 'true' : undefined}
                onClick={() => irPara(i)}
              >
                <span className="insights-seg-trilho">
                  <span
                    className="insights-seg-barra"
                    style={{ '--avanco': `${AVANCO_MS}ms` } as CSSProperties}
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="botao-sutil insights-pular" onClick={aoEncerrar}>
          Fechar apresentação
        </button>
      </div>

      {atual ? (
        <>
          <div className="insights-corpo" key={atual.id}>
            <p className="insights-kicker">O que o Forseti já viu</p>
            <h1 id="insights-titulo" className="insights-titulo">
              {atual.titulo}
            </h1>
            <p className="insights-texto">{atual.texto}</p>
            {atual.simulacao && <span className="pilula-sutil insights-sim">simulação</span>}
          </div>

          <div className="insights-acoes">
            <a
              className="botao insights-cta"
              href={`#/pedido/${encodeURIComponent(atual.pedidoId)}`}
              onClick={(e) => {
                e.preventDefault();
                abrirAtual();
              }}
            >
              <span>Ver no pedido</span>
              <IconeSeta />
            </a>
            {noUltimo && (
              <button type="button" className="botao-sutil" onClick={aoEncerrar}>
                Voltar para a mesa
              </button>
            )}
            <div className="insights-nav">
              {!reduzido && (
                <button
                  type="button"
                  className="botao-sutil insights-avanco"
                  aria-label={pausado ? 'Retomar avanço automático' : 'Pausar avanço automático'}
                  onClick={() => setPausado((p) => !p)}
                >
                  {pausado ? <IconeRetomar /> : <IconePausa />}
                </button>
              )}
              <button
                type="button"
                className="botao-sutil insights-avanco"
                aria-label="Insight anterior"
                disabled={idxEfetivo === 0}
                onClick={() => irPara(idxEfetivo - 1)}
              >
                <span className="insights-flip">
                  <IconeSeta />
                </span>
              </button>
              <button
                type="button"
                className="botao-sutil insights-avanco"
                aria-label="Próximo insight"
                disabled={noUltimo}
                onClick={() => irPara(idxEfetivo + 1)}
              >
                <IconeSeta />
              </button>
            </div>
          </div>
          <p id="insights-teclas" className="meta insights-teclas">
            Setas trocam de insight · Enter abre o pedido · Esc fecha
          </p>
        </>
      ) : (
        <div className="insights-corpo">
          <p className="insights-kicker">O que o Forseti já viu</p>
          <h1 id="insights-titulo" className="insights-titulo">
            Nada para apresentar ainda
          </h1>
          <p className="insights-texto">
            Quando houver pedidos, divergências e casos, a apresentação conta o que o produto já
            percebeu. A mesa abaixo continua valendo.
          </p>
        </div>
      )}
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
  const [apresentacao, setApresentacao] = useState(false);
  const [visto, setVisto] = useState(jaViu);
  const [fontes, setFontes] = useState<FontesMesa>({
    casos: { estado: 'carregando' },
    metricas: { estado: 'carregando' },
    cobrancas: { estado: 'carregando' },
    compromissos: { estado: 'carregando' },
    revisao: { estado: 'carregando' },
    planos: { estado: 'carregando' },
  });
  const [recarregando, setRecarregando] = useState(false);
  const fetchSeq = useRef(0);

  // Cinco GETs em paralelo + fanout de planos por caso ativo da sessão.
  // Cada fonte cai no próprio estado: parcial explícito, nunca tela quebrada.
  const carregar = useCallback(async () => {
    const seq = ++fetchSeq.current;
    const [rCasos, rMetricas, rCobrancas, rCompromissos, rRevisao] = await Promise.allSettled([
      listarCasos(),
      listarMetricas(),
      listarCobrancas(),
      listarCompromissos(),
      listarRevisao(),
    ]);
    if (seq !== fetchSeq.current) return;

    const casosOk = rCasos.status === 'fulfilled' ? rCasos.value.casos : null;
    const ativos = (casosOk ?? [])
      .filter((c) => c.daSessao && CASOS_ATIVOS.has(c.status))
      .slice(0, LIMITE_PLANOS_MESA);
    const rPlanos = await Promise.allSettled(ativos.map((c) => listarPlanos(c.id)));
    if (seq !== fetchSeq.current) return;

    const planosPorCaso = new Map<string, PlanoContatoProjetado[]>();
    let falhasPlanos = 0;
    rPlanos.forEach((r, i) => {
      if (r.status === 'fulfilled') planosPorCaso.set(ativos[i]!.id, r.value);
      else falhasPlanos += 1;
    });

    setFontes((prev) => {
      const fontePlanos: Fonte<Map<string, PlanoContatoProjetado[]>> =
        casosOk === null
          ? // Sem casos não há como saber quais planos pedir: mesmo erro da fonte.
            prev.planos.estado === 'ok'
            ? { ...prev.planos, aviso: 'Atualização falhou junto com a fila de casos.' }
            : { estado: 'erro', mensagem: 'A fila de casos falhou junto.' }
          : {
              estado: 'ok',
              dados: planosPorCaso,
              ...(falhasPlanos > 0
                ? { aviso: `Não foi possível ler os planos de ${falhasPlanos} ${falhasPlanos === 1 ? 'caso' : 'casos'}.` }
                : {}),
            };
      return {
        casos: paraFonte(
          rCasos.status === 'fulfilled'
            ? { status: 'fulfilled', value: rCasos.value.casos }
            : { status: 'rejected', reason: rCasos.reason },
          prev.casos,
        ),
        metricas: paraFonte(
          rMetricas.status === 'fulfilled'
            ? { status: 'fulfilled', value: rMetricas.value.metricas }
            : { status: 'rejected', reason: rMetricas.reason },
          prev.metricas,
        ),
        cobrancas: paraFonte(
          rCobrancas.status === 'fulfilled'
            ? { status: 'fulfilled', value: rCobrancas.value.cobrancas }
            : { status: 'rejected', reason: rCobrancas.reason },
          prev.cobrancas,
        ),
        compromissos: paraFonte(
          rCompromissos.status === 'fulfilled'
            ? { status: 'fulfilled', value: rCompromissos.value.compromissos }
            : { status: 'rejected', reason: rCompromissos.reason },
          prev.compromissos,
        ),
        revisao: paraFonte(
          rRevisao.status === 'fulfilled'
            ? { status: 'fulfilled', value: rRevisao.value.itens }
            : { status: 'rejected', reason: rRevisao.reason },
          prev.revisao,
        ),
        planos: fontePlanos,
      };
    });
    setRecarregando(false);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar, pulsoEventoSeq]);

  const casos = fontes.casos.estado === 'ok' ? fontes.casos.dados : [];
  const metricas = fontes.metricas.estado === 'ok' ? fontes.metricas.dados : null;
  const cobrancas = fontes.cobrancas.estado === 'ok' ? fontes.cobrancas.dados : [];
  const compromissos = fontes.compromissos.estado === 'ok' ? fontes.compromissos.dados : [];
  const revisao = fontes.revisao.estado === 'ok' ? fontes.revisao.dados : [];
  const planosPorCaso = fontes.planos.estado === 'ok' ? fontes.planos.dados : new Map<string, PlanoContatoProjetado[]>();

  const mesa = useMemo(
    () => comporMesa({ casos, cobrancas, compromissos, revisao, planosPorCaso, agora: new Date().toISOString() }),
    [casos, cobrancas, compromissos, revisao, planosPorCaso],
  );

  const insights = useMemo(() => comporInsights(pedidos, casos, metricas), [pedidos, casos, metricas]);

  const abrirApresentacao = useCallback(() => {
    setApresentacao(true);
    aoAnunciar('Apresentação aberta sobre a mesa de trabalho.');
  }, [aoAnunciar]);

  const encerrarApresentacao = useCallback(() => {
    marcarVisto();
    setVisto(true);
    setApresentacao(false);
    aoAnunciar('Apresentação encerrada. A mesa de trabalho segue visível.');
  }, [aoAnunciar]);

  const recarregarManual = useCallback(() => {
    setRecarregando(true);
    void carregar();
  }, [carregar]);

  return (
    <section className="mesa" aria-labelledby="mesa-t">
      <header className="mesa-cab">
        <div className="mesa-cab-texto">
          <h1 id="mesa-t">Mesa de trabalho</h1>
          <p className="meta">
            O que espera a sua decisão, o que o operador acompanha e o que mudou nas últimas 24
            horas.
          </p>
        </div>
        <div className="mesa-acoes">
          <button type="button" className="botao" onClick={aoEnviarDocumento}>
            <IconeMais />
            <span>Enviar documento</span>
          </button>
          <button type="button" className="botao-sutil" onClick={abrirApresentacao}>
            {visto ? 'Rever a apresentação' : 'Ver a apresentação'}
          </button>
          <button type="button" className="botao-sutil" disabled={recarregando} onClick={recarregarManual}>
            {recarregando ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
      </header>

      {apresentacao && (
        <ApresentacaoInsights
          insights={insights}
          aoAbrirPedido={aoAbrirPedido}
          aoEncerrar={encerrarApresentacao}
          aoAnunciar={aoAnunciar}
        />
      )}

      <div className="mesa-grade">
        <SecaoMesa
          titulo="Decisões que esperam você"
          itens={mesa.decisoes}
          fontes={['revisao', 'planos', 'casos', 'cobrancas']}
          fontesMesa={fontes}
          vazio={aguardando ? 'Carregando a fila de pedidos…' : 'Nada esperando a sua decisão.'}
          carregandoNota="Lendo filas de decisão…"
        />
        <SecaoMesa
          titulo="Em acompanhamento"
          itens={mesa.acompanhamentos}
          fontes={['cobrancas', 'compromissos', 'planos']}
          fontesMesa={fontes}
          vazio="Nenhum contato, cobrança ou retorno prometido em curso. Quando o operador trabalhar ou a transportadora prometer retorno, aparece aqui."
          carregandoNota="Lendo o que está em curso…"
        />
        <SecaoMesa
          titulo="Mudanças nas últimas 24 horas"
          itens={mesa.mudancas}
          fontes={['casos', 'cobrancas']}
          fontesMesa={fontes}
          vazio="Nenhuma mudança nas últimas 24 horas."
          carregandoNota="Lendo as mudanças recentes…"
        />
      </div>

      <section className="mesa-pedidos" aria-labelledby="mesa-pedidos-t">
        <h2 className="mesa-sec-t" id="mesa-pedidos-t">
          Pedidos na torre
        </h2>
        {vazio ? (
          <p className="meta">
            Nenhum pedido ainda. Envie uma NF-e, CT-e, planilha ou e-mail: o Forseti compara o que
            cada fonte declara, aponta divergências e gera tarefas por setor.
          </p>
        ) : pedidos.length === 0 ? (
          <p className="meta mesa-carga" role="status">
            <span className="cmd-spinner" aria-hidden="true" /> Carregando pedidos…
          </p>
        ) : (
          <>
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
              <p className="dica vazio-pedidos-extra">Mais {pedidos.length - 8} pedidos na lista lateral.</p>
            )}
          </>
        )}
      </section>
    </section>
  );
}
