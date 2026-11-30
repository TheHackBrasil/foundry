export type DestinoComandoAssistente = 'proposta_mandato' | 'assistente';

// Perguntas explicativas sobre mandatos devem seguir para o assistente responder,
// mesmo quando mencionam verbos como "criar" ou "ativar" em dúvidas ("Como criar...").
const RE_PERGUNTA_EXPLICATIVA_MANDATO =
  /^\s*(o\s+que\s+(e|sao|significa)|como\s+(funciona\w*|funcionar\w*|e|sao|posso|faco|fazer|propor|criar|gerar|montar|abrir|configurar|ativar)|qual\s+(e|a\s+diferenca)|quais\s+sao|para\s+que\s+serve\w*|por\s+que|quando\s+(usar|propor|criar|ativar)|expliqu\w*|explic\w*|me\s+explic\w*|o\s+que\s+significa)\b|\b(expliqu\w*|explic\w*|o\s+que\s+e|como\s+funciona\w*|significado\s+de|diferenca\s+entre)\b/;

// Exige verbo explícito de criação/configuração junto a "mandato".
const RE_ACAO_MANDATO =
  /\b(propor|proponha|propoe|criar|crie|gerar|gere|montar|monte|abrir|abra|configurar|configure|ativar|ative)\b[\s\S]{0,60}\bmandat\w*/;

function normalizarComando(comando: string): string {
  return comando
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function ehIntencaoProporMandato(comando: string): boolean {
  const normalizado = normalizarComando(comando);
  if (!normalizado) return false;
  if (RE_PERGUNTA_EXPLICATIVA_MANDATO.test(normalizado)) return false;
  return RE_ACAO_MANDATO.test(normalizado);
}

export function classificarDestinoComando(comando: string): DestinoComandoAssistente {
  return ehIntencaoProporMandato(comando) ? 'proposta_mandato' : 'assistente';
}

export async function despacharComandoAssistente(
  comando: string,
  destinos: {
    proporMandato: (comandoLimpo: string) => Promise<void> | void;
    enviarAssistente: (comandoLimpo: string) => Promise<void> | void;
  },
): Promise<DestinoComandoAssistente> {
  const limpo = comando.trim();
  const destino = classificarDestinoComando(limpo);
  if (destino === 'proposta_mandato') {
    await destinos.proporMandato(limpo);
  } else {
    await destinos.enviarAssistente(limpo);
  }
  return destino;
}
