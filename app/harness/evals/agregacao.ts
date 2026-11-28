// Agregacao dos evals (spec 0021, RF4/RF5/RF11): denominadores explicitos
// por configuracao, familia e split. Puro — entram linhas de tentativa,
// saem linhas de resumo prontas para o relatorio. Nenhuma media esconde
// criterio critico reprovado: a taxa reportada e a de passes criticos, e a
// variancia entre repeticoes vem sem alegacao de significancia (amostra de
// tres repeticoes por desenho).

import type { LinhaResumo, LinhaTentativa } from './relatorio.js';

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return valores.reduce((a, b) => a + b, 0) / valores.length;
}

function somarOuNulo(valores: Array<number | null>): number | null {
  // Tokens sem usage reportado nao somam como zero: se nenhuma tentativa
  // reportou, o total e desconhecido (null), nao zero (contratos.md secao 5).
  let algum = false;
  let total = 0;
  for (const v of valores) {
    if (v !== null) {
      algum = true;
      total += v;
    }
  }
  return algum ? total : null;
}

function agregarGrupo(
  base: Pick<LinhaResumo, 'formato' | 'sintetico' | 'runId' | 'commit'>,
  escopo: LinhaResumo['escopo'],
  tentativas: LinhaTentativa[],
): LinhaResumo {
  const concluidas = tentativas.filter((t) => t.status === 'concluida');
  const passes = tentativas.filter((t) => t.passouCriticos).length;
  // Variancia: repeticoes do mesmo caso que discordam do resultado critico
  // predominante daquele caso na configuracao. Medida de dispersao da
  // amostra, nao teste estatistico — com tres repeticoes nao se alega
  // significancia (RF5).
  const porCaso = new Map<string, LinhaTentativa[]>();
  for (const t of tentativas) {
    const grupo = porCaso.get(t.casoId) ?? [];
    grupo.push(t);
    porCaso.set(t.casoId, grupo);
  }
  let variancia = 0;
  for (const grupo of porCaso.values()) {
    const positivos = grupo.filter((t) => t.passouCriticos).length;
    const predominante = positivos * 2 >= grupo.length;
    variancia += grupo.filter((t) => t.passouCriticos !== predominante).length;
  }
  const tokensEntrada = somarOuNulo(tentativas.map((t) => t.tokensEntrada));
  const tokensSaida = somarOuNulo(tentativas.map((t) => t.tokensSaida));
  const tokensInternosEntrada = somarOuNulo(tentativas.map((t) => t.tokensInternosEntrada ?? null));
  const tokensInternosSaida = somarOuNulo(tentativas.map((t) => t.tokensInternosSaida ?? null));
  // custoTotal somente quando toda tentativa do recorte tem custo estimado:
  // somar parcialmente trataria custo desconhecido como zero.
  const todasComCusto = tentativas.length > 0 && tentativas.every((t) => typeof t.custoEstimado === 'number');
  const custoTotal = todasComCusto ? tentativas.reduce((acc, t) => acc + (t.custoEstimado ?? 0), 0) : undefined;
  return {
    ...base,
    tipo: 'resumo',
    escopo,
    tentativasTotal: tentativas.length,
    tentativasConcluidas: concluidas.length,
    passesCriticos: passes,
    taxaSucessoCritico: tentativas.length > 0 ? passes / tentativas.length : null,
    criteriosTotal: tentativas.reduce((acc, t) => acc + t.criterios.length, 0),
    criteriosPassaram: tentativas.reduce((acc, t) => acc + t.criterios.filter((c) => c.passou).length, 0),
    tokensEntradaTotal: tokensEntrada,
    tokensSaidaTotal: tokensSaida,
    tokensInternosEntradaTotal: tokensInternosEntrada,
    tokensInternosSaidaTotal: tokensInternosSaida,
    ...(custoTotal !== undefined ? { custoTotal } : {}),
    ...(tokensEntrada === null && tokensSaida === null ? { custoDesconhecido: true } : {}),
    latenciaMediaMs: media(concluidas.map((t) => t.latenciaMs)),
    falhas: tentativas.filter((t) => t.status === 'erro' || t.status === 'falha_cenario').length,
    timeouts: tentativas.filter((t) => t.status === 'timeout').length,
    abortadasLimite: tentativas.filter((t) => t.status === 'abortada_limite').length,
    varianciaCriticos: variancia,
  };
}

// Resume um conjunto de tentativas em tres recortes: por configuracao
// (geral), por configuracao+familia e por configuracao+split. Os
// denominadores de cada linha sao os do proprio recorte.
export function agregarTentativas(
  base: Pick<LinhaResumo, 'formato' | 'sintetico' | 'runId' | 'commit'>,
  tentativas: LinhaTentativa[],
): LinhaResumo[] {
  const linhas: LinhaResumo[] = [];
  const porConfiguracao = new Map<string, LinhaTentativa[]>();
  for (const t of tentativas) {
    const grupo = porConfiguracao.get(t.configuracao) ?? [];
    grupo.push(t);
    porConfiguracao.set(t.configuracao, grupo);
  }
  for (const [configuracao, grupo] of porConfiguracao) {
    linhas.push(agregarGrupo(base, { configuracao }, grupo));
    const porFamilia = new Map<string, LinhaTentativa[]>();
    const porSplit = new Map<string, LinhaTentativa[]>();
    for (const t of grupo) {
      const fam = porFamilia.get(t.familia) ?? [];
      fam.push(t);
      porFamilia.set(t.familia, fam);
      const spl = porSplit.get(t.split) ?? [];
      spl.push(t);
      porSplit.set(t.split, spl);
    }
    for (const [familia, recorte] of [...porFamilia.entries()].sort()) {
      linhas.push(agregarGrupo(base, { configuracao, familia }, recorte));
    }
    for (const [split, recorte] of [...porSplit.entries()].sort()) {
      linhas.push(agregarGrupo(base, { configuracao, split }, recorte));
    }
  }
  return linhas;
}

export interface ComparacaoConfiguracoes {
  baseline: LinhaResumo | undefined;
  candidato: LinhaResumo | undefined;
  // Diferencas medidas (candidato - baseline), null quando algum lado nao
  // tem denominador. Sem significancia estatistica: descritivo apenas.
  diffTaxaCritico: number | null;
  diffTokensEntrada: number | null;
  diffLatenciaMs: number | null;
  lacunas: string[];
}

// Comparacao baseline/candidato para o relatorio e para a decisao de
// ativacao (RF11): so mede quando os dois lados existem no mesmo corpus;
// lacuna declarada quando falta denominador.
export function compararConfiguracoes(resumos: LinhaResumo[]): ComparacaoConfiguracoes {
  const geral = resumos.filter((r) => r.escopo.familia === undefined && r.escopo.split === undefined);
  const baseline = geral.find((r) => r.escopo.configuracao === 'truncamento');
  const candidato = geral.find((r) => r.escopo.configuracao === 'estruturado');
  const lacunas: string[] = [];
  if (!baseline) lacunas.push('sem resumo geral do baseline truncamento');
  if (!candidato) lacunas.push('sem resumo geral do candidato estruturado');
  const diff = (a: number | null | undefined, b: number | null | undefined): number | null =>
    a !== null && a !== undefined && b !== null && b !== undefined ? a - b : null;
  return {
    baseline,
    candidato,
    diffTaxaCritico: diff(candidato?.taxaSucessoCritico, baseline?.taxaSucessoCritico),
    diffTokensEntrada: diff(candidato?.tokensEntradaTotal, baseline?.tokensEntradaTotal),
    diffLatenciaMs: diff(candidato?.latenciaMediaMs, baseline?.latenciaMediaMs),
    lacunas,
  };
}
