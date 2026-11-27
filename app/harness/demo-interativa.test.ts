import { describe, expect, it } from 'vitest';

import { criarDemonstracaoInterativa, PEDIDO_DEMO_INTERATIVA } from './demo-interativa.js';
import { ROTULO_RELOGIO_ACELERADO } from './relogio-demo.js';

describe('demonstracao interativa valor operacional', () => {
  it('executa cobranca, resposta insuficiente, retorno, revisao e conclusao nas bordas reais', async () => {
    const demo = await criarDemonstracaoInterativa({ seed: 'teste-interativo' });
    try {
      const acoes: string[] = [];
      for (;;) {
        const acao = demo.proximaAcao();
        if (!acao) break;
        acoes.push(acao.etapa);
        const r = await demo.executarProxima();
        expect(r?.ok, r?.resumo).toBe(true);
      }

      expect(acoes).toEqual(['cobranca', 'resposta_insuficiente', 'retorno_prometido', 'revisao', 'conclusao']);
      const estado = demo.estado();
      expect(estado.concluida).toBe(true);
      expect(estado.namespace).toMatch(/^demo-teste-interativo-[a-z0-9]+-g1$/);
      expect(estado.pedidoId).toBe(PEDIDO_DEMO_INTERATIVA);
      expect(estado.passos.every((p) => p.sintetico)).toBe(true);
      expect(estado.passos.every((p) => p.rotulo === 'dado sintetico de demonstracao')).toBe(true);

      const cobranca = estado.passos.find((p) => p.etapa === 'cobranca');
      expect(cobranca?.evidencias['envelopeSmtp']).toMatchObject({ para: ['ops@transp-sim.dev'] });

      const insuficiente = estado.passos.find((p) => p.etapa === 'resposta_insuficiente');
      expect(insuficiente?.evidencias['classe']).toBe('retorno_prometido');
      expect(insuficiente?.evidencias['camposDaPromessa']).toEqual([]);

      const retorno = estado.passos.find((p) => p.etapa === 'retorno_prometido');
      expect(retorno?.relogio?.rotulo).toBe(ROTULO_RELOGIO_ACELERADO);
      expect(retorno?.relogio?.tempoRealMedido).toBe(false);
      expect(retorno?.relogio?.avancoDominioMs).toBe(13 * 3_600_000);

      const conclusao = estado.passos.find((p) => p.etapa === 'conclusao');
      expect(conclusao?.evidencias['cobrancaStatus']).toBe('respondida');
      expect(conclusao?.evidencias['revisoesPendentes']).toEqual([]);
      expect(conclusao?.evidencias['casos']).toEqual([
        expect.objectContaining({ motivo: 'sem_atualizacao', status: 'resolvido' }),
      ]);

      expect(demo.namespaceEstado().consumo).toMatchObject({ passos: 5, documentos: 1 });
      expect(demo.email.respostas.length).toBe(2);
      expect(demo.email.respostas.every((m) => m.raw.toString('utf8').includes('X-Forseti-Simulacao: harness'))).toBe(true);
    } finally {
      await demo.encerrar();
    }
  }, 20_000);

  it('recusa namespace fora da convencao demo', async () => {
    await expect(criarDemonstracaoInterativa({ seed: 'x', namespace: 'operacao-real' })).rejects.toThrow(/namespace demo invalido/);
  });
});
