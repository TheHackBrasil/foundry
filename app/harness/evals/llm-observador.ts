// Observador de LLM dos evals (spec 0021, RF6/RF7): embrulha o cliente
// injetado no motor real para medir, sem alterar comportamento — as
// mensagens, tools e opcoes seguem intactas para a implementacao de base;
// o embrulho so copia o que passa, conta chamadas e acumula o uso de
// tokens reportado pelo provedor. Os limites estruturais da tentativa
// (chamadas, tokens) abortam lancando ErroLimiteEval ANTES de delegar: a
// chamada excedente nunca sai para o provedor.
//
// Decisao documentada no brief: o embrulho liga incluirUso nas opcoes — o
// opt-in que o proprio cliente do produto oferece para pedir usage no
// stream. Sem ele, provedor OpenAI-compativel omite o bloco usage em SSE e
// a medicao de tokens ficaria cega no caminho principal do agente.

import type {
  DefinicaoToolLlm,
  MensagemAgenteLlm,
  OpcoesChatAgente,
  RespostaChatTools,
  UsoTokensLlm,
} from '../../server/llm.js';
import type { ClienteLlmAgente } from '../../server/agente/tipos.js';

export type LimiteExcedido = 'chamadas' | 'tokensEntrada' | 'tokensSaida' | 'tokensTotal';

// Erro estrutural de limite: nao e ErroLlm nem falha do agente — e o runner
// interrompendo a tentativa no ponto em que o orcamento estourou.
export class ErroLimiteEval extends Error {
  constructor(
    readonly limite: LimiteExcedido,
    readonly permitido: number,
    readonly medido: number,
  ) {
    super(`limite de tentativa excedido: ${limite} (permitido ${permitido}, medido ${medido})`);
    this.name = 'ErroLimiteEval';
  }
}

export interface LimitesLlmTentativa {
  maxChamadas?: number;
  maxTokensEntrada?: number;
  maxTokensSaida?: number;
  maxTokensTotal?: number;
}

export interface ChamadaObservada {
  funcao: 'chatComTools' | 'chatTextoStream';
  // Copia profunda das mensagens no momento da chamada — o motor muta o
  // mesmo array entre iteracoes, entao observar depois seria cego.
  mensagens: MensagemAgenteLlm[];
  totalMensagens: number;
  totalCaracteres: number;
}

export interface ToolCallObservada {
  nome: string;
  argumentos: Record<string, unknown>;
}

export interface ObservadorLlm {
  cliente: ClienteLlmAgente;
  chamadas: ChamadaObservada[];
  toolCalls: ToolCallObservada[];
  usos: UsoTokensLlm[];
  tokensEntrada: number;
  tokensSaida: number;
  tokensTotal: number;
  // Uso reportado ao menos uma vez: sem usage do provedor, tokens ficam
  // nulos no relatorio e o limite de tokens nao tem como endurecer (RF7).
  usoReportado: boolean;
  // Mensagens da ultima chamada: o contexto final que a LLM recebeu, base
  // do criterio memoria_preserva.
  mensagensFinais(): MensagemAgenteLlm[];
}

function copiarMensagens(mensagens: MensagemAgenteLlm[]): MensagemAgenteLlm[] {
  return JSON.parse(JSON.stringify(mensagens)) as MensagemAgenteLlm[];
}

function contarCaracteres(mensagens: MensagemAgenteLlm[]): number {
  let total = 0;
  for (const m of mensagens) {
    if (typeof m.content === 'string') total += m.content.length;
    if (m.role === 'assistant' && m.tool_calls) {
      for (const tc of m.tool_calls) total += tc.function.arguments.length;
    }
  }
  return total;
}

// Embrulha a implementacao de base (real ou de mentira) com observacao e
// limites. Cada tentativa cria o seu: os contadores nunca se misturam.
export function embrulharClienteLlm(base: ClienteLlmAgente, limites: LimitesLlmTentativa): ObservadorLlm {
  const chamadas: ChamadaObservada[] = [];
  const toolCalls: ToolCallObservada[] = [];
  const usos: UsoTokensLlm[] = [];
  const estado = {
    tokensEntrada: 0,
    tokensSaida: 0,
    tokensTotal: 0,
    usoReportado: false,
  };

  const registrarUso = (uso: UsoTokensLlm): void => {
    usos.push(uso);
    estado.usoReportado = true;
    estado.tokensEntrada += uso.entradaTokens ?? 0;
    estado.tokensSaida += uso.saidaTokens ?? 0;
    estado.tokensTotal += uso.totalTokens ?? (uso.entradaTokens ?? 0) + (uso.saidaTokens ?? 0);
  };

  const verificarLimitesDeTokens = (): void => {
    // So endurece quando o provedor reportou uso — sem usage, token medido
    // seria estimativa, e estimativa nao bloqueia execucao (contratos.md
    // secao 5: token estimado e distinto de usage do provedor).
    if (!estado.usoReportado) return;
    if (limites.maxTokensEntrada !== undefined && estado.tokensEntrada > limites.maxTokensEntrada) {
      throw new ErroLimiteEval('tokensEntrada', limites.maxTokensEntrada, estado.tokensEntrada);
    }
    if (limites.maxTokensSaida !== undefined && estado.tokensSaida > limites.maxTokensSaida) {
      throw new ErroLimiteEval('tokensSaida', limites.maxTokensSaida, estado.tokensSaida);
    }
    if (limites.maxTokensTotal !== undefined && estado.tokensTotal > limites.maxTokensTotal) {
      throw new ErroLimiteEval('tokensTotal', limites.maxTokensTotal, estado.tokensTotal);
    }
  };

  const antesDaChamada = (funcao: ChamadaObservada['funcao'], mensagens: MensagemAgenteLlm[]): void => {
    if (limites.maxChamadas !== undefined && chamadas.length + 1 > limites.maxChamadas) {
      throw new ErroLimiteEval('chamadas', limites.maxChamadas, chamadas.length + 1);
    }
    verificarLimitesDeTokens();
    chamadas.push({
      funcao,
      mensagens: copiarMensagens(mensagens),
      totalMensagens: mensagens.length,
      totalCaracteres: contarCaracteres(mensagens),
    });
  };

  const comObservacao = (opcoes: OpcoesChatAgente | undefined): OpcoesChatAgente => {
    const usoDaChamada = (uso: UsoTokensLlm): void => {
      registrarUso(uso);
      opcoes?.onUsage?.(uso);
    };
    return { ...opcoes, onUsage: usoDaChamada, incluirUso: true };
  };

  const cliente: ClienteLlmAgente = {
    async chatComTools(
      mensagens: MensagemAgenteLlm[],
      tools: DefinicaoToolLlm[],
      opcoes?: OpcoesChatAgente,
    ): Promise<RespostaChatTools> {
      antesDaChamada('chatComTools', mensagens);
      const resposta = await base.chatComTools(mensagens, tools, comObservacao(opcoes));
      for (const tc of resposta.toolCalls) {
        toolCalls.push({ nome: tc.nome, argumentos: tc.argumentos });
      }
      return resposta;
    },
    async chatTextoStream(
      mensagens: MensagemAgenteLlm[],
      onDelta: (delta: string) => void,
      opcoes?: OpcoesChatAgente,
    ): Promise<string> {
      antesDaChamada('chatTextoStream', mensagens);
      return base.chatTextoStream(mensagens, onDelta, comObservacao(opcoes));
    },
  };

  return {
    cliente,
    chamadas,
    toolCalls,
    usos,
    get tokensEntrada(): number {
      return estado.tokensEntrada;
    },
    get tokensSaida(): number {
      return estado.tokensSaida;
    },
    get tokensTotal(): number {
      return estado.tokensTotal;
    },
    get usoReportado(): boolean {
      return estado.usoReportado;
    },
    mensagensFinais(): MensagemAgenteLlm[] {
      const ultima = chamadas[chamadas.length - 1];
      return ultima ? ultima.mensagens : [];
    },
  };
}

// Varredura estrutural de nao-vazamento em tempo de execucao: nenhuma
// folha de texto do oracle pode aparecer nas mensagens que a LLM recebe.
// Folhas presentes no cenario observavel nao contam — o agente podia
// conhece-las por autorizacao. Devolve as folhas vazadas (vazio = limpo).
export function varrerVazamentoOracle(
  mensagens: MensagemAgenteLlm[],
  folhasOracle: string[],
  textoCenario: string,
): string[] {
  if (folhasOracle.length === 0) return [];
  const cenario = textoCenario.toLowerCase();
  const corpo = mensagens
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .join('\n')
    .toLowerCase();
  const vazadas: string[] = [];
  for (const folha of folhasOracle) {
    const f = folha.toLowerCase();
    if (cenario.includes(f)) continue;
    if (corpo.includes(f)) vazadas.push(folha);
  }
  return vazadas;
}
