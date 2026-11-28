// Builder do artefato forseti-eval-corpus@1: serializa as definicoes de
// casos.ts no envelope JSON versionado e revisavel (corpus.v1.json). Puro
// e deterministico: mesma entrada, mesmo byte. O validador (validar.ts) e
// quem confere o envelope; aqui so montamos e verificamos o basico que
// impediria um corpus quebrado de ser escrito.

import { CASOS } from './casos.js';
import { FORMATO_CORPUS, type CasoEval, type CorpusV1 } from './tipos.js';
import { validarCorpus } from './validar.js';

export const VERSAO_CORPUS = '2026-11-28.1';

// Monta o envelope a partir das definicoes. Lanca quando a validacao
// encontra problema: o artefato so existe integro.
export function construirCorpus(casos: CasoEval[] = CASOS): CorpusV1 {
  const corpus: CorpusV1 = {
    formato: FORMATO_CORPUS,
    versaoCorpus: VERSAO_CORPUS,
    sintetico: true,
    casos,
  };
  const problemas = validarCorpus(corpus);
  if (problemas.length > 0) {
    throw new Error(`corpus invalido:\n${problemas.map((p) => `- ${p}`).join('\n')}`);
  }
  return corpus;
}

// Serializacao canonica: 2 espacos, newline final, chaves na ordem de
// declaracao dos objetos (estavel em JS para string keys).
export function serializarCorpus(corpus: CorpusV1): string {
  return `${JSON.stringify(corpus, null, 2)}\n`;
}
