import { describe, expect, it } from 'vitest';
import {
  DOCUMENTO_PROBATORIO_PENDENTE_VINCULO,
  situacaoComprovante,
  textoAlertaComprovantePendente,
  textoSituacaoDocumentoProbatorio,
} from './comprovantePendente.ts';

describe('situacaoComprovante', () => {
  it('prioriza comprovação validada sobre documento pendente de vínculo', () => {
    // Preparação
    const entrega = { comprovada: true, documentoProbatorioPendenteVinculo: false };

    // Ação
    const situacao = situacaoComprovante(entrega);

    // Verificação
    expect(situacao).toBe('comprovada');
  });

  it('distingue documento do pedido ainda não vinculado de ausência de registro', () => {
    // Preparação
    const comDocumento = { comprovada: false, documentoProbatorioPendenteVinculo: true };
    const semDocumento = { comprovada: false, documentoProbatorioPendenteVinculo: false };

    // Ação
    const situacoes = [situacaoComprovante(comDocumento), situacaoComprovante(semDocumento)];

    // Verificação
    expect(situacoes).toEqual(['documento_pendente_vinculo', 'nao_registrada']);
  });
});

describe('textoAlertaComprovantePendente', () => {
  it('explicita documento existente no pedido quando ele ainda não foi validado no caso', () => {
    // Preparação
    const entrega = { comprovantePendente: true, documentoProbatorioPendenteVinculo: true };

    // Ação
    const texto = textoAlertaComprovantePendente(entrega);

    // Verificação
    expect(texto).toContain(DOCUMENTO_PROBATORIO_PENDENTE_VINCULO);
    expect(texto).not.toContain('não registrado');
  });

  it('some quando não há comprovante pendente', () => {
    // Preparação
    const entrega = { comprovantePendente: false, documentoProbatorioPendenteVinculo: false };

    // Ação
    const texto = textoAlertaComprovantePendente(entrega);

    // Verificação
    expect(texto).toBeNull();
  });
});

describe('textoSituacaoDocumentoProbatorio', () => {
  it('orienta a seleção do documento existente sem chamá-lo de prova validada', () => {
    // Preparação
    const pendenteVinculo = true;

    // Ação
    const texto = textoSituacaoDocumentoProbatorio(pendenteVinculo);

    // Verificação
    expect(texto).toContain('Existe documento no pedido, ainda não vinculado/validado neste caso');
    expect(texto).toContain('Selecione esse documento');
    expect(texto).not.toContain('Nenhum documento');
  });

  it('não afirma existência de documento quando ainda não há candidato probatório', () => {
    // Preparação
    const pendenteVinculo = false;

    // Ação
    const texto = textoSituacaoDocumentoProbatorio(pendenteVinculo);

    // Verificação
    expect(texto).not.toContain('Existe documento no pedido');
    expect(texto).toContain('comprovante pendente');
  });
});
