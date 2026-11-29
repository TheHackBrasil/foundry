// Rótulos puros da camada de dados do backoffice (spec 0021): o texto que o
// cartão de sugestão mostra e a data curta das decididas.

import { describe, expect, it } from 'vitest';
import { dataCurta, descreverAjuste, type SugestaoOperador } from './admin-api.ts';

const base: SugestaoOperador = {
  id: 'jsl:canalInicial',
  transportadora: 'JSL',
  tipo: 'canalInicial',
  ajuste: { canalInicial: 'ligacao' },
  status: 'pendente',
};

describe('descreverAjuste', () => {
  it('canal inicial nomeia o canal e a transportadora', () => {
    expect(descreverAjuste(base)).toBe('Começar pela ligação ao contatar JSL.');
    expect(descreverAjuste({ ...base, ajuste: { canalInicial: 'portal' } })).toContain('portal');
    expect(descreverAjuste({ ...base, ajuste: { canalInicial: 'email' } })).toContain('e-mail');
  });

  it('janela preferida nomeia a faixa', () => {
    const j: SugestaoOperador = { ...base, id: 'jsl:janelaPreferida', tipo: 'janelaPreferida', ajuste: { janelaPreferida: 'tarde' } };
    expect(descreverAjuste(j)).toBe('Preferir a tarde (12h às 18h) ao contatar JSL.');
  });

  it('decidida fora da janela da memória (ajuste vazio) cai no texto genérico', () => {
    expect(descreverAjuste({ ...base, ajuste: {}, status: 'aprovada' })).toBe('Ajuste sugerido para JSL.');
  });
});

describe('dataCurta', () => {
  it('formata dd/mm hh:mm no fuso local e cobre bordas', () => {
    const iso = '2026-11-28T00:00:00.000Z';
    const d = new Date(iso);
    const esperado = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(
      d.getHours(),
    ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    expect(dataCurta(iso)).toBe(esperado);
    expect(dataCurta(undefined)).toBe('');
    expect(dataCurta('não é data')).toBe('não é data');
  });
});
