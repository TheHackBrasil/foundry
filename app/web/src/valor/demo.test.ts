import { describe, expect, it } from 'vitest';
import { consumoQuota, passosDoCenario, relogioSimulado, rotuloPasso, rotuloProximaAcao } from './demo.ts';

describe('leitura do contrato da demonstração', () => {
  it('prefere passos do topo e cai para estado.passos quando o contrato aninha', () => {
    const passo = { etapa: 'cobranca', ok: true, sintetico: true as const, rotulo: 'dado sintetico de demonstracao' };
    expect(passosDoCenario({ estado: {}, proximaAcao: null, passos: [passo] })).toEqual([passo]);
    expect(passosDoCenario({ estado: { passos: [passo] }, proximaAcao: null })).toEqual([passo]);
  });

  it('não inventa título quando a próxima ação é objeto parcial', () => {
    expect(rotuloProximaAcao({ etapa: 'revisao' })).toBe('revisao');
    expect(rotuloProximaAcao(null)).toBe('Demonstração concluída');
  });

  it('mostra quota e relógio acelerado como simulados', () => {
    expect(consumoQuota({ passos: 30, documentos: 12 }, { consumo: { passos: 2, documentos: 1 } })).toBe('passos 2/30 · documentos 1/12');
    expect(consumoQuota({ passos: 30 }, {})).toBe('passos até 30');
    expect(relogioSimulado({ relogio: { simulado: true, fator: 10000 } })).toBe('relógio simulado, fator 10000×');
  });

  it('usa resumo real do passo sem traduzir evidência', () => {
    expect(rotuloPasso({ resumo: 'A resposta chegou.' }, 2)).toBe('A resposta chegou.');
    expect(rotuloPasso({}, 2)).toBe('Passo 3 da demonstração');
  });
});
