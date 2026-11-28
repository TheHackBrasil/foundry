// Parser puro dos relatórios do laboratório (spec 0021, T040). Sem IO: entra
// texto, sai estrutura tipada. O caminho principal é o formato emitido pelo
// runner integrado; campos aditivos entram quando existem, campos ausentes
// viram null e a UI expõe a lacuna. Linha inválida é descartada com motivo e
// número; o resto do arquivo segue legível.

import {
  CLASSIFICACOES_EVIDENCIA,
  CLASSIFICACOES_RUN,
  FORMATO_EVALS,
  FORMATO_INDEX,
  FORMATO_OPERACIONAL,
  FORMATO_RECUPERACAO,
  STATUS_TENTATIVA,
  type CenarioRecuperacao,
  type ClassificacaoEvidencia,
  type ClassificacaoRun,
  type EntradaIndice,
  type EntradaPublica,
  type ErroEvals,
  type ErroLinha,
  type ErroRecuperacao,
  type EventoProduzido,
  type Evidencia,
  type EvidenciaRecuperacao,
  type EvidenciaRefOp,
  type LinhaRelatorio,
  type ParseRelatorio,
  type ResumoEvals,
  type ResumoOp,
  type ResumoRecuperacao,
  type ResultadoCriterio,
  type ResultadoIndice,
  type RunEvals,
  type RunRecuperacao,
  type StatusTentativa,
  type Tentativa,
  type ToolChamada,
  type VerificacaoOp,
} from './modelo.ts';

type Obj = Record<string, unknown>;

const ehObjeto = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const textoOu = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v : null;

const numeroOu = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const boolOu = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

const textoLista = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const TRECHO_MAX = 120;

function trechoDe(linhaBruta: string): string {
  const limpa = linhaBruta.trim();
  return limpa.length > TRECHO_MAX ? `${limpa.slice(0, TRECHO_MAX)}…` : limpa;
}

// ---------- leitores de linha por tipo ----------

function lerRun(o: Obj, runId: string, commit: string): RunEvals {
  const limitesBrutos = ehObjeto(o['limites']) ? o['limites'] : null;
  const provedorBruto = o['provedor'];
  const provedorObj = ehObjeto(provedorBruto) ? provedorBruto : null;
  const precoBruto = o['precoFonte'];
  const precoObj = ehObjeto(precoBruto) ? precoBruto : null;
  const precoFonte = textoOu(precoObj?.['descricao']) ?? textoOu(precoBruto);
  const precoDataIso = textoOu(precoObj?.['data']) ?? textoOu(o['precoDataIso']);
  const classificacaoBruta = o['classificacao'];
  const classificacao = CLASSIFICACOES_RUN.find((c) => c === classificacaoBruta) as
    | ClassificacaoRun
    | undefined;

  return {
    tipo: 'run',
    runId,
    commit,
    provedor: textoOu(provedorObj?.['host']) ?? textoOu(provedorBruto),
    modelo: textoOu(provedorObj?.['modeloProduto']) ?? textoOu(o['modelo']),
    modeloSwe: textoOu(provedorObj?.['modeloSwe']) ?? textoOu(o['modeloSwe']),
    llmReal: boolOu(o['llmReal']),
    classificacao: classificacao ?? null,
    versaoCorpus: textoOu(o['versaoCorpus']),
    hashCorpus: textoOu(o['hashCorpus']),
    versaoPrompt: textoOu(o['versaoPrompt']),
    promptHash: textoOu(o['promptHash']),
    configuracoes: textoLista(o['configuracoes']),
    limites: limitesBrutos
      ? {
          maxChamadas: numeroOu(limitesBrutos['maxChamadasLlm']) ?? numeroOu(limitesBrutos['maxChamadas']),
          maxTokensEntrada: numeroOu(limitesBrutos['maxTokensEntrada']),
          maxTokensSaida: numeroOu(limitesBrutos['maxTokensSaida']),
          maxDuracaoMs:
            numeroOu(limitesBrutos['maxDuracaoTentativaMs']) ?? numeroOu(limitesBrutos['maxDuracaoMs']),
          maxDuracaoRunMs: numeroOu(limitesBrutos['maxDuracaoRunMs']),
          concorrencia: numeroOu(limitesBrutos['concorrencia']),
        }
      : null,
    repeticoes: numeroOu(o['repeticoes']),
    casosPlanejados: numeroOu(o['casosPlanejados']),
    inicioIso: textoOu(o['inicio']) ?? textoOu(o['inicioIso']),
    fimIso: textoOu(o['fim']) ?? textoOu(o['fimIso']),
    precoFonte,
    precoDataIso,
    custoDesconhecido: boolOu(o['custoDesconhecido']) ?? precoFonte === null,
    motivoIndisponibilidade: textoOu(o['motivoIndisponibilidade']),
  };
}

function lerCriterio(v: unknown): ResultadoCriterio | null {
  if (!ehObjeto(v)) return null;
  const id = textoOu(v['id']);
  if (!id) return null;
  return {
    id,
    tipo: textoOu(v['tipo']),
    descricao: textoOu(v['descricao']),
    critico: v['critico'] === true,
    passou: boolOu(v['passou']),
    esperado: textoOu(v['esperado']),
    observado: textoOu(v['observado']),
    detalhe: textoOu(v['detalhe']),
  };
}

function lerTool(v: unknown): ToolChamada | null {
  if (typeof v === 'string' && v.trim() !== '') return { nome: v, detalhe: null };
  if (!ehObjeto(v)) return null;
  const nome = textoOu(v['nome']);
  return nome ? { nome, detalhe: textoOu(v['detalhe']) } : null;
}

function lerEvento(v: unknown): EventoProduzido | null {
  if (typeof v === 'string' && v.trim() !== '') return { tipo: v, pedidoId: null, workspaceId: null };
  if (!ehObjeto(v)) return null;
  const tipo = textoOu(v['tipo']);
  if (!tipo) return null;
  return {
    tipo,
    pedidoId: textoOu(v['pedidoId']),
    workspaceId: textoOu(v['workspaceId']),
  };
}

function lerEntradaPublica(v: unknown): EntradaPublica | null {
  if (typeof v === 'string' && v.trim() !== '') {
    return { comandoFinal: v, turnosAnteriores: null };
  }
  if (!ehObjeto(v)) return null;
  return {
    comandoFinal: textoOu(v['comandoFinal']),
    turnosAnteriores: numeroOu(v['turnosAnteriores']),
  };
}

function lerTentativa(o: Obj, runId: string, commit: string): Tentativa | string {
  const tentativaId = textoOu(o['tentativaId']);
  if (!tentativaId) return 'tentativa sem "tentativaId" (identidade rastreável ausente)';
  const caso = textoOu(o['casoId']) ?? textoOu(o['caso']);
  if (!caso) return `tentativa ${tentativaId} sem "casoId"`;
  const configuracao = textoOu(o['configuracao']);
  if (!configuracao) return `tentativa ${tentativaId} sem "configuracao"`;
  const statusBruto = o['status'];
  const status = STATUS_TENTATIVA.find((s) => s === statusBruto) as StatusTentativa | undefined;
  if (!status) {
    return `tentativa ${tentativaId} com "status" desconhecido ou ausente`;
  }
  const splitBruto = o['split'];
  const compactacaoBruta = ehObjeto(o['compactacao']) ? o['compactacao'] : null;
  const tokensFonteBruto = o['tokensFonte'];
  const tokensEntrada = numeroOu(o['tokensEntrada']);
  const tokensSaida = numeroOu(o['tokensSaida']);
  const tokensTotal = numeroOu(o['tokensTotal']);
  const custoEstimado = numeroOu(o['custoEstimado']);
  const efeitosBrutos = ehObjeto(o['efeitosExternos']) ? o['efeitosExternos'] : null;

  return {
    tipo: 'tentativa',
    runId,
    commit,
    tentativaId,
    caso,
    familia: textoOu(o['familia']),
    split: splitBruto === 'dev' || splitBruto === 'holdout' ? splitBruto : null,
    repeticao: numeroOu(o['repeticao']),
    configuracao,
    entradaPublica: lerEntradaPublica(o['entradaPublica']),
    esperadoPublico: textoOu(o['esperadoPublico']),
    textoFinal: typeof o['textoFinal'] === 'string' ? (o['textoFinal'] as string) : null,
    toolsChamadas: Array.isArray(o['toolsChamadas'])
      ? o['toolsChamadas'].map(lerTool).filter((t): t is ToolChamada => t !== null)
      : [],
    eventosProduzidos: Array.isArray(o['eventosProduzidos'])
      ? o['eventosProduzidos'].map(lerEvento).filter((e): e is EventoProduzido => e !== null)
      : [],
    efeitosExternos: efeitosBrutos
      ? {
          nvoip: numeroOu(efeitosBrutos['nvoip']),
          webhook: numeroOu(efeitosBrutos['webhook']),
        }
      : null,
    chamadasLlm: numeroOu(o['chamadasLlm']),
    tokensEntrada,
    tokensSaida,
    tokensTotal,
    chamadasLlmInternas: numeroOu(o['chamadasLlmInternas']),
    tokensInternosEntrada: numeroOu(o['tokensInternosEntrada']),
    tokensInternosSaida: numeroOu(o['tokensInternosSaida']),
    tokensInternosTotal: numeroOu(o['tokensInternosTotal']),
    tokensFonte:
      tokensFonteBruto === 'provedor' || tokensFonteBruto === 'estimado'
        ? tokensFonteBruto
        : tokensEntrada !== null || tokensSaida !== null || tokensTotal !== null
          ? 'provedor'
          : null,
    custoEstimado,
    custoDesconhecido: boolOu(o['custoDesconhecido']) ?? custoEstimado === null,
    latenciaMs: numeroOu(o['latenciaMs']),
    status,
    motivoFalha: textoOu(o['motivoFalha']),
    passouCriticos: boolOu(o['passouCriticos']),
    criterios: Array.isArray(o['criterios'])
      ? o['criterios'].map(lerCriterio).filter((c): c is ResultadoCriterio => c !== null)
      : [],
    compactacao: compactacaoBruta
      ? {
          modo: textoOu(compactacaoBruta['modo']),
          completa: boolOu(compactacaoBruta['completa']),
          turnosCompactados: numeroOu(compactacaoBruta['turnosCompactados']),
          turnosRecentesIncluidos: numeroOu(compactacaoBruta['turnosRecentesIncluidos']),
          lacunas: numeroOu(compactacaoBruta['lacunas']),
        }
      : null,
  };
}

function lerEvidencia(o: Obj, runId: string, commit: string): Evidencia | string {
  const tentativaId = textoOu(o['tentativaId']);
  if (!tentativaId) return 'evidência sem "tentativaId" (não dá para ligar à tentativa)';
  const classificacaoBruta = o['classificacao'];
  const classificacao = CLASSIFICACOES_EVIDENCIA.find(
    (c) => c === classificacaoBruta,
  ) as ClassificacaoEvidencia | undefined;
  if (!classificacao) {
    return `evidência da tentativa ${tentativaId} com "classificacao" desconhecida ou ausente`;
  }
  const texto = typeof o['texto'] === 'string' ? (o['texto'] as string) : textoOu(o['resumo']);
  if (texto === null) {
    return `evidência da tentativa ${tentativaId} sem "resumo" replayável`;
  }
  return {
    tipo: 'evidencia',
    runId,
    commit,
    tentativaId,
    caso: textoOu(o['casoId']) ?? textoOu(o['caso']),
    seq: numeroOu(o['seq']),
    classificacao,
    origem: textoOu(o['origem']),
    titulo: textoOu(o['titulo']),
    texto,
    ref: textoOu(o['referencia']) ?? textoOu(o['ref']),
    visivelAoAgente: boolOu(o['visivelAoAgente']),
  };
}

function lerResumoEvals(o: Obj, runId: string, commit: string): ResumoEvals {
  const escopo = ehObjeto(o['escopo']) ? o['escopo'] : null;
  const custoTotal = numeroOu(o['custoTotal']);
  return {
    tipo: 'resumo',
    runId,
    commit,
    configuracao: textoOu(escopo?.['configuracao']) ?? textoOu(o['configuracao']),
    familia: textoOu(escopo?.['familia']),
    split: textoOu(escopo?.['split']),
    tentativas: numeroOu(o['tentativasTotal']) ?? numeroOu(o['tentativas']),
    concluidas: numeroOu(o['tentativasConcluidas']) ?? numeroOu(o['concluidas']),
    passesCriticos: numeroOu(o['passesCriticos']),
    taxaSucesso: numeroOu(o['taxaSucessoCritico']) ?? numeroOu(o['taxaSucesso']),
    criteriosTotal: numeroOu(o['criteriosTotal']),
    criteriosPassaram: numeroOu(o['criteriosPassaram']),
    tokensEntradaTotal: numeroOu(o['tokensEntradaTotal']),
    tokensSaidaTotal: numeroOu(o['tokensSaidaTotal']),
    tokensInternosEntradaTotal: numeroOu(o['tokensInternosEntradaTotal']),
    tokensInternosSaidaTotal: numeroOu(o['tokensInternosSaidaTotal']),
    custoTotal,
    custoDesconhecido: boolOu(o['custoDesconhecido']) ?? custoTotal === null,
    latenciaMediaMs: numeroOu(o['latenciaMediaMs']),
    falhas: numeroOu(o['falhas']),
    timeouts: numeroOu(o['timeouts']),
    abortadasLimite: numeroOu(o['abortadasLimite']),
    varianciaCriticos: numeroOu(o['varianciaCriticos']),
    motivoIndisponibilidade: textoOu(o['motivoIndisponibilidade']),
  };
}

function lerErroEvals(o: Obj, runId: string, commit: string): ErroEvals | string {
  const motivo = textoOu(o['motivo']);
  if (!motivo) return 'linha de erro sem "motivo"';
  return {
    tipo: 'erro',
    runId,
    commit,
    motivo,
    detalhe: textoOu(o['detalhe']),
    tentativaId: textoOu(o['tentativaId']),
    caso: textoOu(o['casoId']) ?? textoOu(o['caso']),
    configuracao: textoOu(o['configuracao']),
    emIso: textoOu(o['emIso']),
    estrutural: boolOu(o['estrutural']),
  };
}

function lerVerificacaoOp(o: Obj, runId: string, commit: string): VerificacaoOp | string {
  const nome = textoOu(o['nome']);
  if (!nome) return 'verificação sem "nome"';
  if (typeof o['esperado'] !== 'string') return `verificação ${nome} sem "esperado"`;
  if (typeof o['observado'] !== 'string') return `verificação ${nome} sem "observado"`;
  if (typeof o['ok'] !== 'boolean') return `verificação ${nome} sem "ok" booleano`;
  const evidencias: EvidenciaRefOp[] = Array.isArray(o['evidencias'])
    ? o['evidencias']
        .map((e): EvidenciaRefOp | null => {
          if (!ehObjeto(e) || typeof e['ref'] !== 'string') return null;
          return {
            tipo: typeof e['tipo'] === 'string' ? e['tipo'] : 'outro',
            ref: e['ref'],
            detalhe: textoOu(e['detalhe']),
          };
        })
        .filter((e): e is EvidenciaRefOp => e !== null)
    : [];
  return {
    tipo: 'verificacao',
    runId,
    commit,
    cenario: textoOu(o['cenario']),
    seed: textoOu(o['seed']),
    nome,
    esperado: o['esperado'] as string,
    ok: o['ok'] as boolean,
    observado: o['observado'] as string,
    evidencias,
  };
}

function lerResumoOp(o: Obj, runId: string, commit: string): ResumoOp {
  return {
    tipo: 'resumo',
    runId,
    commit,
    cenario: textoOu(o['cenario']),
    seed: textoOu(o['seed']),
    namespace: textoOu(o['namespace']),
    inicioIso: textoOu(o['inicioIso']),
    fimIso: textoOu(o['fimIso']),
    esperados: numeroOu(o['esperados']),
    total: numeroOu(o['total']),
    aprovadas: numeroOu(o['aprovadas']),
    eventos: Array.isArray(o['eventos'])
      ? o['eventos']
          .map((e) =>
            ehObjeto(e) && typeof e['descricao'] === 'string'
              ? { emIso: typeof e['emIso'] === 'string' ? e['emIso'] : '', descricao: e['descricao'] as string }
              : null,
          )
          .filter((e): e is { emIso: string; descricao: string } => e !== null)
      : [],
  };
}

// ---------- recuperação DBOS/Postgres/SMTP ----------

function valorLegivel(v: unknown, profundidade = 0): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean' || v === null || v === undefined) return String(v);
  if (Array.isArray(v)) return `[${v.map((x) => valorLegivel(x, profundidade + 1)).join(', ')}]`;
  if (ehObjeto(v)) {
    if (profundidade >= 2) return JSON.stringify(v);
    return `{${Object.entries(v).map(([k, x]) => `${k}: ${valorLegivel(x, profundidade + 1)}`).join(', ')}}`;
  }
  return String(v);
}

function resumoDadosRecuperacao(dados: unknown): string {
  const bruto = ehObjeto(dados)
    ? Object.entries(dados).map(([k, v]) => `${k}: ${valorLegivel(v)}`).join(' · ')
    : valorLegivel(dados);
  return bruto.length > 900 ? `${bruto.slice(0, 900)}…` : bruto;
}

function lerRunRecuperacao(o: Obj, runId: string, commit: string): RunRecuperacao {
  return {
    tipo: 'run_recuperacao',
    runId,
    commit,
    iniciadoIso: textoOu(o['iniciadoEm']) ?? textoOu(o['inicio']),
    database: textoOu(o['database']),
    transporte: textoOu(o['transporte']),
    limite: textoOu(o['limite']),
  };
}

function lerCenarioRecuperacao(o: Obj, runId: string, commit: string): CenarioRecuperacao | string {
  const cenario = textoOu(o['cenario']);
  if (!cenario) return 'cenário de recuperação sem "cenario"';
  const esperado = textoOu(o['esperado']);
  if (!esperado) return `cenário ${cenario} sem "esperado"`;
  const observado = ehObjeto(o['observado']) ? o['observado'] : null;
  if (!observado) return `cenário ${cenario} sem objeto "observado"`;
  const resultado = ehObjeto(observado['resultado']) ? observado['resultado'] : null;
  return {
    tipo: 'cenario_recuperacao',
    runId,
    commit,
    cenario,
    workspace: textoOu(o['workspace']),
    pedidoId: textoOu(o['pedidoId']),
    fluxoId: textoOu(o['fluxoId']),
    esperado,
    ok: boolOu(observado['ok']),
    resultadoMotivo: textoOu(resultado?.['motivo']),
    smtpAntes: numeroOu(observado['smtpAntes']),
    smtpDepois: numeroOu(observado['smtpDepois']),
    contatoIniciado: numeroOu(observado['contatoIniciado']),
    contatoAceito: numeroOu(observado['contatoAceito']),
    contatoIncerto: numeroOu(observado['contatoIncerto']),
    cobrancaStatus: textoOu(observado['cobrancaStatus']),
    cobrancaEnviadaEventos: numeroOu(observado['cobrancaEnviadaEventos']),
    tiposEventos: textoLista(observado['tiposEventos']),
    falhas: textoLista(observado['falhas']),
  };
}

function lerEvidenciaRecuperacao(o: Obj, runId: string, commit: string): EvidenciaRecuperacao | string {
  const classificacaoBruta = o['classificacao'];
  const classificacao = CLASSIFICACOES_EVIDENCIA.find(
    (c) => c === classificacaoBruta,
  ) as ClassificacaoEvidencia | undefined;
  if (!classificacao) return 'evidência de recuperação com "classificacao" desconhecida ou ausente';
  if (!('dados' in o)) return 'evidência de recuperação sem "dados" replayáveis';
  const dados = o['dados'];
  return {
    tipo: 'evidencia_recuperacao',
    runId,
    commit,
    cenario: textoOu(o['cenario']),
    classificacao,
    origem: textoOu(o['origem']),
    dados,
    dadosResumo: resumoDadosRecuperacao(dados),
  };
}

function lerResumoRecuperacao(o: Obj, runId: string, commit: string): ResumoRecuperacao {
  return {
    tipo: 'resumo_recuperacao',
    runId,
    commit,
    ok: boolOu(o['ok']),
    cenarios: numeroOu(o['cenarios']),
    passes: numeroOu(o['passes']),
    smtpTotal: numeroOu(o['smtpTotal']),
    exactlyOnceSmtp: boolOu(o['exactlyOnceSmtp']),
    leitura: textoOu(o['leitura']),
  };
}

function lerErroRecuperacao(o: Obj, runId: string, commit: string): ErroRecuperacao | string {
  const motivo = textoOu(o['motivo']);
  if (!motivo) return 'linha de erro da recuperação sem "motivo"';
  return {
    tipo: 'erro_recuperacao',
    runId,
    commit,
    motivo,
    detalhe: textoOu(o['detalhe']),
  };
}

// ---------- núcleo ----------

const TIPOS_EVALS = new Set(['run', 'tentativa', 'evidencia', 'resumo', 'erro']);
const TIPOS_OP = new Set(['verificacao', 'resumo']);
const TIPOS_RECUPERACAO = new Set(['run', 'cenario', 'evidencia', 'resumo', 'erro']);

function interpretarLinha(o: Obj): LinhaRelatorio | string {
  const formato = o['formato'];
  if (formato !== FORMATO_EVALS && formato !== FORMATO_OPERACIONAL && formato !== FORMATO_RECUPERACAO) {
    return typeof formato === 'string'
      ? `formato desconhecido: ${formato}`
      : 'linha sem "formato"';
  }
  if (o['sintetico'] !== true) {
    return 'linha sem "sintetico": true: dado sem rótulo sintético não entra na tela (A7)';
  }
  const runId = textoOu(o['runId']);
  if (!runId) return 'linha sem "runId"';
  const commit = textoOu(o['commit']);
  if (!commit) return 'linha sem "commit"';
  const tipo = o['tipo'];

  if (formato === FORMATO_EVALS) {
    if (typeof tipo !== 'string' || !TIPOS_EVALS.has(tipo)) {
      return `tipo desconhecido para ${FORMATO_EVALS}: ${String(tipo)}`;
    }
    switch (tipo) {
      case 'run':
        return lerRun(o, runId, commit);
      case 'tentativa':
        return lerTentativa(o, runId, commit);
      case 'evidencia':
        return lerEvidencia(o, runId, commit);
      case 'resumo':
        return lerResumoEvals(o, runId, commit);
      default:
        return lerErroEvals(o, runId, commit);
    }
  }

  if (formato === FORMATO_RECUPERACAO) {
    if (typeof tipo !== 'string' || !TIPOS_RECUPERACAO.has(tipo)) {
      return `tipo desconhecido para ${FORMATO_RECUPERACAO}: ${String(tipo)}`;
    }
    switch (tipo) {
      case 'run':
        return lerRunRecuperacao(o, runId, commit);
      case 'cenario':
        return lerCenarioRecuperacao(o, runId, commit);
      case 'evidencia':
        return lerEvidenciaRecuperacao(o, runId, commit);
      case 'resumo':
        return lerResumoRecuperacao(o, runId, commit);
      default:
        return lerErroRecuperacao(o, runId, commit);
    }
  }

  if (typeof tipo !== 'string' || !TIPOS_OP.has(tipo)) {
    return `tipo desconhecido para ${FORMATO_OPERACIONAL}: ${String(tipo)}`;
  }
  return tipo === 'verificacao' ? lerVerificacaoOp(o, runId, commit) : lerResumoOp(o, runId, commit);
}

// Lê o JSONL inteiro. Recuperável por construção: nenhuma linha inválida
// derruba o arquivo; cada descarte volta com número, motivo e trecho.
export function parsearRelatorioJsonl(texto: string): ParseRelatorio {
  const linhasBrutas = texto.split('\n');
  const linhas: LinhaRelatorio[] = [];
  const erros: ErroLinha[] = [];
  let formato: ParseRelatorio['formato'] = 'desconhecido';
  let totalLinhas = 0;

  linhasBrutas.forEach((bruta, i) => {
    const numero = i + 1;
    if (bruta.trim() === '') return; // linha em branco não é erro: trailing newline é comum
    totalLinhas += 1;
    let json: unknown;
    try {
      json = JSON.parse(bruta);
    } catch {
      erros.push({ linha: numero, motivo: 'linha não é JSON válido', trecho: trechoDe(bruta) });
      return;
    }
    if (!ehObjeto(json)) {
      erros.push({ linha: numero, motivo: 'linha não é um objeto JSON', trecho: trechoDe(bruta) });
      return;
    }
    const lida = interpretarLinha(json);
    if (typeof lida === 'string') {
      erros.push({ linha: numero, motivo: lida, trecho: trechoDe(bruta) });
      return;
    }
    if (formato === 'desconhecido') {
      formato = json['formato'] === FORMATO_OPERACIONAL
        ? 'operacional'
        : json['formato'] === FORMATO_RECUPERACAO
          ? 'recuperacao'
          : 'evals';
    }
    linhas.push(lida);
  });

  return { formato, linhas, erros, totalLinhas };
}

// ---------- índice estático ----------

// Nome de arquivo seguro: basename simples, sem separador nem travessia.
// O índice é artefato local revisado, mas a validação impede que um índice
// malformado vire fetch de caminho arbitrário.
const RE_ARQUIVO_SEGURO = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function entradaIndiceValida(v: unknown): EntradaIndice | null {
  if (!ehObjeto(v)) return null;
  const arquivo = v['arquivo'];
  if (typeof arquivo !== 'string' || !RE_ARQUIVO_SEGURO.test(arquivo) || arquivo.includes('..')) {
    return null;
  }
  return {
    arquivo,
    tipo: textoOu(v['tipo']),
    rotulo: textoOu(v['rotulo']),
  };
}

export function parsearIndice(json: unknown): ResultadoIndice {
  if (!ehObjeto(json)) return { ok: false, motivo: 'o índice não é um objeto JSON' };
  if (json['formato'] !== FORMATO_INDEX) {
    const formato = typeof json['formato'] === 'string' ? json['formato'] : 'ausente';
    return { ok: false, motivo: `formato do índice desconhecido: ${formato}` };
  }
  if (json['sintetico'] !== true) {
    return { ok: false, motivo: 'índice sem "sintetico": true (A7)' };
  }
  const brutas = Array.isArray(json['relatorios']) ? json['relatorios'] : [];
  const relatorios = brutas
    .map(entradaIndiceValida)
    .filter((e): e is EntradaIndice => e !== null);
  const descartadas = brutas.length - relatorios.length;
  return {
    ok: true,
    indice: {
      geradoEm: textoOu(json['geradoEm']),
      commit: textoOu(json['commit']),
      relatorios,
      entradasDescartadas: descartadas,
    },
  };
}
