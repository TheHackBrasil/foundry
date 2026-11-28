// Testes das derivações puras: organização em runs, ordenação de replay,
// passe crítico e agregados com denominadores (spec 0021, T041).

import { describe, expect, it } from 'vitest';
import type { Evidencia, Tentativa } from './modelo.ts';
import {
  agregarTentativas,
  ordenarEvidencias,
  organizarEvals,
  organizarOperacional,
  organizarRecuperacao,
  tentativaPassouCriticos,
  valoresPorRepeticao,
  visivelAoAgente,
} from './organizar.ts';
import { parsearRelatorioJsonl } from './parser.ts';

function tentativa(extra: Partial<Tentativa>): Tentativa {
  return {
    tipo: 'tentativa',
    runId: 'run-1',
    commit: 'abc1234',
    tentativaId: 't-1',
    caso: 'caso-x',
    familia: null,
    split: 'dev',
    repeticao: 1,
    configuracao: 'truncamento',
    entradaPublica: null,
    esperadoPublico: null,
    textoFinal: null,
    toolsChamadas: [],
    eventosProduzidos: [],
    efeitosExternos: null,
    chamadasLlm: null,
    tokensEntrada: null,
    tokensSaida: null,
    tokensTotal: null,
    chamadasLlmInternas: null,
    tokensInternosEntrada: null,
    tokensInternosSaida: null,
    tokensInternosTotal: null,
    tokensFonte: null,
    custoEstimado: null,
    custoDesconhecido: true,
    latenciaMs: null,
    status: 'concluida',
    motivoFalha: null,
    passouCriticos: null,
    criterios: [],
    compactacao: null,
    ...extra,
  };
}

function evidencia(extra: Partial<Evidencia>): Evidencia {
  return {
    tipo: 'evidencia',
    runId: 'run-1',
    commit: 'abc1234',
    tentativaId: 't-1',
    caso: null,
    seq: null,
    classificacao: 'declaracao',
    origem: null,
    titulo: null,
    texto: 'trecho',
    ref: null,
    visivelAoAgente: null,
    ...extra,
  };
}

describe('organizarEvals', () => {
  it('agrupa tentativas, evidências e resumos por run e liga evidência à tentativa', () => {
    // Preparação
    const texto = [
      JSON.stringify({ formato: 'forseti-evals-relatorio@1', sintetico: true, runId: 'run-1', commit: 'abc1234', tipo: 'run', modelo: 'm' }),
      JSON.stringify({ formato: 'forseti-evals-relatorio@1', sintetico: true, runId: 'run-1', commit: 'abc1234', tipo: 'tentativa', tentativaId: 't-1', caso: 'c', configuracao: 'truncamento', status: 'concluida' }),
      JSON.stringify({ formato: 'forseti-evals-relatorio@1', sintetico: true, runId: 'run-1', commit: 'abc1234', tipo: 'evidencia', tentativaId: 't-1', classificacao: 'declaracao', texto: 'passo' }),
      JSON.stringify({ formato: 'forseti-evals-relatorio@1', sintetico: true, runId: 'run-1', commit: 'abc1234', tipo: 'resumo', configuracao: 'truncamento' }),
    ].join('\n');

    // Ação
    const runs = organizarEvals(parsearRelatorioJsonl(texto).linhas);

    // Verificação
    expect(runs).toHaveLength(1);
    expect(runs[0]?.run?.modelo).toBe('m');
    expect(runs[0]?.tentativas).toHaveLength(1);
    expect(runs[0]?.evidenciasPorTentativa.get('t-1')).toHaveLength(1);
    expect(runs[0]?.resumos).toHaveLength(1);
  });

  it('separa runs distintos no mesmo arquivo', () => {
    // Preparação
    const linhas = ['run-a', 'run-b'].map((runId) =>
      JSON.stringify({ formato: 'forseti-evals-relatorio@1', sintetico: true, runId, commit: 'abc1234', tipo: 'run' }),
    );

    // Ação
    const runs = organizarEvals(parsearRelatorioJsonl(linhas.join('\n')).linhas);

    // Verificação
    expect(runs.map((r) => r.runId)).toEqual(['run-a', 'run-b']);
  });
});

describe('organizarOperacional', () => {
  it('agrupa verificações por cenário e conserva o resumo', () => {
    // Preparação
    const texto = [
      JSON.stringify({ formato: 'forseti-harness-relatorio@1', sintetico: true, runId: 'r', commit: 'abc1234', tipo: 'verificacao', cenario: 'cen-1', nome: 'v1', esperado: 'e', ok: true, observado: 'o' }),
      JSON.stringify({ formato: 'forseti-harness-relatorio@1', sintetico: true, runId: 'r', commit: 'abc1234', tipo: 'resumo', cenario: 'cen-1', aprovadas: 1, total: 1 }),
    ].join('\n');

    // Ação
    const cenarios = organizarOperacional(parsearRelatorioJsonl(texto).linhas);

    // Verificação
    expect(cenarios).toHaveLength(1);
    expect(cenarios[0]?.verificacoes).toHaveLength(1);
    expect(cenarios[0]?.resumo?.aprovadas).toBe(1);
  });
});

describe('replay: ordenação e visibilidade', () => {
  it('ordena por seq mantendo a ordem do arquivo quando seq falta', () => {
    // Preparação
    const evs = [
      evidencia({ seq: 3, texto: 'terceiro' }),
      evidencia({ seq: 1, texto: 'primeiro' }),
      evidencia({ texto: 'sem seq depois' }),
      evidencia({ seq: 2, texto: 'segundo' }),
    ];

    // Ação
    const ordenadas = ordenarEvidencias(evs);

    // Verificação
    expect(ordenadas.map((e) => e.texto)).toEqual(['primeiro', 'segundo', 'terceiro', 'sem seq depois']);
  });

  it('declaração é visível ao agente por padrão e fato físico não', () => {
    expect(visivelAoAgente(evidencia({ classificacao: 'declaracao' }))).toBe(true);
    expect(visivelAoAgente(evidencia({ classificacao: 'fato_fisico' }))).toBe(false);
    expect(visivelAoAgente(evidencia({ classificacao: 'conhecimento_contraparte' }))).toBe(false);
    // Verificação: campo explícito vence a inferência
    expect(visivelAoAgente(evidencia({ classificacao: 'declaracao', visivelAoAgente: false }))).toBe(false);
  });
});

describe('tentativaPassouCriticos', () => {
  it('crítico reprovado reprova a tentativa mesmo com os demais passando', () => {
    const t = tentativa({
      criterios: [
        { id: 'c1', descricao: null, tipo: null, esperado: null, observado: null, critico: true, passou: false, detalhe: null },
        { id: 'c2', descricao: null, tipo: null, esperado: null, observado: null, critico: false, passou: true, detalhe: null },
      ],
    });
    expect(tentativaPassouCriticos(t)).toBe(false);
  });

  it('não crítico reprovado não reprova a tentativa', () => {
    const t = tentativa({
      criterios: [
        { id: 'c1', descricao: null, tipo: null, esperado: null, observado: null, critico: true, passou: true, detalhe: null },
        { id: 'c2', descricao: null, tipo: null, esperado: null, observado: null, critico: false, passou: false, detalhe: null },
      ],
    });
    expect(tentativaPassouCriticos(t)).toBe(true);
  });

  it('critério não avaliado não vira aprovação e tentativa sem critério não passa', () => {
    expect(
      tentativaPassouCriticos(
        tentativa({ criterios: [{ id: 'c1', descricao: null, tipo: null, esperado: null, observado: null, critico: true, passou: null, detalhe: null }] }),
      ),
    ).toBe(false);
    expect(tentativaPassouCriticos(tentativa({ criterios: [] }))).toBe(false);
  });

  it('tentativa que não concluiu nunca conta como passe', () => {
    const t = tentativa({
      status: 'timeout',
      criterios: [{ id: 'c1', descricao: null, tipo: null, esperado: null, observado: null, critico: true, passou: true, detalhe: null }],
    });
    expect(tentativaPassouCriticos(t)).toBe(false);
  });
});

describe('agregarTentativas', () => {
  it('soma denominadores, tokens e custo sem transformar ausência em zero', () => {
    // Preparação
    const tentativas = [
      tentativa({ status: 'concluida', tokensEntrada: 100, tokensSaida: 10, latenciaMs: 1000, criterios: [{ id: 'c', descricao: null, tipo: null, esperado: null, observado: null, critico: true, passou: true, detalhe: null }] }),
      tentativa({ tentativaId: 't-2', status: 'erro', tokensEntrada: 80, tokensSaida: null, latenciaMs: null }),
      tentativa({ tentativaId: 't-3', status: 'timeout' }),
    ];

    // Ação
    const a = agregarTentativas(tentativas);

    // Verificação
    expect(a.tentativas).toBe(3);
    expect(a.concluidas).toBe(1);
    expect(a.falhas).toBe(1);
    expect(a.timeouts).toBe(1);
    expect(a.passesCriticos).toBe(1);
    expect(a.tokensEntradaTotal).toBe(180);
    expect(a.tokensSaidaTotal).toBe(10);
    expect(a.latenciaMediaMs).toBe(1000);
    expect(a.custoTotal).toBeNull();
    expect(a.custoDesconhecido).toBe(true);
  });

  it('soma custo quando alguma tentativa tem custo fonteado', () => {
    const a = agregarTentativas([
      tentativa({ custoDesconhecido: false, custoEstimado: 0.01 }),
      tentativa({ tentativaId: 't-2', custoDesconhecido: false, custoEstimado: 0.02 }),
    ]);
    expect(a.custoTotal).toBeCloseTo(0.03);
    expect(a.custoDesconhecido).toBe(false);
  });

  it('lista valores por repetição ordenados para variabilidade visível', () => {
    const valores = valoresPorRepeticao(
      [
        tentativa({ tokensEntrada: 300 }),
        tentativa({ tentativaId: 't-2', tokensEntrada: 100 }),
        tentativa({ tentativaId: 't-3', tokensEntrada: null }),
      ],
      (t) => t.tokensEntrada,
    );
    expect(valores).toEqual([100, 300]);
  });
});

describe('organizarRecuperacao', () => {
  it('agrupa cenários, evidências e resumo do relatório de recuperação', () => {
    // Preparação
    const linha = (extra: Record<string, unknown>) => JSON.stringify({
      formato: 'forseti-recuperacao-relatorio@1',
      sintetico: true,
      runId: 'rec-teste',
      commit: 'abc1234',
      ...extra,
    });
    const texto = [
      linha({ tipo: 'run', database: 'postgres-local-descartavel', transporte: 'smtp-sink-local' }),
      linha({
        tipo: 'cenario',
        cenario: 'antes_do_efeito',
        esperado: 'retomar e enviar uma única vez',
        observado: { ok: true, resultado: { motivo: 'caso_fechado' }, smtpAntes: 0, smtpDepois: 1, tiposEventos: [], falhas: [] },
      }),
      linha({ tipo: 'evidencia', cenario: 'antes_do_efeito', classificacao: 'fato_fisico', origem: 'smtp-sink-local', dados: { recebidasNoCenario: 1 } }),
      linha({ tipo: 'evidencia', cenario: 'recorte_viagem', classificacao: 'conhecimento_contraparte', origem: 'testes-existentes', dados: { referencia: 'app/server/viagem.test.ts' } }),
      linha({ tipo: 'resumo', ok: true, cenarios: 1, passes: 1 }),
    ].join('\n');

    // Ação
    const runs = organizarRecuperacao(parsearRelatorioJsonl(texto).linhas);

    // Verificação
    expect(runs).toHaveLength(1);
    expect(runs[0]?.run?.database).toBe('postgres-local-descartavel');
    expect(runs[0]?.cenarios.map((c) => c.cenario)).toEqual(['antes_do_efeito']);
    expect(runs[0]?.evidenciasPorCenario.get('antes_do_efeito')).toHaveLength(1);
    expect(runs[0]?.evidenciasPorCenario.get('recorte_viagem')).toHaveLength(1);
    expect(runs[0]?.resumo?.ok).toBe(true);
  });
});
