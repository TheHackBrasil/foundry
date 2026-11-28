import { describe, expect, it } from 'vitest';
import { validarCorrecaoExtracao } from './correcaoExtracao.js';

describe('validação da correção de extração', () => {
  it('normaliza data brasileira, preserva originais e aceita número suportado', () => {
    const r = validarCorrecaoExtracao(
      { previsaoEntrega: '25/01/2026', volumes: '12' },
      { previsaoEntrega: '2026-01-20', volumes: 10, status: 'emitida' },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.correcao.campos['previsaoEntrega']).toBe('2026-01-25');
      expect(r.correcao.campos['volumes']).toBe(12);
      expect(r.correcao.originais).toEqual({ previsaoEntrega: '2026-01-20', volumes: 10 });
      expect(r.correcao.campos['status']).toBe('emitida');
    }
  });

  it('rejeita campo não extraído, tipo inválido e ausência de mudança', () => {
    expect(validarCorrecaoExtracao({ pesoTotal: 10 }, {}).ok).toBe(false);
    expect(validarCorrecaoExtracao({ volumes: -1 }, { volumes: 10 }).ok).toBe(false);
    expect(validarCorrecaoExtracao({ volumes: 10 }, { volumes: 10 }).ok).toBe(false);
  });

  it('rejeita data de calendário impossível e volumes fracionários', () => {
    const base = { previsaoEntrega: '2026-01-20', volumes: 10 };
    const dataImpossivel = validarCorrecaoExtracao({ previsaoEntrega: '2026-99-99' }, base);
    expect(dataImpossivel.ok).toBe(false);
    const bissextoInvalido = validarCorrecaoExtracao({ previsaoEntrega: '29/02/2027' }, base);
    expect(bissextoInvalido.ok).toBe(false);
    const fracionario = validarCorrecaoExtracao({ volumes: 2.6 }, base);
    expect(fracionario.ok).toBe(false);
    if (fracionario.ok) expect.unreachable();
    if (!fracionario.ok) expect(fracionario.erro).toContain('inteiro');
  });
});
