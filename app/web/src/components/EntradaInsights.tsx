// Entrada permanente (spec 0019, RF15-RF18; spec 0033, RF3): a mesa de
// trabalho mostra decisões que esperam um humano, acompanhamentos em curso
// do operador/cobranças e o que mudou nas últimas 24 horas — tudo composto
// client-side dos GETs existentes, com deep link específico por item.
// A apresentação temporizada de insights foi aposentada de verdade: sem
// timer, sem storage, sem auto-abertura. O que sobrou é a sequência
// manual — abre só pelo botão "Ver a apresentação", com o GET de
// métricas lazy (uma leitura por sessão). O CTA de Mandatos fica visível
// no cabeçalho; demonstração e primeiro uso vêm depois das superfícies
// operacionais.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemRevisao, Metricas } from '../../../shared/model.ts';
import type { PlanoContatoProjetado } from '../../../shared/casos.ts';
import { CASOS_ATIVOS } from '../../../shared/excecoes.ts';
import type { PedidoResumo } from '../api.ts';
import { listarRevisao } from '../apiOps.ts';
import { comporInsights, comporMudancas, type ItemMesa } from '../insights.ts';
import { comporFilaTrabalho, atrasoTexto, type ItemTrabalho, type AvisoConfig } from '../prioridade.ts';
import { chaveCurta, formatarMomento } from '../format.ts';
import { listarCasos, listarCobrancas, listarCompromissos, listarMetricas, listarPlanos } from '../operacao/api.ts';
import type { CasoLista, CobrancaLista, CompromissoLista } from '../operacao/dominio.ts';
import { dataLonga } from '../operacao/briefing.ts';
import { listarFilaOperacional, type FilaOperacionalResposta } from '../valor/api.ts';
import { adaptarFilaServidor } from '../valor/fila.ts';
import { IconeMais, IconeSeta } from './icones.tsx';
import { StoryOverlay, type SlideHistoria } from './StoryOverlay.tsx';
import { DemoInterativa } from './DemoInterativa.tsx';
import { PrimeiroUso } from './PrimeiroUso.tsx';
import { ResultadosAuditaveis } from './ResultadosAuditaveis.tsx';
import '../insights.css';

export interface EntradaInsightsProps {
  pedidos: PedidoResumo[];
  // Mesmo criterio do bloco original: lista ok e vazia vira estado vazio.
  vazio: boolean;
  // true enquanto a primeira carga de pedidos nao chegou.
  aguardando: boolean;
  // Sobe a cada evento SSE: a mesa recompõe junto com o resto da torre.
  pulsoEventoSeq: number;
  aoEnviarDocumento: () => void;
  aoAnunciar: (texto: string) => void;
  // Demo muda o cookie de workspace e grava eventos: a torre inteira precisa reler.
  aoDadosOperacionaisAlterados?: () => void;
}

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
  filaServidor: Fonte<FilaOperacionalResposta>;
  casos: Fonte<CasoLista[]>;
  cobrancas: Fonte<CobrancaLista[]>;
  compromissos: Fonte<CompromissoLista[]>;
  revisao: Fonte<ItemRevisao[]>;
  planos: Fonte<Map<string, PlanoContatoProjetado[]>>;
}

const ROTULO_FONTE: Record<keyof FontesMesa, string> = {
  filaServidor: 'a fila priorizada pelo servidor',
  casos: 'a fila de casos',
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

// Item da fila de trabalho: o <a> é a linha inteira (deep link específico,
// RF16/RF19) e o rótulo da CTA aparece como texto de ação — sem botão
// aninhado em botão. Nível de prioridade vira atributo para o CSS; o motivo
// da posição é texto visível, não tooltip (RF3).
export function ItemTrabalhoLinha({ item, agoraIso }: { item: ItemTrabalho; agoraIso: string }) {
  const rotuloOrigem = item.proveniencia === 'demonstracao'
    ? 'demonstração'
    : item.proveniencia === 'seed'
      ? 'exemplo'
      : item.exemplo
        ? 'exemplo'
        : null;
  return (
    <li>
      <a className="fila-item" href={item.cta.href} data-nivel={item.nivel}>
        <div className="fila-item-principal">
          <span className="fila-item-topo">
            <span className="fila-item-indicador" aria-hidden="true" />
            <span className="fila-item-titulo">{item.titulo}</span>
            {rotuloOrigem && <span className="fila-item-tag">{rotuloOrigem}</span>}
          </span>
          {(item.empresa || item.detalhe) && (
            <span className="fila-item-detalhe meta">
              {item.empresa && <strong className="fila-item-empresa">{item.empresa}</strong>}
              {item.empresa && item.detalhe ? ' · ' : null}
              {item.detalhe}
            </span>
          )}
          <span className="fila-item-motivo">
            {item.motivoPrioridade}
            {item.ultimaAcao ? ` · ${item.ultimaAcao}` : ''}
          </span>
        </div>
        <div className="fila-item-lateral">
          <span className="fila-item-fatos">
            {item.prazo ? (
              <time
                className="fila-item-prazo num"
                data-vencido={item.prazo.vencido ? 'true' : undefined}
                data-proximo={!item.prazo.vencido && item.prazo.proximo ? 'true' : undefined}
                dateTime={item.prazo.em}
              >
                {item.prazo.rotulo} {formatarMomento(item.prazo.em)}
                {item.prazo.vencido && ` (${atrasoTexto(item.prazo.em, agoraIso)})`}
              </time>
            ) : (
              <span className="fila-item-prazo meta">Sem prazo</span>
            )}
            {item.responsavel && <span className="meta">Com {item.responsavel}</span>}
          </span>
          <span className="fila-item-cta">
            {item.cta.rotulo}
            <IconeSeta />
          </span>
        </div>
      </a>
    </li>
  );
}

// Falha de configuração consolidada (RF4): um aviso claro no topo, fora da
// fila, com ação específica. Nunca esconde o estado real — a fila de casos
// continua mostrando cada cobrança parada.
function AvisoConfiguracao({ aviso }: { aviso: AvisoConfig }) {
  return (
    <section className="mesa-aviso-config" aria-label="Problema de configuração">
      <div className="mesa-aviso-config-texto">
        <strong>{aviso.titulo}</strong>
        <p className="meta">{aviso.detalhe}</p>
      </div>
      <a className="botao-sutil" href={aviso.cta.href}>
        {aviso.cta.rotulo}
      </a>
    </section>
  );
}

// A fila dominante da entrada. Estados explícitos: carregando, vazio real,
// erro parcial por fonte (padrão Fonte<T> já existente) e a lista.
function FilaTrabalhoSecao({
  itens,
  fontesMesa,
  aguardando,
  agoraIso,
  usandoServidor,
}: {
  itens: ItemTrabalho[];
  fontesMesa: FontesMesa;
  aguardando: boolean;
  agoraIso: string;
  usandoServidor: boolean;
}) {
  const fontesApoio: Array<keyof FontesMesa> = ['revisao', 'planos', 'casos', 'cobrancas', 'compromissos'];
  const fontePrincipalCarregando = fontesMesa.filaServidor.estado === 'carregando';
  const carregando = fontePrincipalCarregando && itens.length === 0;
  const falhasServidor =
    fontesMesa.filaServidor.estado === 'erro'
      ? [`Não foi possível ler ${ROTULO_FONTE.filaServidor}. A lista abaixo é o recorte local de segurança, montado com as fontes disponíveis, e pode divergir da prioridade oficial.`]
      : fontesMesa.filaServidor.estado === 'ok' && fontesMesa.filaServidor.aviso
        ? [`${ROTULO_FONTE.filaServidor}: ${fontesMesa.filaServidor.aviso}`]
        : [];
  const falhasApoio = usandoServidor
    ? []
    : fontesApoio
        .map((f) => ({ nome: ROTULO_FONTE[f], f: fontesMesa[f] }))
        .filter(({ f }) => f.estado === 'erro' || (f.estado === 'ok' && f.aviso))
        .map(({ nome, f }) =>
          f.estado === 'erro'
            ? `Não foi possível ler ${nome}.`
            : f.estado === 'ok' && f.aviso
              ? `${nome.charAt(0).toUpperCase()}${nome.slice(1)}: ${f.aviso}`
              : '',
        )
        .filter(Boolean);
  const falhas = [...falhasServidor, ...falhasApoio];

  return (
    <section className="mesa-fila" aria-label="Fila de trabalho por prioridade">
      {falhas.map((f) => (
        <p key={f} className="mesa-aviso" role="status">
          {f}
        </p>
      ))}
      {carregando && (
        <div className="mesa-fila-estado">
          <p className="meta mesa-carga" role="status">
            <span className="cmd-spinner" aria-hidden="true" /> Montando a fila de trabalho…
          </p>
        </div>
      )}
      {!carregando && itens.length === 0 && (
        <div className="mesa-fila-estado">
          <p className="mesa-fila-vazio-titulo">
            {aguardando
              ? 'Carregando a fila de pedidos…'
              : fontesMesa.filaServidor.estado === 'erro' || (!usandoServidor && fontesApoio.some((f) => fontesMesa[f].estado === 'erro'))
                ? 'Parte da fila não pôde ser lida'
                : 'Fila em dia'}
          </p>
          <p className="meta">
            {aguardando
              ? 'Lendo divergências, revisões e retornos ativos.'
              : fontesMesa.filaServidor.estado === 'erro' || (!usandoServidor && fontesApoio.some((f) => fontesMesa[f].estado === 'erro'))
                ? 'O que aparece acima é só o que falhou; tente atualizar.'
                : 'Nada esperando decisão ou ação. Quando uma divergência, revisão ou retorno vencido aparecer, entra aqui.'}
          </p>
        </div>
      )}
      {itens.length > 0 && (
        <ol className="fila-itens">
          {itens.map((i) => (
            <ItemTrabalhoLinha key={i.id} item={i} agoraIso={agoraIso} />
          ))}
        </ol>
      )}
    </section>
  );
}

function SecaoMesa({
  titulo,
  itens,
  fontes,
  fontesMesa,
  vazio,
  carregandoNota,
  ocultarTitulo = false,
}: {
  titulo: string;
  itens: ItemMesa[];
  fontes: Array<keyof FontesMesa>;
  fontesMesa: FontesMesa;
  vazio: string;
  carregandoNota: string;
  ocultarTitulo?: boolean;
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
      {!ocultarTitulo && <h2 className="mesa-sec-t">{titulo}</h2>}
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

export function EntradaInsights({
  pedidos,
  vazio,
  aguardando,
  pulsoEventoSeq,
  aoEnviarDocumento,
  aoAnunciar,
  aoDadosOperacionaisAlterados,
}: EntradaInsightsProps) {
  const [fontes, setFontes] = useState<FontesMesa>({
    filaServidor: { estado: 'carregando' },
    casos: { estado: 'carregando' },
    cobrancas: { estado: 'carregando' },
    compromissos: { estado: 'carregando' },
    revisao: { estado: 'carregando' },
    planos: { estado: 'carregando' },
  });
  const [recarregando, setRecarregando] = useState(false);
  const fetchSeq = useRef(0);
  // Apresentação manual de insights (spec 0033): abre só pelo botão "Ver a
  // apresentação" — sem timer, sem storage, sem auto-abertura. A sessão
  // remonta o overlay a cada abertura, como no briefing do operador.
  const [apresentacaoAberta, setApresentacaoAberta] = useState(false);
  const [apresentacaoSessao, setApresentacaoSessao] = useState(0);
  // Métricas só servem à apresentação: o GET é lazy e acontece uma vez,
  // quando a pessoa pede a sequência pela primeira vez.
  const [metricas, setMetricas] = useState<Metricas | null>(null);
  const metricasSeq = useRef(0);

  // Cinco GETs em paralelo + fanout de planos por caso ativo da sessão.
  // Cada fonte cai no próprio estado: parcial explícito, nunca tela quebrada.
  const carregar = useCallback(async () => {
    const seq = ++fetchSeq.current;
    const [rFilaServidor, rCasos, rCobrancas, rCompromissos, rRevisao] = await Promise.allSettled([
      listarFilaOperacional(),
      listarCasos(),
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
        filaServidor: paraFonte(
          rFilaServidor.status === 'fulfilled'
            ? { status: 'fulfilled', value: rFilaServidor.value }
            : { status: 'rejected', reason: rFilaServidor.reason },
          prev.filaServidor,
        ),
        casos: paraFonte(
          rCasos.status === 'fulfilled'
            ? { status: 'fulfilled', value: rCasos.value.casos }
            : { status: 'rejected', reason: rCasos.reason },
          prev.casos,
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
  const cobrancas = fontes.cobrancas.estado === 'ok' ? fontes.cobrancas.dados : [];
  const compromissos = fontes.compromissos.estado === 'ok' ? fontes.compromissos.dados : [];
  const revisao = fontes.revisao.estado === 'ok' ? fontes.revisao.dados : [];
  const planosPorCaso = fontes.planos.estado === 'ok' ? fontes.planos.dados : new Map<string, PlanoContatoProjetado[]>();

  // A fila de trabalho é a composição dominante da entrada (spec 0020, RF1):
  // prazo e decisão humana primeiro, ausente é desconhecido, deep link
  // específico por item. Mudanças de 24h e acompanhamentos são secundários.
  const trabalho = useMemo(
    () =>
      comporFilaTrabalho({
        casos,
        cobrancas,
        compromissos,
        revisao,
        planosPorCaso,
        pedidos,
        agora: new Date().toISOString(),
      }),
    [casos, cobrancas, compromissos, revisao, planosPorCaso, pedidos],
  );
  const mudancas = useMemo(
    () => comporMudancas(casos, cobrancas, new Date().toISOString()),
    [casos, cobrancas],
  );

  const usandoServidor = fontes.filaServidor.estado === 'ok';
  const filaServidor = useMemo(
    () =>
      fontes.filaServidor.estado === 'ok'
        ? adaptarFilaServidor(fontes.filaServidor.dados.itens, fontes.filaServidor.dados.avisosConfiguracao)
        : { itens: [], avisos: [] },
    [fontes.filaServidor],
  );
  const filaVisivel = usandoServidor ? filaServidor.itens : trabalho.fila;
  const avisosVisiveis = usandoServidor
    ? filaServidor.avisos
    : trabalho.avisoConfig
      ? [trabalho.avisoConfig]
      : [];

  const recarregarManual = useCallback(() => {
    setRecarregando(true);
    void carregar();
  }, [carregar]);

  const dadosDemoAlterados = useCallback(() => {
    void carregar();
    aoDadosOperacionaisAlterados?.();
  }, [carregar, aoDadosOperacionaisAlterados]);

  const abrirApresentacao = useCallback(() => {
    setApresentacaoSessao((s) => s + 1);
    setApresentacaoAberta(true);
    if (metricasSeq.current === 0) {
      const seq = ++metricasSeq.current;
      void listarMetricas()
        .then((r) => {
          if (seq === metricasSeq.current) setMetricas(r.metricas);
        })
        .catch(() => {
          // Sem métricas os insights que dependem dela ficam de fora —
          // degradação por fonte, nunca tela quebrada.
        });
    }
  }, []);

  // Cada insight vira um slide com a figura em corpo gigante (a identidade
  // editorial da sequência original), título e texto; o CTA navega para o
  // pedido. Sequência vazia vira capa honesta, nunca números inventados.
  const slidesApresentacao = useMemo<SlideHistoria[]>(() => {
    const itens = comporInsights(pedidos, casos, metricas);
    if (itens.length === 0) {
      return [
        {
          id: 'vazio',
          titulo: 'Nada para apresentar ainda',
          escuro: true,
          corpo: (
            <div className="bf-capa-corpo">
              <p className="bf-capa-titulo" id="bf-titulo">Nada para apresentar ainda</p>
              <p className="bf-capa-data">{dataLonga(new Date())}</p>
              <p className="bf-texto">
                Quando pedidos, divergências e casos acumularem leitura, a síntese do que o Forseti já viu aparece aqui.
              </p>
            </div>
          ),
        },
      ];
    }
    return itens.map((ins) => ({
      id: ins.id,
      titulo: ins.titulo,
      corpo: (
        <>
          <div className="bf-slide-cab">
            <p className="bf-kicker">O que o Forseti já viu</p>
            <p className="bf-atualizado">{dataLonga(new Date())}</p>
          </div>
          <p className="insights-figura num">{ins.figura}</p>
          <h2 className="bf-titulo" id="bf-titulo">
            {ins.titulo}
          </h2>
          <p className="bf-texto">
            {ins.texto}
            {ins.simulacao && (
              <>
                {' '}
                <span className="pilula-sutil insights-sim">simulação</span>
              </>
            )}
          </p>
        </>
      ),
      acao: {
        texto: 'Ver no pedido',
        aoClicar: () => {
          window.location.hash = `#/pedido/${encodeURIComponent(ins.pedidoId)}`;
        },
      },
    }));
  }, [pedidos, casos, metricas]);

  return (
    <section className="mesa" aria-labelledby="mesa-t">
      <header className="mesa-cab">
        <div className="mesa-cab-texto">
          <h1 id="mesa-t">Fila de trabalho</h1>
          <p className="meta">
            Decisões e ações por prioridade — prazo vencido e aprovação humana primeiro.
          </p>
        </div>
        <div className="mesa-acoes">
          <button type="button" className="botao mesa-btn-primario" onClick={aoEnviarDocumento}>
            <IconeMais />
            <span>Enviar documento</span>
          </button>
          {/* RF3: a autorização por mandato é parte do percurso principal,
              não um recurso escondido — link direto no cabeçalho da mesa. */}
          <a className="botao-sutil mesa-link-acao" href="#/mandatos">
            Mandatos
          </a>
          <button type="button" className="mesa-btn-discreto" disabled={recarregando} onClick={recarregarManual}>
            {recarregando ? 'Atualizando…' : 'Atualizar'}
          </button>
          {/* Reabertura manual da apresentação de insights: sequência sob
              demanda, nunca auto-aberta (spec 0033). */}
          <button type="button" className="mesa-btn-discreto" onClick={abrirApresentacao}>
            Ver a apresentação
          </button>
        </div>
      </header>

      {avisosVisiveis.map((aviso) => (
        <AvisoConfiguracao key={`${aviso.titulo}-${aviso.cta.href}`} aviso={aviso} />
      ))}

      <div className="mesa-principal">
        <div className="mesa-coluna-fila">
          <FilaTrabalhoSecao
            itens={filaVisivel}
            fontesMesa={fontes}
            aguardando={aguardando}
            agoraIso={new Date().toISOString()}
            usandoServidor={usandoServidor}
          />

          <div className="mesa-secundarias">
            <details className="mesa-sec-recolhivel">
              <summary>
                <span>Em acompanhamento</span>
                {trabalho.acompanhamentos.length > 0 && (
                  <span className="mesa-sec-cont num">{trabalho.acompanhamentos.length}</span>
                )}
                <span className="meta mesa-sec-nota">operador e transportadoras em curso</span>
              </summary>
              <SecaoMesa
                titulo="Em acompanhamento"
                ocultarTitulo
                itens={trabalho.acompanhamentos}
                fontes={['cobrancas', 'compromissos', 'planos']}
                fontesMesa={fontes}
                vazio="Nenhum contato, cobrança ou retorno prometido em curso."
                carregandoNota="Lendo o que está em curso…"
              />
            </details>
            <details className="mesa-sec-recolhivel">
              <summary>
                <span>Mudanças nas últimas 24 horas</span>
                {mudancas.length > 0 && <span className="mesa-sec-cont num">{mudancas.length}</span>}
                <span className="meta mesa-sec-nota">histórico recente</span>
              </summary>
              <SecaoMesa
                titulo="Mudanças nas últimas 24 horas"
                ocultarTitulo
                itens={mudancas}
                fontes={['casos', 'cobrancas']}
                fontesMesa={fontes}
                vazio="Nenhuma mudança nas últimas 24 horas."
                carregandoNota="Lendo as mudanças recentes…"
              />
            </details>
          </div>
        </div>

        <section className="mesa-pedidos" aria-labelledby="mesa-pedidos-t">
          <div className="mesa-pedidos-cab">
            <h2 className="mesa-sec-t" id="mesa-pedidos-t">
              Pedidos
            </h2>
            {pedidos.length > 0 && (
              <a className="mesa-pedidos-todos" href="#/pedidos">
                Ver todos ({pedidos.length})
              </a>
            )}
          </div>
          {vazio ? (
            <p className="meta mesa-pedidos-vazio">
              Nenhum pedido ainda. Envie uma NF-e, CT-e, planilha ou e-mail para comparar fontes e gerar tarefas.
            </p>
          ) : pedidos.length === 0 ? (
            <p className="meta mesa-carga mesa-pedidos-vazio" role="status">
              <span className="cmd-spinner" aria-hidden="true" /> Carregando pedidos…
            </p>
          ) : (
            <>
              <ul className="vazio-pedidos">
                {pedidos.slice(0, 8).map((p) => {
                  const emitente = p.emitente?.trim() || chaveCurta(p.pedidoId);
                  const divs = p.divergencias ?? 0;
                  const estadoSelo =
                    p.status === 'cancelada'
                      ? 'erro'
                      : (p.atrasoDias ?? 0) > 0 || divs > 0
                        ? 'divergente'
                        : 'ok';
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
                        <span className="vazio-pedido-info">
                          <span className="vazio-pedido-nome">{emitente}</span>
                          <span className="vazio-pedido-chave mono num">…{p.pedidoId.slice(-6)}</span>
                        </span>
                        <span className="vazio-pedido-selo num" data-tom={estadoSelo}>
                          {selo}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              {pedidos.length > 8 && (
                <p className="dica vazio-pedidos-extra">Mais {pedidos.length - 8} pedidos em Pedidos.</p>
              )}
            </>
          )}
        </section>
      </div>

      {/* Onboarding, demonstração e auditáveis ficam abaixo das superfícies
          operacionais: quem já tem operação real não é recebido por demo. */}
      <div className="mesa-apoio">
        <div className="mesa-apoio-grade">
          <PrimeiroUso pedidos={pedidos} casos={casos} revisao={revisao} aoEnviarDocumento={aoEnviarDocumento} />
          <DemoInterativa aoAnunciar={aoAnunciar} aoDadosAlterados={dadosDemoAlterados} />
        </div>
        <ResultadosAuditaveis />
      </div>

      <StoryOverlay
        key={apresentacaoSessao}
        aberto={apresentacaoAberta}
        slides={slidesApresentacao}
        aoFechar={() => setApresentacaoAberta(false)}
        textoTeclas="Setas trocam de insight · Enter segue o botão · Esc fecha"
        avancoMs={7000}
        rotuloProgresso="Progresso da apresentação de insights"
      />
    </section>
  );
}
