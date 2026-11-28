import { describe, expect, it } from 'vitest';
import type { IntencaoNotificacao, Notificacao, ProjecaoPedido } from '../shared/model.js';
import { comporGenUIAgente } from './agente/compositorGenUI.js';
import { comporViewSpecV2Deterministico } from './viewspec.js';

function projecaoBase(): ProjecaoPedido {
  return {
    pedido: null,
    versoes: [],
    divergencias: [],
    tarefas: [],
    sinais: [],
    notificacoes: [],
    intencoesNotificacao: [],
    revogacoesNotificacao: [],
    totalEventos: 3,
  };
}

function intencao(operacaoId: string): IntencaoNotificacao {
  return {
    operacaoId,
    parte: 'transportadora',
    campo: 'previsaoEntrega',
    mensagem: 'texto aprovado',
    versaoObservada: 3,
    estado: 'pendente',
    em: '2026-01-25T10:00:00.000Z',
  };
}

describe('execucao_resultado persistente pela projeção', () => {
  it('intenção sem recibo já compõe o bloco na visão determinística', () => {
    const proj = { ...projecaoBase(), intencoesNotificacao: [intencao('operacao-teste-001')] };
    const spec = comporViewSpecV2Deterministico(proj, {});
    expect(spec.blocos.some((b) => b.tipo === 'execucao_resultado')).toBe(true);
  });

  it('recibo existente compõe o bloco na lente da parte', () => {
    const recibo: Notificacao = {
      parte: 'transportadora',
      canal: 'whatsapp',
      destino: 'contato',
      status: 'nao_entregue',
      motivo: 'desligado',
      mensagem: 'texto aprovado',
      operacaoId: 'operacao-teste-001',
      em: '2026-01-25T10:01:00.000Z',
    };
    const proj = { ...projecaoBase(), notificacoes: [recibo] };
    const spec = comporViewSpecV2Deterministico(proj, { papel: 'transportadora' });
    const bloco = spec.blocos.find((b) => b.tipo === 'execucao_resultado');
    expect(bloco).toMatchObject({ tipo: 'execucao_resultado', parte: 'transportadora' });
  });

  it('compositor do agente materializa execução mesmo quando só existe intenção pendente', () => {
    const proj = { ...projecaoBase(), intencoesNotificacao: [intencao('operacao-teste-001')] };
    const saida = comporGenUIAgente({
      proj,
      pergunta: 'mostre o resultado do aviso',
      sugestoes: ['execucao_resultado'],
      resultado: {},
    });
    expect(saida.blocos.map((b) => b.tipo)).toEqual(['execucao_resultado']);
  });
});
