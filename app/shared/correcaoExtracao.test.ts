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
});
