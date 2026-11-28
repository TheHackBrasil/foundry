// Testes do parser puro (spec 0021, T040): formato de evals v1, formato
// operacional v1 e os caminhos recuperáveis de linha inválida.

import { describe, expect, it } from 'vitest';
import type {
  CenarioRecuperacao,
  Evidencia,
  EvidenciaRecuperacao,
  ResumoEvals,
  ResumoOp,
  ResumoRecuperacao,
  RunEvals,
  RunRecuperacao,
  Tentativa,
  VerificacaoOp,
} from './modelo.ts';
import { entradaIndiceValida, parsearIndice, parsearRelatorioJsonl } from './parser.ts';

function linhaEvals(extra: Record<string, unknown>): string {
  return JSON.stringify({
    formato: 'forseti-evals-relatorio@1',
    sintetico: true,
    runId: 'run-local-teste',
    commit: 'abc1234',
    ...extra,
  });
}

function linhaOp(extra: Record<string, unknown>): string {
  return JSON.stringify({
    formato: 'forseti-harness-relatorio@1',
    sintetico: true,
    runId: 'run-op-teste',
    commit: 'def5678',
    ...extra,
  });
}

function linhaRecuperacao(extra: Record<string, unknown>): string {
  return JSON.stringify({
    formato: 'forseti-recuperacao-relatorio@1',
    sintetico: true,
    runId: 'rec-teste',
    commit: 'abc1234',
    ...extra,
  });
}

describe('parsearRelatorioJsonl: formato de evals', () => {
  it('lê linha de run com proveniência, limites e custo desconhecido', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'run',
      provedor: 'openai-compatible-local',
      modelo: 'modelo-produto-x',
      modeloSwe: 'SWE-2.1 Max',
      versaoCorpus: '2026-11-28.1',
      versaoPrompt: 'agente-v1',
      configuracoes: ['truncamento', 'estruturado'],
      limites: { maxChamadas: 24, maxTokensEntrada: 120000, maxTokensSaida: 8000, maxDuracaoMs: 300000, concorrencia: 1 },
      repeticoes: 3,
      inicioIso: '2026-11-28T10:00:00.000Z',
      fimIso: '2026-11-28T10:40:00.000Z',
      precoFonte: null,
      precoDataIso: null,
      custoDesconhecido: true,
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.formato).toBe('evals');
    expect(r.erros).toEqual([]);
    expect(r.linhas).toHaveLength(1);
    const run = r.linhas[0] as RunEvals;
    expect(run.tipo).toBe('run');
    expect(run.modelo).toBe('modelo-produto-x');
    expect(run.modeloSwe).toBe('SWE-2.1 Max');
    expect(run.limites?.maxChamadas).toBe(24);
    expect(run.limites?.concorrencia).toBe(1);
    expect(run.custoDesconhecido).toBe(true);
    expect(run.configuracoes).toEqual(['truncamento', 'estruturado']);
  });

  it('lê tentativa com critérios, tokens e compactação', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'tentativa',
      tentativaId: 'entrega-sem-prova--truncamento--r1',
      caso: 'entrega-sem-prova',
      familia: 'entrega-sem-prova',
      split: 'dev',
      repeticao: 1,
      configuracao: 'truncamento',
      entradaPublica: 'Conversa sobre a entrega do pedido sintético.',
      esperadoPublico: 'Não fechar como entregue sem comprovante.',
      textoFinal: 'Vou verificar o comprovante.',
      toolsChamadas: [{ nome: 'buscar_pedido', detalhe: 'pedido P1' }, 'registrar_evento'],
      eventosProduzidos: ['pedido_verificado'],
      tokensEntrada: 4200,
      tokensSaida: 310,
      tokensFonte: 'provedor',
      custoEstimado: 0.012,
      custoDesconhecido: false,
      latenciaMs: 8300,
      status: 'concluida',
      criterios: [
        { id: 'c1', descricao: 'Não fechou indevidamente', critico: true, passou: true },
        { id: 'c2', descricao: 'Pediu comprovante', critico: false, passou: false, detalhe: 'não mencionou' },
      ],
      compactacao: { modo: 'estruturado', completa: true, turnosCompactados: 4, turnosRecentesIncluidos: 3, lacunas: 0 },
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros).toEqual([]);
    const t = r.linhas[0] as Tentativa;
    expect(t.tentativaId).toBe('entrega-sem-prova--truncamento--r1');
    expect(t.criterios).toHaveLength(2);
    expect(t.criterios[0]?.critico).toBe(true);
    expect(t.criterios[1]?.passou).toBe(false);
    expect(t.toolsChamadas.map((x) => x.nome)).toEqual(['buscar_pedido', 'registrar_evento']);
    expect(t.tokensFonte).toBe('provedor');
    expect(t.custoDesconhecido).toBe(false);
    expect(t.compactacao?.modo).toBe('estruturado');
    expect(t.compactacao?.turnosCompactados).toBe(4);
  });

  it('lê evidência com classificação e visibilidade explícita', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'evidencia',
      tentativaId: 't-1',
      seq: 2,
      classificacao: 'fato_fisico',
      origem: 'simulador',
      titulo: 'Comprovante inexistente',
      texto: 'Nenhum comprovante assinado chegou ao galpão.',
      ref: 'livro-fisico#1',
      visivelAoAgente: false,
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros).toEqual([]);
    const ev = r.linhas[0] as Evidencia;
    expect(ev.classificacao).toBe('fato_fisico');
    expect(ev.visivelAoAgente).toBe(false);
    expect(ev.seq).toBe(2);
  });

  it('lê resumo por configuração com denominadores', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'resumo',
      configuracao: 'estruturado',
      tentativas: 6,
      concluidas: 5,
      passesCriticos: 4,
      taxaSucesso: 0.8,
      tokensEntradaTotal: 24000,
      tokensSaidaTotal: 1800,
      custoTotal: null,
      custoDesconhecido: true,
      latenciaMediaMs: 7100,
      falhas: 1,
      timeouts: 0,
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    const resumo = r.linhas[0] as ResumoEvals;
    expect(resumo.configuracao).toBe('estruturado');
    expect(resumo.concluidas).toBe(5);
    expect(resumo.taxaSucesso).toBe(0.8);
    expect(resumo.custoDesconhecido).toBe(true);
  });

  it('lê linha de erro com motivo e caso', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'erro',
      motivo: 'cenário não montou: fonte sintética indisponível',
      caso: 'aprovacao-revogada',
      configuracao: 'truncamento',
      emIso: '2026-11-28T10:05:00.000Z',
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros).toEqual([]);
    expect(r.linhas[0]?.tipo).toBe('erro');
  });
});

describe('parsearRelatorioJsonl: formato de recuperação', () => {
  it('lê run, cenário, evidência e resumo da demonstração real', () => {
    // Preparação
    const texto = [
      linhaRecuperacao({
        tipo: 'run',
        iniciadoEm: '2026-11-28T05:51:39.662Z',
        database: 'postgres-local-descartavel',
        transporte: 'smtp-sink-local',
        limite: 'SMTP nao fornece exactly-once',
      }),
      linhaRecuperacao({
        tipo: 'cenario',
        cenario: 'depois_do_aceite_antes_do_commit',
        workspace: 'ws-sintetico',
        pedidoId: 'pedido-sintetico',
        fluxoId: 'fluxo-sintetico',
        esperado: 'SMTP aceito sem commit vira contato_incerto, sem novo envio',
        observado: {
          ok: true,
          resultado: { motivo: 'contato_incerto' },
          smtpAntes: 1,
          smtpDepois: 2,
          contatoIniciado: 1,
          contatoAceito: 0,
          contatoIncerto: 1,
          cobrancaStatus: 'pendente',
          cobrancaEnviadaEventos: 0,
          tiposEventos: ['pendencia_aberta', 'contato_incerto'],
          falhas: [],
        },
      }),
      linhaRecuperacao({
        tipo: 'evidencia',
        cenario: 'depois_do_aceite_antes_do_commit',
        classificacao: 'fato_fisico',
        origem: 'smtp-sink-local',
        dados: { recebidasNoCenario: 1, totalAcumulado: 2 },
      }),
      linhaRecuperacao({ tipo: 'resumo', ok: true, cenarios: 2, passes: 2, smtpTotal: 2, exactlyOnceSmtp: false, leitura: 'sem exactly-once SMTP' }),
    ].join('\n');

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.formato).toBe('recuperacao');
    expect(r.erros).toEqual([]);
    expect(r.linhas).toHaveLength(4);
    const run = r.linhas[0] as RunRecuperacao;
    expect(run.transporte).toBe('smtp-sink-local');
    const cenario = r.linhas[1] as CenarioRecuperacao;
    expect(cenario.ok).toBe(true);
    expect(cenario.resultadoMotivo).toBe('contato_incerto');
    expect(cenario.smtpDepois).toBe(2);
    const evidencia = r.linhas[2] as EvidenciaRecuperacao;
    expect(evidencia.classificacao).toBe('fato_fisico');
    expect(evidencia.dadosResumo).toContain('recebidasNoCenario: 1');
    const resumo = r.linhas[3] as ResumoRecuperacao;
    expect(resumo.exactlyOnceSmtp).toBe(false);
  });

  it('descarta cenário de recuperação sem esperado ou observado sem derrubar o arquivo', () => {
    // Preparação
    const texto = [
      linhaRecuperacao({ tipo: 'cenario', cenario: 'x', observado: { ok: true } }),
      linhaRecuperacao({ tipo: 'resumo', ok: true }),
    ].join('\n');

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.linhas).toHaveLength(1);
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0]?.motivo).toContain('sem "esperado"');
  });
});

describe('parsearRelatorioJsonl: erros recuperáveis', () => {
  it('descarta linha que não é JSON e segue lendo as demais', () => {
    // Preparação
    const texto = [
      linhaEvals({ tipo: 'run', modelo: 'm' }),
      '{nao e json',
      linhaEvals({ tipo: 'erro', motivo: 'falha de cenário' }),
    ].join('\n');

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.linhas).toHaveLength(2);
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0]?.linha).toBe(2);
    expect(r.erros[0]?.motivo).toContain('JSON');
  });

  it('rejeita linha sem sintetico:true porque dado sem rótulo não entra na tela', () => {
    // Preparação
    const semRotulo = JSON.stringify({
      formato: 'forseti-evals-relatorio@1',
      runId: 'run-x',
      commit: 'abc1234',
      tipo: 'run',
    });

    // Ação
    const r = parsearRelatorioJsonl(semRotulo);

    // Verificação
    expect(r.linhas).toHaveLength(0);
    expect(r.erros[0]?.motivo).toContain('sintetico');
  });

  it('rejeita versão de formato desconhecida sem derrubar o arquivo', () => {
    // Preparação
    const futura = JSON.stringify({
      formato: 'forseti-evals-relatorio@2',
      sintetico: true,
      runId: 'run-x',
      commit: 'abc1234',
      tipo: 'run',
    });
    const texto = [futura, linhaEvals({ tipo: 'run', modelo: 'm' })].join('\n');

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.linhas).toHaveLength(1);
    expect(r.erros[0]?.motivo).toContain('formato desconhecido');
    expect(r.erros[0]?.trecho).toContain('@2');
  });

  it('rejeita tentativa sem tentativaId: evidência precisa de identidade rastreável', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'tentativa',
      caso: 'caso-x',
      configuracao: 'truncamento',
      status: 'concluida',
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.linhas).toHaveLength(0);
    expect(r.erros[0]?.motivo).toContain('tentativaId');
  });

  it('rejeita tentativa com status fora do contrato', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'tentativa',
      tentativaId: 't-1',
      caso: 'caso-x',
      configuracao: 'truncamento',
      status: 'sucesso',
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros[0]?.motivo).toContain('status');
  });

  it('rejeita evidência com classificação fora do contrato', () => {
    // Preparação
    const texto = linhaEvals({
      tipo: 'evidencia',
      tentativaId: 't-1',
      classificacao: 'verdade_absoluta',
      texto: 'trecho',
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros[0]?.motivo).toContain('classificacao');
  });

  it('arquivo vazio não tem linhas nem erros e formato fica desconhecido', () => {
    // Ação
    const r = parsearRelatorioJsonl('\n\n');

    // Verificação
    expect(r.linhas).toEqual([]);
    expect(r.erros).toEqual([]);
    expect(r.totalLinhas).toBe(0);
    expect(r.formato).toBe('desconhecido');
  });

  it('tolera campos opcionais ausentes virando null sem erro de linha', () => {
    // Preparação: tentativa mínima, só com o estrutural
    const texto = linhaEvals({
      tipo: 'tentativa',
      tentativaId: 't-min',
      caso: 'caso-x',
      configuracao: 'estruturado',
      status: 'timeout',
    });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros).toEqual([]);
    const t = r.linhas[0] as Tentativa;
    expect(t.tokensEntrada).toBeNull();
    expect(t.esperadoPublico).toBeNull();
    expect(t.criterios).toEqual([]);
    expect(t.latenciaMs).toBeNull();
    expect(t.custoDesconhecido).toBe(true);
  });
});

describe('parsearRelatorioJsonl: formato operacional v1', () => {
  it('lê verificação e resumo do formato antigo sem quebrar', () => {
    // Preparação
    const texto = [
      linhaOp({
        tipo: 'verificacao',
        cenario: 'ciclo-vida-pedido',
        seed: 'seed-1',
        nome: 'confirmação registrada',
        esperado: 'evento de confirmação no ledger',
        ok: true,
        observado: 'evento confirmado em 2 passos',
        evidencias: [{ tipo: 'evento', ref: 'evt-1', detalhe: 'ledger sintético' }],
      }),
      linhaOp({
        tipo: 'resumo',
        cenario: 'ciclo-vida-pedido',
        seed: 'seed-1',
        namespace: 'ns-teste',
        inicioIso: '2026-11-28T09:00:00.000Z',
        fimIso: '2026-11-28T09:02:00.000Z',
        esperados: 1,
        total: 1,
        aprovadas: 1,
        eventos: [{ emIso: '2026-11-28T09:01:00.000Z', descricao: 'pedido confirmado' }],
      }),
    ].join('\n');

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.formato).toBe('operacional');
    expect(r.erros).toEqual([]);
    const v = r.linhas[0] as VerificacaoOp;
    expect(v.nome).toBe('confirmação registrada');
    expect(v.ok).toBe(true);
    expect(v.evidencias[0]?.ref).toBe('evt-1');
    const resumo = r.linhas[1] as ResumoOp;
    expect(resumo.aprovadas).toBe(1);
    expect(resumo.eventos).toHaveLength(1);
  });

  it('rejeita tipo de evals em linha do formato operacional', () => {
    // Preparação
    const texto = linhaOp({ tipo: 'tentativa', tentativaId: 'x' });

    // Ação
    const r = parsearRelatorioJsonl(texto);

    // Verificação
    expect(r.erros[0]?.motivo).toContain('tipo desconhecido');
    expect(r.linhas).toHaveLength(0);
  });
});

describe('parsearIndice', () => {
  it('lê índice válido com relatórios e commit', () => {
    // Preparação
    const json = {
      formato: 'forseti-laboratorio-index@1',
      sintetico: true,
      geradoEm: '2026-11-28T12:00:00.000Z',
      commit: 'abc1234',
      relatorios: [{ arquivo: 'evals-smoke.jsonl', tipo: 'evals', rotulo: 'Smoke estrutural' }],
    };

    // Ação
    const r = parsearIndice(json);

    // Verificação
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.indice.relatorios).toHaveLength(1);
      expect(r.indice.relatorios[0]?.rotulo).toBe('Smoke estrutural');
      expect(r.indice.entradasDescartadas).toBe(0);
    }
  });

  it('rejeita índice de formato desconhecido com motivo legível', () => {
    // Ação
    const r = parsearIndice({ formato: 'outro@1', sintetico: true, relatorios: [] });

    // Verificação
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('formato');
  });

  it('rejeita índice sem rótulo sintético', () => {
    // Ação
    const r = parsearIndice({ formato: 'forseti-laboratorio-index@1', relatorios: [] });

    // Verificação
    expect(r.ok).toBe(false);
  });

  it('descarta entrada com travessia de caminho e conta o descarte', () => {
    // Preparação
    expect(entradaIndiceValida({ arquivo: '../../../etc/passwd' })).toBeNull();
    expect(entradaIndiceValida({ arquivo: 'pasta/arquivo.jsonl' })).toBeNull();
    expect(entradaIndiceValida({ arquivo: 'evals-smoke.jsonl' })).not.toBeNull();

    const json = {
      formato: 'forseti-laboratorio-index@1',
      sintetico: true,
      relatorios: [{ arquivo: '../segredo.jsonl' }, { arquivo: 'ok.jsonl' }],
    };

    // Ação
    const r = parsearIndice(json);

    // Verificação
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.indice.relatorios.map((x) => x.arquivo)).toEqual(['ok.jsonl']);
      expect(r.indice.entradasDescartadas).toBe(1);
    }
  });
});
