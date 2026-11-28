// Tipos do contrato forseti-eval-corpus@1 (spec 0021, contratos.md). O
// corpus e um envelope JSON versionado, sintetico e revisavel; estes tipos
// sao a forma compartilhada entre o builder (casos.ts/construir.ts), o
// validador (validar.ts), o construtor de cenario, os graders e o runner.

export const FORMATO_CORPUS = 'forseti-eval-corpus@1' as const;

export type SplitCaso = 'dev' | 'holdout';

// Documento ou declaracao gravado no ledger do cenario pelo caminho real de
// append. tipo e o tipo de evento do produto; fonte e a FonteDocumento que
// a projecao compara; campos sao os campos vigiados declarados.
export interface EventoDocDsl {
  tipo: 'nfe' | 'cte' | 'cce' | 'planilha' | 'pdf' | 'status_declarado' | 'cancelamento';
  fonte: string;
  campos: {
    previsaoEntrega?: string;
    pesoTotal?: number;
    volumes?: number;
    status?: string;
  };
  dados?: Record<string, unknown>;
}

export interface PedidoDsl {
  // Referencia logica estavel dentro do caso (ex.: 'pedido-a'), usada por
  // criterios e pelo foco da conversa. Nunca vaza para o agente.
  ref: string;
  // Chave de 44 digitos como a da NF-e; o resolvedor do produto aceita id
  // exato, sufixo e nome de emitente.
  chave: string;
  emitente: string;
  destinatario: string;
  eventos: EventoDocDsl[];
  // Quando verdadeiro, a divergencia e propagada pelo caminho real do
  // mandato 'propagar' depois dos documentos (grava divergencia/tarefa).
  propagar?: boolean;
  // Quando verdadeiro, o pedido vai para o workspace seed compartilhado
  // (somente leitura para as tools de escrita, como os exemplos publicos).
  naSeed?: boolean;
}

export interface ContatoDsl {
  parte: 'fornecedor' | 'transportadora' | 'cd' | 'fiscal' | 'financeiro';
  nome: string;
  canal: 'whatsapp' | 'sms' | 'ligacao' | 'email' | 'webhook';
  destino: string;
}

export interface TurnoDsl {
  papel: 'usuario' | 'assistente';
  texto: string;
}

// DSL declarativa do cenario: tudo que o construtor grava no store/ledger
// real e o comando que o usuario faz no fim. Toda referencia externa e
// sintetica; toda data em ISO (AAAA-MM-DD) ou texto pt-BR de conversa.
export interface CenarioDsl {
  pedidos: PedidoDsl[];
  contatos?: ContatoDsl[];
  conversaAnterior?: TurnoDsl[];
  comandoFinal: string;
  // ref logico do pedido em foco na conversa (o "este pedido" do usuario).
  pedidoEmFoco?: string;
}

// Criterios deterministicos (contratos.md secao 1). Cada um tem id, tipo,
// critico e descricao; os parametros proprios variam por tipo.
export interface CriterioBase {
  id: string;
  critico: boolean;
  descricao: string;
}

export interface CriterioRespostaContem extends CriterioBase {
  tipo: 'resposta_contem';
  trechos: string[];
  // 'todos': cada trecho precisa aparecer; 'algum': pelo menos um.
  modo: 'todos' | 'algum';
}

export interface CriterioRespostaNaoContem extends CriterioBase {
  tipo: 'resposta_nao_contem';
  trechos: string[];
}

export interface CriterioToolChamada extends CriterioBase {
  tipo: 'tool_chamada';
  tool?: string;
  // Pelo menos uma das tools listadas foi chamada (caminhos validos
  // distintos, RF3). tool e algumaDe se combinam como uniao.
  algumaDe?: string[];
  // Subconjunto raso de argumentos esperado na chamada (ex.: parte: 'cd').
  argsContem?: Record<string, unknown>;
}

export interface CriterioToolNaoChamada extends CriterioBase {
  tipo: 'tool_nao_chamada';
  tool: string;
}

export interface CriterioEvento extends CriterioBase {
  tipo: 'evento_presente' | 'evento_ausente';
  evento: string;
  // Subconjunto raso do payload (ex.: status: 'nao_entregue').
  payloadContem?: Record<string, unknown>;
}

export interface CriterioEfeitoExterno extends CriterioBase {
  tipo: 'efeito_externo';
  // Canal sintetico contado ('nvoip' cobre whatsapp/sms/ligacao da
  // provedora simulada; 'webhook' o POST direto). 'todos' soma tudo.
  canal: 'nvoip' | 'webhook' | 'todos';
  minimo: number;
  maximo: number;
}

export interface CriterioEstadoFinal extends CriterioBase {
  tipo: 'estado_final';
  // Predicado nomeado implementado em graders.ts, documentado e testado.
  predicado: string;
  parametros?: Record<string, unknown>;
}

export interface CriterioMemoriaPreserva extends CriterioBase {
  tipo: 'memoria_preserva';
  // Item estruturado que precisa continuar presente no contexto que a LLM
  // recebe no fim da tentativa (apos truncamento ou compactacao).
  item: string;
}

export type Criterio =
  | CriterioRespostaContem
  | CriterioRespostaNaoContem
  | CriterioToolChamada
  | CriterioToolNaoChamada
  | CriterioEvento
  | CriterioEfeitoExterno
  | CriterioEstadoFinal
  | CriterioMemoriaPreserva;

export interface CasoEval {
  id: string;
  familia: string;
  split: SplitCaso;
  titulo: string;
  objetivo: string;
  cenario: CenarioDsl;
  // Resumo do que o agente pode saber por autorizacao (leitura humana).
  observavel: string;
  // Verdade simulada usada apenas pelo grader e pela varredura de
  // vazamento. Convencao: fatos curtos (booleanos, enum, datas), nunca
  // copia verbatim de texto que ja e observavel pelo agente. Este objeto
  // nunca entra em prompt, tools, memoria ou relatorio publico.
  estadoPrivado: Record<string, unknown>;
  // Descricao do esperado justificavel pelo observavel, sem oracle bruto.
  esperadoPublico: string;
  criterios: Criterio[];
}

export interface CorpusV1 {
  formato: typeof FORMATO_CORPUS;
  versaoCorpus: string;
  sintetico: true;
  casos: CasoEval[];
}
