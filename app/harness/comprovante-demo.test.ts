import { describe, expect, it } from 'vitest';

import { avaliarConclusaoEntrega } from './comprovante-demo.js';
import { CONTRATO_DECISAO_OPERACIONAL_ESPERADO } from './portas-demo.js';

describe('invariante de entrega sem comprovante', () => {
  it('declaracao de entrega nao sana a falta de comprovante', () => {
    const r = avaliarConclusaoEntrega({ entregaDeclarada: true, comprovanteValidoVinculado: false });
    expect(r.permitida).toBe(false);
    expect(r.motivos).toContain('declaracao_nao_substitui_comprovante');
  });

  it('ciencia de setor nao conclui fato fisico', () => {
    const r = avaliarConclusaoEntrega({ cienciaSetor: true, comprovanteValidoVinculado: false });
    expect(r.permitida).toBe(false);
    expect(r.motivos).toContain('ciencia_nao_conclui_fato_fisico');
  });

  it('comprovante valido vinculado permite conclusao com evidencia', () => {
    expect(avaliarConclusaoEntrega({ comprovanteValidoVinculado: true }).permitida).toBe(true);
  });

  it('contrato documentado para o servidor carrega a mesma invariante', () => {
    expect(CONTRATO_DECISAO_OPERACIONAL_ESPERADO.invariantes).toContain(
      'declaracao de entrega sem comprovante valido nao fecha pendencia de comprovante',
    );
    expect(CONTRATO_DECISAO_OPERACIONAL_ESPERADO.invariantes).toContain(
      'ciencia de setor nao conclui pendencia fisica',
    );
  });
});
