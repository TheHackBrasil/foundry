// Extrator deterministico da demonstracao. Double declarado: substitui a
// chamada LLM do pipeline somente dentro da harness, para que o cenario nao
// dependa de fornecedor externo. Ele le so os formatos emitidos pelas
// personas sinteticas; nao e evidencia sobre extracao real por LLM.

import type { ExtracaoDeclarada } from '../server/pipeline.js';

export async function extratorDeterministicoDemo(corpo: string): Promise<ExtracaoDeclarada | null> {
  const promessa = /retorn[a-z]*\s+(?:com\s+[^.\n]*?\s+)?ate\s+(\d{2})\/(\d{2})\/(\d{4})/i.exec(corpo);
  const semPromessa = corpo.replace(/[^\n.]*retorn[a-z]*[^\n.]*/gi, '');
  const data = /(\d{2})\/(\d{2})\/(\d{4})/.exec(semPromessa);
  const entregue = /\bentregue\b/i.test(semPromessa);
  const campos: ExtracaoDeclarada['campos'] = {};
  if (data) campos.previsaoEntrega = `${data[3]}-${data[2]}-${data[1]}`;
  if (entregue) campos.status = 'entregue';
  else if (data) campos.status = 'em_transito';
  if (Object.keys(campos).length === 0) {
    return {
      campos: {},
      confianca: 0.5,
      ...(promessa
        ? { leitura: { tipo: 'promessa', retornoAte: `${promessa[3]}-${promessa[2]}-${promessa[1]}` } }
        : {}),
    };
  }
  return { campos, confianca: 0.9 };
}
