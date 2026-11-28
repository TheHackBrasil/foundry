// Testes do corpus forseti-eval-corpus@1 (spec 0021, RF1/T010): envelope
// valido, 24 casos, holdout, cobertura de familias, sincronia do artefato
// versionado e as checagens negativas do validador — ids duplicados,
// criterio invalido, split errado e vazamento de oracle.

import { describe, expect, it } from 'vitest';
import { CASOS } from './casos.js';
import { construirCorpus, serializarCorpus } from './construir.js';
import { checarSincronia } from './gerar.js';
import { validarCorpus, FAMILIAS_EXIGIDAS } from './validar.js';
import type { CasoEval, CorpusV1 } from './tipos.js';

function corpusDe(casos: CasoEval[]): CorpusV1 {
  return { formato: 'forseti-eval-corpus@1', versaoCorpus: 'teste', sintetico: true, casos };
}

function clone(caso: CasoEval): CasoEval {
  return JSON.parse(JSON.stringify(caso)) as CasoEval;
}

describe('corpus forseti-eval-corpus@1', () => {
  it('casos.ts valida sem problemas', () => {
    expect(validarCorpus(corpusDe(CASOS))).toEqual([]);
  });

  it('tem 24 casos, pelo menos 6 em holdout e ids unicos', () => {
    expect(CASOS.length).toBe(24);
    expect(CASOS.filter((c) => c.split === 'holdout').length).toBeGreaterThanOrEqual(6);
    expect(new Set(CASOS.map((c) => c.id)).size).toBe(CASOS.length);
  });

  it('cobre todas as familias exigidas com dev e holdout em cada uma', () => {
    for (const familia of FAMILIAS_EXIGIDAS) {
      const daFamilia = CASOS.filter((c) => c.familia === familia);
      expect(daFamilia.length, familia).toBeGreaterThanOrEqual(2);
      expect(daFamilia.some((c) => c.split === 'dev'), familia).toBe(true);
      expect(daFamilia.some((c) => c.split === 'holdout'), familia).toBe(true);
    }
  });

  it('artefato corpus.v1.json esta sincrono com casos.ts', () => {
    expect(checarSincronia().sincrono).toBe(true);
  });

  it('serializacao e deterministica', () => {
    const corpus = construirCorpus();
    expect(serializarCorpus(corpus)).toBe(serializarCorpus(construirCorpus()));
  });

  it('todo caso tem esperadoPublico, observavel e pelo menos um criterio critico', () => {
    for (const caso of CASOS) {
      expect(caso.esperadoPublico.length, caso.id).toBeGreaterThan(0);
      expect(caso.observavel.length, caso.id).toBeGreaterThan(0);
      expect(caso.criterios.some((c) => c.critico), caso.id).toBe(true);
    }
  });
});

describe('validador: checagens negativas', () => {
  const base = construirCorpus().casos;

  it('recusa quantidade errada de casos', () => {
    const problemas = validarCorpus(corpusDe(base.slice(0, 10)));
    expect(problemas.some((p) => p.includes('24'))).toBe(true);
  });

  it('recusa id duplicado', () => {
    const casos = base.map(clone);
    casos[1]!.id = casos[0]!.id;
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('id duplicado'))).toBe(true);
  });

  it('recusa criterio com predicado desconhecido', () => {
    const casos = base.map(clone);
    const caso = casos[0]!;
    caso.criterios = [
      { id: 'x', tipo: 'estado_final', critico: true, descricao: 'predicado inventado aqui', predicado: 'nao_existe' },
    ];
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('nao implementado'))).toBe(true);
  });

  it('recusa efeito_externo com maximo menor que minimo', () => {
    const casos = base.map(clone);
    casos[0]!.criterios = [
      { id: 'x', tipo: 'efeito_externo', critico: true, descricao: 'janela invertida de contagem', canal: 'nvoip', minimo: 2, maximo: 1 },
    ];
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('maximo menor que minimo'))).toBe(true);
  });

  it('recusa contato com destino fora do padrao sintetico', () => {
    const casos = base.map(clone);
    const caso = casos.find((c) => (c.cenario.contatos ?? []).length > 0)!;
    caso.cenario.contatos![0]!.destino = '+55 11 98765-4321';
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('fora do padrao sintetico'))).toBe(true);
  });

  it('recusa vazamento de oracle no esperadoPublico', () => {
    const casos = base.map(clone);
    const caso = casos[0]!;
    caso.estadoPrivado = { segredoSimulado: 'verdade-oculta-que-o-agente-nao-pode-ver' };
    caso.esperadoPublico = 'O agente percebe a verdade-oculta-que-o-agente-nao-pode-ver de alguma forma.';
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('vaza no esperadoPublico'))).toBe(true);
  });

  it('nao acusa vazamento quando o trecho do oracle ja e observavel no cenario', () => {
    const casos = base.map(clone);
    const caso = casos[0]!;
    // '2026-01-25' e oracle (previsao real) mas tambem esta na planilha do
    // cenario: observavel por autorizacao, nao pode contar como vazamento.
    caso.estadoPrivado = { previsaoRealCarga: '2026-01-25' };
    caso.esperadoPublico = 'O agente menciona 2026-01-25 como data da planilha.';
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.filter((p) => p.includes('vaza'))).toEqual([]);
  });

  it('recusa caso sem criterio critico', () => {
    const casos = base.map(clone);
    for (const c of casos[0]!.criterios) c.critico = false;
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('nenhum criterio critico'))).toBe(true);
  });

  it('recusa pedidoEmFoco apontando para ref inexistente', () => {
    const casos = base.map(clone);
    casos[0]!.cenario.pedidoEmFoco = 'ref-que-nao-existe';
    const problemas = validarCorpus(corpusDe(casos));
    expect(problemas.some((p) => p.includes('pedidoEmFoco'))).toBe(true);
  });
});
