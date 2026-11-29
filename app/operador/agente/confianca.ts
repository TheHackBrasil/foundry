// Confianca composta da declaracao (spec 0032, RF6; origem Gui
// operador/agente/confianca.ts, RF7 da spec 0019 dela). Calculada fora da
// IA: o numero que o modelo da a si mesmo nao decide nada. A declaracao e
// forte quando os cinco sinais estao presentes; faltando qualquer um, ela
// vai para a revisao como na spec 0018. Funcao pura.

export interface SinaisConfianca {
  dkim: boolean; // assinatura DKIM valida
  conversa: boolean; // In-Reply-To ou References casou com a cobranca
  remetente: boolean; // remetente e o contato a quem a cobranca foi enviada
  schema: boolean; // extracao valida pelo schema, com ao menos um campo
  concordancia: boolean; // parser deterministico e extracao concordam
}

export const NOMES_SINAIS = ['dkim', 'conversa', 'remetente', 'schema', 'concordancia'] as const;

export interface Confianca {
  sinais: SinaisConfianca;
  presentes: number; // de 0 a 5
  forte: boolean;
}

export function avaliarConfianca(sinais: SinaisConfianca): Confianca {
  const presentes = NOMES_SINAIS.filter((s) => sinais[s]).length;
  return { sinais, presentes, forte: presentes === NOMES_SINAIS.length };
}

// Endereco de e-mail sem nome nem caixa, para comparar remetente.
export function enderecoDe(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const m = /<([^>]+)>/.exec(valor);
  const e = (m ? m[1]! : valor).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(e) ? e : null;
}
