// Decide o fim de um envio multi-arquivo sem depender do estado assíncrono
// do React: rejeição segura a navegação para o feedback não sumir com o modal.

export interface ResumoPosEnvio {
  primeiroPedidoId: string | null;
  primeiraRevisao: { id: number; nome: string } | null;
  houveRejeicao: boolean;
}

export type AcaoPosEnvio =
  | { tipo: 'abrir-pedido'; pedidoId: string }
  | { tipo: 'abrir-revisao'; revisaoId: number; nomeArquivo: string }
  | { tipo: 'reter-feedback'; pedidoId: string | null }
  | { tipo: 'nenhuma' };

export function decidirAcaoPosEnvio(resumo: ResumoPosEnvio): AcaoPosEnvio {
  if (resumo.houveRejeicao) return { tipo: 'reter-feedback', pedidoId: resumo.primeiroPedidoId };
  if (resumo.primeiroPedidoId) return { tipo: 'abrir-pedido', pedidoId: resumo.primeiroPedidoId };
  if (resumo.primeiraRevisao) {
    return {
      tipo: 'abrir-revisao',
      revisaoId: resumo.primeiraRevisao.id,
      nomeArquivo: resumo.primeiraRevisao.nome,
    };
  }
  return { tipo: 'nenhuma' };
}
