import { describe, expect, it } from 'vitest';
import type { ProjecaoPedido } from '../../../../shared/model.ts';
import type { CasoLista } from '../../operacao/dominio.ts';
import { proximaAcaoPedido } from './acaoCaso.ts';

function projecao(parcial: Partial<ProjecaoPedido>): ProjecaoPedido {
  return {
    pedido: null,
    versoes: [],
    divergencias: [],
    tarefas: [],
    sinais: [],
    notificacoes: [],
    intencoesNotificacao: [],
    revogacoesNotificacao: [],
    totalEventos: 0,
    ...parcial,
  };
}

describe('próxima ação da área persistente do caso', () => {
  it('prioriza execução aprovada sem recibo porque repetir seria inseguro', () => {
    const r = proximaAcaoPedido(projecao({
      intencoesNotificacao: [{
        operacaoId: 'op-1',
        parte: 'transportadora',
        mensagem: 'texto',
        versaoObservada: 3,
        estado: 'pendente',
      }],
      divergencias: [{
        campo: 'previsaoEntrega',
        fonteA: 'nfe',
        fonteB: 'cte',
        valorA: '2026-01-20',
        valorB: '2026-01-25',
      }],
    }));
    expect(r.tipo).toBe('execucao_incerta');
    expect(r.tom).toBe('atencao');
    expect(r.rotuloAcao).toContain('registro');
  });

  it('usa divergência real com campo, fontes e alvo de foco antes da explicação', () => {
    const r = proximaAcaoPedido(projecao({
      divergencias: [{
        campo: 'pesoTotal',
        fonteA: 'nfe',
        fonteB: 'cte',
        valorA: 500,
        valorB: 540,
      }],
    }));
    expect(r.tipo).toBe('divergencia');
    expect(r.alvo).toEqual({ tipo: 'divergencia', campo: 'pesoTotal', fonteA: 'nfe', fonteB: 'cte' });
    expect(r.diagnostico).toContain('NF-e');
    expect(r.diagnostico).toContain('CT-e');
  });

  it('cai para tarefa ou estado estável sem inventar ação', () => {
    const tarefa = proximaAcaoPedido(projecao({
      tarefas: [{
        parte: 'financeiro',
        titulo: 'Confirmar nova previsão',
        detalhe: 'Detalhe',
        divergencia: { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte', valorA: 'a', valorB: 'b' },
      }],
    }));
    expect(tarefa.tipo).toBe('tarefa');
    const estavel = proximaAcaoPedido(projecao({}));
    expect(estavel.tipo).toBe('estavel');
    expect(estavel.alvo).toBeNull();
  });

  it('mostra caso operacional aberto em vez de declarar estabilidade', () => {
    const caso = {
      id: 'p1:9',
      pedidoId: 'p1',
      status: 'aberto',
      origem: 'pendencia',
      pendencia: { motivo: 'sem_atualizacao' },
      abertoEm: '2026-01-20T10:00:00Z',
    } as CasoLista;
    const r = proximaAcaoPedido(projecao({}), [caso]);
    expect(r.tipo).toBe('caso_aberto');
    expect(r.rotuloAcao).toBe('Acompanhar caso em aberto');
    expect(r.href).toBe('#/casos/caso/p1%3A9');
    expect(r.titulo).toContain('sem atualização');
  });
});
