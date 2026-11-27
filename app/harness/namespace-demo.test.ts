import { describe, expect, it } from 'vitest';

import { createLiteDb } from '../server/db.js';
import { CanalSSE } from '../server/sse.js';
import { LedgerStore } from '../server/store.js';
import type { Caso } from '../shared/model.js';
import { metricasPorOrigem, origemDoWorkspace, separarCasosPorOrigem } from './metricas-demo.js';
import { criarPortasDemonstracao } from './portas-demo.js';
import {
  analisarNamespaceDemo,
  CONTRATO_SERVIDOR_NAMESPACE_DEMO,
  criarControladorNamespacesDemo,
  criarNamespaceDemo,
  namespaceResetado,
  QUOTA_DEMO_PADRAO,
  workspacePermiteAdaptadorReal,
} from './namespace-demo.js';

function caso(id: string, workspaceId?: string): Caso {
  return {
    id,
    pedidoId: `p-${id}`,
    origem: 'pendencia',
    origemSeq: 1,
    status: 'aberto',
    pendencia: { motivo: 'sem_atualizacao' },
    abertoEm: '2026-01-01T00:00:00.000Z',
    ciclos: 0,
    ...(workspaceId === undefined ? {} : { workspaceId }),
  };
}

describe('namespace sintetico da demonstracao', () => {
  it('cria namespace deterministico, valido e explicitamente rotulado como demo', () => {
    const a = criarNamespaceDemo('coleta inicial');
    const b = criarNamespaceDemo('coleta inicial');
    const c = criarNamespaceDemo('outra coleta');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^demo-coleta-inicial-[a-z0-9]+-g1$/);
    expect(analisarNamespaceDemo(a)).toMatchObject({ valido: true, motivos: [], geracao: 1 });
  });

  it('reset cria geracao nova sem apagar ou reutilizar a anterior', () => {
    const ctl = criarControladorNamespacesDemo();
    const original = ctl.criar('coleta');
    ctl.consumir(original.namespace, 'passos', 2);
    const seguinte = ctl.resetar(original.namespace);

    expect(seguinte.namespace).toBe(namespaceResetado(original.namespace));
    expect(seguinte.geracao).toBe(2);
    expect(ctl.estado(original.namespace)?.substituidoPor).toBe(seguinte.namespace);
    expect(ctl.estado(original.namespace)?.consumo.passos).toBe(2);
    expect(() => ctl.consumir(original.namespace, 'passos')).toThrow(/resetado/);
    expect(() => ctl.resetar(original.namespace)).toThrow(/ja foi resetado/);
  });

  it('quota local bloqueia excesso e nao depende de apagar dados', () => {
    const ctl = criarControladorNamespacesDemo({ ...QUOTA_DEMO_PADRAO, passos: 2 });
    const ns = ctl.criar('quota').namespace;
    ctl.consumir(ns, 'passos');
    ctl.consumir(ns, 'passos');
    expect(() => ctl.consumir(ns, 'passos')).toThrow(/quota demo excedida/);
  });

  it('wildcard de operador nunca habilita adaptador real para namespace demo', () => {
    const demo = criarNamespaceDemo('wildcard');
    expect(workspacePermiteAdaptadorReal(['*'], demo)).toBe(false);
    expect(workspacePermiteAdaptadorReal(['*'], 'demo-malformado')).toBe(false);
    expect(workspacePermiteAdaptadorReal(['*'], 'operacao-real')).toBe(true);
    expect(workspacePermiteAdaptadorReal([], 'operacao-real')).toBe(false);
    expect(workspacePermiteAdaptadorReal(['operacao-real'], 'operacao-real')).toBe(true);
    expect(CONTRATO_SERVIDOR_NAMESPACE_DEMO.regras).toContain(
      'OPERADOR_WORKSPACES=* habilita workspaces reais, mas nunca habilita adaptadores reais para demo-*',
    );
  });

  it('rejeita namespace fora da convencao no controlador', () => {
    expect(analisarNamespaceDemo('operacao-real').valido).toBe(false);
    expect(analisarNamespaceDemo('demo-sem-geracao').valido).toBe(false);
    expect(analisarNamespaceDemo('demo-a-g1').valido).toBe(false);
    expect(() => namespaceResetado('operacao-real')).toThrow(/invalido/);
  });

  it('portas da demonstracao nao montam sobre workspace operacional', async () => {
    const db = await createLiteDb();
    try {
      const store = new LedgerStore(db, 'operacao-real');
      expect(() =>
        criarPortasDemonstracao({
          store,
          canal: new CanalSSE(),
          smtpCfg: { host: '127.0.0.1', port: 2525, from: 'sistema@forseti.local', dominio: 'forseti.local', timeoutMs: 1000 },
          depsResposta: { extrator: async () => null },
        }),
      ).toThrow(/exigem namespace demo/);
    } finally {
      await db.close();
    }
  });
});

describe('metricas separadas por origem', () => {
  it('classifica real, demo, seed e desconhecida sem misturar contagens', () => {
    const demo = criarNamespaceDemo('metricas');
    expect(origemDoWorkspace(demo)).toBe('demonstracao');
    expect(origemDoWorkspace('seed')).toBe('seed_publica');
    expect(origemDoWorkspace('operacao')).toBe('real');
    expect(origemDoWorkspace(undefined)).toBe('desconhecida');

    const grupos = separarCasosPorOrigem([
      caso('real-1', 'operacao'),
      caso('demo-1', demo),
      caso('seed-1', 'seed'),
      caso('sem-origem'),
    ]);
    expect(grupos.real.map((c) => c.id)).toEqual(['real-1']);
    expect(grupos.demonstracao.map((c) => c.id)).toEqual(['demo-1']);
    expect(grupos.seed_publica.map((c) => c.id)).toEqual(['seed-1']);
    expect(grupos.desconhecida.map((c) => c.id)).toEqual(['sem-origem']);
  });

  it('devolve drill-down por origem e denominador separado', () => {
    const demo = criarNamespaceDemo('metricas');
    const linhas = metricasPorOrigem(
      [caso('real-1', 'operacao'), caso('demo-1', demo)],
      { real: 10, demonstracao: 2 },
    );
    const real = linhas.find((l) => l.origem === 'real');
    const demonstracao = linhas.find((l) => l.origem === 'demonstracao');
    expect(real?.metricas.totalPedidos).toBe(10);
    expect(real?.metricas.taxaExcecao).toBeCloseTo(0.1);
    expect(demonstracao?.metricas.totalPedidos).toBe(2);
    expect(demonstracao?.metricas.taxaExcecao).toBeCloseTo(0.5);
    expect(demonstracao?.casos).toEqual([{ casoId: 'demo-1', pedidoId: 'p-demo-1', origemSeq: 1 }]);
  });
});
