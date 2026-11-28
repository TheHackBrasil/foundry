// Parser puro dos relatórios do laboratório (spec 0021, T040). Sem IO: entra
// texto, sai estrutura tipada. Tolerante a campos opcionais ausentes (viram
// null e a UI expõe a lacuna) e estrito no mínimo estrutural: formato
// reconhecido, `sintetico: true` (A7: dado sem rótulo nunca vira exibição),
// runId/commit/tipo e a identidade rastreável da tentativa. Linha inválida é
// descartada com motivo e número; o resto do arquivo segue legível.

import {
  CLASSIFICACOES_EVIDENCIA,
  FORMATO_EVALS,
  FORMATO_INDEX,
  FORMATO_OPERACIONAL,
  STATUS_TENTATIVA,
  type ClassificacaoEvidencia,
  type EntradaIndice,
  type ErroEvals,
  type ErroLinha,
  type Evidencia,
  type EvidenciaRefOp,
  type LinhaRelatorio,
  type ParseRelatorio,
  type ResumoEvals,
  type ResumoOp,
  type ResultadoCriterio,
  type ResultadoIndice,
  type RunEvals,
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
  return {
    tipo: 'run',
    runId,
    commit,
    provedor: textoOu(o['provedor']),
    modelo: textoOu(o['modelo']),
    modeloSwe: textoOu(o['modeloSwe']),
    versaoCorpus: textoOu(o['versaoCorpus']),
    versaoPrompt: textoOu(o['versaoPrompt']),
    configuracoes: textoLista(o['configuracoes']),
    limites: limitesBrutos
      ? {
          maxChamadas: numeroOu(limitesBrutos['maxChamadas']),
          maxTokensEntrada: numeroOu(limitesBrutos['maxTokensEntrada']),
          maxTokensSaida: numeroOu(limitesBrutos['maxTokensSaida']),
          maxDuracaoMs: numeroOu(limitesBrutos['maxDuracaoMs']),
          concorrencia: numeroOu(limitesBrutos['concorrencia']),
        }
      : null,
    repeticoes: numeroOu(o['repeticoes']),
    inicioIso: textoOu(o['inicioIso']),
    fimIso: textoOu(o['fimIso']),
    precoFonte: textoOu(o['precoFonte']),
    precoDataIso: textoOu(o['precoDataIso']),
    custoDesconhecido: o['custoDesconhecido'] !== false,
  };
}

function lerCriterio(v: unknown): ResultadoCriterio | null {
  if (!ehObjeto(v)) return null;
  const id = textoOu(v['id']);
  if (!id) return null;
  return {
    id,
    descricao: textoOu(v['descricao']),
    critico: v['critico'] === true,
    passou: boolOu(v['passou']),
    detalhe: textoOu(v['detalhe']),
  };
}

function lerTool(v: unknown): ToolChamada | null {
  if (typeof v === 'string' && v.trim() !== '') return { nome: v, detalhe: null };
  if (!ehObjeto(v)) return null;
  const nome = textoOu(v['nome']);
  return nome ? { nome, detalhe: textoOu(v['detalhe']) } : null;
}

function lerTentativa(o: Obj, runId: string, commit: string): Tentativa | string {
  const tentativaId = textoOu(o['tentativaId']);
  if (!tentativaId) return 'tentativa sem "tentativaId" (identidade rastreável ausente)';
  const caso = textoOu(o['caso']);
  if (!caso) return `tentativa ${tentativaId} sem "caso"`;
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
    entradaPublica: textoOu(o['entradaPublica']),
    esperadoPublico: textoOu(o['esperadoPublico']),
    textoFinal: typeof o['textoFinal'] === 'string' ? (o['textoFinal'] as string) : null,
    toolsChamadas: Array.isArray(o['toolsChamadas'])
      ? o['toolsChamadas'].map(lerTool).filter((t): t is ToolChamada => t !== null)
      : [],
    eventosProduzidos: textoLista(o['eventosProduzidos']),
    tokensEntrada: numeroOu(o['tokensEntrada']),
    tokensSaida: numeroOu(o['tokensSaida']),
    tokensFonte:
      tokensFonteBruto === 'provedor' || tokensFonteBruto === 'estimado' ? tokensFonteBruto : null,
    custoEstimado: numeroOu(o['custoEstimado']),
    custoDesconhecido: o['custoDesconhecido'] !== false,
    latenciaMs: numeroOu(o['latenciaMs']),
    status,
    motivoFalha: textoOu(o['motivoFalha']),
    criterios: Array.isArray(o['criterios'])
      ? o['criterios'].map(lerCriterio).filter((c): c is ResultadoCriterio => c !== null)
      : [],
    compactacao: compactacaoBruta
      ? {
          aplicada: compactacaoBruta['aplicada'] === true,
          ciclos: numeroOu(compactacaoBruta['ciclos']),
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
  if (typeof o['texto'] !== 'string') {
    return `evidência da tentativa ${tentativaId} sem "texto"`;
  }
  return {
    tipo: 'evidencia',
    runId,
    commit,
    tentativaId,
    seq: numeroOu(o['seq']),
    classificacao,
    origem: textoOu(o['origem']),
    titulo: textoOu(o['titulo']),
    texto: o['texto'] as string,
    ref: textoOu(o['ref']),
    visivelAoAgente: boolOu(o['visivelAoAgente']),
  };
}

function lerResumoEvals(o: Obj, runId: string, commit: string): ResumoEvals {
  return {
    tipo: 'resumo',
    runId,
    commit,
    configuracao: textoOu(o['configuracao']),
    tentativas: numeroOu(o['tentativas']),
    concluidas: numeroOu(o['concluidas']),
    passesCriticos: numeroOu(o['passesCriticos']),
    taxaSucesso: numeroOu(o['taxaSucesso']),
    tokensEntradaTotal: numeroOu(o['tokensEntradaTotal']),
    tokensSaidaTotal: numeroOu(o['tokensSaidaTotal']),
    custoTotal: numeroOu(o['custoTotal']),
    custoDesconhecido: o['custoDesconhecido'] !== false,
    latenciaMediaMs: numeroOu(o['latenciaMediaMs']),
    falhas: numeroOu(o['falhas']),
    timeouts: numeroOu(o['timeouts']),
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
    caso: textoOu(o['caso']),
    configuracao: textoOu(o['configuracao']),
    emIso: textoOu(o['emIso']),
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

// ---------- núcleo ----------

const TIPOS_EVALS = new Set(['run', 'tentativa', 'evidencia', 'resumo', 'erro']);
const TIPOS_OP = new Set(['verificacao', 'resumo']);

function interpretarLinha(o: Obj): LinhaRelatorio | string {
  const formato = o['formato'];
  if (formato !== FORMATO_EVALS && formato !== FORMATO_OPERACIONAL) {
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
      formato = json['formato'] === FORMATO_OPERACIONAL ? 'operacional' : 'evals';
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
