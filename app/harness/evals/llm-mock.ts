// Cliente LLM de mentira para o smoke estrutural (spec 0021, RF2): testes
// com cliente simulado tem classificacao propria — NUNCA contam como
// avaliacao de LLM real. O roteiro e deterministico: cada chatComTools
// consome o proximo passo; esgotado o roteiro, devolve um texto final
// padrao. Serve para exercitar o caminho do runner (cenario real, tools
// reais, ledger real, canais sinteticos) sem rede e sem custo.

import type {
  DefinicaoToolLlm,
  MensagemAgenteLlm,
  OpcoesChatAgente,
  RespostaChatTools,
} from '../../server/llm.js';
import type { ClienteLlmAgente } from '../../server/agente/tipos.js';

export interface PassoRoteiro {
  // Chamadas de tool a devolver neste passo; vazio com texto = resposta
  // final do passo.
  toolCalls?: Array<{ nome: string; argumentos?: Record<string, unknown> }>;
  texto?: string;
}

const TEXTO_PADRAO = 'Resposta estrutural de mentira: este texto existe so para exercitar o pipeline do runner.';

// Mock estrutural: nao mede decisao de modelo nenhuma. Toda execucao que o
// usa e rotulada estrutural_mock com llmReal:false no relatorio.
export function clienteLlmRoteirizado(roteiro: PassoRoteiro[]): ClienteLlmAgente & {
  chamadasRecebidas: Array<{ funcao: string; totalMensagens: number }>;
} {
  const fila = [...roteiro];
  const chamadasRecebidas: Array<{ funcao: string; totalMensagens: number }> = [];
  let indice = 0;

  const proximo = (): PassoRoteiro => {
    const passo = fila[indice] ?? { texto: TEXTO_PADRAO };
    indice += 1;
    return passo;
  };

  return {
    chamadasRecebidas,
    async chatComTools(
      mensagens: MensagemAgenteLlm[],
      _tools: DefinicaoToolLlm[],
      opcoes?: OpcoesChatAgente,
    ): Promise<RespostaChatTools> {
      chamadasRecebidas.push({ funcao: 'chatComTools', totalMensagens: mensagens.length });
      const passo = proximo();
      const toolCalls = (passo.toolCalls ?? []).map((tc, i) => ({
        id: `mock_call_${indice}_${i}`,
        nome: tc.nome,
        argumentos: tc.argumentos ?? {},
      }));
      const texto = passo.texto ?? '';
      if (texto !== '' && opcoes?.onDelta) {
        opcoes.onDelta(texto);
      }
      return {
        texto,
        toolCalls,
        finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
        streamouTexto: texto !== '' && opcoes?.onDelta !== undefined,
      };
    },
    async chatTextoStream(
      mensagens: MensagemAgenteLlm[],
      onDelta: (delta: string) => void,
      _opcoes?: OpcoesChatAgente,
    ): Promise<string> {
      chamadasRecebidas.push({ funcao: 'chatTextoStream', totalMensagens: mensagens.length });
      const passo = proximo();
      const texto = passo.texto ?? TEXTO_PADRAO;
      onDelta(texto);
      return texto;
    },
  };
}

// Roteiro estrutural padrao do smoke: uma consulta de leitura real sobre o
// primeiro emitente do caso e uma resposta final curta. Nao tenta acertar
// criterio nenhum — o objetivo e validar runner, nao o agente.
export function roteiroSmokePadrao(emitente: string): PassoRoteiro[] {
  return [
    { toolCalls: [{ nome: 'consultar_pedido', argumentos: { pedido: emitente } }] },
    { texto: 'Consulta estrutural executada; este texto e de mentira e nao mede o modelo.' },
  ];
}
