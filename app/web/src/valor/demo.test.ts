import { describe, expect, it } from 'vitest';
import { consumoQuota, ORDEM_ETAPAS_DEMO, passosDoCenario, relogioSimulado, ROTULO_ETAPA_DEMO, rotuloPasso, rotuloProximaAcao } from './demo.ts';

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

  it('declara as cinco etapas reais do contrato, na ordem do harness', () => {
    expect(ORDEM_ETAPAS_DEMO).toEqual(['cobranca', 'resposta_insuficiente', 'retorno_prometido', 'revisao', 'conclusao']);
    expect(ROTULO_ETAPA_DEMO.cobranca).toBe('Enviar cobrança sintética pelo SMTP local');
    expect(ROTULO_ETAPA_DEMO.resposta_insuficiente).toBe('Receber promessa sem posição e abrir revisão');
    expect(ROTULO_ETAPA_DEMO.retorno_prometido).toBe('Avançar o relógio da demo e receber o retorno');
    expect(ROTULO_ETAPA_DEMO.revisao).toBe('Descartar a promessa superada e aprovar a posição recebida');
    expect(ROTULO_ETAPA_DEMO.conclusao).toBe('Conferir cobrança respondida e caso concluído');
  });

  it('usa resumo real do passo sem traduzir evidência', () => {
    expect(rotuloPasso({ resumo: 'A resposta chegou.' }, 2)).toBe('A resposta chegou.');
    expect(rotuloPasso({}, 2)).toBe('Passo 3 da demonstração');
  });
});
