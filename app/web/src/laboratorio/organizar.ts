// Derivações puras sobre as linhas parseadas (spec 0021, T041): agrupa em
// runs e cenários, ordena evidências para replay e agrega tentativas com
// denominadores explícitos. Nada aqui inventa número: ausência vira null e a
// comparação nunca esconde critério crítico reprovado atrás de média.

import type {
  CenarioOpOrganizado,
  CenarioRecuperacao,
  ErroEvals,
  ErroRecuperacao,
  Evidencia,
  EvidenciaRecuperacao,
  LinhaRelatorio,
  RecuperacaoOrganizada,
  ResumoEvals,
  ResumoOp,
  ResumoRecuperacao,
  RunEvals,
  RunOrganizado,
  RunRecuperacao,
  Tentativa,
  VerificacaoOp,
} from './modelo.ts';

// A declaração é o que o agente observou; fato físico e conhecimento da
// contraparte são verdade do simulador, fora da entrada do agente (RF13).
export function visivelAoAgente(ev: Evidencia): boolean {
  if (ev.visivelAoAgente !== null) return ev.visivelAoAgente;
  return ev.classificacao === 'declaracao';
}

// Replay ordenado por seq; passos sem seq ficam depois, na ordem do arquivo.
export function ordenarEvidencias(evidencias: readonly Evidencia[]): Evidencia[] {
  return evidencias
    .map((ev, ordem) => ({ ev, ordem }))
    .sort((a, b) => {
      const sa = a.ev.seq ?? Number.MAX_SAFE_INTEGER;
      const sb = b.ev.seq ?? Number.MAX_SAFE_INTEGER;
      if (sa !== sb) return sa - sb;
      return a.ordem - b.ordem;
    })
    .map(({ ev }) => ev);
}

const ehTentativa = (l: LinhaRelatorio): l is Tentativa => l.tipo === 'tentativa';
const ehEvidencia = (l: LinhaRelatorio): l is Evidencia => l.tipo === 'evidencia';
const ehRun = (l: LinhaRelatorio): l is RunEvals => l.tipo === 'run';
const ehErroEvals = (l: LinhaRelatorio): l is ErroEvals => l.tipo === 'erro';
const ehResumoEvals = (l: LinhaRelatorio): l is ResumoEvals =>
  l.tipo === 'resumo' && 'taxaSucesso' in l;
const ehVerificacaoOp = (l: LinhaRelatorio): l is VerificacaoOp => l.tipo === 'verificacao';
const ehResumoOp = (l: LinhaRelatorio): l is ResumoOp => l.tipo === 'resumo' && 'aprovadas' in l;
const ehRunRecuperacao = (l: LinhaRelatorio): l is RunRecuperacao => l.tipo === 'run_recuperacao';
const ehCenarioRecuperacao = (l: LinhaRelatorio): l is CenarioRecuperacao => l.tipo === 'cenario_recuperacao';
const ehEvidenciaRecuperacao = (l: LinhaRelatorio): l is EvidenciaRecuperacao => l.tipo === 'evidencia_recuperacao';
const ehResumoRecuperacao = (l: LinhaRelatorio): l is ResumoRecuperacao => l.tipo === 'resumo_recuperacao';
const ehErroRecuperacao = (l: LinhaRelatorio): l is ErroRecuperacao => l.tipo === 'erro_recuperacao';

// Agrupa as linhas de evals por runId, preservando a ordem de aparição.
export function organizarEvals(linhas: readonly LinhaRelatorio[]): RunOrganizado[] {
  const runs = new Map<string, RunOrganizado>();
  const garantir = (runId: string): RunOrganizado => {
    const existente = runs.get(runId);
    if (existente) return existente;
    const novo: RunOrganizado = {
      runId,
      run: null,
      tentativas: [],
      evidenciasPorTentativa: new Map<string, Evidencia[]>(),
      resumos: [],
      errosRun: [],
    };
    runs.set(runId, novo);
    return novo;
  };

  for (const linha of linhas) {
    if (ehRun(linha)) {
      const run = garantir(linha.runId);
      // Segunda linha run para o mesmo runId é aditiva: a primeira fica como
      // proveniência e a extra é ignorada (contrato é aditivo, não duplicado).
      if (!run.run) run.run = linha;
    } else if (ehTentativa(linha)) {
      garantir(linha.runId).tentativas.push(linha);
    } else if (ehEvidencia(linha)) {
      const run = garantir(linha.runId);
      const lista = run.evidenciasPorTentativa.get(linha.tentativaId) ?? [];
      lista.push(linha);
      run.evidenciasPorTentativa.set(linha.tentativaId, lista);
    } else if (ehResumoEvals(linha)) {
      garantir(linha.runId).resumos.push(linha);
    } else if (ehErroEvals(linha)) {
      garantir(linha.runId).errosRun.push(linha);
    }
  }

  for (const run of runs.values()) {
    for (const [id, evs] of run.evidenciasPorTentativa) {
      run.evidenciasPorTentativa.set(id, ordenarEvidencias(evs));
    }
  }
  return [...runs.values()];
}

// Agrupa o formato operacional por cenário + runId (um arquivo pode trazer
// mais de uma execução do mesmo cenário).
export function organizarOperacional(linhas: readonly LinhaRelatorio[]): CenarioOpOrganizado[] {
  const cenarios = new Map<string, CenarioOpOrganizado>();
  const garantir = (runId: string, cenario: string | null): CenarioOpOrganizado => {
    const chave = `${runId}::${cenario ?? ''}`;
    const existente = cenarios.get(chave);
    if (existente) return existente;
    const novo: CenarioOpOrganizado = {
      chave,
      cenario,
      runId,
      verificacoes: [],
      resumo: null,
    };
    cenarios.set(chave, novo);
    return novo;
  };

  for (const linha of linhas) {
    if (ehVerificacaoOp(linha)) {
      garantir(linha.runId, linha.cenario).verificacoes.push(linha);
    } else if (ehResumoOp(linha)) {
      const c = garantir(linha.runId, linha.cenario);
      if (!c.resumo) c.resumo = linha;
    }
  }
  return [...cenarios.values()];
}

// Agrupa a demonstração de recuperação por runId. Evidências de apoio que
// não pertencem aos dois cenários de queda ficam na chave do próprio cenário
// declarado (aprovacao_vencida_ou_revogada, recorte_viagem) e a UI as trata
// como limites adicionais, não como uma queda executada.
export function organizarRecuperacao(linhas: readonly LinhaRelatorio[]): RecuperacaoOrganizada[] {
  const runs = new Map<string, RecuperacaoOrganizada>();
  const garantir = (runId: string): RecuperacaoOrganizada => {
    const existente = runs.get(runId);
    if (existente) return existente;
    const novo: RecuperacaoOrganizada = {
      runId,
      run: null,
      cenarios: [],
      evidenciasPorCenario: new Map<string, EvidenciaRecuperacao[]>(),
      resumo: null,
      erros: [],
    };
    runs.set(runId, novo);
    return novo;
  };

  for (const linha of linhas) {
    if (ehRunRecuperacao(linha)) {
      const run = garantir(linha.runId);
      if (!run.run) run.run = linha;
    } else if (ehCenarioRecuperacao(linha)) {
      garantir(linha.runId).cenarios.push(linha);
    } else if (ehEvidenciaRecuperacao(linha)) {
      const run = garantir(linha.runId);
      const chave = linha.cenario ?? 'sem_cenario';
      const lista = run.evidenciasPorCenario.get(chave) ?? [];
      lista.push(linha);
      run.evidenciasPorCenario.set(chave, lista);
    } else if (ehResumoRecuperacao(linha)) {
      const run = garantir(linha.runId);
      if (!run.resumo) run.resumo = linha;
    } else if (ehErroRecuperacao(linha)) {
      garantir(linha.runId).erros.push(linha);
    }
  }
  return [...runs.values()];
}

// Passe crítico da tentativa: concluída, com critérios avaliados e nenhum
// crítico reprovado ou não avaliado (critico com passou null é dúvida, e a
// dúvida nunca vira aprovação). Critério não crítico alimenta qualidade, mas
// não reprova (contratos.md, seção 1).
export function tentativaPassouCriticos(t: Tentativa): boolean {
  // O resultado emitido pelo runner manda; a derivação só cobre artefatos
  // aditivos antigos que não gravaram o campo.
  if (t.passouCriticos !== null) return t.passouCriticos;
  if (t.status !== 'concluida') return false;
  if (t.criterios.length === 0) return false;
  return t.criterios.filter((c) => c.critico).every((c) => c.passou === true);
}

export interface AgregadoTentativas {
  tentativas: number;
  concluidas: number;
  falhas: number;
  timeouts: number;
  abortadasLimite: number;
  passesCriticos: number;
  tokensEntradaTotal: number | null;
  tokensSaidaTotal: number | null;
  tokensInternosEntradaTotal: number | null;
  tokensInternosSaidaTotal: number | null;
  custoTotal: number | null;
  custoDesconhecido: boolean;
  latenciaMediaMs: number | null;
}

// Agregado calculado na tela sobre um conjunto de tentativas. Usado nas
// linhas por caso da comparação e como fallback quando o relatório não traz
// linha de resumo para a configuração (a UI rotula essa procedência).
export function agregarTentativas(tentativas: readonly Tentativa[]): AgregadoTentativas {
  let tokensEntrada = 0;
  let tokensSaida = 0;
  let tokensInternosEntrada = 0;
  let tokensInternosSaida = 0;
  let algumToken = false;
  let algumTokenInterno = false;
  let custo = 0;
  let algumCusto = false;
  let custoDesconhecido = false;
  let latenciaSoma = 0;
  let latenciaN = 0;
  const agregado: AgregadoTentativas = {
    tentativas: tentativas.length,
    concluidas: 0,
    falhas: 0,
    timeouts: 0,
    abortadasLimite: 0,
    passesCriticos: 0,
    tokensEntradaTotal: null,
    tokensSaidaTotal: null,
    tokensInternosEntradaTotal: null,
    tokensInternosSaidaTotal: null,
    custoTotal: null,
    custoDesconhecido: false,
    latenciaMediaMs: null,
  };

  for (const t of tentativas) {
    if (t.status === 'concluida') agregado.concluidas += 1;
    if (t.status === 'erro' || t.status === 'falha_cenario') agregado.falhas += 1;
    if (t.status === 'timeout') agregado.timeouts += 1;
    if (t.status === 'abortada_limite') agregado.abortadasLimite += 1;
    if (tentativaPassouCriticos(t)) agregado.passesCriticos += 1;
    if (t.tokensEntrada !== null) {
      tokensEntrada += t.tokensEntrada;
      algumToken = true;
    }
    if (t.tokensSaida !== null) {
      tokensSaida += t.tokensSaida;
      algumToken = true;
    }
    if (t.tokensInternosEntrada !== null) {
      tokensInternosEntrada += t.tokensInternosEntrada;
      algumTokenInterno = true;
    }
    if (t.tokensInternosSaida !== null) {
      tokensInternosSaida += t.tokensInternosSaida;
      algumTokenInterno = true;
    }
    if (t.custoDesconhecido) {
      custoDesconhecido = true;
    } else if (t.custoEstimado !== null) {
      custo += t.custoEstimado;
      algumCusto = true;
    }
    if (t.latenciaMs !== null) {
      latenciaSoma += t.latenciaMs;
      latenciaN += 1;
    }
  }

  if (algumToken) {
    agregado.tokensEntradaTotal = tokensEntrada;
    agregado.tokensSaidaTotal = tokensSaida;
  }
  if (algumTokenInterno) {
    agregado.tokensInternosEntradaTotal = tokensInternosEntrada;
    agregado.tokensInternosSaidaTotal = tokensInternosSaida;
  }
  if (algumCusto) agregado.custoTotal = custo;
  agregado.custoDesconhecido = custoDesconhecido || !algumCusto;
  if (latenciaN > 0) agregado.latenciaMediaMs = latenciaSoma / latenciaN;
  return agregado;
}

// Valores por repetição, para mostrar variabilidade sem inventar dispersão
// estatística: a amostra pequena fica visível como ela é (RF5).
export function valoresPorRepeticao(
  tentativas: readonly Tentativa[],
  ler: (t: Tentativa) => number | null,
): number[] {
  return tentativas
    .map(ler)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
}
