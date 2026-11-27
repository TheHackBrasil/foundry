// T023: relatorio exportavel — JSONL com runId, cenario, seed, commit,
// esperado, observado, evidencias e rotulo de dado sintetico em toda linha.

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { iniciarRelatorio, FORMATO_RELATORIO } from './relatorio.js';

describe('relatorio exportavel', () => {
  it('exporta JSONL com verificacao e resumo rotulados', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rel-'));
    const caminho = join(dir, 'run.jsonl');
    const r = iniciarRelatorio({
      runId: 'sim-x-1',
      cenario: 'cooperativa',
      seed: 's1',
      namespace: 'ws-1',
      commit: 'abc1234',
      esperado: [{ nome: 'previsao', esperado: 'claim com previsaoEntrega' }],
      inicioIso: '2026-02-10T12:00:00Z',
    });
    r.marcar('cobranca enviada');
    r.verificar({
      nome: 'previsao',
      esperado: 'claim com previsaoEntrega',
      ok: true,
      observado: 'status_declarado gravado com previsaoEntrega=2026-02-15',
      evidencias: [{ tipo: 'evento', ref: 'seq=9' }],
    });
    r.exportar(caminho, '2026-02-10T12:05:00Z');
    const linhas = readFileSync(caminho, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(linhas).toHaveLength(2);
    const [v, resumo] = linhas as [Record<string, unknown>, Record<string, unknown>];
    for (const l of linhas) {
      expect(l['formato']).toBe(FORMATO_RELATORIO);
      expect(l['sintetico']).toBe(true); // rotulo explicito de dado sintetico
      expect(l['runId']).toBe('sim-x-1');
      expect(l['cenario']).toBe('cooperativa');
      expect(l['seed']).toBe('s1');
      expect(l['commit']).toBe('abc1234');
    }
    expect(v['tipo']).toBe('verificacao');
    expect(v['ok']).toBe(true);
    expect((v['evidencias'] as unknown[]).length).toBe(1);
    expect(resumo['tipo']).toBe('resumo');
    expect(resumo['aprovadas']).toBe(1);
    expect(resumo['fimIso']).toBe('2026-02-10T12:05:00Z');
    expect((resumo['eventos'] as { descricao: string }[])[0]!.descricao).toBe('cobranca enviada');
  });
});
