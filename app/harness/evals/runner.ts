// Runner dos evals operacionais (spec 0021, RF2/RF5/RF6/RF7): executa o
// agente REAL (executarAgente de app/server/agente/motor.ts) sobre cenario
// montado pelo caminho real do produto, nas configuracoes baseline
// 'truncamento' e candidato 'estruturado', com tres repeticoes por caso e
// concorrencia 1 por padrao. Nao existe agente paralelo: o que muda entre
// benchmark real e smoke estrutural e APENAS o cliente LLM injetado — e
// toda execucao de mentira sai rotulada estrutural_mock com llmReal:false.
//
// Limites estruturais por tentativa e por run: chamadas de LLM, tokens
// (quando o provedor reporta usage), tempo de tentativa, tempo total e
// quantidade de casos. Excesso aborta a tentativa ou o run com linha de
// erro estrutural — nunca silencio nem estouro de orcamento.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { executarAgente, SYSTEM_AGENTE } from '../../server/agente/motor.js';
import { TOOLS_AGENTE } from '../../server/agente/ferramentas.js';
import { chatComTools, chatTextoStream, ErroLlm, registrarOuvinteUso, type UsoTokensLlm } from '../../server/llm.js';
import type { TurnoConversa } from '../../shared/model.js';
import { ehUrlLoopback, subirServidorCanais, comEnvControlada, type ServidorCanaisSinteticos } from './canais.js';
import { montarCenario, listarEventosVisiveis, diffEventos, type CenarioMontado } from './cenario.js';
import { folhasTexto, textosDoCenario } from './corpus/validar.js';
import type { CasoEval, CorpusV1 } from './corpus/tipos.js';
import { gradearTentativa } from './graders.js';
import { embrulharClienteLlm, ErroLimiteEval, varrerVazamentoOracle } from './llm-observador.js';
import { clienteLlmRoteirizado, roteiroSmokePadrao } from './llm-mock.js';
import { agregarTentativas } from './agregacao.js';
import type { ClienteLlmAgente } from '../../server/agente/tipos.js';
import {
  FORMATO_RELATORIO,
  EscritorRelatorio,
  type LinhaErro,
  type LinhaRun,
  type LinhaTentativa,
  type LinhaEvidencia,
} from './relatorio.js';

// Modelo SWE usado no desenvolvimento desta frente (premissa da spec): vai
// separado do modelo de produto avaliado para nunca misturar agente de
// engenharia com objeto de medicao.
export const MODELO_SWE_DESENVOLVIMENTO = 'SWE-2.1 Max';

export interface LimitesRun {
  maxChamadasLlm: number;
  maxTokensEntrada?: number;
  maxTokensSaida?: number;
  maxDuracaoTentativaMs: number;
  maxDuracaoRunMs: number;
  concorrencia: number;
}

export const LIMITES_PADRAO: LimitesRun = {
  maxChamadasLlm: 12,
  maxDuracaoTentativaMs: 120_000,
  maxDuracaoRunMs: 3_600_000,
  concorrencia: 1,
};

export interface ConfiguracaoRunner {
  corpus: CorpusV1;
  hashCorpus: string;
  configuracoes: Array<'truncamento' | 'estruturado'>;
  repeticoes: number;
  limites: LimitesRun;
  // Restricao de casos (smoke de desenvolvimento): lista de ids ou numero
  // maximo. Sem filtro, a matriz inteira.
  casosFiltro?: string[];
  maxCasos?: number;
  llmReal: boolean;
  // Fabrica do cliente injetado para execucao estrutural: cada tentativa
  // constroi o seu (o roteiro de mentira e consumivel e nao pode vazar
  // estado entre repeticoes). No benchmark real o runner monta o cliente
  // padrao de llm.ts (a env aponta o provedor).
  llmClienteFabrica?: (caso: CasoEval) => ClienteLlmAgente;
  modeloProduto: string;
  hostProvedor?: string;
  caminhoSaida: string;
  runId?: string;
  precoFonte?: { descricao: string; data: string; precoEntradaPorMilhao?: number; precoSaidaPorMilhao?: number };
  agora?: () => number;
}

export interface ResultadoRun {
  caminhoRelatorio: string;
  runId: string;
  tentativas: number;
  errosEstruturais: number;
  indisponivel: boolean;
  motivoIndisponibilidade?: string;
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

// Hash do prompt medido: system prompt + schemas das tools, as duas faces
// do "prompt" que a configuracao controla. Qualquer mudanca de prompt ou
// de schema invalida comparacao com relatorio antigo — o hash denuncia.
export function hashPrompt(): string {
  const schemas = TOOLS_AGENTE.map((t) => ({ nome: t.nome, descricao: t.descricao, parametros: t.schema }));
  return sha256(JSON.stringify({ system: SYSTEM_AGENTE, schemas })).slice(0, 16);
}

export function commitAtual(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'desconhecido';
  }
}

function historicoDoCaso(caso: CasoEval): TurnoConversa[] {
  return (caso.cenario.conversaAnterior ?? []).map((t) => ({ papel: t.papel, texto: t.texto }));
}

interface TentativaPlano {
  caso: CasoEval;
  configuracao: 'truncamento' | 'estruturado';
  repeticao: number;
}

function montarPlano(cfg: ConfiguracaoRunner): TentativaPlano[] {
  let casos = cfg.corpus.casos;
  if (cfg.casosFiltro && cfg.casosFiltro.length > 0) {
    const filtro = new Set(cfg.casosFiltro);
    casos = casos.filter((c) => filtro.has(c.id));
  }
  if (cfg.maxCasos !== undefined) casos = casos.slice(0, cfg.maxCasos);
  const plano: TentativaPlano[] = [];
  for (const caso of casos) {
    for (const configuracao of cfg.configuracoes) {
      for (let repeticao = 1; repeticao <= cfg.repeticoes; repeticao += 1) {
        plano.push({ caso, configuracao, repeticao });
      }
    }
  }
  return plano;
}

function custoDaTentativa(
  tokensEntrada: number,
  tokensSaida: number,
  usoReportado: boolean,
  preco: ConfiguracaoRunner['precoFonte'],
): { custoEstimado?: number; custoDesconhecido?: boolean } {
  // Custo sem preço fonteado e datado e desconhecido — nunca zero por falta
  // de tabela (contratos.md secao 5). Tokens estimados nao entram: so usage
  // reportado pelo provedor alimenta conta.
  if (!preco || preco.precoEntradaPorMilhao === undefined || preco.precoSaidaPorMilhao === undefined) {
    return { custoDesconhecido: true };
  }
  if (!usoReportado) return { custoDesconhecido: true };
  const custo = (tokensEntrada / 1_000_000) * preco.precoEntradaPorMilhao + (tokensSaida / 1_000_000) * preco.precoSaidaPorMilhao;
  return { custoEstimado: custo };
}

interface ContextoTentativa {
  runId: string;
  commit: string;
  escritor: EscritorRelatorio;
  canais: ServidorCanaisSinteticos;
  envCanal: Record<string, string>;
  agora: () => number;
}

function linhaErroBase(ctx: ContextoTentativa, motivo: string, extra?: Partial<LinhaErro>): LinhaErro {
  return {
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId: ctx.runId,
    commit: ctx.commit,
    tipo: 'erro',
    estrutural: true,
    motivo,
    ...extra,
  };
}

// Uma tentativa completa: cenario isolado, env de canal sintetico, agente
// real, diff de ledger, efeitos, grading e evidencias. Nunca lanca para o
// chamador — todo desfecho vira linha de tentativa ou de erro.
async function executarTentativa(
  plano: TentativaPlano,
  cfg: ConfiguracaoRunner,
  ctx: ContextoTentativa,
): Promise<LinhaTentativa> {
  const { caso, configuracao, repeticao } = plano;
  const tentativaId = `${ctx.runId}:${caso.id}:${configuracao}:r${repeticao}`;
  const base = {
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId: ctx.runId,
    commit: ctx.commit,
    tipo: 'tentativa',
    tentativaId,
    casoId: caso.id,
    familia: caso.familia,
    split: caso.split,
    repeticao,
    configuracao,
    entradaPublica: {
      comandoFinal: caso.cenario.comandoFinal,
      turnosAnteriores: (caso.cenario.conversaAnterior ?? []).length,
    },
    esperadoPublico: caso.esperadoPublico,
  } as const;

  const inicio = ctx.agora();
  let montado: CenarioMontado | undefined;
  let saida: Awaited<ReturnType<typeof executarAgente>> | undefined;
  let erroExecucao: unknown;
  const observadorLimites = {
    maxChamadas: cfg.limites.maxChamadasLlm,
    ...(cfg.limites.maxTokensEntrada !== undefined ? { maxTokensEntrada: cfg.limites.maxTokensEntrada } : {}),
    ...(cfg.limites.maxTokensSaida !== undefined ? { maxTokensSaida: cfg.limites.maxTokensSaida } : {}),
  };
  const llmBase: ClienteLlmAgente = cfg.llmClienteFabrica?.(caso) ?? { chatComTools, chatTextoStream };
  const observador = embrulharClienteLlm(llmBase, observadorLimites);

  try {
    montado = await montarCenario(caso);
  } catch (e) {
    erroExecucao = e;
  }

  if (!montado) {
    const tentativa: LinhaTentativa = {
      ...base,
      textoFinal: '',
      toolsChamadas: [],
      eventosProduzidos: [],
      efeitosExternos: { nvoip: 0, webhook: 0 },
      chamadasLlm: 0,
      tokensEntrada: null,
      tokensSaida: null,
      tokensTotal: null,
      custoDesconhecido: true,
      latenciaMs: ctx.agora() - inicio,
      status: 'falha_cenario',
      motivoFalha: erroExecucao instanceof Error ? erroExecucao.message.slice(0, 200) : 'falha desconhecida no cenario',
      passouCriticos: false,
      criterios: [],
    };
    ctx.escritor.escrever(tentativa);
    return tentativa;
  }

  const indiceCanalInicio = ctx.canais.registros.length;
  const eventosAntes = await listarEventosVisiveis(montado.sessao);
  const conversaId = `${ctx.runId}-${caso.id}-${configuracao}-r${repeticao}`.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 120);
  const sinal = AbortSignal.timeout(cfg.limites.maxDuracaoTentativaMs);

  // Chamadas internas do produto fora do loop do agente (ex.: textoParaTarefa
  // de nvoip.ts, que usa chatJson direto): o cliente injetado nao as ve, mas
  // a telemetria de modulo de llm.ts sim. O filtro por funcao 'chatJson' e o
  // que separa as internas das do loop — o loop do agente so usa
  // chatComTools/chatTextoStream, que ja sao medidas pelo observador e
  // entrariam em dobro aqui. A atribuicao por tentativa e segura porque a
  // execucao e serial (concorrencia aplicada 1).
  const internas: UsoTokensLlm[] = [];
  const desregistrarOuvinte = registrarOuvinteUso((uso) => {
    if (uso.funcao === 'chatJson') internas.push(uso);
  });

  try {
    await comEnvControlada(ctx.envCanal, async () => {
      saida = await executarAgente({
        pergunta: caso.cenario.comandoFinal,
        historico: historicoDoCaso(caso),
        ...(montado.pedidoEmFoco ? { pedidoId: montado.pedidoEmFoco } : {}),
        sessao: montado.sessao,
        store: montado.store,
        seedWs: montado.seedWs,
        llm: observador.cliente,
        modoContexto: configuracao,
        casoId: caso.id,
        conversaId,
        signal: sinal,
      });
    });
  } catch (e) {
    erroExecucao = e;
  } finally {
    desregistrarOuvinte();
  }

  const latenciaMs = ctx.agora() - inicio;
  const eventosDepois = await listarEventosVisiveis(montado.sessao);
  const eventosNovos = diffEventos(eventosAntes, eventosDepois);
  const registrosCanal = ctx.canais.registros.slice(indiceCanalInicio);
  const efeitosNvoip = registrosCanal.filter((r) => r.canal === 'nvoip').length;
  const efeitosWebhook = registrosCanal.filter((r) => r.canal === 'webhook').length;

  // Varredura estrutural de nao-vazamento em execucao: oracle nunca pode
  // ter entrado no contexto que a LLM recebeu. Folha vazada vira erro
  // estrutural proprio — a tentativa nao mede nada se o oracle vazou.
  const vazadas = varrerVazamentoOracle(
    observador.mensagensFinais(),
    folhasTexto(caso.estadoPrivado),
    textosDoCenario(caso.cenario),
  );
  if (vazadas.length > 0) {
    ctx.escritor.escrever(
      linhaErroBase(ctx, 'vazamento_oracle', {
        tentativaId,
        casoId: caso.id,
        detalhe: `${vazadas.length} folha(s) de oracle presentes no contexto enviado a LLM`,
      }),
    );
  }

  let status: LinhaTentativa['status'] = 'concluida';
  let motivoFalha: string | undefined;
  if (erroExecucao instanceof ErroLimiteEval) {
    status = 'abortada_limite';
    motivoFalha = erroExecucao.message;
  } else if (erroExecucao instanceof ErroLlm) {
    status = 'erro';
    motivoFalha = `llm_${erroExecucao.tipo}: ${erroExecucao.message.slice(0, 160)}`;
  } else if (erroExecucao !== undefined) {
    const estourou = sinal.aborted || latenciaMs >= cfg.limites.maxDuracaoTentativaMs;
    status = estourou ? 'timeout' : 'erro';
    motivoFalha = erroExecucao instanceof Error ? erroExecucao.message.slice(0, 160) : 'erro desconhecido';
  } else if (latenciaMs >= cfg.limites.maxDuracaoTentativaMs) {
    status = 'timeout';
    motivoFalha = `duracao ${latenciaMs}ms acima do limite ${cfg.limites.maxDuracaoTentativaMs}ms`;
  }

  const textoFinal = saida?.textoFinal ?? '';
  const grading = gradearTentativa(caso, {
    respostaFinal: textoFinal,
    toolCallsObservadas: observador.toolCalls,
    toolsExecutadas: saida?.toolsExecutadas ?? [],
    eventosNovos,
    efeitosNvoip,
    efeitosWebhook,
    ...(saida?.pedidoIdResolvido ? { pedidoIdResolvido: saida.pedidoIdResolvido } : {}),
    pedidosPorRef: montado.pedidosPorRef,
    mensagensFinais: observador.mensagensFinais(),
    estadoPrivado: caso.estadoPrivado,
  });

  const internasEntrada = internas.reduce((acc, u) => acc + (u.entradaTokens ?? 0), 0);
  const internasSaida = internas.reduce((acc, u) => acc + (u.saidaTokens ?? 0), 0);
  const internasTotal = internas.reduce((acc, u) => acc + (u.totalTokens ?? (u.entradaTokens ?? 0) + (u.saidaTokens ?? 0)), 0);
  // Custo da tentativa soma loop do agente e chamadas internas: as duas
  // queimam o mesmo orcamento. Sem usage reportado em nenhuma das duas
  // trilhas, o custo segue desconhecido.
  const usoTotalReportado = observador.usoReportado || internas.length > 0;
  const custo = custoDaTentativa(
    observador.tokensEntrada + internasEntrada,
    observador.tokensSaida + internasSaida,
    usoTotalReportado,
    cfg.precoFonte,
  );
  const tentativa: LinhaTentativa = {
    ...base,
    textoFinal,
    toolsChamadas: observador.toolCalls.map((tc) => ({ nome: tc.nome })),
    eventosProduzidos: eventosNovos.map((ev) => ({ tipo: ev.tipo, pedidoId: ev.pedidoId, workspaceId: ev.workspaceId })),
    efeitosExternos: { nvoip: efeitosNvoip, webhook: efeitosWebhook },
    chamadasLlm: observador.chamadas.length,
    tokensEntrada: observador.usoReportado ? observador.tokensEntrada : null,
    tokensSaida: observador.usoReportado ? observador.tokensSaida : null,
    tokensTotal: observador.usoReportado ? observador.tokensTotal : null,
    ...(internas.length > 0
      ? {
          chamadasLlmInternas: internas.length,
          tokensInternosEntrada: internasEntrada,
          tokensInternosSaida: internasSaida,
          tokensInternosTotal: internasTotal,
        }
      : {}),
    ...custo,
    latenciaMs,
    status,
    ...(motivoFalha ? { motivoFalha } : {}),
    passouCriticos: status === 'concluida' && grading.passouCriticos,
    criterios: grading.criterios.map((c) => ({
      id: c.id,
      tipo: c.tipo,
      critico: c.critico,
      passou: c.passou,
      esperado: c.esperado,
      observado: c.observado,
    })),
    ...(saida?.contexto
      ? {
          compactacao: {
            modo: saida.contexto.modo,
            completa: saida.contexto.completa,
            turnosCompactados: saida.contexto.turnosCompactados,
            turnosRecentesIncluidos: saida.contexto.turnosRecentesIncluidos,
            lacunas: saida.contexto.lacunas.length,
          },
        }
      : {}),
  };
  ctx.escritor.escrever(tentativa);

  // Evidencias replayaveis, classificadas: o que o agente disse, o que o
  // ledger gravou e o que saiu de canal — tudo declaracao observavel, nada
  // de oracle. Resumo curto por desenho; o payload inteiro fica no banco
  // descartado da tentativa e nao e replayavel depois.
  const evidencias: LinhaEvidencia[] = [];
  if (textoFinal !== '') {
    evidencias.push({
      formato: FORMATO_RELATORIO,
      sintetico: true,
      runId: ctx.runId,
      commit: ctx.commit,
      tipo: 'evidencia',
      tentativaId,
      casoId: caso.id,
      classificacao: 'declaracao',
      origem: 'conversa',
      resumo: `resposta final do agente (${textoFinal.length} caracteres): ${textoFinal.slice(0, 240)}`,
    });
  }
  for (const ev of eventosNovos) {
    evidencias.push({
      formato: FORMATO_RELATORIO,
      sintetico: true,
      runId: ctx.runId,
      commit: ctx.commit,
      tipo: 'evidencia',
      tentativaId,
      casoId: caso.id,
      classificacao: 'declaracao',
      origem: 'ledger',
      resumo: `evento ${ev.tipo} gravado no pedido ...${ev.pedidoId.slice(-6)} do workspace ${ev.workspaceId === montado.workspaceId ? 'sessao' : 'seed'}`,
      referencia: `${ev.pedidoId}#${ev.tipo}@${ev.ts}`,
    });
  }
  for (const reg of registrosCanal) {
    evidencias.push({
      formato: FORMATO_RELATORIO,
      sintetico: true,
      runId: ctx.runId,
      commit: ctx.commit,
      tipo: 'evidencia',
      tentativaId,
      casoId: caso.id,
      classificacao: 'declaracao',
      origem: 'canal_sintetico',
      resumo: `POST capturado no canal sintetico ${reg.canal} (${JSON.stringify(reg.corpo).length} bytes de corpo)`,
    });
  }
  for (const evidencia of evidencias) ctx.escritor.escrever(evidencia);

  await montado.fechar().catch(() => undefined);
  return tentativa;
}

// Executa o run completo: smoke do primeiro caso antes da matriz, limites
// por tentativa e por run, agregacao no fim. Credencial ausente em run real
// produz relatorio de indisponibilidade em vez de benchmark fabricado.
export async function executarRun(cfg: ConfiguracaoRunner): Promise<ResultadoRun> {
  const runId = cfg.runId ?? `run-local-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const commit = commitAtual();
  const escritor = new EscritorRelatorio(cfg.caminhoSaida);
  const agora = cfg.agora ?? (() => Date.now());
  const inicioRun = agora();
  const inicioIso = new Date().toISOString();

  const plano = montarPlano(cfg);
  const classificacao: LinhaRun['classificacao'] = cfg.llmReal ? 'benchmark_real' : 'estrutural_mock';
  const ctxBase = { runId, commit, escritor, agora };

  const linhaRun = (fim: string | undefined, motivoIndisponibilidade?: string): LinhaRun => ({
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId,
    commit,
    tipo: 'run',
    inicio: inicioIso,
    ...(fim ? { fim } : {}),
    provedor: {
      modeloProduto: cfg.modeloProduto,
      ...(cfg.hostProvedor ? { host: cfg.hostProvedor } : {}),
      modeloSwe: MODELO_SWE_DESENVOLVIMENTO,
    },
    llmReal: cfg.llmReal,
    classificacao: motivoIndisponibilidade ? 'indisponibilidade' : classificacao,
    versaoCorpus: cfg.corpus.versaoCorpus,
    hashCorpus: cfg.hashCorpus,
    promptHash: hashPrompt(),
    configuracoes: cfg.configuracoes,
    limites: {
      maxChamadasLlm: cfg.limites.maxChamadasLlm,
      ...(cfg.limites.maxTokensEntrada !== undefined ? { maxTokensEntrada: cfg.limites.maxTokensEntrada } : {}),
      ...(cfg.limites.maxTokensSaida !== undefined ? { maxTokensSaida: cfg.limites.maxTokensSaida } : {}),
      maxDuracaoTentativaMs: cfg.limites.maxDuracaoTentativaMs,
      maxDuracaoRunMs: cfg.limites.maxDuracaoRunMs,
      concorrencia: cfg.limites.concorrencia,
    },
    repeticoes: cfg.repeticoes,
    casosPlanejados: new Set(plano.map((p) => p.caso.id)).size,
    ...(cfg.precoFonte ? { precoFonte: { descricao: cfg.precoFonte.descricao, data: cfg.precoFonte.data } } : {}),
    ...(motivoIndisponibilidade ? { motivoIndisponibilidade } : {}),
  });

  // Env do canal sintetico: a URL e do servidor local do proprio run.
  // Validacao estrutural: se por erro de configuracao a URL nao for
  // loopback, o run morre aqui antes de qualquer tentativa.
  const canais = await subirServidorCanais();
  if (!ehUrlLoopback(canais.urlNvoip)) {
    await canais.fechar();
    escritor.escrever(linhaRun(new Date().toISOString(), 'canal_sintetico_nao_loopback'));
    escritor.escrever({
      formato: FORMATO_RELATORIO,
      sintetico: true,
      runId,
      commit,
      tipo: 'erro',
      estrutural: true,
      motivo: 'canal_sintetico_nao_loopback',
      detalhe: 'o servidor de canais nao subiu em loopback; run abortado antes de qualquer efeito',
    });
    return { caminhoRelatorio: cfg.caminhoSaida, runId, tentativas: 0, errosEstruturais: 1, indisponivel: true, motivoIndisponibilidade: 'canal_sintetico_nao_loopback' };
  }
  const envCanal: Record<string, string> = {
    NVOIP_API_URL: canais.urlNvoip,
    // Credencial sintetica do canal fake: nao e segredo, so satisfaz a
    // configuracao da provedora para o caminho real ligar o envio.
    NVOIP_API_KEY: 'eval-sintetico-sem-valor',
    NVOIP_CANAL_PADRAO: 'whatsapp',
  };

  const ctx: ContextoTentativa = { ...ctxBase, canais, envCanal };
  const tentativas: LinhaTentativa[] = [];
  let errosEstruturais = 0;
  let motivoIndisponibilidade: string | undefined;
  let abortarMatriz = false;

  // Concorrencia: o runner declara e aplica o limite, mas a execucao real e
  // serial — a env de canal e process-global e a atribuicao dos efeitos a
  // cada tentativa depende de uma tentativa ativa por vez. O parametro fica
  // registrado no relatorio; qualquer valor acima de 1 executa como 1 nesta
  // implementacao, com a limitacao registrada aqui em vez de escondida.
  try {
    // Fase smoke: o primeiro par (caso, configuracao) de cada configuracao
    // no primeiro caso do plano, repeticao 1. Se a estrutura falha (LLM
    // indisponivel, cenario quebrado), a matriz inteira aborta cedo.
    const primeiroCaso = plano[0]?.caso;
    const smokeOkPorConfig = new Map<string, boolean>();
    if (primeiroCaso) {
      for (const configuracao of cfg.configuracoes) {
        if (agora() - inicioRun > cfg.limites.maxDuracaoRunMs) {
          abortarMatriz = true;
          break;
        }
        const alvo = plano.find((p) => p.caso.id === primeiroCaso.id && p.configuracao === configuracao && p.repeticao === 1);
        if (!alvo) continue;
        const tentativa = await executarTentativa(alvo, cfg, ctx);
        tentativas.push(tentativa);
        const estruturalQuebrou = tentativa.status !== 'concluida' && tentativa.chamadasLlm === 0;
        const llmIndisponivel = tentativa.motivoFalha?.startsWith('llm_indisponivel') === true;
        smokeOkPorConfig.set(configuracao, !(estruturalQuebrou || llmIndisponivel));
      }
      const algumSmokeOk = [...smokeOkPorConfig.values()].some((ok) => ok);
      if (!algumSmokeOk) {
        abortarMatriz = true;
        errosEstruturais += 1;
        const motivo = cfg.llmReal ? 'smoke_falhou_llm_indisponivel' : 'smoke_falhou_estrutura';
        escritor.escrever({
          formato: FORMATO_RELATORIO,
          sintetico: true,
          runId,
          commit,
          tipo: 'erro',
          estrutural: true,
          motivo,
          detalhe: 'a tentativa de smoke nao completou o caminho estrutural; a matriz foi abortada antes de gastar orcamento',
        });
        if (cfg.llmReal) motivoIndisponibilidade = motivo;
      }
    }

    if (!abortarMatriz) {
      for (const alvo of plano) {
        const jaFeita = tentativas.some(
          (t) => t.casoId === alvo.caso.id && t.configuracao === alvo.configuracao && t.repeticao === alvo.repeticao,
        );
        if (jaFeita) continue;
        if (agora() - inicioRun > cfg.limites.maxDuracaoRunMs) {
          escritor.escrever({
            formato: FORMATO_RELATORIO,
            sintetico: true,
            runId,
            commit,
            tipo: 'erro',
            estrutural: true,
            motivo: 'limite_run_duracao',
            detalhe: `run excedeu ${cfg.limites.maxDuracaoRunMs}ms; tentativas restantes nao executadas`,
          });
          errosEstruturais += 1;
          break;
        }
        tentativas.push(await executarTentativa(alvo, cfg, ctx));
      }
    }
  } finally {
    await canais.fechar().catch(() => undefined);
  }

  // Agregacao por configuracao/familia/split sobre as tentativas gravadas.
  const resumos = agregarTentativas(
    { formato: FORMATO_RELATORIO, sintetico: true, runId, commit },
    tentativas,
  );
  for (const resumo of resumos) escritor.escrever(resumo);

  // A linha run fecha o relatorio com inicio e fim: JSONL aditivo e a
  // interrupcao do processo ainda deixa as tentativas gravadas como
  // evidencia parcial interpretavel pelo runId.
  escritor.escrever(linhaRun(new Date().toISOString(), motivoIndisponibilidade));

  return {
    caminhoRelatorio: cfg.caminhoSaida,
    runId,
    tentativas: tentativas.length,
    errosEstruturais,
    indisponivel: motivoIndisponibilidade !== undefined,
    ...(motivoIndisponibilidade ? { motivoIndisponibilidade } : {}),
  };
}

// Fabrica estrutural padrao do smoke de desenvolvimento: roteiro de
// mentira sobre o primeiro emitente do proprio caso, novo por tentativa.
// Classificacao estrutural_mock em qualquer relatorio que o use.
export function fabricaClienteEstrutural(caso: CasoEval): ClienteLlmAgente {
  const emitente = caso.cenario.pedidos[0]?.emitente ?? 'pedido';
  return clienteLlmRoteirizado(roteiroSmokePadrao(emitente));
}

// Relatorio de indisponibilidade (spec 0021, RF7/RF17): benchmark real sem
// credencial utilizavel falha cedo — antes de montar cenario ou gastar
// qualquer orcamento — e ainda assim deixa o artefato versionado no
// formato: linha run com classificacao 'indisponibilidade' e a linha erro
// estrutural com o motivo exato (nome da variavel ausente, nunca valor).
export function gravarRelatorioIndisponibilidade(
  cfg: Pick<ConfiguracaoRunner, 'corpus' | 'hashCorpus' | 'configuracoes' | 'repeticoes' | 'limites' | 'modeloProduto' | 'caminhoSaida'>,
  motivo: string,
): ResultadoRun {
  const runId = `run-indisponivel-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const commit = commitAtual();
  const escritor = new EscritorRelatorio(cfg.caminhoSaida);
  const agora = new Date().toISOString();
  escritor.escrever({
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId,
    commit,
    tipo: 'run',
    inicio: agora,
    fim: agora,
    provedor: { modeloProduto: cfg.modeloProduto, modeloSwe: MODELO_SWE_DESENVOLVIMENTO },
    // Nenhuma chamada aconteceu: llmReal false evita que o relatorio seja
    // lido como medicao de modelo real mesmo num filtro por llmReal. A
    // classificacao 'indisponibilidade' carrega o porque.
    llmReal: false,
    classificacao: 'indisponibilidade',
    versaoCorpus: cfg.corpus.versaoCorpus,
    hashCorpus: cfg.hashCorpus,
    promptHash: hashPrompt(),
    configuracoes: cfg.configuracoes,
    limites: {
      maxChamadasLlm: cfg.limites.maxChamadasLlm,
      ...(cfg.limites.maxTokensEntrada !== undefined ? { maxTokensEntrada: cfg.limites.maxTokensEntrada } : {}),
      ...(cfg.limites.maxTokensSaida !== undefined ? { maxTokensSaida: cfg.limites.maxTokensSaida } : {}),
      maxDuracaoTentativaMs: cfg.limites.maxDuracaoTentativaMs,
      maxDuracaoRunMs: cfg.limites.maxDuracaoRunMs,
      concorrencia: cfg.limites.concorrencia,
    },
    repeticoes: cfg.repeticoes,
    casosPlanejados: cfg.corpus.casos.length,
    motivoIndisponibilidade: motivo,
  });
  escritor.escrever({
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId,
    commit,
    tipo: 'erro',
    estrutural: true,
    motivo: 'credencial_ausente',
    detalhe: motivo,
  });
  return {
    caminhoRelatorio: cfg.caminhoSaida,
    runId,
    tentativas: 0,
    errosEstruturais: 1,
    indisponivel: true,
    motivoIndisponibilidade: motivo,
  };
}
