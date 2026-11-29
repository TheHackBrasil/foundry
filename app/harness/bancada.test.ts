// Bancada do operador (spec 0019, T040 a T042): gabarito de cada cenário,
// gate de 70% e 5% e gabarito trocado falhando. Modo de regra, sem IA.
import { describe, expect, it } from 'vitest';
import { decisorDeRegra, extratorDeRegra, rodarBancada, rodarCenario, trocarGabaritos, type Decisor } from './bancada.js';
import { CENARIOS_BANCADA } from './cenarios.js';

const AGORA = new Date('2026-11-28T15:00:00Z');

describe('bancada do operador', () => {
  it('cada cenário tem gabarito e o desfecho de regra bate com ele', async () => {
    expect(CENARIOS_BANCADA.map((c) => c.nome)).toEqual([
      'cooperativa',
      'evasiva',
      'silenciosa',
      'promessa_quebrada',
      'sem_identificacao',
      'entrega_com_ressalva',
      'resposta_parcial',
      'portal_only',
      'atraso_cascata',
    ]);
    for (const c of CENARIOS_BANCADA) {
      const r = await rodarCenario(c, decisorDeRegra, extratorDeRegra, AGORA);
      expect({ cenario: c.nome, resultado: r.resultado, correto: r.correto }).toEqual({ cenario: c.nome, resultado: c.gabarito.resultado, correto: true });
    }
  });

  it('gate passa com o gabarito certo e falha com o trocado', async () => {
    const ok = await rodarBancada(CENARIOS_BANCADA, decisorDeRegra, extratorDeRegra, { agora: AGORA, modo: 'regra' });
    expect(ok).toMatchObject({ passou: true, taxaResolucaoSemHumano: 1, taxaResolucaoErrada: 0, escaladas: 2 });
    const ruim = await rodarBancada(trocarGabaritos(CENARIOS_BANCADA), decisorDeRegra, extratorDeRegra, { agora: AGORA, modo: 'regra' });
    expect(ruim.passou).toBe(false);
  });

  it('decisor que escala tudo derruba a resolução sem humano', async () => {
    const covarde: Decisor = async () => ({ ok: true, modelo: 'teste', decisao: { acao: 'escalar', motivo: 'sempre' } });
    const r = await rodarBancada(CENARIOS_BANCADA, covarde, extratorDeRegra, { agora: AGORA, modo: 'regra' });
    expect(r.taxaResolucaoSemHumano).toBe(0);
    expect(r.passou).toBe(false);
  });
});
