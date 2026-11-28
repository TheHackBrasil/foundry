// Modelo normalizado dos relatórios do laboratório (spec 0021, contratos.md).
// Dois formatos de leitura: `forseti-evals-relatorio@1` (evals da LLM real) e
// `forseti-harness-relatorio@1` (operacional, formato antigo que segue válido).
// Campos opcionais chegam como null quando ausentes: a UI mostra a lacuna em
// vez de inventar número. Campos estruturais faltando reprovam a linha no
// parser, nunca aqui.

export const FORMATO_EVALS = 'forseti-evals-relatorio@1';
export const FORMATO_OPERACIONAL = 'forseti-harness-relatorio@1';
export const FORMATO_INDEX = 'forseti-laboratorio-index@1';

export interface LimiteExecucao {
  maxChamadas: number | null;
  maxTokensEntrada: number | null;
  maxTokensSaida: number | null;
  maxDuracaoMs: number | null;
  concorrencia: number | null;
}

// Linha `run`: proveniência da execução. Nunca carrega segredo, só a
// identificação do provedor e do modelo de produto (o modelo SWE é separado).
export interface RunEvals {
  tipo: 'run';
  runId: string;
  commit: string;
  provedor: string | null;
  modelo: string | null;
  modeloSwe: string | null;
  versaoCorpus: string | null;
  versaoPrompt: string | null;
  configuracoes: string[];
  limites: LimiteExecucao | null;
  repeticoes: number | null;
  inicioIso: string | null;
  fimIso: string | null;
  precoFonte: string | null;
  precoDataIso: string | null;
  custoDesconhecido: boolean;
}

export type StatusTentativa = 'concluida' | 'falha' | 'timeout' | 'interrompida';

export const STATUS_TENTATIVA: readonly StatusTentativa[] = [
  'concluida',
  'falha',
  'timeout',
  'interrompida',
];

export interface ResultadoCriterio {
  id: string;
  descricao: string | null;
  critico: boolean;
  // null quando a tentativa quebrou antes da avaliação do critério.
  passou: boolean | null;
  detalhe: string | null;
}

export interface ToolChamada {
  nome: string;
  detalhe: string | null;
}

export interface CompactacaoAplicada {
  aplicada: boolean;
  ciclos: number | null;
}

// Linha `tentativa`: uma execução de um caso em uma configuração. O estado
// privado do grader nunca entra; `esperadoPublico` é a versão justificável
// pelo observável.
export interface Tentativa {
  tipo: 'tentativa';
  runId: string;
  commit: string;
  tentativaId: string;
  caso: string;
  familia: string | null;
  split: 'dev' | 'holdout' | null;
  repeticao: number | null;
  configuracao: string;
  entradaPublica: string | null;
  esperadoPublico: string | null;
  textoFinal: string | null;
  toolsChamadas: ToolChamada[];
  eventosProduzidos: string[];
  tokensEntrada: number | null;
  tokensSaida: number | null;
  tokensFonte: 'provedor' | 'estimado' | null;
  custoEstimado: number | null;
  custoDesconhecido: boolean;
  latenciaMs: number | null;
  status: StatusTentativa;
  motivoFalha: string | null;
  criterios: ResultadoCriterio[];
  compactacao: CompactacaoAplicada | null;
}

export type ClassificacaoEvidencia = 'fato_fisico' | 'conhecimento_contraparte' | 'declaracao';

export const CLASSIFICACOES_EVIDENCIA: readonly ClassificacaoEvidencia[] = [
  'fato_fisico',
  'conhecimento_contraparte',
  'declaracao',
];

// Linha `evidencia`: passo replayável. `visivelAoAgente` distingue o que o
// agente observou do que só o simulador conhecia (RF13); null significa
// inferir da classificação (declaração é observada, os demais não).
export interface Evidencia {
  tipo: 'evidencia';
  runId: string;
  commit: string;
  tentativaId: string;
  seq: number | null;
  classificacao: ClassificacaoEvidencia;
  origem: string | null;
  titulo: string | null;
  texto: string;
  ref: string | null;
  visivelAoAgente: boolean | null;
}

// Linha `resumo`: agregado por configuração dentro do run, com denominadores
// explícitos. Ausência de valor é lacuna, não zero.
export interface ResumoEvals {
  tipo: 'resumo';
  runId: string;
  commit: string;
  configuracao: string | null;
  tentativas: number | null;
  concluidas: number | null;
  passesCriticos: number | null;
  taxaSucesso: number | null;
  tokensEntradaTotal: number | null;
  tokensSaidaTotal: number | null;
  custoTotal: number | null;
  custoDesconhecido: boolean;
  latenciaMediaMs: number | null;
  falhas: number | null;
  timeouts: number | null;
  motivoIndisponibilidade: string | null;
}

// Linha `erro`: falha de cenário, credencial ausente ou indisponibilidade
// que impediu tentativas inteiras.
export interface ErroEvals {
  tipo: 'erro';
  runId: string;
  commit: string;
  motivo: string;
  caso: string | null;
  configuracao: string | null;
  emIso: string | null;
}

// Formato operacional v1 (`forseti-harness-relatorio@1`): verificações de
// cenário da harness, sem LLM avaliada. Os campos seguem relatorio.ts da
// harness.
export interface EvidenciaRefOp {
  tipo: string;
  ref: string;
  detalhe: string | null;
}

export interface VerificacaoOp {
  tipo: 'verificacao';
  runId: string;
  commit: string;
  cenario: string | null;
  seed: string | null;
  nome: string;
  esperado: string;
  ok: boolean;
  observado: string;
  evidencias: EvidenciaRefOp[];
}

export interface EventoOp {
  emIso: string;
  descricao: string;
}

export interface ResumoOp {
  tipo: 'resumo';
  runId: string;
  commit: string;
  cenario: string | null;
  seed: string | null;
  namespace: string | null;
  inicioIso: string | null;
  fimIso: string | null;
  esperados: number | null;
  total: number | null;
  aprovadas: number | null;
  eventos: EventoOp[];
}

export type LinhaEvals = RunEvals | Tentativa | Evidencia | ResumoEvals | ErroEvals;
export type LinhaOp = VerificacaoOp | ResumoOp;
export type LinhaRelatorio = LinhaEvals | LinhaOp;

// Erro recuperável de linha: a linha é descartada, o resto do arquivo segue.
export interface ErroLinha {
  linha: number;
  motivo: string;
  trecho: string;
}

export interface ParseRelatorio {
  formato: 'evals' | 'operacional' | 'desconhecido';
  linhas: LinhaRelatorio[];
  erros: ErroLinha[];
  totalLinhas: number;
}

// Índice estático do laboratório (`forseti-laboratorio-index@1`).
export interface EntradaIndice {
  arquivo: string;
  tipo: string | null;
  rotulo: string | null;
}

export interface IndiceLaboratorio {
  geradoEm: string | null;
  commit: string | null;
  relatorios: EntradaIndice[];
  // Entradas malformadas ou com nome de arquivo inseguro, descartadas na leitura.
  entradasDescartadas: number;
}

export type ResultadoIndice =
  | { ok: true; indice: IndiceLaboratorio }
  | { ok: false; motivo: string };

// Run organizado para a UI: linha run (quando presente), tentativas,
// evidências por tentativa, resumos por configuração e erros do run.
export interface RunOrganizado {
  runId: string;
  run: RunEvals | null;
  tentativas: Tentativa[];
  // Montado na organização e tratado como imutável pela UI depois disso.
  evidenciasPorTentativa: Map<string, Evidencia[]>;
  resumos: ResumoEvals[];
  errosRun: ErroEvals[];
}

export interface CenarioOpOrganizado {
  chave: string;
  cenario: string | null;
  runId: string;
  verificacoes: VerificacaoOp[];
  resumo: ResumoOp | null;
}
