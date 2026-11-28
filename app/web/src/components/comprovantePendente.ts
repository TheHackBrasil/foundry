import type { EstadoEntrega } from '../../../shared/entrega.ts';

export const DOCUMENTO_PROBATORIO_PENDENTE_VINCULO = 'existe documento no pedido, ainda não vinculado/validado neste caso';

type FatosComprovante = Pick<EstadoEntrega, 'comprovada' | 'documentoProbatorioPendenteVinculo'>;

export type SituacaoComprovante = 'comprovada' | 'documento_pendente_vinculo' | 'nao_registrada';

export function situacaoComprovante(entrega: FatosComprovante): SituacaoComprovante {
  if (entrega.comprovada) return 'comprovada';
  if (entrega.documentoProbatorioPendenteVinculo) return 'documento_pendente_vinculo';
  return 'nao_registrada';
}

export function textoAlertaComprovantePendente(
  entrega: Pick<EstadoEntrega, 'comprovantePendente' | 'documentoProbatorioPendenteVinculo'>,
): string | null {
  if (!entrega.comprovantePendente) return null;
  if (entrega.documentoProbatorioPendenteVinculo) {
    return `Entrega declarada com comprovante pendente: ${DOCUMENTO_PROBATORIO_PENDENTE_VINCULO}.`;
  }
  return 'Entrega declarada com comprovante pendente.';
}

export function textoSituacaoDocumentoProbatorio(documentoProbatorioPendenteVinculo: boolean): string {
  if (documentoProbatorioPendenteVinculo) {
    return 'Existe documento no pedido, ainda não vinculado/validado neste caso. Selecione esse documento para validação.';
  }
  return 'A entrega declarada continua com comprovante pendente até que um documento de entrega recebido neste pedido seja validado por uma pessoa.';
}
