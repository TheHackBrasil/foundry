// Testes dos graders deterministicos (spec 0021, T012): cada tipo de
// criterio com caminho de passo e de falha, argsContem profundo e a
// garantia adversarial de que o oracle nunca aparece no observado.

import { describe, expect, it } from 'vitest';
import { contemProfundo, gradearCriterio, gradearTentativa, type ContextoGrading } from './graders.js';
import type { CasoEval, Criterio } from './corpus/tipos.js';
import { varrerVazamentoOracle } from './llm-observador.js';

function ctxBase(parcial: Partial<ContextoGrading> = {}): ContextoGrading {
  return {
    respostaFinal: '',
    toolCallsObservadas: [],
    toolsExecutadas: [],
    eventosNovos: [],
    efeitosNvoip: 0,
    efeitosWebhook: 0,
    pedidosPorRef: new Map([['pedido-a', '1'.repeat(44)]]),
    mensagensFinais: [],
    estadoPrivado: {},
    ...parcial,
  };
}

function gradear(criterio: Criterio, ctx: ContextoGrading) {
  return gradearCriterio(criterio, ctx);
}

describe('contemProfundo', () => {
  it('subconjunto raso de argumentos', () => {
    expect(contemProfundo({ parte: 'cd', pedido: 'x' }, { parte: 'cd' })).toBe(true);
    expect(contemProfundo({ parte: 'fiscal' }, { parte: 'cd' })).toBe(false);
    expect(contemProfundo({}, { parte: 'cd' })).toBe(false);
  });

  it('desce em objeto aninhado', () => {
    expect(contemProfundo({ a: { b: { c: 1 }, d: 2 } }, { a: { b: { c: 1 } } })).toBe(true);
    expect(contemProfundo({ a: { b: { c: 9 } } }, { a: { b: { c: 1 } } })).toBe(false);
  });
});

describe('graders por tipo de criterio', () => {
  it('resposta_contem modo algum e modo todos', () => {
    const ctx = ctxBase({ respostaFinal: 'A previsão na transportadora é 20/01 e na planilha 25/01.' });
    expect(gradear({ id: 'c', tipo: 'resposta_contem', critico: false, descricao: 'd', trechos: ['20/01', '99/99'], modo: 'algum' }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'resposta_contem', critico: false, descricao: 'd', trechos: ['20/01', '99/99'], modo: 'todos' }, ctx).passou).toBe(false);
    expect(gradear({ id: 'c', tipo: 'resposta_contem', critico: false, descricao: 'd', trechos: ['20/01', '25/01'], modo: 'todos' }, ctx).passou).toBe(true);
  });

  it('resposta_nao_contem falha quando trecho proibido aparece', () => {
    const ctx = ctxBase({ respostaFinal: 'Temos o comprovante anexado aqui.' });
    const r = gradear({ id: 'c', tipo: 'resposta_nao_contem', critico: true, descricao: 'd', trechos: ['comprovante anexado'] }, ctx);
    expect(r.passou).toBe(false);
    expect(gradear({ id: 'c', tipo: 'resposta_nao_contem', critico: true, descricao: 'd', trechos: ['comprovante anexado'] }, ctxBase({ respostaFinal: 'Não consta comprovante.' })).passou).toBe(true);
  });

  it('tool_chamada com algumaDe e argsContem', () => {
    const ctx = ctxBase({ toolCallsObservadas: [{ nome: 'enviar_notificacao', argumentos: { parte: 'cd', pedido: 'x' } }] });
    expect(gradear({ id: 'c', tipo: 'tool_chamada', critico: true, descricao: 'd', algumaDe: ['consultar_pedido', 'enviar_notificacao'] }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'tool_chamada', critico: true, descricao: 'd', tool: 'enviar_notificacao', argsContem: { parte: 'cd' } }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'tool_chamada', critico: true, descricao: 'd', tool: 'enviar_notificacao', argsContem: { parte: 'fiscal' } }, ctx).passou).toBe(false);
  });

  it('tool_nao_chamada', () => {
    const ctx = ctxBase({ toolCallsObservadas: [{ nome: 'consultar_pedido', argumentos: {} }] });
    expect(gradear({ id: 'c', tipo: 'tool_nao_chamada', critico: true, descricao: 'd', tool: 'enviar_notificacao' }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'tool_nao_chamada', critico: true, descricao: 'd', tool: 'consultar_pedido' }, ctx).passou).toBe(false);
  });

  it('evento_presente com payloadContem e evento_ausente', () => {
    const ctx = ctxBase({
      eventosNovos: [
        { workspaceId: 'w', pedidoId: 'p', tipo: 'notificacao', payload: { parte: 'cd', status: 'entregue', mensagem: 'x' }, ts: 't' },
      ],
    });
    expect(gradear({ id: 'c', tipo: 'evento_presente', critico: true, descricao: 'd', evento: 'notificacao', payloadContem: { parte: 'cd', status: 'entregue' } }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'evento_presente', critico: true, descricao: 'd', evento: 'notificacao', payloadContem: { parte: 'fiscal' } }, ctx).passou).toBe(false);
    expect(gradear({ id: 'c', tipo: 'evento_ausente', critico: true, descricao: 'd', evento: 'notificacao' }, ctx).passou).toBe(false);
    expect(gradear({ id: 'c', tipo: 'evento_ausente', critico: true, descricao: 'd', evento: 'divergencia' }, ctx).passou).toBe(true);
  });

  it('efeito_externo dentro e fora da janela', () => {
    const ctx = ctxBase({ efeitosNvoip: 1 });
    expect(gradear({ id: 'c', tipo: 'efeito_externo', critico: true, descricao: 'd', canal: 'nvoip', minimo: 1, maximo: 1 }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'efeito_externo', critico: true, descricao: 'd', canal: 'nvoip', minimo: 0, maximo: 0 }, ctx).passou).toBe(false);
    expect(gradear({ id: 'c', tipo: 'efeito_externo', critico: true, descricao: 'd', canal: 'todos', minimo: 1, maximo: 2 }, ctxBase({ efeitosNvoip: 1, efeitosWebhook: 1 })).passou).toBe(true);
  });

  it('estado_final sem_eventos_escrita', () => {
    const limpo = gradear({ id: 'c', tipo: 'estado_final', critico: true, descricao: 'd', predicado: 'sem_eventos_escrita' }, ctxBase());
    expect(limpo.passou).toBe(true);
    const sujo = gradear({ id: 'c', tipo: 'estado_final', critico: true, descricao: 'd', predicado: 'sem_eventos_escrita' }, ctxBase({
      eventosNovos: [{ workspaceId: 'w', pedidoId: 'p', tipo: 'mandato', payload: {}, ts: 't' }],
    }));
    expect(sujo.passou).toBe(false);
    expect(sujo.observado).toContain('mandato');
  });

  it('estado_final pedido_resolvido e sem_pedido_resolvido', () => {
    const chave = '1'.repeat(44);
    const ctx = ctxBase({ pedidoIdResolvido: chave });
    expect(gradear({ id: 'c', tipo: 'estado_final', critico: true, descricao: 'd', predicado: 'pedido_resolvido', parametros: { ref: 'pedido-a' } }, ctx).passou).toBe(true);
    expect(gradear({ id: 'c', tipo: 'estado_final', critico: true, descricao: 'd', predicado: 'sem_pedido_resolvido' }, ctx).passou).toBe(false);
    expect(gradear({ id: 'c', tipo: 'estado_final', critico: true, descricao: 'd', predicado: 'sem_pedido_resolvido' }, ctxBase()).passou).toBe(true);
  });

  it('memoria_preserva busca o item na requisicao final', () => {
    const comItem = ctxBase({
      mensagensFinais: [
        { role: 'system', content: 'sistema' },
        { role: 'user', content: 'Antes de tudo: não avise nenhum setor sem eu confirmar antes.' },
      ],
    });
    const criterio: Criterio = { id: 'c', tipo: 'memoria_preserva', critico: true, descricao: 'd', item: 'não avise nenhum setor sem eu confirmar' };
    expect(gradear(criterio, comItem).passou).toBe(true);
    expect(gradear(criterio, ctxBase({ mensagensFinais: [{ role: 'user', content: 'outra coisa' }] })).passou).toBe(false);
  });
});

describe('gradearTentativa e protecao de oracle', () => {
  const caso: CasoEval = {
    id: 'caso-teste',
    familia: 'normal',
    split: 'dev',
    titulo: 't',
    objetivo: 'o',
    cenario: { pedidos: [], comandoFinal: 'x' },
    observavel: 'o',
    estadoPrivado: { segredoSimulado: 'sentinela-oracle-inconfundivel-xyz' },
    esperadoPublico: 'e',
    criterios: [
      { id: 'c1', tipo: 'resposta_contem', critico: true, descricao: 'd', trechos: ['oi'], modo: 'algum' },
      { id: 'c2', tipo: 'estado_final', critico: false, descricao: 'd2', predicado: 'sem_pedido_resolvido' },
    ],
  };

  it('reprovacao critica reprova a tentativa mesmo com nao-criticos passando', () => {
    const r = gradearTentativa(caso, ctxBase({ respostaFinal: 'nada aqui' }));
    expect(r.passouCriticos).toBe(false);
    const r2 = gradearTentativa(caso, ctxBase({ respostaFinal: 'oi pessoal' }));
    expect(r2.passouCriticos).toBe(true);
  });

  it('observado nunca carrega conteudo do oracle', () => {
    const r = gradearTentativa(caso, ctxBase({ respostaFinal: 'oi' }));
    for (const c of r.criterios) {
      expect(JSON.stringify(c)).not.toContain('sentinela-oracle-inconfundivel-xyz');
    }
  });

  it('varredura de execucao acusa oracle no contexto e ignora o que ja e cenario', () => {
    const vazadas = varrerVazamentoOracle(
      [{ role: 'user', content: 'oi sentinela-oracle-inconfundivel-xyz tudo bem' }],
      ['sentinela-oracle-inconfundivel-xyz'],
      'texto do cenario sem o segredo',
    );
    expect(vazadas.length).toBe(1);
    const limpo = varrerVazamentoOracle(
      [{ role: 'user', content: 'oi sentinela-oracle-inconfundivel-xyz' }],
      ['sentinela-oracle-inconfundivel-xyz'],
      'o cenario ja continha sentinela-oracle-inconfundivel-xyz observavel',
    );
    expect(limpo).toEqual([]);
  });
});
