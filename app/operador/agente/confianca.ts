// Confiança composta da declaração (spec 0019, RF7). Calculada fora da IA:
// o número que o modelo dá a si mesmo não decide nada. A declaração é forte
// quando os cinco sinais estão presentes; faltando qualquer um, ela vai para
// a revisão como na spec 0018. Função pura.

export interface SinaisConfianca {
  dkim: boolean; // assinatura DKIM válida
  conversa: boolean; // In-Reply-To ou References casou com a cobrança
  remetente: boolean; // remetente é o contato a quem a cobrança foi enviada
  schema: boolean; // extração válida pelo schema, com ao menos um campo
  concordancia: boolean; // parser determinístico e extração concordam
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

// Endereço de e-mail sem nome nem caixa, para comparar remetente.
export function enderecoDe(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const m = /<([^>]+)>/.exec(valor);
  const e = (m ? m[1]! : valor).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(e) ? e : null;
}
