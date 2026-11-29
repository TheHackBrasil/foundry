// Tipos do contrato interno do agente (spec 0009): contexto compartilhado
// das tools, resultado padrao que nunca lanca e a superficie minima do
// cliente LLM que o motor consome (DIP: a implementacao concreta fica em
// llm.ts; em teste entra um cliente de mentira, sem stub global de fetch).

import type { Evento, Parte, ProjecaoPedido, TipoBlocoGenUI } from '../../shared/model.js';
import type { ResultadoEfeito, SnapshotPolitica } from '../../operador/fluxo/caso.js';
import type {
  DefinicaoToolLlm,
  MensagemAgenteLlm,
  OpcoesChatAgente,
  RespostaChatTools,
} from '../llm.js';
import type { LedgerStore } from '../store.js';
import type { LeituraReferenciaConversa } from './contextoTipos.js';

// Canais que o acionamento do operador aceita pedir pelo Assistente (spec
// 0021, RF8): os tres do operador hoje mais o portal da spec em implantação.
export type CanalAcionamento = 'email' | 'ligacao' | 'whatsapp' | 'portal';

// Preferência do analista no acionamento: o canal que ele pediu e a
// orientação em texto ("liga agora para a JSL"). O fluxo decide se honra;
// a tool só valida e repassa.
export interface PedidoAcionamento {
  canal?: CanalAcionamento;
  mensagem?: string;
}

// Pedido de efeito imediato montado pela tool a partir do ledger: o fluxo
// que assumiu o caso (fluxoId, parte, politica do operador_assumiu) e a
// tentativa livre para a chave do contato_iniciado.
export interface PedidoEfeitoImediato {
  workspace: string;
  pedidoId: string;
  casoId: string;
  parte: Parte;
  fluxoId: string;
  tentativa: number;
  politica: SnapshotPolitica;
}

// Retorno agendado: acordar os fluxos do pedido num instante futuro (ms de
// epoch). O casoId é contexto; o acordar vale para o pedido inteiro.
export interface PedidoRetorno {
  workspace: string;
  pedidoId: string;
  casoId?: string;
  emMs: number;
}

export type ResultadoAgendado = { ok: true } | { ok: false; erro: string };

export interface ContextoTools {
  sessao: LedgerStore;
  store: LedgerStore;
  seedWs: string;
  pedidoIdPadrao?: string;
  // Pergunta original do usuario: alimenta o evento 'mandato' das escritas,
  // a mesma intencao que o fluxo classico registra (A10).
  texto?: string;
  // Abort do cliente na rota SSE: tools que ainda nao iniciaram recusam
  // com 'abortado'; uma escrita ja em voo conclui (nao ha como desfazer
  // um envio real), mas nenhuma chamada nova sai depois do ponto de
  // nao-retorno.
  signal?: AbortSignal;
  // pedidoId -> workspaceId de cada resolucao bem sucedida: evita o
  // roundtrip wsDoPedido no compositor GenUI do fim do turno.
  wsDePedidos?: Map<string, string>;
  // Modo estruturado (spec 0021): leitura de turno original limitada ao
  // workspace/caso/conversa ja autorizados. Sem este callback, a tool de
  // referencia recusa declaradamente em vez de improvisar acesso.
  lerReferenciaConversa?: (referencia: string) => LeituraReferenciaConversa;
  // Ferramentas habilitadas so nesta execucao. O registro estatico continua
  // sendo o baseline; o modo truncamento nao recebe extras nem muda schemas.
  toolsExtras?: ToolAgente[];
  // Spec 0020 (RF6): aciona o operador num caso pela mesma regra e politica
  // da rota /api/casos/:id/acionar. Spec 0021 (RF8): recebe o canal e a
  // mensagem pedidos pelo analista. Ausente, a ferramenta responde que o
  // operador nao esta disponivel.
  acionarOperador?: (casoId: string, pedido?: PedidoAcionamento) => Promise<ResultadoAcionarOperador>;
  // Spec 0021 (RF8): e-mail imediato do operador no caso, pelo mesmo
  // caminho de efeito do fluxo (kill switch, politica, limites e a marca
  // de intencao), nunca direto no adaptador do canal.
  enviarEmailOperador?: (pedido: PedidoEfeitoImediato) => Promise<ResultadoEfeito>;
  // Spec 0021 (RF8): agenda a hora em que o operador volta a olhar o caso.
  agendarRetornoOperador?: (pedido: PedidoRetorno) => Promise<ResultadoAgendado>;
}

export type ResultadoAcionarOperador =
  | { ok: true; fluxoId: string; parte: string }
  | { ok: false; status: number; erro: string; motivo?: string };

export interface ResultadoTool {
  ok: boolean;
  dados: Record<string, unknown>; // serializado como content da role tool
  resumo: string; // uma linha legivel para a trilha de execucao do SSE
  pedidoIdResolvido?: string;
  blocosSugeridos?: TipoBlocoGenUI[];
  // Eventos gravados pelas tools de escrita: a rota republica no canal SSE.
  eventos?: Evento[];
}

export interface ToolAgente {
  nome: string;
  descricao: string;
  schema: Record<string, unknown>; // JSON Schema dos parametros
  validar: (args: unknown) => unknown;
  executar: (ctx: ContextoTools, args: unknown) => Promise<ResultadoTool>;
}

export interface PedidoResolvido {
  pedidoId: string;
  workspaceId: string;
  projecao: ProjecaoPedido;
}

// Superficie minima que o motor precisa da camada LLM: chat com tools e
// sintese final streamada. Qualquer implementacao com essa forma serve;
// OpcoesAgente.llm injeta a dependencia sem acoplar a fetch.
export interface ClienteLlmAgente {
  chatComTools: (
    mensagens: MensagemAgenteLlm[],
    tools: DefinicaoToolLlm[],
    opcoes?: OpcoesChatAgente,
  ) => Promise<RespostaChatTools>;
  chatTextoStream: (
    mensagens: MensagemAgenteLlm[],
    onDelta: (delta: string) => void,
    opcoes?: OpcoesChatAgente,
  ) => Promise<string>;
}
