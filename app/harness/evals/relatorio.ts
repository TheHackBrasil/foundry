// Relatorio forseti-evals-relatorio@1 (spec 0021, contratos.md secao 2):
// JSONL UTF-8, uma linha por fato, aditivo e separado do relatorio
// operacional v1. Toda linha traz formato, sintetico, runId, commit e tipo.
// O escritor faz append linha a linha para execucao interrompida ainda
// deixar evidencia; o leitor aceita apenas o formato versionado conhecido.
//
// Fronteira de oracle: o estadoPrivado do caso NUNCA entra em nenhuma
// linha. Texto final, trechos de conversa e eventos sao sinteticos por
// construcao do corpus; evidencias resumem/classificam em vez de despejar
// payload bruto quando o conteudo e grande.

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

export const FORMATO_RELATORIO = 'forseti-evals-relatorio@1' as const;

interface LinhaBase {
  formato: typeof FORMATO_RELATORIO;
  sintetico: true;
  runId: string;
  commit: string;
}

// Classificacao de evidencia do contrato: fato fisico simulado e
// conhecimento da contraparte vivem no estadoPrivado e nunca viram linha;
// o que entra no relatorio e, por construcao, declaracao observavel pelo
// agente (documentos, respostas, efeitos) — a dimensao existe para a
// superficie de replay distinguir origem quando houver contraparte viva.
export type ClassificacaoEvidencia = 'fato_fisico' | 'conhecimento_contraparte' | 'declaracao';

export interface LinhaRun extends LinhaBase {
  tipo: 'run';
  inicio: string;
  fim?: string;
  // Provedor sem segredo: modelo e host do endpoint, nunca chave nem path
  // com credencial embutida.
  provedor: { modeloProduto: string; host?: string; modeloSwe: string };
  llmReal: boolean;
  classificacao: 'benchmark_real' | 'estrutural_mock' | 'indisponibilidade';
  versaoCorpus: string;
  hashCorpus: string;
  promptHash: string;
  configuracoes: string[];
  limites: {
    maxChamadasLlm: number;
    maxTokensEntrada?: number;
    maxTokensSaida?: number;
    maxDuracaoTentativaMs: number;
    maxDuracaoRunMs: number;
    concorrencia: number;
  };
  repeticoes: number;
  casosPlanejados: number;
  precoFonte?: { descricao: string; data: string };
  motivoIndisponibilidade?: string;
}

export interface ResultadoCriterioRelatorio {
  id: string;
  tipo: string;
  critico: boolean;
  passou: boolean;
  esperado: string;
  observado: string;
}

export interface LinhaTentativa extends LinhaBase {
  tipo: 'tentativa';
  tentativaId: string;
  casoId: string;
  familia: string;
  split: 'dev' | 'holdout';
  repeticao: number;
  configuracao: 'truncamento' | 'estruturado';
  entradaPublica: { comandoFinal: string; turnosAnteriores: number };
  // Esperado justificavel pelo estado observavel do caso. Nunca e o oracle
  // bruto; o contrato exige o campo para a leitura esperado x observado.
  esperadoPublico: string;
  textoFinal: string;
  toolsChamadas: Array<{ nome: string }>;
  eventosProduzidos: Array<{ tipo: string; pedidoId: string; workspaceId: string }>;
  efeitosExternos: { nvoip: number; webhook: number };
  chamadasLlm: number;
  tokensEntrada: number | null;
  tokensSaida: number | null;
  tokensTotal: number | null;
  // Chamadas de LLM disparadas por caminhos internos do produto (ex.: a
  // redacao de mensagem de notificacao em nvoip.ts) fora do loop do agente:
  // nao passam pelo cliente injetado, entao chamadasLlm e os campos de
  // tokens acima medem so o loop. Estes campos medem o restante pelo
  // ouvinte de modulo da telemetria — o custo da tentativa soma os dois.
  // Ausentes quando nenhuma chamada interna aconteceu; nulos quando a
  // chamada aconteceu mas o provedor nao reportou usage.
  chamadasLlmInternas?: number;
  tokensInternosEntrada?: number | null;
  tokensInternosSaida?: number | null;
  tokensInternosTotal?: number | null;
  custoEstimado?: number;
  custoDesconhecido?: boolean;
  latenciaMs: number;
  status: 'concluida' | 'erro' | 'abortada_limite' | 'timeout' | 'falha_cenario';
  motivoFalha?: string;
  passouCriticos: boolean;
  criterios: ResultadoCriterioRelatorio[];
  compactacao?: {
    modo: string;
    completa: boolean;
    turnosCompactados: number;
    turnosRecentesIncluidos: number;
    lacunas: number;
  };
}

export interface LinhaEvidencia extends LinhaBase {
  tipo: 'evidencia';
  tentativaId: string;
  casoId: string;
  classificacao: ClassificacaoEvidencia;
  origem: 'conversa' | 'ledger' | 'canal_sintetico';
  // Conteudo replayavel resumido: trechos e identificadores, nunca oracle
  // nem payload bruto de documento inteiro.
  resumo: string;
  referencia?: string;
}

export interface LinhaResumo extends LinhaBase {
  tipo: 'resumo';
  escopo: { configuracao: string; familia?: string; split?: string };
  tentativasTotal: number;
  tentativasConcluidas: number;
  passesCriticos: number;
  taxaSucessoCritico: number | null;
  criteriosTotal: number;
  criteriosPassaram: number;
  tokensEntradaTotal: number | null;
  tokensSaidaTotal: number | null;
  // Tokens das chamadas internas do produto fora do loop do agente; nulos
  // quando nenhuma tentativa do recorte teve uso interno reportado.
  tokensInternosEntradaTotal?: number | null;
  tokensInternosSaidaTotal?: number | null;
  // Soma de custo so existe quando TODA tentativa do recorte tem custo
  // estimado — somar as conhecidas tratando desconhecido como zero seria
  // exatamente a conversao que o contrato proibe.
  custoTotal?: number;
  custoDesconhecido?: boolean;
  latenciaMediaMs: number | null;
  falhas: number;
  timeouts: number;
  abortadasLimite: number;
  // Variabilidade entre repeticoes sem alegacao estatistica: quantas
  // tentativas divergiram do resultado critico predominante (RF5).
  varianciaCriticos: number;
}

export interface LinhaErro extends LinhaBase {
  tipo: 'erro';
  tentativaId?: string;
  casoId?: string;
  estrutural: true;
  motivo: string;
  detalhe?: string;
}

export type LinhaRelatorio = LinhaRun | LinhaTentativa | LinhaEvidencia | LinhaResumo | LinhaErro;

function linhaValida(obj: Record<string, unknown>): boolean {
  return (
    obj['formato'] === FORMATO_RELATORIO &&
    obj['sintetico'] === true &&
    typeof obj['runId'] === 'string' &&
    typeof obj['commit'] === 'string' &&
    typeof obj['tipo'] === 'string' &&
    ['run', 'tentativa', 'evidencia', 'resumo', 'erro'].includes(obj['tipo'])
  );
}

// Escritor append-only do JSONL: cada linha vai a disco no momento em que
// acontece, entao interrupcao (timeout de run, ctrl-c, estouro de limite)
// preserva tudo que ja foi medido — execucao parcial e dado (US1).
export class EscritorRelatorio {
  constructor(readonly caminho: string) {
    writeFileSync(caminho, '', 'utf8');
  }

  escrever(linha: LinhaRelatorio): void {
    appendFileSync(this.caminho, `${JSON.stringify(linha)}\n`, 'utf8');
  }
}

export function lerRelatorio(caminho: string): LinhaRelatorio[] {
  const texto = readFileSync(caminho, 'utf8');
  const linhas: LinhaRelatorio[] = [];
  const problemas: string[] = [];
  for (const [i, bruta] of texto.split('\n').entries()) {
    if (bruta.trim() === '') continue;
    try {
      const obj = JSON.parse(bruta) as Record<string, unknown>;
      if (!linhaValida(obj)) {
        problemas.push(`linha ${i + 1}: envelope fora do formato ${FORMATO_RELATORIO}`);
        continue;
      }
      linhas.push(obj as unknown as LinhaRelatorio);
    } catch {
      problemas.push(`linha ${i + 1}: JSON invalido`);
    }
  }
  if (problemas.length > 0) {
    throw new Error(`relatorio invalido:\n${problemas.join('\n')}`);
  }
  return linhas;
}
