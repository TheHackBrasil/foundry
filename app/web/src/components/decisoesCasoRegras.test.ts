import { describe, expect, it } from 'vitest';
import { exibirVinculoComprovante } from './decisoesCasoRegras.ts';

describe('exibirVinculoComprovante', () => {
  it('mantém o vínculo visível enquanto o caso não está resolvido', () => {
    // Preparação
    const abertos = ['aberto', 'atribuido', 'contestado'] as const;

    // Ação
    const visibilidades = abertos.map((status) => exibirVinculoComprovante(status));

    // Verificação
    expect(visibilidades).toEqual([true, true, true]);
  });

  it('oculta o vínculo quando o caso está resolvido', () => {
    // Preparação
    const status = 'resolvido' as const;

    // Ação
    const visivel = exibirVinculoComprovante(status);

    // Verificação
    expect(visivel).toBe(false);
  });

  it('oculta o vínculo assim que a prova é vinculada, antes da recarga do detalhe', () => {
    // Preparação
    const status = 'aberto' as const;
    const vinculadoNestaInteracao = true;

    // Ação
    const visivel = exibirVinculoComprovante(status, vinculadoNestaInteracao);

    // Verificação
    expect(visivel).toBe(false);
  });

  it('oculta o vínculo quando a projeção já reconhece comprovação neste caso', () => {
    // Preparação
    const status = 'atribuido' as const;
    const entregaComprovada = true;

    // Ação
    const visivel = exibirVinculoComprovante(status, false, entregaComprovada);

    // Verificação
    expect(visivel).toBe(false);
  });
});
