import type {
  BlocoGenUI,
  ProjecaoPedido,
  ResultadoAgente,
  StatusExecucaoTool,
  ViewSpecV2,
} from '../../../../shared/model.ts';
import { rotuloParte } from '../../format.ts';
import type { ResultadoMandatoInterpretado } from '../../mandato.ts';
import type { PropostaMandatoDados } from '../genui/BlocoPropostaMandato.tsx';
import type { EtapaStreamGenUI } from '../PalcoGenUI.tsx';

export type TipoPartida = 'rota' | 'simular' | 'fiscal' | 'despacho' | 'mandato' | 'carga' | 'cd';

export interface PartidaSugerida {
  readonly icone: TipoPartida;
  readonly comando: string;
  readonly apoio: string;
}

export interface PontoTela {
  readonly x: number;
  readonly y: number;
}

// Linha da trilha de ferramentas do agente: o evento 'tool' do SSE nao traz
// id de chamada, entao a identidade local combina nome e posicao de chegada.
export interface ToolTurnoIA {
  id: string;
  nome: string;
  resumo: string;
  status: StatusExecucaoTool;
}

export interface TurnoIA {
  id: string;
  comando: string;
  pedidoId: string;
  criadoEm: string;
  carregando: boolean;
  etapas: EtapaStreamGenUI[];
  blocosStream: BlocoGenUI[];
  viewSpec: ViewSpecV2 | null;
  interpretado: ResultadoMandatoInterpretado | null;
  textoAgente: string;
  tools: ToolTurnoIA[];
  agente: ResultadoAgente | null;
  projecaoSnapshot: ProjecaoPedido | null;
  propostaMandato?: PropostaMandatoDados | null;
  autoForkAplicado: boolean;
  erro: { mensagem: string; status: number; motivo?: string } | null;
}

const PARTIDAS_DIVERGENTE_BASE: readonly PartidaSugerida[] = [
  {
    icone: 'rota',
    comando: 'Qual o atraso real e quem é impactado?',
    apoio: 'Resumo e mapa por setor',
  },
  {
    icone: 'simular',
    comando: 'Simule a entrega para 28/01/2026',
    apoio: 'Impacto sem gravar no registro',
  },
  {
    icone: 'fiscal',
    comando: 'Mostre a visão e as ações do Fiscal',
    apoio: 'Conflitos e fila do Fiscal',
  },
];

const PARTIDA_MANDATO: PartidaSugerida = {
  icone: 'mandato',
  comando: 'Propor mandato autônomo para acompanhar este pedido',
  apoio: 'Gera proposta interativa com escopo e limites para você aprovar ou recusar',
};

// A divergência não escolhe "transportadora" por convenção: a parte vem da
// tarefa propagada no ledger. Sem parte endereçável, o botão diz que é um
// encaminhamento assistido para preparar rascunho, nunca uma decisão ou envio.
export function partidasDivergente(projecao: ProjecaoPedido | null): readonly PartidaSugerida[] {
  const parte = projecao?.tarefas[0]?.parte;
  const despacho: PartidaSugerida = parte
    ? {
        icone: 'despacho',
        comando: `Prepare um rascunho para ${rotuloParte(parte)} sobre a divergência`,
        apoio: 'Encaminhamento assistido: abre rascunho para revisão, sem decidir nem enviar',
      }
    : {
        icone: 'despacho',
        comando: 'Mostre os cartões de despacho disponíveis',
        apoio: 'Encaminhamento assistido: só prepara revisão humana',
      };
  return [...PARTIDAS_DIVERGENTE_BASE, despacho, PARTIDA_MANDATO];
}

export const PARTIDAS_CONSISTENTE: readonly PartidaSugerida[] = [
  {
    icone: 'rota',
    comando: 'Resuma o pedido e verifique pendências',
    apoio: 'Síntese dos campos vigiados',
  },
  {
    icone: 'simular',
    comando: 'Simule a entrega para 28/01/2026',
    apoio: 'Setores acionados em atraso',
  },
  {
    icone: 'carga',
    comando: 'Confira peso e volumes entre NF-e e CT-e',
    apoio: 'Valores declarados por fonte',
  },
  {
    icone: 'cd',
    comando: 'Mostre a visão e as ações do CD',
    apoio: 'Recebimento, volumes e janela',
  },
  PARTIDA_MANDATO,
];
