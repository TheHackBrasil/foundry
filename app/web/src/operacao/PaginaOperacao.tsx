// Tela #/operacao (specs 0010/0011, T530-T533): fila de casos de exceção
// com ações do ciclo de vida, detalhe com token do parceiro e comprovante
// verificável, cobranças de status e o painel de métricas. Casos e
// cobranças da seed aparecem somente leitura para o visitante.
// Spec 0017 (T752, T771): o detalhe ganha os planos de contato do operador
// com o painel de aprovação, a linha do tempo do caso e o botão "Acionar o
// operador" nos casos de divergência.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { PARTES, type Contato, type Parte } from '../../../shared/model.ts';
import { ErroApi } from '../api.ts';
import { listarRevisao } from '../apiOps.ts';
import {
  chaveCurta,
  formatarMomento,
  formatarValor,
  rotuloFonte,
  rotuloParte,
} from '../format.ts';
import type { Carga } from '../useTorre.ts';
import {
  acionarOperador,
  assumirCaso,
  enviarCobranca,
  listarPlanos,
  obterLinhaTempo,
  lerAprovacaoAberta,
  listarCasos,
  listarCobrancas,
  listarMetricas,
  obterCaso,
  obterLinkComprovante,
  reabrirCaso,
  resolverCaso,
  responderComoParceiro,
  type CasoDetalhe,
  type PlanoContatoProjetado,
  type ResumoOperador,
  lerResumoOperador,
  listarCanaisCaso,
} from './api.ts';
import { LinhaTempoCaso, type CargaLinha } from './LinhaTempoCaso.tsx';
import { PainelAprovacao } from './PainelAprovacao.tsx';
import { SimulacaoCaso } from './SimulacaoCaso.tsx';
import { DecisoesCaso } from '../components/DecisoesCaso.tsx';
import { SkeletonCard, SkeletonFila, SkeletonLinhas } from '../components/Skeleton.tsx';
import { DossieCaso } from '../components/DossieCaso.tsx';
import { buscarContatos } from '../components/menuwiki/rede.ts';
import { compararPlanosContato, formatarBrl, motivoDoPlano, ordenarPlanos, planoPedeDecisao, rotuloItemLinha } from './operador.ts';
import { derivarCanaisDoCaso, fundirCanaisDoCaso, type CanaisDoCaso } from './canais.ts';
import { FaixaCanais } from './FaixaCanais.tsx';
import { BriefingOperador } from './BriefingOperador.tsx';
import { briefingTemConteudo } from './briefing.ts';
import {
  iniciarNotificacoesOperador,
  pedirPermissaoNotificacao,
  permissaoNotificacoes,
  type PermissaoNotificacao,
} from './notificacoes.ts';
import { IconeSeta } from '../components/icones.tsx';
import {
  cartoesMetricas,
  classeStatusCaso,
  classeStatusCobranca,
  contarOrigens,
  linkCaso,
  linhaExcecao,
  montarFila,
  ordenarCasos,
  origemInicial,
  ehDadoRealDaSessao,
  rotuloProveniencia,
  podeEnviarCobranca,
  prazoDoCaso,
  proximoPassoCaso,
  resumoExcecao,
  rotuloStatusCaso,
  rotuloStatusCobranca,
  tituloCaso,
  type CasoLista,
  type CobrancaLista,
  type OrigemFila,
  type RotaOperacao,
} from './dominio.ts';
import { IconeComprovante, IconeEnvelope } from './icones.tsx';
import type { Metricas } from '../../../shared/model.ts';
import './operacao.css';

export interface PaginaOperacaoProps {
  aoAnunciar: (texto: string) => void;
  aoAbrirNaTorre: (pedidoId: string) => void;
  // Abre a gaveta da Fila de revisão (declaração da transportadora).
  aoAbrirRevisao?: () => void;
  // Abre o assistente com comando inicial e pedido-alvo predefinidos
  // (spec 0020, RF20): o caso não precisa ser recontado.
  aoAbrirAssistente?: (comando?: string, pedidoId?: string) => void;
  // Deep link #/operacao/caso/<id>(/revisao|/plano) lido pelo App (spec 0019).
  rotaCaso?: RotaOperacao | null;
  // Sobe a cada evento SSE: a fila recarrega junto com o resto da torre.
  pulsoEventoSeq?: number;
}

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

export function PaginaOperacao({ aoAnunciar, aoAbrirNaTorre, aoAbrirRevisao, aoAbrirAssistente, rotaCaso, pulsoEventoSeq = 0 }: PaginaOperacaoProps) {
  const [casos, setCasos] = useState<Carga<CasoLista[]>>({ estado: 'carregando' });
  const [metricas, setMetricas] = useState<Carga<Metricas>>({ estado: 'carregando' });
  const [cobrancas, setCobrancas] = useState<Carga<CobrancaLista[]>>({ estado: 'carregando' });
  const [sel, setSel] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<Carga<CasoDetalhe>>({ estado: 'carregando' });
  const [ocupada, setOcupada] = useState(false);
  const [parteSel, setParteSel] = useState<Parte>('transportadora');
  const [textoResolucao, setTextoResolucao] = useState('');
  const [textoParceiro, setTextoParceiro] = useState('');
  const [comprovanteUrl, setComprovanteUrl] = useState<string | null>(null);
  const [enviandoId, setEnviandoId] = useState<number | null>(null);
  const [planos, setPlanos] = useState<Carga<PlanoContatoProjetado[]>>({ estado: 'carregando' });
  const [linha, setLinha] = useState<CargaLinha>({ estado: 'carregando' });
  // Faixa de canais (spec 0032): resposta da rota quando ela existe; a
  // agenda de contatos sustenta a derivação local nos dois casos.
  const [contatosAgenda, setContatosAgenda] = useState<readonly Contato[]>([]);
  const [canaisServidor, setCanaisServidor] = useState<CanaisDoCaso | null>(null);
  // Briefing do operador (spec 0032): só abre pelo botão explícito; a leitura
  // de fundo só alimenta a pilula "para você" do próprio botão. briefingSessao
  // remonta o overlay a cada abertura — a sequência nasce no primeiro slide e
  // a animação de entrada replaya, sem efeito de reset dentro dele.
  const [resumoOp, setResumoOp] = useState<Carga<ResumoOperador>>({ estado: 'carregando' });
  const [briefingAberto, setBriefingAberto] = useState(false);
  const [briefingSessao, setBriefingSessao] = useState(0);
  // Notificações do operador no navegador (spec 0021, RF8): a permissão é
  // pedida uma única vez no clique; concedida, liga o ouvinte do stream.
  const [permissaoNotif, setPermissaoNotif] = useState<PermissaoNotificacao>(() => permissaoNotificacoes());
  // Credencial de aprovador (RF11): só em memória, nunca no armazenamento
  // do navegador. Some ao recarregar a página.
  const [tokenAprovador, setTokenAprovador] = useState('');
  const [acionando, setAcionando] = useState(false);
  // Backoffice: aprovação sem senha (demo). Relido a cada recarga da página.
  const [aprovacaoAberta, setAprovacaoAberta] = useState(false);
  // Pedidos com declaração esperando a Revisão: o próximo passo aponta para lá.
  const [pedidosEmRevisao, setPedidosEmRevisao] = useState<ReadonlySet<string>>(new Set());
  // Recusa do acionamento: aparece embaixo do botão, não só para leitor de tela.
  const [erroAcionar, setErroAcionar] = useState<string | null>(null);
  // Retorno de toda ação, visível no topo do caso (e anunciado ao leitor).
  const [retorno, setRetorno] = useState<{ tipo: 'ok' | 'erro'; texto: string; link?: string } | null>(null);
  const outrasRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    setErroAcionar(null);
    setRetorno(null);
  }, [sel]);
  const detalheSeq = useRef(0);
  const operadorSeq = useRef(0);
  const selRef = useRef<string | null>(null);
  // Efeitos e callbacks leem o caso aberto pelo ref sem se re-inscrever a
  // cada seleção; a sincronia espera o commit — escrever durante o render
  // vazaria em renders descartados pelo React.
  useEffect(() => {
    selRef.current = sel;
  });

  const recarregar = useCallback(async () => {
    const [rCasos, rMetricas, rCobrancas] = await Promise.allSettled([
      listarCasos(),
      listarMetricas(),
      listarCobrancas(),
    ]);
    setCasos(
      rCasos.status === 'fulfilled'
        ? { estado: 'ok', dados: rCasos.value.casos }
        : { estado: 'erro', mensagem: mensagemDe(rCasos.reason) },
    );
    setMetricas(
      rMetricas.status === 'fulfilled'
        ? { estado: 'ok', dados: rMetricas.value.metricas }
        : { estado: 'erro', mensagem: mensagemDe(rMetricas.reason) },
    );
    setCobrancas(
      rCobrancas.status === 'fulfilled'
        ? { estado: 'ok', dados: rCobrancas.value.cobrancas }
        : { estado: 'erro', mensagem: mensagemDe(rCobrancas.reason) },
    );
  }, []);

  // silencioso: recarrega o mesmo caso depois de uma ação sem piscar o
  // painel, sem fechar acordeões e sem apagar o link do comprovante.
  const carregarDetalhe = useCallback(async (id: string, silencioso = false) => {
    const seq = ++detalheSeq.current;
    if (!silencioso) {
      setDetalhe({ estado: 'carregando' });
      setComprovanteUrl(null);
    }
    try {
      const d = await obterCaso(id);
      if (seq !== detalheSeq.current) return;
      setDetalhe({ estado: 'ok', dados: d });
    } catch (e) {
      if (seq === detalheSeq.current) {
        setDetalhe({ estado: 'erro', mensagem: mensagemDe(e) });
      }
    }
  }, []);

  // Planos e linha do tempo do operador. Silencioso: recarga vinda do SSE
  // mantém o que está na tela até a resposta chegar (sem piscar).
  const carregarOperador = useCallback(async (id: string, silencioso: boolean) => {
    const seq = ++operadorSeq.current;
    if (!silencioso) {
      setPlanos({ estado: 'carregando' });
      setLinha({ estado: 'carregando' });
    }
    const [rPlanos, rLinha, rCanais, rContatos] = await Promise.allSettled([
      listarPlanos(id),
      obterLinhaTempo(id),
      listarCanaisCaso(id),
      buscarContatos(),
    ]);
    if (seq !== operadorSeq.current) return;
    setPlanos(
      rPlanos.status === 'fulfilled'
        ? { estado: 'ok', dados: rPlanos.value }
        : { estado: 'erro', mensagem: mensagemDe(rPlanos.reason) },
    );
    setLinha(
      rLinha.status === 'fulfilled'
        ? { estado: 'ok', itens: rLinha.value }
        : { estado: 'erro', mensagem: mensagemDe(rLinha.reason) },
    );
    // A rota /canais ainda não existe em toda instalação: qualquer recusa
    // (403, 404, 503) cai na derivação pela agenda, nunca em estado de erro.
    setCanaisServidor(rCanais.status === 'fulfilled' ? rCanais.value : null);
    setContatosAgenda(rContatos.status === 'fulfilled' ? rContatos.value : []);
  }, []);

  // Resumo do dia do operador: leitura silenciosa alimenta a pilula do
  // botão; o overlay em si só abre quando a pessoa pede (sem auto-abertura).
  const resumoSeq = useRef(0);
  const carregarResumo = useCallback(async () => {
    const seq = ++resumoSeq.current;
    try {
      const r = await lerResumoOperador();
      if (seq === resumoSeq.current) setResumoOp({ estado: 'ok', dados: r });
    } catch (e) {
      if (seq === resumoSeq.current) {
        setResumoOp({ estado: 'erro', mensagem: mensagemDe(e) });
      }
    }
  }, []);

  // Leitura inicial + releitura quando chega evento (rajada vira um GET só).
  useEffect(() => {
    const t = window.setTimeout(() => void carregarResumo(), pulsoEventoSeq === 0 ? 0 : 800);
    return () => window.clearTimeout(t);
  }, [pulsoEventoSeq, carregarResumo]);

  const abrirBriefing = useCallback(() => {
    setBriefingSessao((s) => s + 1);
    setBriefingAberto(true);
    void carregarResumo();
  }, [carregarResumo]);

  // Permissão concedida (por clique ou de antes): liga o ouvinte do stream.
  // Sem ela, nenhuma fonte abre — o aviso nunca sai sem OK do analista.
  useEffect(() => {
    if (permissaoNotif !== 'concedida') return;
    return iniciarNotificacoesOperador();
  }, [permissaoNotif]);

  const pedirNotificacoes = useCallback(() => {
    void pedirPermissaoNotificacao().then(setPermissaoNotif);
  }, []);

  useEffect(() => {
    void recarregar();
  }, [recarregar, pulsoEventoSeq]);

  useEffect(() => {
    void listarRevisao()
      .then((r) =>
        setPedidosEmRevisao(
          new Set(
            r.itens
              .filter((i) => i.status === 'pendente' && typeof i.payload['pedidoId'] === 'string')
              .map((i) => String(i.payload['pedidoId'])),
          ),
        ),
      )
      .catch(() => setPedidosEmRevisao(new Set()));
  }, [pulsoEventoSeq, sel]);

  useEffect(() => {
    void lerAprovacaoAberta()
      .then((r) => setAprovacaoAberta(r.aberta))
      .catch(() => setAprovacaoAberta(false));
  }, []);

  useEffect(() => {
    if (sel) {
      void carregarDetalhe(sel);
      void carregarOperador(sel, false);
    }
  }, [sel, carregarDetalhe, carregarOperador]);

  // Eventos do operador chegam pelo SSE (RF26): cada pulso relê o caso aberto.
  useEffect(() => {
    if (pulsoEventoSeq > 0 && selRef.current) void carregarOperador(selRef.current, true);
  }, [pulsoEventoSeq, carregarOperador]);

  const fila = useMemo(
    () => (casos.estado === 'ok' ? ordenarCasos(casos.dados) : []),
    [casos],
  );

  // Fila de trabalho: aba de origem, resolvidos ocultos e busca. A aba
  // inicial é decidida uma vez, quando os casos chegam.
  const [origem, setOrigem] = useState<OrigemFila | null>(null);
  const [mostrarResolvidos, setMostrarResolvidos] = useState(false);
  const [busca, setBusca] = useState('');
  useEffect(() => {
    if (origem === null && casos.estado === 'ok') setOrigem(origemInicial(casos.dados));
  }, [origem, casos]);
  const origemAtual: OrigemFila = origem ?? 'sessao';
  const contagem = useMemo(() => contarOrigens(fila), [fila]);
  const grupos = useMemo(
    () => montarFila(fila, { origem: origemAtual, mostrarResolvidos, busca }),
    [fila, origemAtual, mostrarResolvidos, busca],
  );
  const visiveis = useMemo(() => grupos.flatMap((g) => g.casos), [grupos]);
  const rolagemRef = useRef<HTMLDivElement>(null);

  // Todo caso aberto vale como deep link na barra de endereço. Clique empilha
  // no histórico (mobile: Voltar do navegador retorna à fila); as setas do
  // teclado substituem, porque trocam de caso a cada toque (spec 0020, RF3).
  const selecionarCaso = useCallback((id: string, modo: 'push' | 'replace' | 'nenhum') => {
    setSel(id);
    if (modo === 'push') {
      window.location.hash = linkCaso(id);
    } else if (modo === 'replace') {
      window.history.replaceState(null, '', linkCaso(id));
    }
  }, []);

  // O deep link manda: caso na URL seleciona mesmo fora da fila visível;
  // caso inexistente cai no estado de erro do detalhe sem quebrar a fila.
  // Rota nua de casos limpa a seleção: no mobile, a fila volta a ser a
  // superfície principal (spec 0020, RF3).
  const casoIdRota = rotaCaso?.casoId ?? null;
  useEffect(() => {
    if (casoIdRota) {
      setSel(casoIdRota);
    } else if (rotaCaso) {
      setSel(null);
    }
  }, [casoIdRota, rotaCaso]);

  // Desktop pré-seleciona o primeiro caso visível quando a URL não aponta
  // para um caso — as duas colunas ficam preenchidas. No mobile a fila é a
  // superfície principal e nada é pré-aberto.
  useEffect(() => {
    if (casoIdRota) return;
    if (!window.matchMedia('(min-width: 861px)').matches) return;
    if (visiveis.length > 0 && !selRef.current) selecionarCaso(visiveis[0]!.id, 'replace');
  }, [visiveis, casoIdRota, selecionarCaso]);

  // Deep link de caso no mobile: o detalhe é a tela principal — foco e
  // scroll vão para o título do caso ao abrir (spec 0020, RF3).
  const detalheTituloRef = useRef<HTMLHeadingElement>(null);
  const menuCasoRef = useRef<HTMLDetailsElement>(null);
  const focoFeitoRef = useRef<string | null>(null);
  useEffect(() => {
    if (!casoIdRota || detalhe.estado !== 'ok') return;
    if (window.matchMedia('(min-width: 861px)').matches) return;
    if (focoFeitoRef.current === casoIdRota) return;
    focoFeitoRef.current = casoIdRota;
    detalheTituloRef.current?.focus({ preventScroll: true });
  }, [casoIdRota, detalhe.estado]);

  // Subalvo de plano: rola até o painel do plano (ou da lista) depois que
  // os planos carregam.
  const alvoRota = rotaCaso?.alvo ?? null;
  const alvoIdRota = rotaCaso?.alvoId ?? null;
  useEffect(() => {
    if (alvoRota !== 'plano' || planos.estado !== 'ok') return;
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = alvoIdRota
      ? document.getElementById(`op-plano-${alvoIdRota}`) ?? document.getElementById('op-planos')
      : document.getElementById('op-planos');
    el?.scrollIntoView({ behavior: reduzir ? 'auto' : 'smooth', block: 'start' });
  }, [alvoRota, alvoIdRota, planos.estado]);

  // Setas, Home e End andam pela fila e já abrem o caso.
  const navegarFila = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || visiveis.length === 0) return;
      e.preventDefault();
      const atual = visiveis.findIndex((c) => c.id === selRef.current);
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      const i =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? visiveis.length - 1
            : Math.min(visiveis.length - 1, Math.max(0, atual + passo));
      const alvo = visiveis[i]!;
      selecionarCaso(alvo.id, 'replace');
      rolagemRef.current?.querySelector<HTMLButtonElement>(`[data-caso-id="${CSS.escape(alvo.id)}"]`)?.focus();
    },
    [visiveis, selecionarCaso],
  );

  const executar = useCallback(
    async (acao: () => Promise<unknown>, aviso: string, linkDoRetorno?: () => string | undefined) => {
      setOcupada(true);
      try {
        await acao();
        const link = linkDoRetorno?.();
        setRetorno({ tipo: 'ok', texto: aviso, ...(link ? { link } : {}) });
        aoAnunciar(aviso);
      } catch (e) {
        const msg =
          e instanceof ErroApi && e.status === 403
            ? 'Casos de exemplo são somente leitura. Envie documentos na sua sessão para operar.'
            : `Não foi possível concluir: ${mensagemDe(e)}`;
        setRetorno({ tipo: 'erro', texto: msg });
        aoAnunciar(msg);
        return;
      } finally {
        setOcupada(false);
      }
      await recarregar();
      if (selRef.current) await carregarDetalhe(selRef.current, true);
    },
    [aoAnunciar, recarregar, carregarDetalhe],
  );

  const emitirComprovante = useCallback(
    (pedidoId: string) =>
    {
      // A faixa de retorno já traz o link: ninguém precisa procurar.
      let url: string | undefined;
      return executar(
        async () => {
          const r = await obterLinkComprovante(pedidoId);
          url = `${window.location.origin}${r.url}`;
          setComprovanteUrl(url);
        },
        'Comprovante gerado.',
        () => url,
      );
    },
    [executar],
  );

  const copiarToken = useCallback(
    async (token: string) => {
      try {
        await navigator.clipboard.writeText(token);
        setRetorno({ tipo: 'ok', texto: 'Código copiado. Mande para a transportadora responder.' });
        aoAnunciar('Código copiado.');
      } catch {
        setRetorno({ tipo: 'erro', texto: 'Não foi possível copiar. Selecione o código e copie à mão.' });
        aoAnunciar('Não foi possível copiar.');
      }
    },
    [aoAnunciar],
  );

  const casoAtual = detalhe.estado === 'ok' ? detalhe.dados.caso : null;

  const recarregarOperador = useCallback(() => {
    if (selRef.current) void carregarOperador(selRef.current, true);
  }, [carregarOperador]);

  const acionar = useCallback(
    async (casoId: string) => {
      setAcionando(true);
      setErroAcionar(null);
      try {
        await acionarOperador(casoId);
        const ok = 'Operador acionado. Ele começa pelo e-mail; acompanhe na linha do tempo abaixo.';
        setRetorno({ tipo: 'ok', texto: ok });
        aoAnunciar(ok);
      } catch (e) {
        const msg = `Não foi possível acionar o operador: ${mensagemDe(e)}`;
        setErroAcionar(msg);
        aoAnunciar(msg);
      } finally {
        setAcionando(false);
      }
      void carregarOperador(casoId, true);
    },
    [aoAnunciar, carregarOperador],
  );

  const operadorJaAcionado =
    linha.estado === 'ok' && linha.itens.some((i) => i.tipo === 'operador_assumiu');
  // Memoizado: a ordenação alimenta vários derivados; array novo a cada
  // render invalidaria os memos em cadeia.
  const planosOrdenados = useMemo(
    () => (planos.estado === 'ok' ? ordenarPlanos(planos.dados) : []),
    [planos],
  );
  const comparacaoPlanos = compararPlanosContato(planosOrdenados);
  // Memoizado: [] novo a cada render invalidaria os memos que dependem.
  const itensLinha = useMemo(() => (linha.estado === 'ok' ? linha.itens : []), [linha]);
  const casoDoPasso = detalhe.estado === 'ok' ? detalhe.dados.caso : null;
  const planoPendente = planosOrdenados.find((pl) => planoPedeDecisao(pl)) ?? null;

  // Resumo persistente da investigação (RF14): o prazo só sai de fontes
  // reais (cobrança enviada esperando resposta, plano pedindo decisão) e o
  // agrupamento lê a exceção canônica que GET /api/casos já traz.
  const cobrancasLista = cobrancas.estado === 'ok' ? cobrancas.dados : [];
  const excResumo = casoAtual ? resumoExcecao(casoAtual) : null;
  const irmaosExcecao =
    excResumo && casoAtual && casos.estado === 'ok'
      ? casos.dados
          .filter(
            (c) => c.id !== casoAtual.id && c.excecao && c.excecao.principalId === excResumo.principalId,
          )
          .slice(0, 4)
      : [];
  const compromissosAbertos = detalhe.estado === 'ok' ? (detalhe.dados.compromissosAbertos ?? []) : [];
  const prazo = casoAtual ? prazoDoCaso(casoAtual, cobrancasLista, planosOrdenados, compromissosAbertos) : null;

  const ultimoOperador = [...itensLinha].reverse().find((i) => i.categoria !== 'caso');
  // Faixa de canais: a rota vence quando responde; sem ela a derivação da
  // agenda já mostra contato cadastrado, canal tentado e canal em plano.
  const canaisDerivados = useMemo(
    () => (casoDoPasso ? derivarCanaisDoCaso(casoDoPasso, contatosAgenda, itensLinha, planosOrdenados) : null),
    [casoDoPasso, contatosAgenda, itensLinha, planosOrdenados],
  );
  const canaisFaixa =
    canaisDerivados === null ? null : canaisServidor ? fundirCanaisDoCaso(canaisDerivados, canaisServidor) : canaisDerivados;
  const passo = casoDoPasso
    ? proximoPassoCaso(casoDoPasso, {
        operadorAcionado: operadorJaAcionado,
        planoPendente: planoPendente ? { canal: planoPendente.canal } : null,
        ultimoRegistro: ultimoOperador ? rotuloItemLinha(ultimoOperador) : null,
        revisaoPendente: pedidosEmRevisao.has(casoDoPasso.pedidoId),
        operadorEncerrou: itensLinha.some((i) => i.tipo === 'operador_encerrou'),
      })
    : null;

  // Rolagem suave até o alvo; quem pede menos movimento vai direto.
  const rolarAte = (alvo: HTMLElement | null, bloco: ScrollLogicalPosition = 'start'): void => {
    if (!alvo) return;
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    alvo.scrollIntoView({ behavior: reduzir ? 'auto' : 'smooth', block: bloco });
  };

  const abrirDossie = (casoId: string): void => {
    const secao = [...document.querySelectorAll<HTMLElement>('[data-dossie-caso]')].find((el) => el.dataset.dossieCaso === casoId);
    const detalhes = secao?.querySelector('details');
    const sumario = secao?.querySelector('summary');
    if (detalhes && !detalhes.open && sumario instanceof HTMLElement) sumario.click();
    window.setTimeout(() => rolarAte(secao ?? null), 0);
  };

  const executarPasso = (): void => {
    if (!casoDoPasso || !passo) return;
    if (passo.acao === 'acionar') void acionar(casoDoPasso.id);
    else if (passo.acao === 'abrir_revisao') aoAbrirRevisao?.();
    else if (passo.acao === 'ver_plano') {
      rolarAte(document.getElementById('op-planos'));
    } else if (passo.acao === 'resolver') {
      const jaAberto = outrasRef.current?.open ?? false;
      if (outrasRef.current) outrasRef.current.open = true;
      // Espera o acordeão terminar de abrir (260 ms) para o campo ter altura;
      // só então rola até ele e foca sem um segundo salto.
      const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(
        () => {
          const campo = document.getElementById('op-resolucao');
          rolarAte(campo, 'center');
          campo?.focus({ preventScroll: true });
        },
        jaAberto || reduzir ? 0 : 280,
      );
    } else if (passo.acao === 'reabrir') void executar(() => reabrirCaso(casoDoPasso.id), 'Caso reaberto.');
  };

  const escaladasParaVoce = resumoOp.estado === 'ok' ? resumoOp.dados.escaladas.length : 0;

  return (
    <section className="op" aria-labelledby="op-titulo" data-tem-caso={sel ? 'true' : undefined}>
      <header className="op-cab">
        <div className="op-cab-texto">
          <h1 id="op-titulo">Casos</h1>
          <p className="meta">Divergências e pendências da operação.</p>
        </div>
        <div className="op-cab-acoes">
          {permissaoNotif === 'padrao' && (
            <button type="button" className="botao-sutil" onClick={pedirNotificacoes}>
              Ativar notificações
            </button>
          )}
          <button type="button" className="botao-sutil op-briefing-cta" onClick={abrirBriefing}>
            Resumo do operador
            {escaladasParaVoce > 0 && (
              <span className="pilula-warn op-briefing-pill">
                {escaladasParaVoce} para você
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Recap do dia (portado do painel do operador, spec 0020): fora do
          overlay para ficar visível sempre; reabre o briefing a pedido.
          Sem auto-abertura — a capa só aparece pelo clique (spec 0033). */}
      {resumoOp.estado === 'ok' && briefingTemConteudo(resumoOp.dados) && (
        <button type="button" className="op-recap" onClick={abrirBriefing}>
          <span className="op-recap-thumb" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="18" height="18" focusable="false">
              <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="8" cy="8" r="2.4" fill="currentColor" />
            </svg>
          </span>
          <span className="op-recap-texto">
            <span className="op-recap-t">O que o operador fez hoje</span>
            <span className="meta">
              {[
                resumoOp.dados.casosAssumidos > 0 &&
                  `${resumoOp.dados.casosAssumidos} ${resumoOp.dados.casosAssumidos === 1 ? 'caso' : 'casos'} em cobrança`,
                resumoOp.dados.decisoes > 0 &&
                  `${resumoOp.dados.decisoes} ${resumoOp.dados.decisoes === 1 ? 'decisão' : 'decisões'}`,
                resumoOp.dados.respostasLidas > 0 &&
                  `${resumoOp.dados.respostasLidas} ${resumoOp.dados.respostasLidas === 1 ? 'resposta lida' : 'respostas lidas'}`,
                resumoOp.dados.resolucoes > 0 &&
                  `${resumoOp.dados.resolucoes} ${resumoOp.dados.resolucoes === 1 ? 'resolução' : 'resoluções'}`,
                escaladasParaVoce > 0 && `${escaladasParaVoce} para você`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <span className="op-recap-cta" aria-hidden="true">
            <IconeSeta />
          </span>
        </button>
      )}

      <BriefingOperador
        key={briefingSessao}
        aberto={briefingAberto}
        carga={resumoOp}
        aoFechar={() => setBriefingAberto(false)}
        aoTentarDeNovo={carregarResumo}
        aoAbrirCaso={(id) => selecionarCaso(id, 'push')}
        {...(aoAbrirAssistente ? { aoAbrirAssistente: (c: string) => aoAbrirAssistente(c) } : {})}
      />

      <details className="op-metricas-recolhivel">
        <summary>
          <span>Métricas da operação</span>
          <span className="meta mesa-sec-nota">resumo de eventos</span>
        </summary>
        <dl className="op-metricas" aria-label="Métricas da operação">
          {metricas.estado === 'ok' ? (
            cartoesMetricas(metricas.dados).map((c) => (
              <div key={c.rotulo} className="op-metrica">
                <dt className="op-metrica-rotulo">{c.rotulo}</dt>
                <dd className="op-metrica-valor num">{c.valor}</dd>
                {c.ajuda && <dd className="meta">{c.ajuda}</dd>}
              </div>
            ))
          ) : metricas.estado === 'carregando' ? (
            <>
              <div className="op-metrica">
                <SkeletonLinhas linhas={2} rotulo="Carregando métricas…" />
              </div>
              <div className="op-metrica" aria-hidden="true">
                <span className="skel skel-linha media" />
                <span className="skel skel-titulo" />
              </div>
              <div className="op-metrica" aria-hidden="true">
                <span className="skel skel-linha media" />
                <span className="skel skel-titulo" />
              </div>
            </>
          ) : (
            <div className="op-metrica">
              <dt className="op-metrica-rotulo">Métricas</dt>
              <dd className="meta">{metricas.mensagem}</dd>
            </div>
          )}
        </dl>
      </details>

      <div className="op-grade" data-tem-caso={sel ? 'true' : undefined}>
        <section className="op-col" aria-labelledby="op-fila-t">
          <div className="op-fila-cab">
            <h2 id="op-fila-t" className="op-col-t">
              Fila de casos
            </h2>
            <div className="op-abas" role="radiogroup" aria-label="Origem dos casos">
              {(
                [
                  ['sessao', 'Operação real'],
                  ['exemplos', 'Exemplos'],
                ] as const
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={origemAtual === valor}
                  className="op-aba"
                  onClick={() => setOrigem(valor)}
                >
                  {rotulo}
                  <span className="op-aba-n num">
                    {contagem[valor]}
                    <span className="so-leitor"> em aberto</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="op-fila-ferramentas">
              <input
                type="search"
                className="op-busca"
                placeholder="Buscar pedido ou campo"
                aria-label="Buscar na fila por pedido ou campo"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              <label className="op-check meta">
                <input
                  type="checkbox"
                  checked={mostrarResolvidos}
                  onChange={(e) => setMostrarResolvidos(e.target.checked)}
                />
                Resolvidos
              </label>
            </div>
            {origemAtual === 'exemplos' && <p className="meta op-fila-nota">Exemplos somente leitura.</p>}
          </div>
          {casos.estado === 'carregando' && (
            <SkeletonFila itens={5} rotulo="Carregando fila de casos…" />
          )}
          {casos.estado === 'erro' && <p className="meta">{casos.mensagem}</p>}
          {casos.estado === 'ok' && visiveis.length === 0 && (
            <p className="meta op-fila-vazia">
              {busca.trim()
                ? 'Nenhum caso com essa busca.'
                : origemAtual === 'sessao'
                  ? 'Nenhum caso aberto na operação real. Envie documentos: divergências e pendências abrem casos sozinhas.'
                  : 'Nenhum exemplo ou caso sintético aberto.'}
            </p>
          )}
          {visiveis.length > 0 && (
            <div
              ref={rolagemRef}
              className="op-fila-rolagem"
              onKeyDown={navegarFila}
              role="region"
              aria-label="Casos da fila. Setas para cima e para baixo trocam de caso."
            >
              {grupos.map((g) => (
                <section key={g.pedidoId} className="op-grupo" aria-label={`Pedido ${chaveCurta(g.pedidoId)}`}>
                  <h3 className="op-grupo-t">
                    <span className="op-grupo-id">
                      {(() => {
                        const emitente = (g.casos[0] as CasoLista & { emitente?: string | null }).emitente?.trim();
                        return emitente && emitente.toLowerCase() !== 'a confirmar' ? <span>{emitente}</span> : null;
                      })()}
                      <span className="mono">{chaveCurta(g.pedidoId)}</span>
                    </span>
                    <span className="meta num">
                      <time dateTime={g.maisRecente}>{formatarMomento(g.maisRecente)}</time>
                                          </span>
                  </h3>
                  <ol className="op-fila">
                    {g.casos.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          className="op-caso"
                          data-caso-id={c.id}
                          data-ativo={sel === c.id ? 'true' : undefined}
                          aria-current={sel === c.id ? 'true' : undefined}
                          onClick={() => selecionarCaso(c.id, 'push')}
                        >
                          <span className="op-caso-titulo">{tituloCaso(c)}</span>
                          {c.excecao?.principalId === c.id && linhaExcecao(c) && (
                            <span className="meta op-caso-excecao">{linhaExcecao(c)}</span>
                          )}
                          {(c.status !== 'aberto' || formatarMomento(c.abertoEm) !== formatarMomento(g.maisRecente)) && (
                            <span className="op-caso-topo">
                              {c.status !== 'aberto' && <span className={classeStatusCaso(c.status)}>{rotuloStatusCaso(c.status)}</span>}
                              {formatarMomento(c.abertoEm) !== formatarMomento(g.maisRecente) && (
                                <time className="meta mono num" dateTime={c.abertoEm}>
                                  {formatarMomento(c.abertoEm)}
                                </time>
                              )}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}

          <details className="op-cobrancas">
          <summary className="op-col-t">
            Cobranças de status
            {cobrancas.estado === 'ok' && (
              <span className="meta num"> {cobrancas.dados.length}</span>
            )}
          </summary>
          {cobrancas.estado === 'ok' && cobrancas.dados.length === 0 && (
            <p className="meta">
              Quando um pedido fica tempo demais parado, a pendência sugere uma
              cobrança por e-mail à transportadora.
            </p>
          )}
          <ol className="op-fila">
            {(cobrancas.estado === 'ok' ? cobrancas.dados : []).map((cb) => (
              <li key={cb.id} className="op-cobranca">
                <div className="op-caso-topo">
                  <span className={classeStatusCobranca(cb.status)}>
                    {rotuloStatusCobranca(cb.status)}
                  </span>
                  <span className={ehDadoRealDaSessao(cb) ? 'pilula-ok' : 'pilula-sutil'}>{rotuloProveniencia(cb)}</span>
                  <button
                    type="button"
                    className="botao-sutil op-link-pedido"
                    onClick={() => aoAbrirNaTorre(cb.pedidoId)}
                  >
                    <span className="mono">{chaveCurta(cb.pedidoId)}</span>
                  </button>
                </div>
                <div className="op-cobranca-corpo">
                  <span className="meta">
                    {cb.destinatario ? (
                      <>
                        <IconeEnvelope /> {cb.destinatario}
                      </>
                    ) : (
                      'Sem e-mail da transportadora na agenda'
                    )}
                  </span>
                  {cb.motivo && <span className="meta">{cb.motivo}</span>}
                </div>
                {podeEnviarCobranca(cb) && (
                  <button
                    type="button"
                    className="botao-sutil"
                    disabled={enviandoId === cb.id}
                    onClick={() => {
                      setEnviandoId(cb.id);
                      void (async () => {
                        try {
                          const r = await enviarCobranca(cb.id);
                          aoAnunciar(
                            r.cobranca?.status === 'enviada'
                              ? 'Cobrança enviada à transportadora.'
                              : `Cobrança não enviada: ${r.cobranca?.motivo ?? r.erro ?? 'motivo não informado'}.`,
                          );
                        } catch (e) {
                          aoAnunciar(`Não foi possível enviar: ${mensagemDe(e)}`);
                        } finally {
                          setEnviandoId(null);
                          void recarregar();
                        }
                      })();
                    }}
                  >
                    {cb.status === 'enviada' ? 'Reenviar' : 'Enviar cobrança'}
                  </button>
                )}
              </li>
            ))}
          </ol>
          </details>
        </section>

        <section className="op-col op-detalhe" aria-labelledby="op-detalhe-t">
          <div className="op-detalhe-cab">
            <a className="botao-sutil op-voltar-fila" href="#/casos">
              ← Voltar à fila
            </a>
            <h2 id="op-detalhe-t" className="op-col-t" tabIndex={-1} ref={detalheTituloRef}>
              Caso em detalhe
            </h2>
            {detalhe.estado === 'ok' && casoAtual && (
              <details className="op-caso-menu" ref={menuCasoRef}>
                <summary className="botao-sutil op-caso-menu-gatilho" aria-label="Ações do caso">
                  Ações
                </summary>
                <div className="op-caso-menu-painel" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="op-caso-menu-item"
                    onClick={() => {
                      if (menuCasoRef.current) menuCasoRef.current.open = false;
                      aoAbrirNaTorre(casoAtual.pedidoId);
                    }}
                  >
                    Abrir visão do pedido
                  </button>
                  {aoAbrirAssistente && (
                    <button
                      type="button"
                      role="menuitem"
                      className="op-caso-menu-item"
                      onClick={() => {
                        if (menuCasoRef.current) menuCasoRef.current.open = false;
                        aoAbrirAssistente(
                          `Estou no caso ${casoAtual.id} do pedido ${casoAtual.pedidoId}: ${tituloCaso(casoAtual)}. O que está acontecendo e qual o próximo passo?`,
                          casoAtual.pedidoId,
                        );
                      }}
                    >
                      Perguntar ao assistente
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="op-caso-menu-item"
                    onClick={() => {
                      if (menuCasoRef.current) menuCasoRef.current.open = false;
                      abrirDossie(casoAtual.id);
                    }}
                  >
                    Ver dossiê
                  </button>
                </div>
              </details>
            )}
          </div>
          {detalhe.estado === 'carregando' && (
            <SkeletonCard linhas={5} rotulo="Carregando detalhes do caso…" />
          )}
          {detalhe.estado === 'erro' && (
            <div className="op-card" role="alert">
              <p className="aviso-erro">
                {casoIdRota
                  ? `Caso ${chaveCurta(casoIdRota)} não encontrado — ele pode ter saído da fila ou o link está incompleto.`
                  : detalhe.mensagem}
              </p>
              {casoIdRota && (
                <p className="meta">{detalhe.mensagem} Escolha um caso na fila ao lado.</p>
              )}
            </div>
          )}
          {detalhe.estado === 'ok' && casoAtual && (
            <article
              className="op-card slab-mineral"
              aria-label={`Caso ${casoAtual.id}`}
              data-somente-leitura={!ehDadoRealDaSessao(casoAtual) ? 'true' : undefined}
            >
              <p className="op-caso-meta-linha meta">
                {rotuloStatusCaso(casoAtual.status)} · {casoAtual.origem === 'pendencia' ? 'pendência' : 'divergência'} · {rotuloProveniencia(casoAtual)}{!ehDadoRealDaSessao(casoAtual) ? ' · somente leitura' : ''}
              </p>

              <h3 className="op-card-titulo">{tituloCaso(casoAtual)}</h3>
              <div className="op-caso-links">
                <button
                  type="button"
                  className="botao-sutil op-link-pedido"
                  onClick={() => aoAbrirNaTorre(casoAtual.pedidoId)}
                >
                  Abrir a visão do pedido
                </button>
                {aoAbrirAssistente && (
                  <button
                    type="button"
                    className="botao-sutil op-link-assistente"
                    onClick={() =>
                      aoAbrirAssistente(
                        `Estou no caso ${casoAtual.id} do pedido ${casoAtual.pedidoId}: ${tituloCaso(casoAtual)}. O que está acontecendo e qual o próximo passo?`,
                        casoAtual.pedidoId,
                      )
                    }
                  >
                    Perguntar ao assistente sobre este caso
                  </button>
                )}
                <button type="button" className="botao-sutil" onClick={() => abrirDossie(casoAtual.id)}>
                  Ver dossiê
                </button>
              </div>

              {casoAtual.divergencia && (
                <dl className="op-dupla">
                  <div>
                    <dt className="meta">{rotuloFonte(casoAtual.divergencia.fonteA)}</dt>
                    <dd className="mono">{formatarValor(casoAtual.divergencia.campo, casoAtual.divergencia.valorA)}</dd>
                  </div>
                  <div>
                    <dt className="meta">{rotuloFonte(casoAtual.divergencia.fonteB)}</dt>
                    <dd className="mono">{formatarValor(casoAtual.divergencia.campo, casoAtual.divergencia.valorB)}</dd>
                  </div>
                </dl>
              )}
              {casoAtual.pendencia?.detalhe && <p className="meta">{casoAtual.pendencia.detalhe}</p>}

              <dl className="op-fat-lista">
                <div>
                  <dt className="meta">Aberto</dt>
                  <dd className="meta mono">{formatarMomento(casoAtual.abertoEm)}</dd>
                </div>
                <div>
                  <dt className="meta">Responsável</dt>
                  <dd className="meta op-responsavel-valor">
                    <span>{casoAtual.donoPapel ? rotuloParte(casoAtual.donoPapel) : 'Sem responsável'}</span>
                    {ehDadoRealDaSessao(casoAtual) && casoAtual.status !== 'resolvido' && casoAtual.status !== 'atribuido' && (
                      <span className="op-responsavel-acao">
                        <select
                          aria-label="Área que assume o caso"
                          value={parteSel}
                          onChange={(e) => setParteSel(e.target.value as Parte)}
                        >
                          {PARTES.map((p) => (
                            <option key={p} value={p}>{rotuloParte(p)}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="botao-sutil"
                          disabled={ocupada}
                          onClick={() =>
                            void executar(
                              () => assumirCaso(casoAtual.id, parteSel),
                              `Responsável marcado: ${rotuloParte(parteSel)}.`,
                            )
                          }
                        >
                          Assumir caso
                        </button>
                      </span>
                    )}
                  </dd>
                </div>
                {prazo && (
                  <div>
                    <dt className="meta">{prazo.rotulo}</dt>
                    <dd className="meta mono">
                      <time dateTime={prazo.em}>{formatarMomento(prazo.em)}</time>
                    </dd>
                  </div>
                )}
                {casoAtual.ciclos > 0 && (
                  <div>
                    <dt className="meta">Reaberturas</dt>
                    <dd className="meta num">{casoAtual.ciclos}</dd>
                  </div>
                )}
                {casoAtual.resolucao && (
                  <div>
                    <dt className="meta">Resolução</dt>
                    <dd className="meta">{casoAtual.resolucao}</dd>
                  </div>
                )}
              </dl>

              {retorno && (
                <div className="op-retorno" data-tipo={retorno.tipo} role={retorno.tipo === 'erro' ? 'alert' : 'status'}>
                  <span>
                    {retorno.texto}{' '}
                    {retorno.link && (
                      <a href={retorno.link} target="_blank" rel="noreferrer" className="op-retorno-link">
                        Abrir comprovante em nova aba
                      </a>
                    )}
                  </span>
                  <button type="button" className="botao-sutil" onClick={() => setRetorno(null)} aria-label="Fechar aviso">
                    Fechar
                  </button>
                </div>
              )}

              {passo && (ehDadoRealDaSessao(casoAtual) || passo.acao !== 'nenhuma') && (
                <section className="op-passo" data-tom={passo.tom} aria-labelledby="op-passo-t">
                  <span className="meta">Próximo passo</span>
                  <h4 id="op-passo-t" className="op-passo-t">
                    {passo.titulo}
                  </h4>
                  <p className="meta">{passo.texto}</p>
                  {passo.acao !== 'nenhuma' && passo.rotuloAcao && (
                    <button
                      type="button"
                      className={passo.tom === 'feito' ? 'botao-sutil' : 'botao'}
                      disabled={acionando || ocupada || (passo.acao === 'acionar' && linha.estado === 'carregando')}
                      onClick={executarPasso}
                    >
                      {acionando && passo.acao === 'acionar' ? 'Acionando…' : passo.rotuloAcao}
                    </button>
                  )}
                  {erroAcionar && (
                    <p className="aviso-erro" role="alert">
                      {erroAcionar}
                    </p>
                  )}
                </section>
              )}

              <SimulacaoCaso
                pedidoId={casoAtual.pedidoId}
                daSessao={ehDadoRealDaSessao(casoAtual)}
                aoAnunciar={aoAnunciar}
                aoAplicada={() => {
                  void recarregar();
                  return carregarDetalhe(casoAtual.id, true);
                }}
              />

              {(ehDadoRealDaSessao(casoAtual) || planosOrdenados.length > 0 || itensLinha.length > 0) && (
                <section className="op-operador" aria-labelledby="op-operador-t">
                  <h3 id="op-operador-t" className="op-aprovacao-t">
                    Operador
                  </h3>
                  {canaisFaixa && <FaixaCanais canais={canaisFaixa} derivada={canaisServidor === null} />}
                  {planos.estado === 'carregando' && (
                  <SkeletonLinhas linhas={3} rotulo="Carregando planos de contato…" />
                )}
                {planos.estado === 'erro' && <p className="meta">{planos.mensagem}</p>}
                {planos.estado === 'ok' && planosOrdenados.length === 0 && (
                  <p className="meta">Nenhum plano de WhatsApp ou ligação para decidir.</p>
                )}
                <div id="op-planos" />
                {comparacaoPlanos.length > 1 && (
                  <section className="op-comparacao-planos" aria-labelledby="op-comparacao-planos-t">
                    <div className="op-comparacao-planos-cab">
                      <h4 id="op-comparacao-planos-t">Comparar planos pendentes</h4>
                      <span className="pilula-sutil">sem recomendação automática</span>
                    </div>
                    <p className="meta">
                      A tabela compara apenas canal, prazo, custo estimado e efeito real de aprovar. A decisão continua no painel de cada plano.
                    </p>
                    <div className="op-comparacao-scroll">
                      <table className="op-tabela-comparacao">
                        <thead>
                          <tr>
                            <th scope="col">Canal</th>
                            <th scope="col">Custo estimado</th>
                            <th scope="col">Decidir até</th>
                            <th scope="col">Efeito de aprovar</th>
                            <th scope="col">Painel</th>
                          </tr>
                        </thead>
                        <tbody>
                          {comparacaoPlanos.map((linhaComp) => (
                            <tr key={linhaComp.planoId}>
                              <th scope="row">{linhaComp.canal} <span className="meta num">v{linhaComp.versao}</span></th>
                              <td className="num">{formatarBrl(linhaComp.custoEstimadoBrl)}</td>
                              <td className="mono"><time dateTime={linhaComp.prazo}>{formatarMomento(linhaComp.prazo)}</time></td>
                              <td>
                                {linhaComp.efeitoAprovacao}
                                <span className="meta op-comparacao-limite">{linhaComp.limite}</span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="botao-sutil"
                                  onClick={() => rolarAte(document.getElementById(`op-plano-${linhaComp.planoId}`))}
                                >
                                  Decidir
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
                {planosOrdenados.map((pl) => (
                  <div key={`${pl.planoId}-${pl.versao}`} id={`op-plano-${pl.planoId}`}>
                    <PainelAprovacao
                      casoId={casoAtual.id}
                      plano={pl}
                      motivo={motivoDoPlano(pl, itensLinha)}
                      token={tokenAprovador}
                      aoMudarToken={setTokenAprovador}
                      semSenha={aprovacaoAberta}
                      somenteLeitura={!ehDadoRealDaSessao(casoAtual)}
                      aoRecarregar={recarregarOperador}
                      aoAnunciar={aoAnunciar}
                    />
                  </div>
                ))}

                <LinhaTempoCaso casoId={casoAtual.id} carga={linha} />
              </section>
              )}

              <DecisoesCaso
                casoId={casoAtual.id}
                pedidoId={casoAtual.pedidoId}
                autorInicial="operador"
                somenteLeitura={!ehDadoRealDaSessao(casoAtual)}
                proveniencia={casoAtual.proveniencia}
                statusCaso={casoAtual.status}
                aoMudar={() => {
                  void recarregar();
                  void carregarDetalhe(casoAtual.id, true);
                }}
              />

              <DossieCaso
                casoId={casoAtual.id}
                autorInicial="operador"
                somenteLeitura={!ehDadoRealDaSessao(casoAtual)}
                proveniencia={casoAtual.proveniencia}
              />

              {excResumo && (excResumo.vezes > 1 || !excResumo.ehPrincipal || irmaosExcecao.length > 0) && (
                <div className="op-excecao">
                  <span className="meta">Agrupamento da exceção</span>
                  <p className="meta">
                    A mesma exceção apareceu {excResumo.vezes} {excResumo.vezes === 1 ? 'vez' : 'vezes'}
                    {excResumo.ocorrencias > 1 ? ` em ${excResumo.ocorrencias} casos` : ''} neste pedido.
                  </p>
                  {!excResumo.ehPrincipal && (
                    <a className="op-retorno-link" href={linkCaso(excResumo.principalId)}>
                      Abrir o caso principal
                    </a>
                  )}
                  {irmaosExcecao.length > 0 && (
                    <ul className="meta op-excecao-irmas">
                      {irmaosExcecao.map((c) => (
                        <li key={c.id}>
                          <a className="op-retorno-link" href={linkCaso(c.id)}>
                            {tituloCaso(c)}
                          </a>{' '}
                          · {rotuloStatusCaso(c.status)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {pedidosEmRevisao.has(casoAtual.pedidoId) && (
                <p className="meta">
                  Há declaração deste pedido aguardando na fila de revisão.{' '}
                  <button type="button" className="botao-sutil" onClick={() => aoAbrirRevisao?.()}>
                    Abrir a revisão deste caso
                  </button>
                </p>
              )}

              {casoAtual.ultimaRespostaParceiro && (
                <div className="op-resposta-parceiro">
                  <span className={casoAtual.ultimaRespostaParceiro.acao === 'contestar' ? 'pilula-erro' : 'pilula-ok'}>
                    Parceiro: {casoAtual.ultimaRespostaParceiro.acao === 'contestar' ? 'contestou' : 'confirmou'}
                  </span>
                  {casoAtual.ultimaRespostaParceiro.texto && (
                    <p className="meta">“{casoAtual.ultimaRespostaParceiro.texto}”</p>
                  )}
                </div>
              )}

              {detalhe.dados.custo.itens.length > 0 && (
                <details className="op-custo-recolhivel">
                  <summary>
                    <span>Simulação de custo do atraso</span>
                    <span className="meta mesa-sec-nota">estimativa de atraso</span>
                  </summary>
                  <div className="op-custo">
                    <span className="meta">
                      Custo estimado do atraso <span className="pilula-sutil">simulação</span>
                    </span>
                    <span className="op-custo-valor num">
                      R$ {detalhe.dados.custo.valor.toLocaleString('pt-BR')}
                    </span>
                    <ul className="meta">
                      {detalhe.dados.custo.itens.map((i) => (
                        <li key={i.rotulo}>
                          {i.rotulo}: R$ {i.valor.toLocaleString('pt-BR')}
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              )}

              {detalhe.dados.documentos.length > 0 && (
                <div>
                  <span className="meta">Documentos do pedido</span>
                  <ul className="op-docs meta mono">
                    {detalhe.dados.documentos.map((doc) => (
                      <li key={doc}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}



              {ehDadoRealDaSessao(casoAtual) && (
              <details className="op-outras" ref={outrasRef}>
                <summary className="op-aprovacao-t">
                  <span className="op-summary-texto">
                    Outras ações
                    <span className="meta">Marcar responsável, resolver, código para a transportadora e comprovante</span>
                  </span>
                </summary>
              {casoAtual.status !== 'resolvido' && (
                <div className="op-acoes">
                  {casoAtual.status !== 'atribuido' && (
                    <div className="op-acao">
                      <label className="op-acao-t" htmlFor="op-parte">
                        Marcar responsável
                      </label>
                      <p className="meta">Registra qual área cuida deste caso. Não contata ninguém.</p>
                      <div className="op-acao-linha">
                        <select
                          id="op-parte"
                          value={parteSel}
                          onChange={(e) => setParteSel(e.target.value as Parte)}
                        >
                          {PARTES.map((p) => (
                            <option key={p} value={p}>
                              {rotuloParte(p)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="botao-sutil"
                          disabled={ocupada}
                          onClick={() =>
                            void executar(
                              () => assumirCaso(casoAtual.id, parteSel),
                              `Responsável marcado: ${rotuloParte(parteSel)}.`,
                            )
                          }
                        >
                          Marcar
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="op-acao">
                    <label className="op-acao-t" htmlFor="op-resolucao">
                      Resolver com nota
                    </label>
                    <p className="meta">Fecha o caso com o que foi combinado. Dá para reabrir depois.</p>
                    <div className="op-acao-linha op-acao-linha-texto">
                      <input
                        id="op-resolucao"
                        type="text"
                        maxLength={2000}
                        placeholder="Ex.: nova data confirmada com o cliente"
                        value={textoResolucao}
                        onChange={(e) => setTextoResolucao(e.target.value)}
                      />
                      <button
                        type="button"
                        className="botao op-acao-primaria"
                        disabled={ocupada}
                        onClick={() =>
                          void executar(async () => {
                            await resolverCaso(casoAtual.id, textoResolucao.trim());
                            setTextoResolucao('');
                          }, 'Caso resolvido. Ele saiu da fila de abertos.')
                        }
                      >
                        Resolver
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {casoAtual.status === 'contestado' && (
                <button
                  type="button"
                  className="botao-sutil"
                  disabled={ocupada}
                  onClick={() => void executar(() => reabrirCaso(casoAtual.id), 'Caso reaberto.')}
                >
                  Reabrir caso
                </button>
              )}

              {casoAtual.daSessao && casoAtual.tokenParceiro && casoAtual.status !== 'resolvido' && (
                <div className="op-parceiro">
                  <span className="op-acao-t">Pedir resposta da transportadora por código</span>
                  <p className="meta">
                    Quem recebe este código confirma ou contesta o caso sem login, pela API ou na
                    demonstração abaixo. Copie e mande para a transportadora.
                  </p>
                  <div className="op-acao-linha">
                    <code className="mono op-token">{casoAtual.tokenParceiro}</code>
                    <button
                      type="button"
                      className="botao-sutil"
                      onClick={() => void copiarToken(casoAtual.tokenParceiro!)}
                    >
                      Copiar
                    </button>
                  </div>
                  <details className="op-parceiro-demo">
                    <summary className="meta">Simular a resposta da transportadora (demonstração)</summary>
                    <div className="op-acao op-parceiro-form">
                      <input
                        type="text"
                        maxLength={2000}
                        aria-label="Texto da resposta do parceiro"
                        placeholder="Ex.: a previsão nova é dia 30, atraso no pátio"
                        value={textoParceiro}
                        onChange={(e) => setTextoParceiro(e.target.value)}
                      />
                      <div className="op-acao-linha">
                        <button
                          type="button"
                          className="botao-sutil"
                          disabled={ocupada}
                          onClick={() =>
                            void executar(async () => {
                              await responderComoParceiro(casoAtual.id, {
                                token: casoAtual.tokenParceiro!,
                                acao: 'confirmar',
                                texto: textoParceiro.trim() || undefined,
                              });
                              setTextoParceiro('');
                            }, 'Parceiro confirmou o caso.')
                          }
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          className="botao-sutil"
                          disabled={ocupada}
                          onClick={() =>
                            void executar(async () => {
                              await responderComoParceiro(casoAtual.id, {
                                token: casoAtual.tokenParceiro!,
                                acao: 'contestar',
                                texto: textoParceiro.trim() || 'valor declarado não é nosso',
                              });
                              setTextoParceiro('');
                            }, 'Parceiro contestou o caso.')
                          }
                        >
                          Contestar
                        </button>
                      </div>
                    </div>
                  </details>
                </div>
              )}

              <div className="op-comprovante">
                <span className="op-acao-t">Comprovante do pedido</span>
                <p className="meta">
                  Gera o comprovante verificável do pedido: o histórico e as declarações em um
                  documento que terceiros conferem sem login.
                </p>
                <button
                  type="button"
                  className="botao-sutil"
                  disabled={ocupada}
                  onClick={() => void emitirComprovante(casoAtual.pedidoId)}
                >
                  <IconeComprovante />
                  <span>Gerar comprovante</span>
                </button>
                {comprovanteUrl && (
                  <p className="meta">
                    <a href={comprovanteUrl} target="_blank" rel="noreferrer" className="mono">
                      Abrir comprovante
                    </a>{' '}
                    — cadeia, declarações e âncora conferíveis por terceiros, sem sessão.
                  </p>
                )}
              </div>
              </details>
              )}
            </article>
          )}
          {detalhe.estado === 'ok' && !casoAtual && fila.length === 0 && (
            <p className="meta">Selecione um caso na fila para operar.</p>
          )}
        </section>
      </div>
    </section>
  );
}
