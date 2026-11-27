// Rotulo do relogio acelerado da demonstracao (spec 0020, T023). O relogio
// de dominio ja e separado da infra; aqui fica o contrato visivel: qualquer
// avanco artificial sai marcado como simulado e nunca como tempo real medido.

export const ROTULO_RELOGIO_ACELERADO =
  'relogio acelerado de demonstracao; nao e tempo real medido';

export interface UsoRelogioDemo {
  modo: 'real' | 'acelerado';
  fator: number;
  avancoDominioMs: number;
  esperaRealEquivalenteMs: number;
  rotulo: string;
  tempoRealMedido: false;
  sintetico: true;
}

/** Converte um avanco do dominio na espera real equivalente e no rotulo. */
export function usoRelogioDemo(avancoDominioMs: number, fator = 1): UsoRelogioDemo {
  if (!Number.isFinite(avancoDominioMs) || avancoDominioMs < 0) {
    throw new RangeError('avanco do relogio demo deve ser numero nao negativo');
  }
  if (!Number.isFinite(fator) || fator < 1) {
    throw new RangeError('fator do relogio demo deve ser >= 1');
  }
  const acelerado = fator > 1 || avancoDominioMs > 0;
  return {
    modo: acelerado ? 'acelerado' : 'real',
    fator,
    avancoDominioMs,
    esperaRealEquivalenteMs: Math.round(avancoDominioMs / fator),
    rotulo: acelerado ? ROTULO_RELOGIO_ACELERADO : 'relogio sem aceleracao artificial',
    tempoRealMedido: false,
    sintetico: true,
  };
}
