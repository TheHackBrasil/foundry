// Rótulos do trabalho do operador (specs 0019 e 0020), em português de
// operação. Servidor (e-mails ao analista) e web (painel) usam os mesmos.

const ROTULO_MOTIVO: Record<string, string> = {
  escalado_pelo_operador: 'o operador decidiu escalar',
  escada_esgotada: 'acabaram os canais',
  politica: 'a política barrou o contato',
  contato_incerto: 'o fornecedor não confirmou o envio',
  contato_falhou: 'o contato falhou',
  sem_aprovacao: 'o plano não foi aprovado no prazo',
  optout: 'a transportadora pediu para não ser contatada',
  alerta: 'a transportadora relatou um alerta (avaria, sinistro, recusa ou retenção)',
  pedido_de_compromisso: 'a transportadora pediu um compromisso (prazo, multa ou pagamento)',
  documento_diverge: 'o comprovante não confirma a declaração',
};

export function rotuloMotivoEscalada(motivo: string): string {
  return ROTULO_MOTIVO[motivo] ?? motivo.replace(/_/g, ' ');
}

const ROTULO_CANAL: Record<string, string> = {
  email: 'e-mail',
  whatsapp: 'WhatsApp',
  ligacao: 'ligação',
  portal: 'portal da transportadora',
};

export function rotuloDecisao(acao: string, canal?: string): string {
  if (acao === 'cobrar') return `Cobrar por ${ROTULO_CANAL[canal ?? ''] ?? canal ?? 'canal'}`;
  if (acao === 'aguardar') return 'Aguardar a resposta';
  if (acao === 'escalar') return 'Escalar para você';
  if (acao === 'responder') return 'Responder na conversa';
  if (acao === 'consultar_portal') return 'Consultar no portal';
  return acao.replace(/_/g, ' ');
}
