import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import type {
  AlvoFocoGenUI,
  CampoVigiado,
  CamposObservados,
  EventoStreamMandato,
  Parte,
} from '../../../shared/model.ts';
import { ErroMandatoApi } from '../api.ts';
import {
  aplicarHipoteseComoPlanilha,
  garantirEstilosOps,
  transmitirMandatoStream,
  type OpcoesNotificarDireto,
  type ResultadoStreamMandato,
} from '../apiOps.ts';
import type { PaginaAssistenteIAProps } from '../assistenteContrato.ts';
import {
  formatarDuracao,
  rotuloAcaoMandato,
  rotuloCampo,
  rotuloMotivoNotificacao,
  rotuloParte,
} from '../format.ts';
import {
  interpretarResultadoMandato,
  resumoParaAnuncio,
  type ResultadoMandatoInterpretado,
} from '../mandato.ts';
import { destinatarioDeDemonstracao, sugerirAlvos } from '../mandatoAutonomia.ts';
import { lerRascunhoMandato } from '../mandatoRascunho.ts';
import { listarCasos } from '../operacao/api.ts';
import { ordenarCasos, tituloCaso, type CasoLista } from '../operacao/dominio.ts';
import { movimentoReduzidoAgora } from '../shaders/index.ts';
import { usePresencaAnimada } from '../usePresencaAnimada.ts';
import { useVoz } from '../useVoz.ts';
import '../assistente.css';
import {
  acumularBlocoUnico,
  acumularToolTurno,
  adicionarOuAtualizarEtapa,
  centroElemento,
  codigoCurtoPedido,
  desktopSplitInicial,
  ehAbortError,
  elementoEditavel,
  formatarListaFontes,
  horarioAtualCurto,
  montarHistoricoConversa,
  reconciliarToolsTurno,
  resumoAgenteParaAnuncio,
} from './assistente/conversaUtils.ts';
import { dispararPulsoMatriz, MatrizMaeOverlay } from './assistente/MatrizMaeOverlay.tsx';
import { SeletorPedidoPopover } from './assistente/SeletorPedidoPopover.tsx';
import { TextoAgente } from './assistente/TextoAgente.tsx';
import {
  PARTIDAS_CONSISTENTE,
  partidasDivergente,
  type PontoTela,
  type TipoPartida,
  type TurnoIA,
} from './assistente/tipos.ts';
import { EmblemaMonolitos, TrilhaMatrizAgente } from './assistente/TrilhaMatrizAgente.tsx';
import { EvidenciaLateralIA } from './EvidenciaLateralIA.tsx';
import type { ContextoAgente } from './evidencia/contexto.ts';
import {
  IconeCaixa,
  IconeCalendario,
  IconeCaminhao,
  IconeComando,
  IconeErro,
  IconeFechar,
  IconeFiscal,
  IconeGalpao,
  IconeMais,
  IconeMandato,
  IconeMic,
  IconeOk,
  IconeParar,
  IconeRetorno,
  IconeRota,
  IconeSeta,
} from './icones.tsx';
import {
  BlocoPropostaMandato,
  type PropostaMandatoAlvo,
  type PropostaMandatoDados,
} from './genui/BlocoPropostaMandato.tsx';
import { despacharComandoAssistente } from './assistente/intencaoMandato.ts';
import { PalcoGenUI } from './PalcoGenUI.tsx';
import { SuperficieMineralIA, type EstadoSuperficieIA } from './SuperficieMineralIA.tsx';
import { VisualizadorVoz } from './VisualizadorVoz.tsx';
import { VisualizadorAudioShader, type VisualizadorAudioHandle } from './VisualizadorAudioShader.tsx';

function iconeDaPartida(tipo: TipoPartida) {
  switch (tipo) {
    case 'rota':
      return <IconeRota />;
    case 'simular':
      return <IconeCalendario />;
    case 'fiscal':
      return <IconeFiscal />;
    case 'despacho':
      return <IconeCaminhao />;
    case 'mandato':
      return <IconeMandato />;
    case 'carga':
      return <IconeCaixa />;
    case 'cd':
      return <IconeGalpao />;
  }
}

// Fallback editorial quando o servidor concluir um mandato sem anexar ViewSpecV2.
function RespostaFallbackTurno({ dados }: { dados: ResultadoMandatoInterpretado }) {
  return (
    <div className="ia-fallback-card">
      <div className="ia-fallback-cab">
        <span className="pilula-coord mono">{rotuloAcaoMandato(dados.acao)}</span>
        {dados.acao === 'simular' && (
          <span className="pilula-sutil">Simulação · nenhum campo alterado</span>
        )}
      </div>
      {dados.acao === 'resumir' &&
        dados.itens.map((item) => (
          <p key={item.pedidoId} className="ia-fallback-texto">
            {item.resumo}
          </p>
        ))}
      {(dados.acao === 'propagar' || dados.acao === 'simular') && (
        <p className="ia-fallback-texto">{resumoParaAnuncio(dados)}</p>
      )}
      {dados.acao === 'notificar' && (
        <ul className="ia-fallback-recibos">
          {dados.itens.map((item, idx) => (
            <li key={`${item.pedidoId}-${idx}`} className="ia-fallback-recibo">
              <span className={item.status === 'entregue' ? 'pilula-ok' : 'pilula-warn'}>
                {item.status === 'entregue' ? <IconeOk /> : <IconeErro />}
                {item.status === 'entregue' ? 'Entregue' : 'Não entregue'}
              </span>
              <strong>{item.parte ? rotuloParte(item.parte) : 'Parte não identificada'}</strong>
              {item.motivo && <span className="meta">{rotuloMotivoNotificacao(item.motivo)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PaginaAssistenteIA({
  pedidos,
  pedidoId,
  projecao,
  contatos,
  comandoInicial,
  aoConsumirComandoInicial,
  aoSelecionarPedido,
  aoAbrirNaTorre,
  aoAbrirAgenda,
  aoGarantirSessao,
  aoNotificar,
  aoRecarregarPedido,
  aoAnunciar,
}: PaginaAssistenteIAProps) {
  useEffect(() => {
    garantirEstilosOps();
  }, []);

  const inputId = useId();
  const erroInputId = useId();
  const evidenciaId = useId();

  const palcoPrincipalRef = useRef<HTMLDivElement>(null);
  const conversaRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const enviarBtnRef = useRef<HTMLButtonElement>(null);
  const vozBtnRef = useRef<HTMLButtonElement>(null);
  const pararBtnRef = useRef<HTMLButtonElement>(null);
  const evidenciaBtnRef = useRef<HTMLButtonElement>(null);
  const ultimoTurnoRef = useRef<HTMLElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sairSantuarioTimerRef = useRef<number | null>(null);
  const turnoSeqRef = useRef(0);
  const vizAudioRef = useRef<VisualizadorAudioHandle | null>(null);
  const turnosCountRef = useRef(0);
  const turnosRef = useRef<TurnoIA[]>([]);
  const comandoInicialConsumidoRef = useRef<string | null>(null);
  const intencaoMandatoConsumidaRef = useRef(false);

  const textoPreVozRef = useRef('');
  const focouPararRef = useRef(false);
  const eraOuvindoRef = useRef(false);
  const concluiuComFocoRef = useRef(false);

  const [turnos, setTurnos] = useState<TurnoIA[]>([]);
  const [saindoSantuario, setSaindoSantuario] = useState(false);
  const [pulsoSeq, setPulsoSeq] = useState(0);
  const [pulsoOrigem, setPulsoOrigem] = useState<PontoTela | null>(null);
  const [forjaSeq, setForjaSeq] = useState(0);
  const [toolPulsoSeq, setToolPulsoSeq] = useState(0);
  const [texto, setTexto] = useState('');
  const [provisorio, setProvisorio] = useState(false);
  const [erroInput, setErroInput] = useState<string | null>(null);
  const [focoAtivo, setFocoAtivo] = useState<AlvoFocoGenUI | null>(null);
  const [casosAbertos, setCasosAbertos] = useState<CasoLista[]>([]);
  const [desktopLargo, setDesktopLargo] = useState<boolean>(desktopSplitInicial);
  const [preferenciaEvidencia, setPreferenciaEvidencia] = useState<boolean | null>(null);

  turnosCountRef.current = turnos.length;
  turnosRef.current = turnos;

  const pedidoAtual = useMemo(
    () => (pedidoId ? (pedidos.find((p) => p.pedidoId === pedidoId) ?? null) : null),
    [pedidos, pedidoId],
  );

  const dadosProjecao = projecao.estado === 'ok' ? projecao.dados : null;
  const algumTurnoStreaming = turnos.some((t) => t.carregando);
  const temConversa = turnos.length > 0;
  const emSantuario = !temConversa || saindoSantuario;

  // THE-16: a ultima resposta completa do agente vira contexto do painel de
  // evidencia, que decide se ela aparece (o pedido tem de bater). Turno em
  // voo nao entra: o painel espelha resposta fechada, nao composicao.
  const contextoAgente = useMemo<ContextoAgente | null>(() => {
    for (let i = turnos.length - 1; i >= 0; i--) {
      const t = turnos[i];
      if (!t || t.erro || t.carregando) continue;
      const texto =
        t.agente && t.agente.textoFinal.trim() ? t.agente.textoFinal : t.textoAgente;
      const blocos =
        t.viewSpec && t.viewSpec.blocos.length > 0 ? t.viewSpec.blocos : t.blocosStream;
      if (!texto.trim() && blocos.length === 0) continue;
      return { pedidoId: t.pedidoId || (pedidoId ?? ''), texto, blocos };
    }
    return null;
  }, [turnos, pedidoId]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1180px)');
    const aoMudar = () => setDesktopLargo(mq.matches);
    aoMudar();
    mq.addEventListener('change', aoMudar);
    return () => mq.removeEventListener('change', aoMudar);
  }, []);

  const painelEvidenciaAberto =
    preferenciaEvidencia !== null
      ? preferenciaEvidencia
      : !emSantuario && desktopLargo && dadosProjecao !== null;

  // Em conversa, a área do caso permanece no fluxo: desktop largo usa a
  // segunda coluna; telas menores empilham a mesma área depois da conversa.
  // Gaveta sobreposta só resta para o santuário, onde ainda não há trilha
  // operacional para dividir a coluna.
  const evidenciaComoGaveta = painelEvidenciaAberto && emSantuario;
  const presencaGaveta = usePresencaAnimada(evidenciaComoGaveta, 200);

  useEffect(() => {
    const el = palcoPrincipalRef.current as (HTMLDivElement & { inert: boolean }) | null;
    if (!el) return;
    el.inert = evidenciaComoGaveta;
    return () => {
      el.inert = false;
    };
  }, [evidenciaComoGaveta]);

  const fecharGavetaEvidencia = useCallback(() => {
    setPreferenciaEvidencia(false);
    window.requestAnimationFrame(() => {
      evidenciaBtnRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!evidenciaComoGaveta) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      fecharGavetaEvidencia();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [evidenciaComoGaveta, fecharGavetaEvidencia]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (sairSantuarioTimerRef.current !== null) {
        window.clearTimeout(sairSantuarioTimerRef.current);
        sairSantuarioTimerRef.current = null;
      }
    },
    [],
  );

  const pedidoAnteriorRef = useRef<string | null>(pedidoId);
  useEffect(() => {
    if (pedidoAnteriorRef.current !== pedidoId) {
      pedidoAnteriorRef.current = pedidoId;
      setFocoAtivo(null);
    }
  }, [pedidoId]);

  const voz = useVoz({
    aoTranscrever: (trecho, ehProvisorio) => {
      const base = textoPreVozRef.current;
      setTexto(base ? `${base} ${trecho}` : trecho);
      setProvisorio(ehProvisorio);
      setErroInput(null);
    },
    aoConcluir: (textoFinal) => {
      const base = textoPreVozRef.current;
      setTexto(base ? `${base} ${textoFinal}` : textoFinal);
      setProvisorio(false);
      concluiuComFocoRef.current = true;
      enviarBtnRef.current?.focus();
    },
  });

  const cancelarReconhecimento = voz.cancelar;

  // A pill inferior mobile recolhe durante a escuta (spec 0037): o sinal
  // desce por evento de janela porque esta página carrega sob demanda e
  // fica fora da árvore de props do App.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('forseti:ia-voz', { detail: { ouvindo: voz.ouvindo } }));
  }, [voz.ouvindo]);

  useEffect(
    () => () => {
      window.dispatchEvent(new CustomEvent('forseti:ia-voz', { detail: { ouvindo: false } }));
    },
    [],
  );

  const cancelarVoz = useCallback(() => {
    concluiuComFocoRef.current = true;
    cancelarReconhecimento();
    setTexto(textoPreVozRef.current);
    setProvisorio(false);
    inputRef.current?.focus();
  }, [cancelarReconhecimento]);

  useEffect(() => {
    const eraOuvindo = eraOuvindoRef.current;
    eraOuvindoRef.current = voz.ouvindo;

    if (!voz.ouvindo) {
      focouPararRef.current = false;
      if (eraOuvindo && !concluiuComFocoRef.current) {
        (vozBtnRef.current ?? inputRef.current)?.focus();
      }
      concluiuComFocoRef.current = false;
      return;
    }

    concluiuComFocoRef.current = false;
    if (!focouPararRef.current) {
      focouPararRef.current = true;
      pararBtnRef.current?.focus();
    }
    const aoEscapeGlobal = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      cancelarVoz();
    };
    window.addEventListener('keydown', aoEscapeGlobal);
    return () => window.removeEventListener('keydown', aoEscapeGlobal);
  }, [voz.ouvindo, cancelarVoz]);

  useEffect(() => {
    const aoTeclarGlobal = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (evidenciaComoGaveta || elementoEditavel(document.activeElement)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', aoTeclarGlobal);
    return () => window.removeEventListener('keydown', aoTeclarGlobal);
  }, [evidenciaComoGaveta]);

  const totalTurnos = turnos.length;
  useEffect(() => {
    if (totalTurnos === 0 || emSantuario) return;
    const alvo = ultimoTurnoRef.current;
    if (!alvo || typeof alvo.scrollIntoView !== 'function') return;
    alvo.scrollIntoView({
      behavior: movimentoReduzidoAgora() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [totalTurnos, emSantuario]);

  const atualizarTurno = useCallback(
    (turnoId: string, fn: (atual: TurnoIA) => TurnoIA) => {
      setTurnos((prev) => prev.map((t) => (t.id === turnoId ? fn(t) : t)));
    },
    [],
  );

  const emitirPulsoSuperficie = useCallback((origem: PontoTela | null = null) => {
    setPulsoOrigem(origem);
    setPulsoSeq((s) => s + 1);
    if (origem) {
      dispararPulsoMatriz(origem.x, origem.y, false);
    }
  }, []);

  const cancelarSaidaSantuario = useCallback(() => {
    if (sairSantuarioTimerRef.current !== null) {
      window.clearTimeout(sairSantuarioTimerRef.current);
      sairSantuarioTimerRef.current = null;
    }
    setSaindoSantuario(false);
  }, []);

  const executarPropostaMandato = useCallback(
    async (comandoBruto: string, limparCampo = true, origem: PontoTela | null = null) => {
      const limpo = comandoBruto.trim() || 'Propor mandato autônomo para acompanhar este pedido';
      if (algumTurnoStreaming) return;

      if (voz.ouvindo) {
        concluiuComFocoRef.current = true;
        voz.cancelar();
      }
      voz.limparErro();
      setErroInput(null);
      setProvisorio(false);
      if (limparCampo) setTexto('');

      emitirPulsoSuperficie(origem);

      if (turnosCountRef.current === 0 && !movimentoReduzidoAgora()) {
        cancelarSaidaSantuario();
        setSaindoSantuario(true);
        sairSantuarioTimerRef.current = window.setTimeout(() => {
          sairSantuarioTimerRef.current = null;
          setSaindoSantuario(false);
        }, 170);
      }

      const turnoId = `turno-${++turnoSeqRef.current}`;
      const idBase = pedidoId ?? pedidos[0]?.pedidoId ?? '';
      const novoTurno: TurnoIA = {
        id: turnoId,
        comando: limpo,
        pedidoId: idBase,
        criadoEm: horarioAtualCurto(),
        carregando: true,
        etapas: [
          {
            id: 'mandato-escopo',
            rotulo: 'Consultando casos abertos e contatos de demonstração…',
            concluida: false,
          },
        ],
        blocosStream: [],
        viewSpec: null,
        interpretado: null,
        textoAgente: '',
        tools: [],
        agente: null,
        projecaoSnapshot: dadosProjecao,
        propostaMandato: null,
        autoForkAplicado: false,
        erro: null,
      };
      setTurnos((prev) => [...prev, novoTurno]);

      let casos: CasoLista[] = [];
      try {
        const resCasos = await listarCasos();
        casos = resCasos.casos;
      } catch {
        casos = [];
      }

      const casosOrdenados = [...casos].sort(
        (a, b) => Number(b.daSessao === true) - Number(a.daSessao === true),
      );
      const destinatariosAgenda = Array.from(
        new Set(
          contatos
            .filter(
              (c) =>
                c.canal === 'email' &&
                c.naoContatarIa !== true &&
                destinatarioDeDemonstracao(c.destino),
            )
            .map((c) => c.destino.trim().toLowerCase()),
        ),
      );
      const destinatarios =
        destinatariosAgenda.length > 0
          ? destinatariosAgenda
          : ['transportadora@loopback.test', 'operacao@loopback.test'];

      let pedidoAlvoId = idBase;
      const casosDoPedido = pedidoAlvoId
        ? casosOrdenados.filter((c) => c.pedidoId === pedidoAlvoId && c.status !== 'resolvido')
        : [];
      const sugeridos = sugerirAlvos(casosOrdenados, contatos);

      let alvos: PropostaMandatoAlvo[] = [];
      let notaEscopo: string | null = null;

      if (casosDoPedido.length > 0) {
        alvos = casosDoPedido.slice(0, 2).map((c, idx) => ({
          pedidoId: c.pedidoId,
          casoId: c.id,
          tituloCaso: tituloCaso(c),
          destinatario: destinatarios[idx % destinatarios.length] ?? '',
        }));
        if (casosDoPedido.length === 1) {
          notaEscopo =
            'Este pedido possui 1 caso aberto no servidor. Você pode revisar o escopo e ajustar vigência, limites ou destinatário antes de enviar.';
        }
      } else if (dadosProjecao && dadosProjecao.divergencias.length > 0 && pedidoAlvoId) {
        const camposUnicos = Array.from(
          new Map(dadosProjecao.divergencias.map((d) => [d.campo, d])).values(),
        ).slice(0, 2);
        alvos = camposUnicos.map((d, idx) => ({
          pedidoId: pedidoAlvoId,
          casoId: `${pedidoAlvoId}:${d.campo}`,
          tituloCaso: `Divergência em ${rotuloCampo(d.campo)}`,
          destinatario: destinatarios[idx % destinatarios.length] ?? '',
        }));
        notaEscopo =
          'Escopo montado a partir das divergências do pedido atual (sem 2 casos abertos dedicados na sessão); revise o identificador de caso se necessário.';
      } else if (sugeridos && sugeridos.length > 0) {
        pedidoAlvoId = sugeridos[0]!.pedidoId;
        const mapaCasos = new Map(casosOrdenados.map((c) => [c.id, tituloCaso(c)]));
        alvos = sugeridos.map((s) => ({
          pedidoId: s.pedidoId,
          casoId: s.casoId,
          tituloCaso: mapaCasos.get(s.casoId) ?? `Caso ${codigoCurtoPedido(s.casoId)}`,
          destinatario: s.destinatario,
        }));
        notaEscopo =
          'O pedido selecionado não tinha casos abertos; a sugestão usou os casos disponíveis em sua sessão.';
      } else if (pedidoAlvoId) {
        alvos = [
          {
            pedidoId: pedidoAlvoId,
            casoId: `${pedidoAlvoId}:status`,
            tituloCaso: 'Acompanhamento preventivo de status',
            destinatario: destinatarios[0] ?? '',
          },
        ];
        notaEscopo =
          'Não há divergências ou casos abertos neste pedido; ajuste o caso alvo caso queira monitorar um evento específico.';
      }

      if (destinatariosAgenda.length === 0) {
        notaEscopo =
          'Endereços controlados sugeridos (@loopback.test) para o transporte simulado; ajuste se necessário antes de enviar.';
      }

      const pedidoResumoAlvo = pedidos.find((p) => p.pedidoId === pedidoAlvoId) ?? pedidoAtual;
      const nomePedido =
        (pedidoAlvoId === pedidoId ? dadosProjecao?.pedido?.emitente?.nome : null) ??
        pedidoResumoAlvo?.emitente ??
        (pedidoAlvoId ? `Pedido ${codigoCurtoPedido(pedidoAlvoId)}` : 'Pedido da sessão');

      const temCasoNaSessao = casosDoPedido.some((c) => c.daSessao === true);
      const somenteLeitura = Boolean(
        pedidoAlvoId &&
          pedidoResumoAlvo &&
          !pedidoResumoAlvo.daSessao &&
          !temCasoNaSessao,
      );

      const proposta: PropostaMandatoDados = {
        pedidoId: pedidoAlvoId,
        nomePedido,
        objetivo: pedidoAlvoId
          ? `Acompanhar status de ${nomePedido} (${codigoCurtoPedido(pedidoAlvoId)}) dentro dos limites aprovados`
          : 'Acompanhar status de casos abertos dentro dos limites aprovados',
        alvos,
        horasValidade: 4,
        maxEfeitos: 2,
        tetoCustoBrl: 25,
        somenteLeitura,
        notaEscopo,
      };

      atualizarTurno(turnoId, (t) => ({
        ...t,
        pedidoId: pedidoAlvoId || t.pedidoId,
        carregando: false,
        propostaMandato: proposta,
        etapas: t.etapas.map((et) => ({ ...et, concluida: true })),
      }));
      emitirPulsoSuperficie(null);
      aoAnunciar('Proposta de mandato autônomo pronta para revisão.');
    },
    [
      algumTurnoStreaming,
      voz,
      emitirPulsoSuperficie,
      cancelarSaidaSantuario,
      pedidoId,
      pedidos,
      dadosProjecao,
      contatos,
      pedidoAtual,
      atualizarTurno,
      aoAnunciar,
    ],
  );

  const executarComando = useCallback(
    async (comandoBruto: string, limparCampo = true, origem: PontoTela | null = null) => {
      const limpo = comandoBruto.trim();
      if (algumTurnoStreaming) return;

      if (!limpo) {
        setErroInput('Digite uma pergunta ou comando em português para continuar.');
        inputRef.current?.focus();
        aoAnunciar('Digite uma pergunta ou comando em português para continuar.');
        return;
      }

      let interceptadoPorMandato = false;
      await despacharComandoAssistente(limpo, {
        proporMandato: async (comandoLimpo) => {
          interceptadoPorMandato = true;
          await executarPropostaMandato(comandoLimpo, limparCampo, origem);
        },
        enviarAssistente: () => {},
      });
      if (interceptadoPorMandato) return;

      if (voz.ouvindo) {
        concluiuComFocoRef.current = true;
        voz.cancelar();
      }
      voz.limparErro();
      setErroInput(null);
      setProvisorio(false);
      if (limparCampo) setTexto('');

      emitirPulsoSuperficie(origem);

      if (turnosCountRef.current === 0 && !movimentoReduzidoAgora()) {
        cancelarSaidaSantuario();
        setSaindoSantuario(true);
        sairSantuarioTimerRef.current = window.setTimeout(() => {
          sairSantuarioTimerRef.current = null;
          setSaindoSantuario(false);
        }, 170);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const turnoId = `turno-${++turnoSeqRef.current}`;
      const idInicial = pedidoId ?? '';
      const novoTurno: TurnoIA = {
        id: turnoId,
        comando: limpo,
        pedidoId: idInicial,
        criadoEm: horarioAtualCurto(),
        carregando: true,
        etapas: [],
        blocosStream: [],
        viewSpec: null,
        interpretado: null,
        textoAgente: '',
        tools: [],
        agente: null,
        projecaoSnapshot: dadosProjecao,
        autoForkAplicado: false,
        erro: null,
      };
      const historicoConversa = montarHistoricoConversa(turnosRef.current);
      // O snapshot de projecao por turno fica so nos mais recentes: a
      // copia pesa e o diff "antes/depois" so faz sentido no contexto
      // fresco da conversa.
      setTurnos((prev) => [
        ...prev.map((t, i) =>
          t.projecaoSnapshot !== null && i < prev.length - 3
            ? { ...t, projecaoSnapshot: null }
            : t),
        novoTurno,
      ]);

      const lidarEvento = (ev: EventoStreamMandato) => {
        if (controller.signal.aborted) return;
        if (ev.tipo === 'etapa') {
          atualizarTurno(turnoId, (t) => ({
            ...t,
            etapas: adicionarOuAtualizarEtapa(t.etapas, ev),
          }));
        } else if (ev.tipo === 'tool') {
          if (ev.status === 'concluida') {
            emitirPulsoSuperficie(null);
            setToolPulsoSeq((s) => s + 1);
          }
          atualizarTurno(turnoId, (t) => ({
            ...t,
            tools: acumularToolTurno(t.tools, ev),
          }));
        } else if (ev.tipo === 'texto_delta') {
          vizAudioRef.current?.pulse(Math.min(1, 0.55 + (ev.delta?.length ?? 8) * 0.03));
          atualizarTurno(turnoId, (t) => ({
            ...t,
            textoAgente: t.textoAgente + ev.delta,
          }));
        } else if (ev.tipo === 'bloco') {
          vizAudioRef.current?.pulse(0.85);
          setForjaSeq((s) => s + 1);
          atualizarTurno(turnoId, (t) => ({
            ...t,
            blocosStream: acumularBlocoUnico(t.blocosStream, ev.bloco),
          }));
        } else if (ev.tipo === 'fim') {
          const resultado = ev.resultado;
          if (resultado.viewSpec) {
            setForjaSeq((s) => s + 1);
          }
          atualizarTurno(turnoId, (t) => ({
            ...t,
            pedidoId: resultado.pedidoIdResolvido || t.pedidoId,
            textoAgente: resultado.textoFinal || t.textoAgente,
            tools: reconciliarToolsTurno(t.tools, resultado.toolsExecutadas),
            viewSpec: resultado.viewSpec ?? t.viewSpec,
            agente: resultado,
            etapas: t.etapas.map((et) => ({ ...et, concluida: true })),
          }));
        } else if (ev.tipo === 'concluido') {
          atualizarTurno(turnoId, (t) => ({
            ...t,
            etapas: t.etapas.map((et) => ({ ...et, concluida: true })),
          }));
        }
      };

      const rodarStream = async (
        alvoId: string | null,
        jaTentouFork: boolean,
      ): Promise<ResultadoStreamMandato | null> => {
        try {
          return await transmitirMandatoStream(limpo, {
            ...(alvoId ? { pedidoId: alvoId } : {}),
            historico: historicoConversa,
            signal: controller.signal,
            aoEvento: lidarEvento,
          });
        } catch (err) {
          if (ehAbortError(err) || controller.signal.aborted) return null;

          const precisaFork =
            !jaTentouFork &&
            err instanceof ErroMandatoApi &&
            (err.status === 403 || err.motivo === 'sem_alvo');

          if (precisaFork) {
            atualizarTurno(turnoId, (t) => ({
              ...t,
              etapas: adicionarOuAtualizarEtapa(t.etapas, {
                id: 'autofork',
                rotulo: 'Copiando pedido para sua sessão…',
              }),
            }));

            const novoId = await aoGarantirSessao(alvoId);
            if (controller.signal.aborted) return null;

            if (novoId) {
              atualizarTurno(turnoId, (t) => ({
                ...t,
                pedidoId: novoId,
                autoForkAplicado: true,
                etapas: t.etapas.map((et) =>
                  et.id === 'autofork' ? { ...et, concluida: true } : et,
                ),
              }));
              if (novoId !== pedidoId) {
                aoSelecionarPedido(novoId);
              }
              return await rodarStream(novoId, true);
            }
          }
          throw err;
        }
      };

      try {
        const saida = await rodarStream(pedidoId, false);
        if (!saida || controller.signal.aborted) return;

        const resposta = saida.resposta ?? null;
        const agente = saida.agente ?? null;
        const interpretado = resposta ? interpretarResultadoMandato(resposta) : null;
        const alvosResposta =
          resposta && Array.isArray(resposta.alvos) ? resposta.alvos : [];
        const alvoResolvido = agente?.pedidoIdResolvido ?? alvosResposta[0] ?? idInicial;
        const specFinal = agente?.viewSpec ?? resposta?.viewSpec ?? null;

        atualizarTurno(turnoId, (t) => ({
          ...t,
          pedidoId: alvoResolvido || t.pedidoId,
          carregando: false,
          etapas: t.etapas.map((et) => ({ ...et, concluida: true })),
          viewSpec: t.viewSpec ?? specFinal,
          interpretado: interpretado ?? t.interpretado,
          agente: t.agente ?? agente,
          textoAgente: t.textoAgente || (agente?.textoFinal ?? ''),
          erro: null,
        }));

        emitirPulsoSuperficie(null);

        if (agente && agente.textoFinal.trim()) {
          aoAnunciar(resumoAgenteParaAnuncio(agente.textoFinal));
        } else if (interpretado) {
          aoAnunciar(resumoParaAnuncio(interpretado));
        }

        const houveEscrita =
          resposta?.acao === 'propagar' ||
          resposta?.acao === 'notificar' ||
          (Array.isArray(agente?.toolsExecutadas) &&
            agente.toolsExecutadas.some(
              (tool) =>
                (tool.nome === 'propagar_divergencias' ||
                  tool.nome === 'enviar_notificacao') &&
                tool.status === 'concluida',
            ));
        if (houveEscrita) {
          void aoRecarregarPedido();
        }

        if (agente?.pedidoIdResolvido && agente.pedidoIdResolvido !== pedidoId) {
          aoSelecionarPedido(agente.pedidoIdResolvido);
        }
      } catch (err) {
        if (ehAbortError(err) || controller.signal.aborted) return;

        const mensagem =
          err instanceof ErroMandatoApi
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Não foi possível concluir o comando agora.';
        const status = err instanceof ErroMandatoApi ? err.status : 0;
        const motivo = err instanceof ErroMandatoApi ? err.motivo : undefined;

        atualizarTurno(turnoId, (t) => ({
          ...t,
          carregando: false,
          erro: { mensagem, status, ...(motivo ? { motivo } : {}) },
        }));

        aoAnunciar(`Erro ao executar comando: ${mensagem}`);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [
      algumTurnoStreaming,
      voz,
      pedidoId,
      dadosProjecao,
      atualizarTurno,
      emitirPulsoSuperficie,
      cancelarSaidaSantuario,
      aoGarantirSessao,
      aoSelecionarPedido,
      aoAnunciar,
      aoRecarregarPedido,
      executarPropostaMandato,
    ],
  );

  useEffect(() => {
    let vivo = true;
    if (!pedidoId) {
      setCasosAbertos([]);
      return;
    }
    void listarCasos()
      .then((res) => {
        if (!vivo) return;
        setCasosAbertos(ordenarCasos(res.casos.filter((c) => c.pedidoId === pedidoId && c.status !== 'resolvido')));
      })
      .catch(() => {
        if (vivo) setCasosAbertos([]);
      });
    return () => {
      vivo = false;
    };
  }, [pedidoId, dadosProjecao?.totalEventos]);

  useEffect(() => {
    if (!pedidoId) return;
    const rascunho = lerRascunhoMandato(pedidoId);
    if (!rascunho) return;
    setTurnos((prev) => {
      if (prev.some((t) => t.propostaMandato?.pedidoId === rascunho.pedidoId)) return prev;
      return [
        ...prev,
        {
          id: `turno-rascunho-${rascunho.pedidoId}`,
          comando: 'Propor mandato autônomo para acompanhar este pedido',
          pedidoId: rascunho.pedidoId,
          criadoEm: horarioAtualCurto(),
          carregando: false,
          etapas: [],
          blocosStream: [],
          viewSpec: null,
          interpretado: null,
          textoAgente: '',
          tools: [],
          agente: null,
          projecaoSnapshot: null,
          propostaMandato: rascunho.proposta,
          autoForkAplicado: false,
          erro: null,
        },
      ];
    });
  }, [pedidoId]);

  useEffect(() => {
    if (typeof window === 'undefined' || intencaoMandatoConsumidaRef.current) return;
    const pendente = window.sessionStorage.getItem('forseti:ia-intent');
    if (pendente !== 'propor-mandato') return;
    if (!pedidoId && pedidos.length === 0 && projecao.estado === 'carregando') return;
    if (algumTurnoStreaming) return;

    intencaoMandatoConsumidaRef.current = true;
    window.sessionStorage.removeItem('forseti:ia-intent');
    void executarPropostaMandato(
      'Propor mandato autônomo para acompanhar este pedido',
      false,
      null,
    );
  }, [pedidoId, pedidos.length, projecao.estado, algumTurnoStreaming, executarPropostaMandato]);

  useEffect(() => {
    const limpo = comandoInicial?.trim() ?? '';
    if (!limpo) {
      comandoInicialConsumidoRef.current = null;
      return;
    }
    if (!pedidoId || projecao.estado !== 'ok' || algumTurnoStreaming) return;
    const chave = `${pedidoId}|${limpo}`;
    if (comandoInicialConsumidoRef.current === chave) return;
    comandoInicialConsumidoRef.current = chave;
    aoConsumirComandoInicial?.();
    void executarComando(limpo, false, null);
  }, [
    comandoInicial,
    pedidoId,
    projecao.estado,
    algumTurnoStreaming,
    aoConsumirComandoInicial,
    executarComando,
  ]);

  function iniciarNovaConversa() {
    abortRef.current?.abort();
    abortRef.current = null;
    cancelarSaidaSantuario();
    setTurnos([]);
    setFocoAtivo(null);
    setErroInput(null);
    voz.limparErro();
    emitirPulsoSuperficie(null);
    aoAnunciar('Nova conversa iniciada.');
    inputRef.current?.focus();
  }

  function alternarVoz() {
    if (voz.fase === 'finalizando') return;
    if (!voz.ouvindo) {
      textoPreVozRef.current = texto.trim();
      setErroInput(null);
      emitirPulsoSuperficie(centroElemento(vozBtnRef.current));
    }
    voz.alternar();
  }

  function aoSubmeter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (algumTurnoStreaming) return;
    void executarComando(texto, true, centroElemento(enviarBtnRef.current));
  }

  const lidarFocarDoPalco = useCallback((alvo: AlvoFocoGenUI | null) => {
    setFocoAtivo(alvo);
  }, []);

  const lidarSelecionarPapel = useCallback(
    (papel: Parte) => {
      setFocoAtivo({ tipo: 'parte', parte: papel });
      aoAnunciar(`Setor ${rotuloParte(papel)} destacado nas evidências.`);
    },
    [aoAnunciar],
  );

  const lidarNotificarDoPalco = useCallback(
    async (idAlvo: string, parte: Parte, campo?: CampoVigiado, opcoes?: OpcoesNotificarDireto) => {
      await aoNotificar(idAlvo, parte, campo, opcoes);
    },
    [aoNotificar],
  );

  const lidarAplicarHipotese = useCallback(
    async (idAlvo: string, hipotese: CamposObservados) => {
      const idSessao = await aoGarantirSessao(idAlvo);
      if (!idSessao) {
        throw new Error('Não foi possível copiar o pedido para a sua sessão.');
      }
      await aplicarHipoteseComoPlanilha(idSessao, hipotese);
      await aoRecarregarPedido();
    },
    [aoGarantirSessao, aoRecarregarPedido],
  );

  const qtdDivergencias = dadosProjecao
    ? new Set(dadosProjecao.divergencias.map((d) => d.campo)).size
    : (pedidoAtual?.divergencias ?? 0);
  const qtdTarefas = dadosProjecao
    ? new Set(dadosProjecao.tarefas.map((t) => `${t.parte}|${t.titulo}`)).size
    : (pedidoAtual?.tarefas ?? 0);
  const partidasAtivas = qtdDivergencias > 0 ? partidasDivergente(dadosProjecao) : PARTIDAS_CONSISTENTE;

  const estadoSuperficie: EstadoSuperficieIA = voz.ouvindo
    ? 'ouvindo'
    : algumTurnoStreaming
      ? 'processando'
      : 'ocioso';

  // Estado do visualizador de áudio em 4 estágios (spec 0037): thinking
  // enquanto o turno ativo ainda não emitiu texto nem bloco; streaming
  // quando a resposta já está fluindo.
  const turnoEmVoo = turnos.find((t) => t.carregando);
  const estadoVisualizador: 'idle' | 'listening' | 'thinking' | 'streaming' = voz.ouvindo
    ? 'listening'
    : turnoEmVoo
      ? turnoEmVoo.textoAgente || turnoEmVoo.blocosStream.length > 0
        ? 'streaming'
        : 'thinking'
      : 'idle';
  const visualizadorPalcoAtivo = voz.ouvindo || algumTurnoStreaming;

  const textoTempoVoz =
    voz.fase === 'iniciando'
      ? '…'
      : voz.fase === 'finalizando'
        ? 'Fim…'
        : formatarDuracao(voz.segundos);

  const textoLeitorVoz =
    voz.fase === 'iniciando'
      ? 'Ativando microfone'
      : voz.fase === 'finalizando'
        ? 'Finalizando ditado por voz'
        : 'Ouvindo comando por voz';

  const codigoPedido = pedidoId ? codigoCurtoPedido(pedidoId) : null;

  const statusAtivoSantuario = voz.ouvindo
    ? voz.fase === 'iniciando'
      ? 'Ativando microfone'
      : 'Ouvindo comando'
    : algumTurnoStreaming
      ? 'Consultando registro'
      : null;

  const tituloSantuario = voz.ouvindo
    ? texto.trim() || 'Fale o que deseja investigar ou simular.'
    : 'O que deseja investigar ou simular neste pedido?';

  const subtituloSantuario = useMemo(() => {
    if (!pedidoId) {
      return 'Selecione um pedido acima para investigar divergências ou simular prazos.';
    }
    if (projecao.estado === 'carregando' && !dadosProjecao) {
      return `Carregando registro do pedido ${codigoCurtoPedido(pedidoId)}…`;
    }
    if (qtdDivergencias > 0) {
      const fontes = formatarListaFontes(dadosProjecao);
      const campoTxt = qtdDivergencias === 1 ? 'campo diverge' : 'campos divergem';
      const tarefaTxt = qtdTarefas === 1 ? 'tarefa aberta' : 'tarefas abertas';
      return `${qtdDivergencias} ${campoTxt} entre ${fontes} · ${qtdTarefas} ${tarefaTxt}`;
    }
    if (dadosProjecao?.pedido) {
      return `Fontes em acordo · ${dadosProjecao.pedido.emitente.nome} → ${dadosProjecao.pedido.destinatario.nome}`;
    }
    return 'Fontes em acordo · sem divergências abertas';
  }, [pedidoId, projecao.estado, dadosProjecao, qtdDivergencias, qtdTarefas]);

  return (
    <div
      className="ia-estudio"
      data-modo={emSantuario ? 'santuario' : 'conversa'}
      data-evidencia={painelEvidenciaAberto && !evidenciaComoGaveta ? 'ancorada' : 'oculta'}
    >
      <div className="ia-fundo-glsl" aria-hidden="true">
        <div className="ia-fundo-sticky">
          <SuperficieMineralIA
            estado={estadoSuperficie}
            modoFundo={temConversa ? 'conversa' : 'santuario'}
            analyserRef={voz.analyserRef}
            energiaRef={voz.energiaRef}
            pulsoExternoSeq={pulsoSeq}
            pulsoOrigem={pulsoOrigem}
            matrizAtiva={algumTurnoStreaming}
            forjaSeq={forjaSeq}
          />
          <div className="ia-veu-conversa" data-ativo={temConversa ? 'true' : 'false'} />
        </div>
      </div>

      <MatrizMaeOverlay
        containerRef={conversaRef}
        ativo={algumTurnoStreaming}
        toolPulsoSeq={toolPulsoSeq}
      />

      <div ref={palcoPrincipalRef} className="ia-palco-principal">
        <header className="ia-topo">
          <div className="ia-topo-identidade">
            <SeletorPedidoPopover
              pedidos={pedidos}
              pedidoId={pedidoId}
              aoSelecionar={aoSelecionarPedido}
            />
          </div>

          <div className="ia-topo-acoes">
            {temConversa && (
              <button
                type="button"
                className="ia-btn-topo ia-btn-nova"
                aria-label="Nova conversa"
                onClick={iniciarNovaConversa}
              >
                <IconeMais />
                <span className="ia-btn-topo-rotulo">Nova conversa</span>
              </button>
            )}

            <button
              ref={evidenciaBtnRef}
              type="button"
              className="ia-btn-topo"
              aria-pressed={painelEvidenciaAberto}
              aria-controls={evidenciaId}
              data-tem-foco={!painelEvidenciaAberto && focoAtivo !== null ? 'true' : undefined}
              onClick={() => setPreferenciaEvidencia(!painelEvidenciaAberto)}
            >
              <span>
                {!painelEvidenciaAberto && focoAtivo !== null
                  ? 'Evidências · 1 destaque'
                  : 'Evidências'}
              </span>
            </button>
          </div>
        </header>

        <div className="ia-corpo">
          <section
            ref={conversaRef}
            className="ia-conversa"
            aria-label="Estúdio de consulta operacional"
          >
            {emSantuario ? (
              <div
                className="ia-santuario"
                data-saindo={saindoSantuario ? 'true' : undefined}
              >
                <div className="ia-santuario-cab">
                  {statusAtivoSantuario && (
                    <p className="ia-santuario-status" role="status" aria-live="polite">
                      <span>{statusAtivoSantuario}</span>
                    </p>
                  )}
                  <h1 className="ia-santuario-titulo">{tituloSantuario}</h1>
                  <p className="ia-santuario-subtitulo">{subtituloSantuario}</p>
                  <ul className="ia-capacidades" aria-label="Capacidades do assistente com interface generativa">
                    <li>Investigar conflitos</li>
                    <li>Simular cenários</li>
                    <li>Preparar despacho</li>
                    <li>Propor mandato</li>
                  </ul>
                </div>

                {projecao.estado === 'erro' && (
                  <div className="ia-estado-erro" role="alert">
                    <div className="ia-estado-erro-msg">
                      <IconeErro />
                      <span>{projecao.mensagem}</span>
                    </div>
                    <button
                      type="button"
                      className="botao-sutil"
                      onClick={() => void aoRecarregarPedido()}
                    >
                      Tentar novamente
                    </button>
                  </div>
                )}

                {pedidoId && projecao.estado === 'carregando' ? (
                  <div className="ia-partidas-grid ia-partidas-skel" role="status" aria-busy="true">
                    <span className="so-leitor">{`Carregando registro do pedido ${codigoCurtoPedido(pedidoId)}…`}</span>
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="skel skel-ia-partida" aria-hidden="true" />
                    ))}
                  </div>
                ) : (
                <div className="ia-partidas-grid" role="group" aria-label="Sugestões para começar">
                  {partidasAtivas.map((item, idx) => (
                    <button
                      key={item.comando}
                      type="button"
                      className="ia-partida-pilula"
                      data-pulso-proprio="true"
                      style={{ '--i': idx } as CSSProperties}
                      disabled={algumTurnoStreaming || !pedidoId}
                      onClick={(e) => {
                        const origem =
                          e.clientX > 0 || e.clientY > 0
                            ? { x: e.clientX, y: e.clientY }
                            : centroElemento(e.currentTarget);
                        void executarComando(item.comando, false, origem);
                      }}
                    >
                      <span className="ia-partida-icone" aria-hidden="true">
                        {iconeDaPartida(item.icone)}
                      </span>
                      <span className="ia-partida-corpo">
                        <span className="ia-partida-cmd">{item.comando}</span>
                        <span className="ia-partida-apoio">{item.apoio}</span>
                      </span>
                      <span className="ia-partida-seta" aria-hidden="true">
                        <IconeSeta />
                      </span>
                    </button>
                  ))}
                </div>
                )}
              </div>
            ) : (
              <div className="ia-thread-wrap">
                <h1 className="so-leitor">
                  Conversa operacional{codigoPedido ? ` do pedido ${codigoPedido}` : ''}
                </h1>

                <ol className="ia-thread" aria-label="Turnos da consulta">
                  {turnos.map((turno, idx) => {
                    const ehUltimo = idx === turnos.length - 1;
                    const snapshotServe =
                      turno.projecaoSnapshot !== null &&
                      (turno.projecaoSnapshot.pedido === null ||
                        turno.projecaoSnapshot.pedido.id === turno.pedidoId);
                    const projecaoTurno =
                      turno.pedidoId === pedidoId && dadosProjecao
                        ? dadosProjecao
                        : snapshotServe
                          ? turno.projecaoSnapshot
                          : null;
                    const turnoDaSessao =
                      turno.autoForkAplicado ||
                      Boolean(pedidos.find((p) => p.pedidoId === turno.pedidoId)?.daSessao);

                    const palco =
                      projecaoTurno && (turno.viewSpec !== null || turno.blocosStream.length > 0) ? (
                        <PalcoGenUI
                          spec={turno.viewSpec}
                          etapas={turno.etapas}
                          blocosStream={turno.blocosStream}
                          carregando={turno.carregando}
                          projecao={projecaoTurno}
                          pedidoId={turno.pedidoId || (pedidoId ?? '')}
                          daSessao={turnoDaSessao}
                          contatos={contatos}
                          focoAtivo={turno.pedidoId === pedidoId ? focoAtivo : null}
                          aoFocar={lidarFocarDoPalco}
                          aoExecutarComando={(cmd) => {
                            void executarComando(cmd, false, null);
                          }}
                          aoSelecionarPapel={lidarSelecionarPapel}
                          aoNotificar={(parte, campo, opcoes) =>
                            lidarNotificarDoPalco(
                              turno.pedidoId || (pedidoId ?? ''),
                              parte,
                              campo,
                              opcoes,
                            )
                          }
                          aoAbrirAgenda={aoAbrirAgenda}
                          aoAplicarHipotese={(hipotese) =>
                            lidarAplicarHipotese(
                              turno.pedidoId || (pedidoId ?? ''),
                              hipotese,
                            )
                          }
                          aoAnunciar={aoAnunciar}
                          slotLoader={<EmblemaMonolitos tamanho={20} />}
                          ocultarTrilha={true}
                        />
                      ) : null;
                    return (
                      <li key={turno.id}>
                        <article
                          ref={ehUltimo ? ultimoTurnoRef : undefined}
                          className="ia-turno"
                          aria-busy={turno.carregando || undefined}
                        >
                          <header className="ia-turno-entrada">
                            <div className="ia-turno-titulo-linha">
                              <h2 className="ia-turno-comando">{turno.comando}</h2>
                              <time className="ia-turno-hora mono num">{turno.criadoEm}</time>
                            </div>
                            {turno.autoForkAplicado && (
                              <span className="ia-turno-nota-sessao">
                                Cópia criada na sua sessão para gravar
                              </span>
                            )}
                          </header>

                          <div className="ia-turno-resposta">
                            {turno.erro ? (
                              <div className="ia-turno-erro" role="alert">
                                <div className="ia-turno-erro-cab">
                                  <span className="pilula-erro">
                                    <IconeErro />
                                    Não foi possível concluir
                                  </span>
                                  <button
                                    type="button"
                                    className="botao-sutil"
                                    disabled={algumTurnoStreaming}
                                    onClick={() => {
                                      void executarComando(turno.comando, false, null);
                                    }}
                                  >
                                    Tentar novamente
                                  </button>
                                </div>
                                <p className="ia-turno-erro-msg">{turno.erro.mensagem}</p>
                              </div>
                            ) : (
                              <>
                                {turno.propostaMandato && (
                                  <BlocoPropostaMandato
                                    proposta={turno.propostaMandato}
                                    aoAnunciar={aoAnunciar}
                                  />
                                )}
                                {palco}
                                {palco &&
                                  !turno.carregando &&
                                  !turno.propostaMandato &&
                                  (projecaoTurno?.divergencias.length ?? 0) > 0 && (
                                    <div className="ia-turno-followup-mandato">
                                      <button
                                        type="button"
                                        className="chip"
                                        disabled={algumTurnoStreaming}
                                        onClick={() =>
                                          void executarPropostaMandato(
                                            'Propor mandato autônomo para acompanhar este pedido',
                                            false,
                                            null,
                                          )
                                        }
                                      >
                                        Propor mandato autônomo
                                      </button>
                                    </div>
                                  )}
                                {turno.textoAgente ? (
                                  palco ? (
                                    <details className="ia-explicacao-detalhe">
                                      <summary>
                                        {turno.carregando
                                          ? 'Explicação em composição'
                                          : 'Explicação do assistente'}
                                      </summary>
                                      <TextoAgente texto={turno.textoAgente} aoVivo={turno.carregando} />
                                    </details>
                                  ) : (
                                    <TextoAgente texto={turno.textoAgente} aoVivo={turno.carregando} />
                                  )
                                ) : null}
                                {palco || turno.propostaMandato ? (
                                  turno.carregando && (
                                    <details className="ia-progresso-detalhe">
                                      <summary>Progresso técnico da composição</summary>
                                      <TrilhaMatrizAgente
                                        etapas={turno.etapas}
                                        tools={turno.tools}
                                        carregando={turno.carregando}
                                        temTexto={turno.textoAgente.length > 0}
                                      />
                                    </details>
                                  )
                                ) : (
                                  <TrilhaMatrizAgente
                                    etapas={turno.etapas}
                                    tools={turno.tools}
                                    carregando={turno.carregando}
                                    temTexto={turno.textoAgente.length > 0}
                                  />
                                )}
                                {!palco &&
                                !turno.carregando &&
                                !turno.textoAgente &&
                                turno.interpretado ? (
                                  <RespostaFallbackTurno dados={turno.interpretado} />
                                ) : null}
                              </>
                            )}
                          </div>
                        </article>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </section>

          {painelEvidenciaAberto && !evidenciaComoGaveta && (
            <div className="ia-evidencia-col">
              <EvidenciaLateralIA
                id={evidenciaId}
                pedidoId={pedidoId}
                projecao={projecao}
                daSessao={Boolean(pedidoAtual?.daSessao)}
                casosAbertos={casosAbertos}
                focoAtivo={focoAtivo}
                aoFocar={setFocoAtivo}
                aoAbrirNaTorre={aoAbrirNaTorre}
                contextoAgente={contextoAgente}
                aoAnunciar={aoAnunciar}
              />
            </div>
          )}
        </div>

        <footer
          className="ia-composer-dock"
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || voz.ouvindo) return;
            if (erroInput || voz.erro) {
              e.preventDefault();
              setErroInput(null);
              voz.limparErro();
              inputRef.current?.focus();
            }
          }}
        >
          <div className="ia-composer-shell">
            {visualizadorPalcoAtivo && (
              <div className="ia-voz-palco" data-estado={estadoVisualizador}>
                <VisualizadorAudioShader
                  ref={vizAudioRef}
                  estado={estadoVisualizador}
                  enquadramento="stage"
                  analyserRef={voz.analyserRef}
                  energiaRef={voz.energiaRef}
                  movimentoReduzido={voz.movimentoReduzido}
                />
              </div>
            )}
            {(voz.erro || erroInput) && (
              <div className="ia-composer-alertas">
                {voz.erro && (
                  <div className="ia-composer-alerta" role="alert">
                    <span className="ia-composer-alerta-texto">
                      <IconeErro />
                      <span>{voz.erro}</span>
                    </span>
                    <button
                      type="button"
                      className="botao-fechar"
                      aria-label="Fechar aviso de microfone"
                      onClick={() => {
                        voz.limparErro();
                        inputRef.current?.focus();
                      }}
                    >
                      <IconeFechar />
                    </button>
                  </div>
                )}
                {erroInput && (
                  <div id={erroInputId} className="ia-composer-alerta" role="alert">
                    <span className="ia-composer-alerta-texto">
                      <IconeErro />
                      <span>{erroInput}</span>
                    </span>
                    <button
                      type="button"
                      className="botao-fechar"
                      aria-label="Fechar aviso de validação"
                      onClick={() => {
                        setErroInput(null);
                        inputRef.current?.focus();
                      }}
                    >
                      <IconeFechar />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div
              className="ia-composer"
              data-enviando={algumTurnoStreaming ? 'true' : undefined}
              data-ouvindo={voz.ouvindo ? 'true' : undefined}
              data-erro={erroInput || voz.erro ? 'true' : undefined}
            >
              <span className="ia-composer-progresso-trilha" aria-hidden="true">
                <span className="ia-composer-linha-progresso" />
              </span>

              <form className="ia-composer-form" onSubmit={aoSubmeter} noValidate>
                <label htmlFor={inputId} className="so-leitor">
                  Pergunte ou comande em português sobre o pedido ativo
                </label>

                <span className="cmd-prefixo" aria-hidden="true">
                  <span
                    className={`icone-troca ${!algumTurnoStreaming && !voz.ouvindo ? 'visivel' : ''}`}
                  >
                    <IconeComando />
                  </span>
                  <span className={`icone-troca ${voz.ouvindo ? 'visivel' : ''}`}>
                    <span className="cmd-pulso" />
                  </span>
                  <span className={`icone-troca ${algumTurnoStreaming ? 'visivel' : ''}`}>
                    <span className="cmd-spinner" />
                  </span>
                </span>

                <input
                  ref={inputRef}
                  id={inputId}
                  name="comando-assistente"
                  type="text"
                  autoComplete="off"
                  value={texto}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    setProvisorio(false);
                    if (erroInput) setErroInput(null);
                  }}
                  placeholder={
                    voz.fase === 'iniciando'
                      ? 'Ativando microfone…'
                      : voz.fase === 'finalizando'
                        ? 'Finalizando transcrição…'
                        : voz.ouvindo
                          ? 'Ouvindo em português… fale seu comando'
                          : 'Pergunte ou simule…'
                  }
                  disabled={algumTurnoStreaming}
                  aria-invalid={erroInput ? 'true' : undefined}
                  aria-describedby={erroInput ? erroInputId : undefined}
                  className={
                    provisorio ? 'ia-composer-input ia-composer-provisorio' : 'ia-composer-input'
                  }
                />

                <div className="ia-composer-acoes">
                  {voz.ouvindo ? (
                    <div className="voz-ativo">
                      <span className="so-leitor">{textoLeitorVoz}</span>
                      <VisualizadorVoz
                        analyserRef={voz.analyserRef}
                        energiaRef={voz.energiaRef}
                        ativo={voz.ouvindo}
                        fase={voz.fase}
                        movimentoReduzido={voz.movimentoReduzido}
                      />
                      <span className="voz-tempo mono num">{textoTempoVoz}</span>
                      <button
                        ref={pararBtnRef}
                        type="button"
                        className="voz-ativo-parar"
                        aria-pressed="true"
                        aria-label="Parar ditado por voz"
                        aria-disabled={voz.fase === 'finalizando' || undefined}
                        onClick={alternarVoz}
                        disabled={algumTurnoStreaming}
                      >
                        <IconeParar />
                        <span>Parar</span>
                      </button>
                    </div>
                  ) : (
                    voz.suportado && (
                      <button
                        ref={vozBtnRef}
                        type="button"
                        className="cmd-btn-voz ia-btn-voz"
                        data-pulso-proprio="true"
                        aria-pressed="false"
                        aria-label="Ditar comando por voz"
                        onClick={alternarVoz}
                        disabled={algumTurnoStreaming}
                      >
                        <IconeMic />
                        <span>Voz</span>
                      </button>
                    )
                  )}

                  <button
                    ref={enviarBtnRef}
                    type="submit"
                    className="ia-btn-executar"
                    data-pulso-proprio="true"
                    disabled={algumTurnoStreaming}
                  >
                    <span className="ia-btn-conteudo">
                      {algumTurnoStreaming ? (
                        <>
                          <span className="ia-orbita" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </span>
                          <span>Compondo</span>
                        </>
                      ) : (
                        <>
                          <span>Executar</span>
                          <IconeRetorno />
                        </>
                      )}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </footer>
      </div>

      {presencaGaveta.montado && (
        <div className="ia-gaveta-camada" data-fase={presencaGaveta.fase}>
          <div
            className="ia-gaveta-fundo"
            aria-hidden="true"
            onClick={fecharGavetaEvidencia}
          />
          <EvidenciaLateralIA
            id={evidenciaId}
            pedidoId={pedidoId}
            projecao={projecao}
            daSessao={Boolean(pedidoAtual?.daSessao)}
            casosAbertos={casosAbertos}
            focoAtivo={focoAtivo}
            aoFocar={setFocoAtivo}
            aoAbrirNaTorre={aoAbrirNaTorre}
            aoFechar={fecharGavetaEvidencia}
            ehGaveta={true}
            faseGaveta={presencaGaveta.fase}
            contextoAgente={contextoAgente}
            aoAnunciar={aoAnunciar}
          />
        </div>
      )}
    </div>
  );
}
