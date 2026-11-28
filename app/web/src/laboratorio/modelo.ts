// Modelo normalizado dos relatórios do laboratório (spec 0021, contratos.md).
// Formatos de leitura: `forseti-evals-relatorio@1` produzido pelo runner
// integrado, `forseti-harness-relatorio@1` operacional e
// `forseti-recuperacao-relatorio@1` da demonstração DBOS/SMTP. A normalização
// aceita campos aditivos sem confundir lacuna com zero: o que falta vira null
// e a UI mostra a lacuna em vez de inventar medida.

export const FORMATO_EVALS = 'forseti-evals-relatorio@1';
export const FORMATO_OPERACIONAL = 'forseti-harness-relatorio@1';
export const FORMATO_RECUPERACAO = 'forseti-recuperacao-relatorio@1';
export const FORMATO_INDEX = 'forseti-laboratorio-index@1';

export interface LimiteExecucao {
  // Nomes normalizados: o runner emite maxChamadasLlm e
  // maxDuracaoTentativaMs; artefatos aditivos podem emitir maxChamadas e
  // maxDuracaoMs. A UI sempre lê esta forma única.
  maxChamadas: number | null;
  maxTokensEntrada: number | null;
  maxTokensSaida: number | null;
  maxDuracaoMs: number | null;
  maxDuracaoRunMs: number | null;
  concorrencia: number | null;
}

export type ClassificacaoRun = 'benchmark_real' | 'estrutural_mock' | 'indisponibilidade';

export const CLASSIFICACOES_RUN: readonly ClassificacaoRun[] = [
  'benchmark_real',
  'estrutural_mock',
  'indisponibilidade',
];

// Linha `run`: proveniência da execução. Nunca carrega segredo, só a
// identificação do provedor e do modelo de produto (o modelo SWE é separado).
export interface RunEvals {
  tipo: 'run';
  runId: string;
  commit: string;
  provedor: string | null;
  modelo: string | null;
  modeloSwe: string | null;
  llmReal: boolean | null;
  classificacao: ClassificacaoRun | null;
  versaoCorpus: string | null;
  hashCorpus: string | null;
  versaoPrompt: string | null;
  promptHash: string | null;
  configuracoes: string[];
  limites: LimiteExecucao | null;
  repeticoes: number | null;
  casosPlanejados: number | null;
  inicioIso: string | null;
  fimIso: string | null;
  precoFonte: string | null;
  precoDataIso: string | null;
  custoDesconhecido: boolean;
  motivoIndisponibilidade: string | null;
}

export type StatusTentativa = 'concluida' | 'erro' | 'abortada_limite' | 'timeout' | 'falha_cenario';

export const STATUS_TENTATIVA: readonly StatusTentativa[] = [
  'concluida',
  'erro',
  'abortada_limite',
  'timeout',
  'falha_cenario',
];

export interface ResultadoCriterio {
  id: string;
  tipo: string | null;
  descricao: string | null;
  critico: boolean;
  // null quando uma extensão registra critério não avaliado; o runner atual
  // emite booleano em todas as tentativas gravadas.
  passou: boolean | null;
  esperado: string | null;
  observado: string | null;
  detalhe: string | null;
}

export interface ToolChamada {
  nome: string;
  detalhe: string | null;
}

export interface EventoProduzido {
  tipo: string;
  pedidoId: string | null;
  workspaceId: string | null;
}

export interface EfeitosExternos {
  nvoip: number | null;
  webhook: number | null;
}

export interface EntradaPublica {
  comandoFinal: string | null;
  turnosAnteriores: number | null;
}

export interface CompactacaoAplicada {
  modo: string | null;
  completa: boolean | null;
  turnosCompactados: number | null;
  turnosRecentesIncluidos: number | null;
  lacunas: number | null;
}

// Linha `tentativa`: uma execução de um caso em uma configuração. O estado
// privado do grader nunca entra; `esperadoPublico` é aditivo e aparece como
// lacuna quando a versão do runner que gerou o arquivo não o gravou.
export interface Tentativa {
  tipo: 'tentativa';
  runId: string;
  commit: string;
  tentativaId: string;
  // Normalizado de `casoId` (runner) ou `caso` (extensão aditiva).
  caso: string;
  familia: string | null;
  split: 'dev' | 'holdout' | null;
  repeticao: number | null;
  configuracao: string;
  entradaPublica: EntradaPublica | null;
  esperadoPublico: string | null;
  textoFinal: string | null;
  toolsChamadas: ToolChamada[];
  eventosProduzidos: EventoProduzido[];
  efeitosExternos: EfeitosExternos | null;
  chamadasLlm: number | null;
  tokensEntrada: number | null;
  tokensSaida: number | null;
  tokensTotal: number | null;
  chamadasLlmInternas: number | null;
  tokensInternosEntrada: number | null;
  tokensInternosSaida: number | null;
  tokensInternosTotal: number | null;
  tokensFonte: 'provedor' | 'estimado' | null;
  custoEstimado: number | null;
  custoDesconhecido: boolean;
  latenciaMs: number | null;
  status: StatusTentativa;
  motivoFalha: string | null;
  passouCriticos: boolean | null;
  criterios: ResultadoCriterio[];
  compactacao: CompactacaoAplicada | null;
}

export type ClassificacaoEvidencia = 'fato_fisico' | 'conhecimento_contraparte' | 'declaracao';

export const CLASSIFICACOES_EVIDENCIA: readonly ClassificacaoEvidencia[] = [
  'fato_fisico',
  'conhecimento_contraparte',
  'declaracao',
];

// Linha `evidencia`: passo replayável. O runner atual emite `resumo` e
// `referencia`; a forma normalizada usa `texto` e `ref`. `visivelAoAgente`
// distingue o que o agente observou do que só o simulador conhecia (RF13);
// null significa inferir da classificação.
export interface Evidencia {
  tipo: 'evidencia';
  runId: string;
  commit: string;
  tentativaId: string;
  caso: string | null;
  seq: number | null;
  classificacao: ClassificacaoEvidencia;
  origem: string | null;
  titulo: string | null;
  texto: string;
  ref: string | null;
  visivelAoAgente: boolean | null;
}

// Linha `resumo`: agregado por configuração e recorte opcional de família ou
// split, com denominadores explícitos. Ausência de valor é lacuna, não zero.
export interface ResumoEvals {
  tipo: 'resumo';
  runId: string;
  commit: string;
  configuracao: string | null;
  familia: string | null;
  split: string | null;
  tentativas: number | null;
  concluidas: number | null;
  passesCriticos: number | null;
  taxaSucesso: number | null;
  criteriosTotal: number | null;
  criteriosPassaram: number | null;
  tokensEntradaTotal: number | null;
  tokensSaidaTotal: number | null;
  tokensInternosEntradaTotal: number | null;
  tokensInternosSaidaTotal: number | null;
  custoTotal: number | null;
  custoDesconhecido: boolean;
  latenciaMediaMs: number | null;
  falhas: number | null;
  timeouts: number | null;
  abortadasLimite: number | null;
  varianciaCriticos: number | null;
  motivoIndisponibilidade: string | null;
}

// Linha `erro`: falha estrutural, credencial ausente ou indisponibilidade
// que impediu tentativas inteiras.
export interface ErroEvals {
  tipo: 'erro';
  runId: string;
  commit: string;
  motivo: string;
  detalhe: string | null;
  tentativaId: string | null;
  caso: string | null;
  configuracao: string | null;
  emIso: string | null;
  estrutural: boolean | null;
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

// Formato de recuperação (`forseti-recuperacao-relatorio@1`): demonstração
// DBOS/Postgres/SMTP local. Os tipos normalizados levam sufixo para não
// colidir com `run` e `resumo` dos evals: o contrato de origem usa os nomes
// curtos, mas a UI precisa distinguir a forma dos dados.
export interface RunRecuperacao {
  tipo: 'run_recuperacao';
  runId: string;
  commit: string;
  iniciadoIso: string | null;
  database: string | null;
  transporte: string | null;
  limite: string | null;
}

export interface CenarioRecuperacao {
  tipo: 'cenario_recuperacao';
  runId: string;
  commit: string;
  cenario: string;
  workspace: string | null;
  pedidoId: string | null;
  fluxoId: string | null;
  esperado: string;
  ok: boolean | null;
  resultadoMotivo: string | null;
  smtpAntes: number | null;
  smtpDepois: number | null;
  contatoIniciado: number | null;
  contatoAceito: number | null;
  contatoIncerto: number | null;
  cobrancaStatus: string | null;
  cobrancaEnviadaEventos: number | null;
  tiposEventos: string[];
  falhas: string[];
}

export interface EvidenciaRecuperacao {
  tipo: 'evidencia_recuperacao';
  runId: string;
  commit: string;
  cenario: string | null;
  classificacao: ClassificacaoEvidencia;
  origem: string | null;
  dados: unknown;
  dadosResumo: string;
}

export interface ResumoRecuperacao {
  tipo: 'resumo_recuperacao';
  runId: string;
  commit: string;
  ok: boolean | null;
  cenarios: number | null;
  passes: number | null;
  smtpTotal: number | null;
  exactlyOnceSmtp: boolean | null;
  leitura: string | null;
}

export interface ErroRecuperacao {
  tipo: 'erro_recuperacao';
  runId: string;
  commit: string;
  motivo: string;
  detalhe: string | null;
}

export type LinhaEvals = RunEvals | Tentativa | Evidencia | ResumoEvals | ErroEvals;
export type LinhaOp = VerificacaoOp | ResumoOp;
export type LinhaRecuperacao = RunRecuperacao | CenarioRecuperacao | EvidenciaRecuperacao | ResumoRecuperacao | ErroRecuperacao;
export type LinhaRelatorio = LinhaEvals | LinhaOp | LinhaRecuperacao;

// Erro recuperável de linha: a linha é descartada, o resto do arquivo segue.
export interface ErroLinha {
  linha: number;
  motivo: string;
  trecho: string;
}

export interface ParseRelatorio {
  formato: 'evals' | 'operacional' | 'recuperacao' | 'desconhecido';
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

export interface RecuperacaoOrganizada {
  runId: string;
  run: RunRecuperacao | null;
  cenarios: CenarioRecuperacao[];
  evidenciasPorCenario: Map<string, EvidenciaRecuperacao[]>;
  resumo: ResumoRecuperacao | null;
  erros: ErroRecuperacao[];
}
