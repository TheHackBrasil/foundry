// Gerador do artefato forseti-eval-corpus@1: escreve corpus.v1.json ao lado
// das fontes, byte a byte determinista. Uso:
//   npx tsx harness/evals/corpus/gerar.ts           (escreve)
//   npx tsx harness/evals/corpus/gerar.ts --checar  (so confere sincronia)
// Rode da pasta app/. O artefato e revisavel em diff e nao contem segredo
// nem dado real; o estadoPrivado viaja nele para execucao local e cabe ao
// runner nunca serializa-lo em prompt, tools, memoria ou relatorio publico.

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construirCorpus, serializarCorpus } from './construir.js';

const PASTA = dirname(fileURLToPath(import.meta.url));
export const CAMINHO_CORPUS_V1 = join(PASTA, 'corpus.v1.json');

export function gerarArtefato(): { caminho: string; bytes: number } {
  const corpus = construirCorpus();
  const texto = serializarCorpus(corpus);
  writeFileSync(CAMINHO_CORPUS_V1, texto, 'utf8');
  return { caminho: CAMINHO_CORPUS_V1, bytes: Buffer.byteLength(texto, 'utf8') };
}

export function checarSincronia(): { sincrono: boolean; detalhe: string } {
  if (!existsSync(CAMINHO_CORPUS_V1)) {
    return { sincrono: false, detalhe: 'corpus.v1.json nao existe; rode o gerador' };
  }
  const esperado = serializarCorpus(construirCorpus());
  const atual = readFileSync(CAMINHO_CORPUS_V1, 'utf8');
  return atual === esperado
    ? { sincrono: true, detalhe: 'artefato sincrono com casos.ts' }
    : { sincrono: false, detalhe: 'corpus.v1.json diverge de casos.ts; rode o gerador e commite os dois' };
}

const ehCli = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (ehCli) {
  if (process.argv.includes('--checar')) {
    const r = checarSincronia();
    console.log(r.detalhe);
    process.exit(r.sincrono ? 0 : 1);
  }
  const r = gerarArtefato();
  console.log(`corpus.v1.json escrito (${r.bytes} bytes) em ${r.caminho}`);
}
