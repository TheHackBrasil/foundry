// API server-side da demo (spec 0020): namespace canonico, sessao criada pelo
// servidor, passos sinteticos com relogio rotulado e reset append-only.

import { describe, expect, it } from 'vitest';
import { criarNamespaceDemo, ROTULO_SINTETICO_DEMO } from '../shared/namespaces.js';
import { PEDIDO_DEMO_INTERATIVA } from '../harness/demo-interativa.js';
import { createLiteDb } from './db.js';
import { buildServer } from './index.js';

function cookieDaResposta(res: { headers: Record<string, unknown> }): string {
  const bruto = res.headers['set-cookie'];
  const linha = Array.isArray(bruto) ? bruto[0] : bruto;
  expect(typeof linha).toBe('string');
  return String(linha).split(';')[0]!;
}

async function servidorDemo() {
  const db = await createLiteDb();
  const r = await buildServer(db);
  return {
    ...r,
    async fechar() {
      await r.app.close();
    },
  };
}

describe('api demo server-side', () => {
  it('recusa namespace forjado ou apenas bem formado como sessao', async () => {
    const srv = await servidorDemo();
    try {
      const forjado = criarNamespaceDemo('forjado');
      const res = await srv.app.inject({
        method: 'GET',
        url: '/api/demo/cenario',
        headers: { cookie: `foundry_ws=${forjado}` },
      });
      expect(res.statusCode).toBe(200);
      expect((res.json() as { ausente?: boolean }).ausente).toBe(true);
      const cookie = cookieDaResposta(res);
      expect(cookie.startsWith('foundry_ws=demo-')).toBe(false);
    } finally {
      await srv.fechar();
    }
  });

  it('cria sessao e cenario com rotulos sinteticos, executa um passo por vez e reseta geracao', async () => {
    const srv = await servidorDemo();
    try {
      const sessaoRes = await srv.app.inject({
        method: 'POST',
        url: '/api/demo/sessoes',
        payload: { seed: 'costura' },
      });
      expect(sessaoRes.statusCode).toBe(200);
      const sessao = sessaoRes.json() as { namespace: string; rotulo: string; quota: { passos: number }; sintetico: boolean };
      expect(sessao.namespace).toMatch(/^demo-costura-[a-z0-9]+-g1$/);
      expect(sessao.rotulo).toBe(ROTULO_SINTETICO_DEMO);
      expect(sessao.sintetico).toBe(true);
      expect(sessao.quota.passos).toBeGreaterThan(0);
      const cookie = cookieDaResposta(sessaoRes);
      expect(cookie).toBe(`foundry_ws=${sessao.namespace}`);

      const cenarioRes = await srv.app.inject({ method: 'POST', url: '/api/demo/cenarios', headers: { cookie } });
      expect(cenarioRes.statusCode).toBe(200);
      const cenario = cenarioRes.json() as {
        estado: { cenario: { namespace: string; etapaAtual: string } ; consumo: { documentos: number } };
        proximaAcao: { etapa: string };
        sintetico: boolean;
      };
      expect(cenario.sintetico).toBe(true);
      expect(cenario.estado.cenario.namespace).toBe(sessao.namespace);
      expect(cenario.estado.cenario.etapaAtual).toBe('cobranca');
      expect(cenario.proximaAcao.etapa).toBe('cobranca');
      expect(cenario.estado.consumo.documentos).toBe(1);

      const passos: Array<Record<string, unknown>> = [];
      for (let i = 0; i < 5; i += 1) {
        const avanco = await srv.app.inject({ method: 'POST', url: '/api/demo/cenario/avancar', headers: { cookie } });
        expect(avanco.statusCode).toBe(200);
        const corpo = avanco.json() as {
          passo: Record<string, unknown>;
          proximaAcao: unknown;
          estado: { consumo: { passos: number; eventos: number } };
          sintetico: boolean;
        };
        expect(corpo.sintetico).toBe(true);
        expect(corpo.passo['sintetico']).toBe(true);
        expect(corpo.passo['rotulo']).toBe(ROTULO_SINTETICO_DEMO);
        passos.push(corpo.passo);
      }
      expect(passos.map((p) => p['etapa'])).toEqual([
        'cobranca',
        'resposta_insuficiente',
        'retorno_prometido',
        'revisao',
        'conclusao',
      ]);
      const retorno = passos[2]!;
      const relogio = retorno['relogio'] as Record<string, unknown>;
      expect(relogio['modo']).toBe('acelerado');
      expect(relogio['tempoRealMedido']).toBe(false);
      expect(String(relogio['rotulo'])).toContain('nao e tempo real medido');
      expect(passos[4]!['ok']).toBe(true);
      const cenarioGet = await srv.app.inject({ method: 'GET', url: '/api/demo/cenario', headers: { cookie } });
      expect(cenarioGet.statusCode).toBe(200);
      expect((cenarioGet.json() as { passos: unknown[] }).passos).toHaveLength(5);

      const metricasRes = await srv.app.inject({ method: 'GET', url: '/api/metricas-operacionais', headers: { cookie } });
      expect(metricasRes.statusCode).toBe(200);
      const metricas = metricasRes.json() as {
        workspace: { incluirDemonstracao: boolean };
        metricas: Array<{ codigo: string; workspace: { origens: Record<string, number> } }>;
      };
      expect(metricas.workspace.incluirDemonstracao).toBe(true);
      const trabalho = metricas.metricas.find((m) => m.codigo === 'trabalho_automatico')!;
      expect(trabalho.workspace.origens['demonstracao']).toBeGreaterThan(0);

      const eventosAntes = await srv.store.paraWorkspace(sessao.namespace).eventosDoPedido(PEDIDO_DEMO_INTERATIVA);
      expect(eventosAntes.length).toBeGreaterThan(0);
      const reset = await srv.app.inject({ method: 'POST', url: '/api/demo/reset', headers: { cookie } });
      expect(reset.statusCode).toBe(200);
      const resetado = reset.json() as { namespace: string; estado: { namespaceAnterior: string; geracao: number }; sintetico: boolean };
      expect(resetado.namespace).toBe(sessao.namespace.replace(/-g1$/, '-g2'));
      expect(resetado.estado.namespaceAnterior).toBe(sessao.namespace);
      expect(resetado.estado.geracao).toBe(2);
      expect(resetado.sintetico).toBe(true);
      expect((await srv.store.paraWorkspace(sessao.namespace).eventosDoPedido(PEDIDO_DEMO_INTERATIVA)).length).toBe(eventosAntes.length);
      expect(await srv.store.paraWorkspace(resetado.namespace).eventosDoPedido(PEDIDO_DEMO_INTERATIVA)).toHaveLength(0);

      const repetido = await srv.app.inject({ method: 'POST', url: '/api/demo/reset', headers: { cookie } });
      expect(repetido.statusCode).toBe(409);
    } finally {
      await srv.fechar();
    }
  }, 20_000);

  it('rejeita seed invalida e nao transforma formato solto em sessao demo', async () => {
    const srv = await servidorDemo();
    try {
      const ruim = await srv.app.inject({ method: 'POST', url: '/api/demo/sessoes', payload: { seed: 'x'.repeat(65) } });
      expect(ruim.statusCode).toBe(400);
      const a = await srv.app.inject({ method: 'POST', url: '/api/demo/sessoes', payload: { seed: 'mesma' } });
      const b = await srv.app.inject({ method: 'POST', url: '/api/demo/sessoes', payload: { seed: 'mesma' } });
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
      expect((a.json() as { namespace: string }).namespace).not.toBe((b.json() as { namespace: string }).namespace);
      const solto = await srv.app.inject({
        method: 'GET',
        url: '/api/demo/cenario',
        headers: { cookie: 'foundry_ws=demo-qualquer-coisa' },
      });
      expect(solto.statusCode).toBe(200);
      expect((solto.json() as { ausente?: boolean }).ausente).toBe(true);
    } finally {
      await srv.fechar();
    }
  });
});
