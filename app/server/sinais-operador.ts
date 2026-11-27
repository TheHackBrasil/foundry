// Sinal em memoria para acordar o fluxo do caso antes do proximo tick
// (spec 0017, RF18; spec 0019, RF5-RF6). O aviso so acelera: a fonte da
// verdade e a tabela operador_sinais e o ledger — quem acorda rele o
// estado e decide. Modulo sem dependencias internas para que
// pendencia.ts (importada pelo pipeline) tambem avise, sem ciclo.

export interface AvisoOperador {
  workspaceId: string;
  pedidoId: string;
  // Item da fila de revisao que gerou o aviso; ausente nos avisos que nao
  // vem de revisao (compromisso criado no caminho autenticado, vencimento
  // do tick).
  revisaoId?: number;
  fonte: string;
}

const ouvintesOperador = new Set<(aviso: AvisoOperador) => void>();

export function ouvirSinaisOperador(fn: (aviso: AvisoOperador) => void): () => void {
  ouvintesOperador.add(fn);
  return () => ouvintesOperador.delete(fn);
}

// Ouvinte que lanca nao derruba quem avisou: o sinal duravel ja esta
// gravado e o tick reencontra o caso.
export function avisarOperador(aviso: AvisoOperador): void {
  for (const fn of ouvintesOperador) {
    try {
      fn(aviso);
    } catch {
      // o sinal duravel ja esta gravado
    }
  }
}
