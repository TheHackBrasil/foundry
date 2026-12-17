import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import type { AlvoFocoGenUI, CampoVigiado, Parte } from '../../shared/model.ts';
import { ErroApi, inscreverLimiteDemo, obterEstadoDemo, obterPedido } from './api.ts';
import { ErroNotificacaoNaoEntregue, ancorarPedido, notificarDireto, type OpcoesNotificarDireto } from './apiOps.ts';
import { AvisoEstadoDemo } from './components/AvisoEstadoDemo.tsx';
import { Cabecalho } from './components/Cabecalho.tsx';
import { DrawerAgenda } from './components/DrawerAgenda.tsx';
import { DrawerAuditoria } from './components/DrawerAuditoria.tsx';
import { DrawerRevisao, type RevisaoContexto } from './components/DrawerRevisao.tsx';
import { EntradaInsights } from './components/EntradaInsights.tsx';
import { TourGuiado } from './components/TourGuiado.tsx';
import { EnvioArquivos } from './components/EnvioArquivos.tsx';
import {
  IconeAgenda,
  IconeChevron,
  IconeFechar,
  IconeMais,
  IconeMandato,
  IconeMesa,
  IconePedidos,
  IconePrismaIA,
} from './components/icones.tsx';
import { Marca } from './components/Marca.tsx';
import { NavInferior, type AbaNavInferior } from './components/NavInferior.tsx';
import { RailOperacaoMobile } from './components/RailOperacaoMobile.tsx';
import { SeletorTemaRail } from './components/SeletorTemaRail.tsx';
import { ModalIA } from './components/ModalIA.tsx';
import { PainelPedido } from './components/PainelPedido.tsx';
import { PedidoLista } from './components/PedidoLista.tsx';
import { IconeOperacao } from './operacao/icones.tsx';
import { PaginaOperacao } from './operacao/PaginaOperacao.tsx';
import { IconeLaboratorio } from './laboratorio/iconesLab.tsx';
import {
  ehRotaRevisao,
  itemIdRotaRevisao,
  lerRotaOperacao,
  rotaRevisao,
  rotaSairRevisao,
} from './operacao/dominio.ts';
import { auxiliarAberto, tarefaAuxiliar } from './navegacao.ts';
import { paginaDoHash, tarefaDoHash } from './rotas.ts';
import { PaginaPedidos } from './components/PaginaPedidos.tsx';
import { PaginaParceiros } from './components/PaginaParceiros.tsx';
import { rotuloMotivoNotificacao, rotuloParte } from './format.ts';
import { aplicarTema, temaInicial, type Tema } from './tema.ts';
import { useIndicadorDeslizante } from './useIndicadorDeslizante.ts';
import { usePresencaAnimada } from './usePresencaAnimada.ts';
import { useFocoInicialDialogo } from './useFocoInicialDialogo.ts';
import { useTorre } from './useTorre.ts';
import { PaginaAdmin } from './operacao/PaginaAdmin.tsx';
import { PaginaMandatos } from './components/PaginaMandatos.tsx';


// Rotas pesadas fora do bloco inicial: laboratório e assistente carregam sob
// demanda, com reserva de altura para não puxar a página e erro recuperável.
const carregarAssistenteIA = () =>
  import('./components/PaginaAssistenteIA.tsx').then((m) => ({ default: m.PaginaAssistenteIA }));
const carregarLaboratorio = () =>
  import('./laboratorio/pagina.tsx').then((m) => ({ default: m.PaginaLaboratorio }));

class LimiteErroRota extends Component<
  { children: ReactNode; tentativa: number; aoTentar: () => void; rotulo: string },
  { erro: string | null }
> {
  state = { erro: null as string | null };

  static getDerivedStateFromError(e: unknown) {
    return { erro: e instanceof Error ? e.message : 'falha ao carregar a rota' };
  }

  componentDidUpdate(anterior: { tentativa: number }) {
    if (anterior.tentativa !== this.props.tentativa && this.state.erro) this.setState({ erro: null });
  }

  render() {
    if (this.state.erro) {
      return (
        <div className="rota-lazy rota-lazy-erro" role="alert">
          <h1>Não foi possível abrir {this.props.rotulo}</h1>
          <p className="meta">{this.state.erro}</p>
          <button type="button" className="botao" onClick={this.props.aoTentar}>Tentar novamente</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function RotaSobDemanda<T extends object>({
  rotulo,
  carregar,
  props,
}: {
  rotulo: string;
  carregar: () => Promise<{ default: ComponentType<T> }>;
  props: T;
}) {
  const [tentativa, setTentativa] = useState(0);
  // Uma lazy component rejeitada fica rejeitada para sempre; refazer o lazy por
  // tentativa é o que torna o erro de rede realmente recuperável.
  const Componente = useMemo(() => lazy(carregar), [carregar, tentativa]);
  return (
    <LimiteErroRota rotulo={rotulo} tentativa={tentativa} aoTentar={() => setTentativa((n) => n + 1)}>
      <Suspense
        fallback={
          <div className="rota-lazy" role="status">
            <span className="so-leitor">Carregando {rotulo}…</span>
            <div className="skel-card" aria-hidden="true" style={{ width: 'min(36rem, 100%)' }}>
              <div className="skel skel-titulo" />
              <div className="skel skel-linha media" />
              <div className="skel skel-bloco" />
            </div>
          </div>
        }
      >
        <Componente {...props} />
      </Suspense>
    </LimiteErroRota>
  );
}

// Ordem da barra inferior (nav v3): posição de cada tarefa para a direção
// da troca de tela do palco. Fora da barra (detalhe, drawer, admin) ou na
// entrada da IA direção zero — vale a entrada vertical/opacidade de sempre.
const ORDEM_BARRA_INFERIOR: Partial<Record<string, number>> = {
  visao: 0,
  pedidos: 1,
  assistente: 2,
  mandatos: 3,
  casos: 4,
};

function direcaoBarra(de: string | null, para: string | null): number {
  if (!de || !para || para === 'assistente') return 0;
  const a = ORDEM_BARRA_INFERIOR[de];
  const b = ORDEM_BARRA_INFERIOR[para];
  if (a === undefined || b === undefined) return 0;
  return b > a ? 1 : b < a ? -1 : 0;
}

export function App() {
  const torre = useTorre();
  // Rotas por hash (specs 0011/0017/0019): o hash inteiro vive neste
  // componente — #/operacao/caso/<id>(/revisao|/plano), #/admin e #/revisao.
  // Navegação por tarefas (spec 0020, RF18): o hash resolve em página e
  // tarefa uma única vez, aqui. #/operacao segue como alias de #/casos.
  const [hashAtual, setHashAtual] = useState(() => window.location.hash);
  const pagina = useMemo(() => paginaDoHash(hashAtual), [hashAtual]);
  const tarefaAtual = useMemo(() => tarefaDoHash(hashAtual), [hashAtual]);
  // Direção da troca de tela (nav v3): nasce da tarefa anterior já no
  // render da troca, para o data-dir do palco entrar junto da remontagem.
  const [palcoDir, setPalcoDir] = useState({ tarefa: tarefaAtual, dir: 0 });
  if (palcoDir.tarefa !== tarefaAtual) {
    setPalcoDir({ tarefa: tarefaAtual, dir: direcaoBarra(palcoDir.tarefa, tarefaAtual) });
  }
  const rotaCaso = useMemo(() => lerRotaOperacao(hashAtual), [hashAtual]);
  const rotaEfetiva = pagina === 'torre' ? torre.rota : pagina;
  const rotaPalco = pagina === 'assistente' ? 'ia' : rotaEfetiva;
  const [tema, setTema] = useState<Tema>(temaInicial);
  const [menuMobileAberto, setMenuMobileAberto] = useState(false);
  // Grupo auxiliar do rail (spec 0033, RF1): null = sem escolha manual; a
  // rota ativa dentro do grupo o reabre por cima da preferência anterior.
  const [auxPreferido, setAuxPreferido] = useState<boolean | null>(null);
  const auxAtivo = tarefaAuxiliar(tarefaAtual);
  const auxAberto = auxiliarAberto(tarefaAtual, auxPreferido);
  // Revisão aberta pela URL (deep link) ou por ação manual sem trocar a rota
  // (fora da operação o drawer cobre o pedido sem tirar ele do lugar).
  const [revisaoManual, setRevisaoManual] = useState(false);
  const revisaoAberto = revisaoManual || ehRotaRevisao(hashAtual);
  // true quando a rota de revisão atual foi empilhada por nós: fechar é voltar.
  const revisaoEmpilhadaRef = useRef(false);
  // Sequencia do roteiro da demo no tour guiado (spec 0034): cada
  // "Iniciar/Reiniciar demonstracao" incrementa e dispara o tour entre telas.
  const [tourDemoSeq, setTourDemoSeq] = useState(0);
  const [agendaEstado, setAgendaEstado] = useState<{ aberto: boolean; parteInicial?: Parte }>({
    aberto: false,
  });
  const [auditoriaAberto, setAuditoriaAberto] = useState(false);
  const [envioAberto, setEnvioAberto] = useState(false);
  const [comandoInicialIA, setComandoInicialIA] = useState<string | null>(null);
  // Pill inferior mobile (spec 0037): modal de IA próprio + sinais de
  // recolhimento na rota #/ia (composer focado ou escuta de voz ativa).
  const [modalIAAberto, setModalIAAberto] = useState(false);
  // Centro X (viewport) do gatilho que abriu o modal: origem do sheet.
  const [modalIAOrigemX, setModalIAOrigemX] = useState<number | undefined>(undefined);
  const [iaVozAtiva, setIaVozAtiva] = useState(false);
  const [iaComposerFocado, setIaComposerFocado] = useState(false);
  const [focoPendenteTorre, setFocoPendenteTorre] = useState<AlvoFocoGenUI | null>(null);
  const [escritaDesabilitada, setEscritaDesabilitada] = useState(false);
  const [avisoLimite429, setAvisoLimite429] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => void carregarAssistenteIA(), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void obterEstadoDemo(controller.signal).then((estado) => {
      if (!controller.signal.aborted && estado?.escritaDesabilitada) {
        setEscritaDesabilitada(true);
      }
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    return inscreverLimiteDemo((mensagem) => {
      setAvisoLimite429(mensagem);
      torre.anunciar(mensagem);
    });
  }, [torre.anunciar]);

  const avisoDemoVisivel = escritaDesabilitada || avisoLimite429 !== null;

  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const fecharMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const envioBtnRef = useRef<HTMLButtonElement | null>(null);
  const fecharEnvioBtnRef = useRef<HTMLButtonElement | null>(null);
  const railNavRef = useRef<HTMLDivElement | null>(null);

  const navIndicador = useIndicadorDeslizante(railNavRef, '[aria-current="page"]', `${rotaEfetiva}:${auxAberto}`);
  const presencaEnvio = usePresencaAnimada(envioAberto, 200);
  const modalEnvioRef = useRef<HTMLDivElement | null>(null);
  useFocoInicialDialogo(envioAberto && presencaEnvio.montado, modalEnvioRef, fecharEnvioBtnRef);

  const trocarTema = (t: Tema) => {
    aplicarTema(t);
    setTema(t);
  };

  const listaPedidos = torre.pedidos.estado === 'ok' ? torre.pedidos.dados : [];
  const vazio = torre.pedidos.estado === 'ok' && listaPedidos.length === 0;
  const pedidoAtualResumo = useMemo(
    () => (torre.selecionado ? listaPedidos.find((p) => p.pedidoId === torre.selecionado) : undefined),
    [listaPedidos, torre.selecionado],
  );
  const daSessaoAtual = Boolean(pedidoAtualResumo?.daSessao);

  const fecharMenuMobile = useCallback(() => {
    setMenuMobileAberto(false);
  }, []);

  // Mantém as rotas em sincronia com a barra de endereço. Sair de uma rota
  // de revisão fecha o drawer (back/forward com modal aberto também fecha).
  useEffect(() => {
    const aoMudar = () => {
      const h = window.location.hash;
      setHashAtual(h);
      if (!ehRotaRevisao(h)) {
        revisaoEmpilhadaRef.current = false;
        setRevisaoManual(false);
      }
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  // Entrar em rota do grupo auxiliar limpa a escolha manual: a seção reabre
  // para mostrar o destino ativo em vez de ficar fechada com ele dentro.
  useEffect(() => {
    if (tarefaAuxiliar(tarefaAtual)) setAuxPreferido(null);
  }, [tarefaAtual]);

  // Gerencia foco, Escape e bloqueio de rolagem da gaveta lateral em telas estreitas.
  useEffect(() => {
    if (!menuMobileAberto) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => {
      fecharMenuBtnRef.current?.focus();
    });
    const aoTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuMobileAberto(false);
      }
    };
    const mqDesktop =
      typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 60rem)') : null;
    const aoRedimensionar = () => {
      if (mqDesktop ? mqDesktop.matches : window.innerWidth >= 960) setMenuMobileAberto(false);
    };
    document.addEventListener('keydown', aoTecla);
    if (mqDesktop) mqDesktop.addEventListener('change', aoRedimensionar);
    else window.addEventListener('resize', aoRedimensionar);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', aoTecla);
      if (mqDesktop) mqDesktop.removeEventListener('change', aoRedimensionar);
      else window.removeEventListener('resize', aoRedimensionar);
      document.body.style.overflow = prevOverflow;
      menuBtnRef.current?.focus({ preventScroll: true });
    };
  }, [menuMobileAberto]);

  const fecharEnvioModal = useCallback(() => {
    setEnvioAberto(false);
  }, []);

  // Gerencia foco, Escape e bloqueio de rolagem do modal de envio de documentos.
  useEffect(() => {
    if (!envioAberto) return;
    const acionadorAnterior = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : envioBtnRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const aoTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setEnvioAberto(false);
      }
    };
    document.addEventListener('keydown', aoTecla);
    return () => {
      document.removeEventListener('keydown', aoTecla);
      document.body.style.overflow = prevOverflow;
      acionadorAnterior?.focus({ preventScroll: true });
    };
  }, [envioAberto]);

  // Recolhimento da pill na rota #/ia: foco dentro do composer (teclado
  // virtual sobe e disputa a base da tela) ou escuta de voz ativa. O sinal
  // de voz vem da página via evento de janela — a página é lazy e fica
  // atrás de RotaSobDemanda, então evento DOM evita prop drilling frágil.
  useEffect(() => {
    // Mede o foco real (activeElement), nunca o e.target: no focusout o
    // target é o elemento PERDENDO foco — sempre dentro do composer — e a
    // pill ficava recolhida para sempre ao tocar uma área neutra (B2).
    const medirFocoReal = () => {
      const ativo = document.activeElement as HTMLElement | null;
      setIaComposerFocado(Boolean(ativo?.closest?.('.ia-composer-shell, .ia-composer-dock')));
    };
    const aoFocar = () => medirFocoReal();
    const aoDesfocar = () => {
      // O focusout dispara antes do novo foco assentar; no próximo tick o
      // activeElement já é o destino real (ou body, num toque neutro).
      window.setTimeout(medirFocoReal, 0);
    };
    const aoVoz = (e: Event) => {
      const detalhe = (e as CustomEvent<{ ouvindo?: boolean }>).detail;
      setIaVozAtiva(Boolean(detalhe?.ouvindo));
    };
    document.addEventListener('focusin', aoFocar);
    document.addEventListener('focusout', aoDesfocar);
    window.addEventListener('forseti:ia-voz', aoVoz);
    return () => {
      document.removeEventListener('focusin', aoFocar);
      document.removeEventListener('focusout', aoDesfocar);
      window.removeEventListener('forseti:ia-voz', aoVoz);
    };
  }, []);

  const selecionarAposEnvio = useCallback(
    (pedidoId: string) => {
      torre.selecionar(pedidoId);
      void torre.recarregarLista();
      setMenuMobileAberto(false);
      setEnvioAberto(false);
    },
    [torre.selecionar, torre.recarregarLista],
  );

  const abrirAgenda = useCallback((parte?: Parte) => {
    setMenuMobileAberto(false);
    setEnvioAberto(false);
    setAgendaEstado(parte ? { aberto: true, parteInicial: parte } : { aberto: true });
  }, []);

  // Abre a revisão pelo deep link certo: pendurada no caso quando a URL já é
  // de um caso, rota própria dentro da operação e drawer por cima fora dela.
  const abrirRevisao = useCallback((itemId?: number) => {
    setMenuMobileAberto(false);
    setEnvioAberto(false);
    const h = window.location.hash;
    const alvo = rotaRevisao(h, itemId ?? null);
    if (alvo === h) {
      setRevisaoManual(true);
      return;
    }
    revisaoEmpilhadaRef.current = true;
    window.location.hash = alvo;
  }, []);

  // Fecha restaurando o contexto: history.back() quando a rota foi empilhada
  // por nós, replaceState quando o usuário caiu direto no deep link.
  const fecharRevisao = useCallback(() => {
    if (revisaoEmpilhadaRef.current) {
      revisaoEmpilhadaRef.current = false;
      window.history.back();
      return;
    }
    const h = window.location.hash;
    if (ehRotaRevisao(h)) {
      const saida = rotaSairRevisao(h);
      window.history.replaceState(null, '', saida);
      setHashAtual(saida);
      return;
    }
    setRevisaoManual(false);
  }, []);

  const encaminharParaRevisao = useCallback(
    (revisaoId: number, nomeArquivo: string) => {
      abrirRevisao(revisaoId);
      void torre.recarregarAuxiliares();
      torre.anunciar(`${nomeArquivo} encaminhado para a Fila de Revisão (#${revisaoId}).`);
    },
    [abrirRevisao, torre.anunciar, torre.recarregarAuxiliares],
  );

  // Alvo predefinido (spec 0020, RF20): quem chama de um caso passa o
  // pedido dele; sem alvo, cai no pedido aberto da torre, como antes.
  const abrirAssistente = useCallback(
    (comando?: string, pedidoId?: string) => {
      void carregarAssistenteIA();
      if (comando?.trim()) setComandoInicialIA(comando.trim());
      torre.irParaAssistente(pedidoId ?? torre.selecionado);
    },
    [torre.irParaAssistente, torre.selecionado],
  );

  const notificarComAutoFork = useCallback(
    async (
      pedidoId: string,
      parte: Parte,
      campo?: CampoVigiado,
      opcoes: OpcoesNotificarDireto = {},
    ): Promise<void> => {
      let alvo = pedidoId;
      const resumo = listaPedidos.find((p) => p.pedidoId === pedidoId);
      const erroRevisaoAutoFork = async (): Promise<ErroApi> => {
        const copia = await obterPedido(alvo);
        return new ErroApi(
          'O pedido foi copiado para a sua sessão. Revise o texto com os dados atuais antes de confirmar.',
          409,
          'versao_obsoleta',
          copia.totalEventos,
        );
      };
      if (!resumo?.daSessao) {
        const clonado = await torre.garantirPedidoNaSessao(pedidoId);
        if (clonado) {
          alvo = clonado;
          // A confirmação foi tomada sobre a seed readonly. Copiar muda o
          // contexto da decisão mesmo quando totalEventos coincide; por isso
          // este primeiro clique vira conflito recuperável, nunca efeito.
          throw await erroRevisaoAutoFork();
        }
      }

      let res;
      try {
        res = await notificarDireto(alvo, parte, campo, opcoes);
      } catch (err) {
        if (err instanceof ErroApi && err.status === 403) {
          const clonado = await torre.garantirPedidoNaSessao(pedidoId);
          if (!clonado) throw err;
          alvo = clonado;
          throw await erroRevisaoAutoFork();
        }
        throw err;
      }

      await torre.recarregarPedidoAtual();

      if (res.status === 'nao_entregue') {
        const msg = res.motivo
          ? rotuloMotivoNotificacao(res.motivo)
          : `Aviso não entregue para ${rotuloParte(parte)}.`;
        torre.anunciar(msg);
        throw new ErroNotificacaoNaoEntregue(msg, res.motivo);
      }
      torre.anunciar(`Aviso enviado para ${rotuloParte(parte)}.`);
    },
    [listaPedidos, torre.anunciar, torre.garantirPedidoNaSessao, torre.recarregarPedidoAtual],
  );

  const ancorarComAutoFork = useCallback(async (): Promise<void> => {
    const atualId = torre.selecionado;
    if (!atualId) return;

    let alvo = atualId;
    if (!daSessaoAtual) {
      const clonado = await torre.garantirPedidoNaSessao(atualId);
      if (!clonado) {
        torre.anunciar('Não foi possível preparar sua sessão para ancorar este pedido.');
        return;
      }
      alvo = clonado;
    }

    const r = await ancorarPedido(alvo);
    await torre.recarregarLista();
    await torre.verificarDeNovo();
    if (r.ok) {
      torre.anunciar('Raiz Merkle ancorada na Base Sepolia.');
    } else {
      torre.anunciar(
        r.motivo
          ? `Ancoragem não concluída: ${r.motivo}. A cadeia local segue íntegra.`
          : 'Ancoragem não concluída nesta instalação. A cadeia local segue íntegra.',
      );
    }
  }, [
    daSessaoAtual,
    torre.anunciar,
    torre.garantirPedidoNaSessao,
    torre.recarregarLista,
    torre.selecionado,
    torre.verificarDeNovo,
  ]);

  const drawerModalAberto =
    revisaoAberto || agendaEstado.aberto || auditoriaAberto || envioAberto || modalIAAberto;

  // Aba ativa da pill inferior segue a tarefa resolvida do hash na ordem
  // 2+1+2 da nav v3 (Início · Pedidos · IA · Mandatos · Casos); rotas fora
  // dos 5 destinos (parceiros, laboratório, admin) não acendem nada.
  const abaNavInferior: AbaNavInferior =
    tarefaAtual === 'visao'
      ? 'inicio'
      : tarefaAtual === 'pedidos'
        ? 'pedidos'
        : tarefaAtual === 'assistente'
          ? 'ia'
          : tarefaAtual === 'mandatos'
            ? 'mandatos'
            : tarefaAtual === 'casos'
              ? 'casos'
              : null;
  const navInferiorRecolhida =
    tarefaAtual === 'assistente' && (iaVozAtiva || iaComposerFocado);
  const hrefTorre = '#/';
  const hrefIA = torre.selecionado ? `#/ia/${encodeURIComponent(torre.selecionado)}` : '#/ia';

  // O que o drawer recebe de contexto: o caso/pedido quando a revisão está
  // pendurada na rota do caso, ou o item exato da rota solta #/revisao/<id>.
  const contextoRevisao = useMemo<RevisaoContexto | null>(() => {
    if (rotaCaso?.alvo === 'revisao' && rotaCaso.casoId) {
      const itemIdNum = rotaCaso.alvoId ? Number(rotaCaso.alvoId) : NaN;
      return {
        casoId: rotaCaso.casoId,
        pedidoId: rotaCaso.casoId.split(':')[0],
        ...(Number.isFinite(itemIdNum) ? { itemId: itemIdNum } : {}),
      };
    }
    const itemId = itemIdRotaRevisao(hashAtual);
    return itemId === null ? null : { itemId };
  }, [rotaCaso, hashAtual]);

  return (
    <>
      <a
        className="pular"
        href="#conteudo"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('conteudo')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>

      <div className="app-shell" inert={drawerModalAberto || undefined}>
        {menuMobileAberto && (
          <div
            className="lateral-backdrop"
            aria-hidden="true"
            onClick={fecharMenuMobile}
          />
        )}

        <aside
          id="painel-lateral"
          className="lateral"
          data-aberta={menuMobileAberto ? 'true' : 'false'}
          aria-label="Navegação principal e pedidos ativos"
        >
          <div className="rail-corpo">
            <div className="rail-topo">
              <div className="rail-marca-grupo">
                <div className="rail-marca">
                  <Marca tema="dark" />
                  <span className="rail-nome">Forseti</span>
                </div>
              </div>

              <button
                ref={fecharMenuBtnRef}
                type="button"
                className="rail-fechar-mobile"
                aria-label="Fechar menu lateral"
                onClick={fecharMenuMobile}
              >
                <IconeFechar />
              </button>
            </div>

            <nav className="rail-nav-grupo" aria-label="Navegação principal">
              <div className="rail-ia-entrada">
                <a
                  href={hrefIA}
                  className="rail-ia-flagship"
                  aria-current={tarefaAtual === 'assistente' ? 'page' : undefined}
                  onMouseEnter={() => void carregarAssistenteIA()}
                  onFocus={() => void carregarAssistenteIA()}
                  onClick={fecharMenuMobile}
                >
                  <IconePrismaIA />
                  <span>Assistente IA</span>
                </a>
              </div>

              <div ref={railNavRef} className="rail-nav">
                {navIndicador.pronto && navIndicador.altura > 2 && (
                  <span
                    className="rail-nav-indicador"
                    aria-hidden="true"
                    data-animar={navIndicador.animar ? 'true' : 'false'}
                    style={
                      {
                        '--ny': `${navIndicador.y}px`,
                        '--nh': `${navIndicador.altura}px`,
                      } as CSSProperties
                    }
                  />
                )}
                <a
                  href={hrefTorre}
                  className="rail-nav-link"
                  aria-current={tarefaAtual === 'visao' ? 'page' : undefined}
                  onClick={fecharMenuMobile}
                >
                  <IconeMesa />
                  <span>Visão geral</span>
                </a>
                <a
                  href="#/casos"
                  className="rail-nav-link"
                  aria-current={tarefaAtual === 'casos' ? 'page' : undefined}
                  onClick={fecharMenuMobile}
                  data-tour="casos"
                >
                  <IconeOperacao />
                  <span>Casos</span>
                </a>
                <a
                  href="#/mandatos"
                  className="rail-nav-link"
                  aria-current={tarefaAtual === 'mandatos' ? 'page' : undefined}
                  onClick={fecharMenuMobile}
                >
                  <IconeMandato />
                  <span>Mandatos</span>
                </a>
                <a
                  href="#/pedidos"
                  className="rail-nav-link"
                  aria-current={tarefaAtual === 'pedidos' ? 'page' : undefined}
                  onClick={fecharMenuMobile}
                >
                  <IconePedidos />
                  <span>Pedidos</span>
                </a>

                {/* Grupo auxiliar recolhível (spec 0033, RF1): URLs preservadas;
                    abre sozinho quando a rota ativa está dentro dele. */}
                <div className="rail-nav-aux" data-ativo={auxAtivo ? 'true' : undefined}>
                  <button
                    type="button"
                    className="rail-nav-aux-btn"
                    aria-expanded={auxAberto}
                    aria-controls="rail-nav-aux-itens"
                    onClick={() => setAuxPreferido(!auxAberto)}
                  >
                    <IconeChevron />
                    <span>Ferramentas</span>
                  </button>
                  <div
                    id="rail-nav-aux-itens"
                    className="rail-nav-aux-itens"
                    data-aberto={auxAberto ? 'true' : 'false'}
                    inert={!auxAberto || undefined}
                    aria-hidden={!auxAberto || undefined}
                  >
                    <div className="rail-nav-aux-itens-inner">
                      <a
                        href="#/parceiros"
                        className="rail-nav-link"
                        aria-current={tarefaAtual === 'parceiros' ? 'page' : undefined}
                        onClick={fecharMenuMobile}
                      >
                        <IconeAgenda />
                        <span>Parceiros</span>
                      </a>
                      <a
                        href="#/laboratorio"
                        className="rail-nav-link"
                        aria-current={tarefaAtual === 'laboratorio' ? 'page' : undefined}
                        onClick={fecharMenuMobile}
                      >
                        <IconeLaboratorio />
                        <span>Laboratório</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </nav>

            {(pagina === 'assistente' || (pagina === 'torre' && torre.selecionado !== null)) && (
              <PedidoLista
                pedidos={torre.pedidos}
                selecionado={torre.selecionado}
                rota={torre.rota}
                aoTentarDeNovo={torre.recarregarLista}
                aoSelecionarMobile={fecharMenuMobile}
              />
            )}
          </div>

          <div className="rail-rodape">
            <button
              ref={envioBtnRef}
              type="button"
              className="rail-btn-enviar"
              data-tour="enviar"
              onClick={() => {
                setMenuMobileAberto(false);
                setEnvioAberto(true);
              }}
            >
              <IconeMais />
              <span>Enviar documento</span>
            </button>

            <RailOperacaoMobile
              revisaoPendentes={torre.revisaoPendentes}
              aoAbrirRevisao={() => abrirRevisao()}
              aoAbrirAgenda={() => abrirAgenda()}
            />

            {/* Seletor de tema exclusivo do rail (spec 0037): saiu do topo
                em todas as larguras — mobile e desktop trocam Claro/Escuro
                aqui, no rodapé do monólito. */}
            <SeletorTemaRail tema={tema} aoTema={trocarTema} />
          </div>
        </aside>

        <div
          className="palco-coluna"
          data-aviso-demo={avisoDemoVisivel ? 'true' : undefined}
          inert={menuMobileAberto || undefined}
        >
          <Cabecalho
            rota={torre.rota}
            pedidoId={torre.selecionado}
            pedidos={listaPedidos}
            contatos={torre.contatos}
            revisaoPendentes={torre.revisaoPendentes}
            aoAbrirRevisao={abrirRevisao}
            aoAbrirAgenda={() => abrirAgenda()}
            aoAbrirAssistente={abrirAssistente}
            buscaSuspensa={modalIAAberto}
            tema={tema}
          />

          <AvisoEstadoDemo
            escritaDesabilitada={escritaDesabilitada}
            avisoLimite429={avisoLimite429}
            aoFecharLimite429={() => setAvisoLimite429(null)}
          />

          <main id="conteudo" tabIndex={-1} data-rota={rotaPalco}>
            <div key={rotaPalco} className="rota-palco" data-rota={rotaPalco} data-dir={palcoDir.dir}>
              {pagina === 'admin' ? (
                <PaginaAdmin />
              ) : pagina === 'casos' ? (
                <PaginaOperacao
                  aoAnunciar={torre.anunciar}
                  aoAbrirNaTorre={torre.irParaTorre}
                  aoAbrirRevisao={abrirRevisao}
                  aoAbrirAssistente={abrirAssistente}
                  rotaCaso={rotaCaso}
                  pulsoEventoSeq={torre.pulsoEventoSeq}
                />
              ) : pagina === 'pedidos' ? (
                <PaginaPedidos pedidos={torre.pedidos} />
              ) : pagina === 'parceiros' ? (
                <PaginaParceiros contatos={torre.contatos} pedidos={torre.pedidos} aoAbrirAgenda={() => abrirAgenda()} />
              ) : pagina === 'mandatos' ? (
                <PaginaMandatos />
              ) : pagina === 'laboratorio' ? (
                <RotaSobDemanda rotulo="o laboratório" carregar={carregarLaboratorio} props={{ hash: hashAtual }} />
              ) : torre.rota === 'ia' ? (
                <RotaSobDemanda
                  rotulo="o assistente"
                  carregar={carregarAssistenteIA}
                  props={{
                    pedidos: listaPedidos,
                    pedidoId: torre.selecionado,
                    projecao: torre.projecao,
                    contatos: torre.contatos,
                    comandoInicial: comandoInicialIA,
                    aoConsumirComandoInicial: () => setComandoInicialIA(null),
                    aoSelecionarPedido: torre.selecionar,
                    aoAbrirNaTorre: (pid, foco) => {
                      setFocoPendenteTorre(foco ?? null);
                      torre.irParaTorre(pid);
                    },
                    aoAbrirAgenda: abrirAgenda,
                    aoGarantirSessao: torre.garantirPedidoNaSessao,
                    aoNotificar: notificarComAutoFork,
                    aoRecarregarPedido: torre.recarregarPedidoAtual,
                    aoAnunciar: torre.anunciar,
                  }}
                />
              ) : torre.selecionado ? (
                <PainelPedido
                  key={torre.selecionado}
                  id={torre.selecionado}
                  daSessao={daSessaoAtual}
                  projecao={torre.projecao}
                  auditoria={torre.auditoria}
                  contatos={torre.contatos}
                  novas={torre.novas}
                  pulsoEventoSeq={torre.pulsoEventoSeq}
                  focoInicial={focoPendenteTorre}
                  aoConsumirFocoInicial={() => setFocoPendenteTorre(null)}
                  aoVerificar={torre.verificarDeNovo}
                  aoAbrirAuditoria={() => setAuditoriaAberto(true)}
                  aoAncorar={ancorarComAutoFork}
                  aoAbrirAgenda={abrirAgenda}
                  aoAbrirAssistente={abrirAssistente}
                  aoGarantirSessao={torre.garantirPedidoNaSessao}
                  aoNotificar={(parte, campo, opcoes) =>
                    notificarComAutoFork(torre.selecionado!, parte, campo, opcoes)
                  }
                  aoRecarregarPedido={torre.recarregarPedidoAtual}
                  aoAnunciar={torre.anunciar}
                  aoSelecionar={selecionarAposEnvio}
                />
              ) : (
                <EntradaInsights
                  pedidos={listaPedidos}
                  vazio={vazio}
                  aguardando={torre.pedidos.estado === 'carregando'}
                  pulsoEventoSeq={torre.pulsoEventoSeq}
                  aoEnviarDocumento={() => setEnvioAberto(true)}
                  aoAbrirPedido={selecionarAposEnvio}
                  aoEncaminharRevisao={encaminharParaRevisao}
                  aoAnunciar={torre.anunciar}
                  aoIniciarDemo={() => setTourDemoSeq((s) => s + 1)}
                  aoDadosOperacionaisAlterados={() => {
                    void torre.recarregarLista();
                    void torre.recarregarAuxiliares();
                    void torre.recarregarPedidoAtual();
                  }}
                />
              )}
            </div>
          </main>

          <NavInferior
            abaAtiva={abaNavInferior}
            revisaoPendentes={torre.revisaoPendentes}
            aoAbrirMenu={() => setMenuMobileAberto((a) => !a)}
            aoAbrirModalIA={(origemX) => {
              setModalIAOrigemX(origemX);
              setModalIAAberto(true);
            }}
            recolhida={navInferiorRecolhida}
            menuAberto={menuMobileAberto}
            menuBtnRef={menuBtnRef}
          />
        </div>
      </div>

      <ModalIA
        aberto={modalIAAberto}
        originX={modalIAOrigemX}
        aoFechar={() => setModalIAAberto(false)}
        pedidos={listaPedidos}
        pedidoId={torre.selecionado}
        aoAbrirAssistente={abrirAssistente}
      />

      {presencaEnvio.montado && (
        <div
          className="modal-backdrop"
          data-fase={presencaEnvio.fase}
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharEnvioModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-envio-titulo"
            ref={modalEnvioRef}
            className="modal-envio slab-mineral"
            tabIndex={-1}
            data-fase={presencaEnvio.fase}
          >
            <header className="modal-envio-cab">
              <div>
                <h2 id="modal-envio-titulo">Enviar documento</h2>
                <p className="meta">
                  Faça upload ou dispare um exemplo real para comparar fontes e gerar tarefas.
                </p>
              </div>
              <button
                ref={fecharEnvioBtnRef}
                type="button"
                className="botao-fechar"
                aria-label="Fechar envio de documentos"
                onClick={fecharEnvioModal}
              >
                <IconeFechar />
              </button>
            </header>
            <div className="modal-envio-corpo">
              <EnvioArquivos
                emModal
                escritaDesabilitada={escritaDesabilitada}
                aoEnviar={selecionarAposEnvio}
                aoAbrirRevisao={abrirRevisao}
                aoEncaminharRevisao={encaminharParaRevisao}
                aoAtualizarRevisao={() => {
                  torre.pulsar();
                  void torre.recarregarAuxiliares();
                }}
              />
            </div>
          </div>
        </div>
      )}

      <DrawerRevisao
        aberto={revisaoAberto}
        aoFechar={fecharRevisao}
        aoAtualizar={() => {
          // Decisao da revisao nem sempre vira evento SSE (descarte ou doc
          // ja gravado): o pulso recarrega a fila de casos da operacao.
          torre.pulsar();
          void torre.recarregarPedidoAtual();
          void torre.recarregarAuxiliares();
        }}
        aoAnunciar={torre.anunciar}
        contexto={contextoRevisao}
      />

      <DrawerAgenda
        aberto={agendaEstado.aberto}
        {...(agendaEstado.parteInicial ? { parteInicial: agendaEstado.parteInicial } : {})}
        aoFechar={() => setAgendaEstado({ aberto: false })}
        aoSalvar={() => {
          void torre.recarregarAuxiliares();
        }}
        aoAnunciar={torre.anunciar}
      />

      <DrawerAuditoria
        aberto={auditoriaAberto && Boolean(torre.selecionado)}
        pedidoId={torre.selecionado ?? ''}
        daSessao={daSessaoAtual}
        auditoria={torre.auditoria.estado === 'ok' ? torre.auditoria.dados : null}
        projecao={torre.projecao.estado === 'ok' ? torre.projecao.dados : null}
        carregando={torre.auditoria.estado === 'carregando'}
        aoFechar={() => setAuditoriaAberto(false)}
        aoVerificar={() => void torre.verificarDeNovo()}
        aoAncorado={() => {
          void torre.recarregarLista();
          void torre.verificarDeNovo();
        }}
        aoAutoForkEAncorar={ancorarComAutoFork}
        aoAnunciar={torre.anunciar}
      />

      <TourGuiado gatilhoDemo={tourDemoSeq} />

      <div className="so-leitor" role="status" aria-live="polite" aria-atomic="true">
        {torre.anuncio}
      </div>
    </>
  );
}
