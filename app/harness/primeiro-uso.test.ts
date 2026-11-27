import { describe, expect, it } from 'vitest';

import { criarInsumosPrimeiroUso } from './insumos-primeiro-uso.js';
import {
  criarClientePrimeiroUso,
  executarPrimeiroUsoReal,
  iniciarAppPrimeiroUso,
} from './primeiro-uso.js';

describe('primeiro uso real local', () => {
  it('usa upload HTTP, cadastro, revisao ambigua, primeira excecao e reingestao sem duplicar', async () => {
    const alvo = await iniciarAppPrimeiroUso();
    try {
      expect(alvo.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      const insumos = criarInsumosPrimeiroUso('teste-primeiro-uso');
      const r = await executarPrimeiroUsoReal(criarClientePrimeiroUso(alvo.baseUrl), insumos);

      expect(r.ok).toBe(true);
      expect(r.sintetico).toBe(true);
      expect(r.workspaceIsolado).toBe(true);
      expect(r.uploadNfe.pedidoId).toBe(insumos.nfe.chave);
      expect(r.uploadNfe.eventos).toBeGreaterThan(0);
      expect(r.contato.destino).toBe('ops@transp-sim.dev');
      expect(r.revisaoAmbigua.motivo).toBe('pedido_desconhecido');
      expect(r.revisaoAmbigua.decisao).toBe('descartado');
      expect(['volumes', 'pesoTotal']).toContain(r.primeiraExcecao.campo);
      expect(r.primeiraExcecao.status).toBe('aberto');
      expect(r.reingestaoNfe).toEqual({ eventos: 0, semDuplicacao: true });
    } finally {
      await alvo.encerrar();
    }
  }, 30_000);
});
