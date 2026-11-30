// Contrato da navegação principal (spec 0033, RF1): o grupo auxiliar abre
// quando a rota ativa está nele e as URLs já publicadas continuam
// resolvendo para as mesmas tarefas e páginas (deep link preservado).
import { describe, expect, it } from 'vitest';
import { auxiliarAberto, tarefaAuxiliar } from './navegacao.ts';
import { paginaDoHash, tarefaDoHash } from './rotas.ts';

describe('grupo auxiliar', () => {
  it('rotas antigas e deep links do grupo seguem resolvendo como antes', () => {
    const casos: Array<[string, string]> = [
      ['#/parceiros', 'parceiros'],
      ['#/laboratorio', 'laboratorio'],
      ['#/laboratorio/relatorio.jsonl/t/t1', 'laboratorio'],
    ];
    for (const [hash, tarefa] of casos) {
      expect(tarefaDoHash(hash), hash).toBe(tarefa);
      expect(tarefaAuxiliar(tarefaDoHash(hash)), hash).toBe(true);
      expect(paginaDoHash(hash), hash).toBe(tarefa);
    }
  });

  it('deep links do Assistente IA seguem resolvendo fora do grupo Ferramentas', () => {
    for (const hash of ['#/ia', '#/ia/pedido%20x', '#/ia/abc']) {
      expect(tarefaDoHash(hash), hash).toBe('assistente');
      expect(paginaDoHash(hash), hash).toBe('assistente');
      expect(tarefaAuxiliar(tarefaDoHash(hash)), hash).toBe(false);
      expect(auxiliarAberto(tarefaDoHash(hash), null), hash).toBe(false);
    }
  });

  it('abre sozinho quando a rota ativa está dentro do grupo', () => {
    for (const hash of ['#/parceiros', '#/laboratorio']) {
      expect(auxiliarAberto(tarefaDoHash(hash), null), hash).toBe(true);
    }
  });

  it('fora do grupo nasce fechado e respeita a escolha manual', () => {
    for (const tarefa of [
      tarefaDoHash('#/'),
      tarefaDoHash('#/casos'),
      tarefaDoHash('#/mandatos'),
      tarefaDoHash('#/pedidos'),
      tarefaDoHash('#/ia'),
      null,
    ]) {
      expect(tarefaAuxiliar(tarefa)).toBe(false);
      expect(auxiliarAberto(tarefa, null)).toBe(false);
      expect(auxiliarAberto(tarefa, true)).toBe(true);
      expect(auxiliarAberto(tarefa, false)).toBe(false);
    }
  });

  it('escolha manual de fechar vale até dentro do grupo', () => {
    expect(auxiliarAberto('laboratorio', false)).toBe(false);
    expect(auxiliarAberto('parceiros', false)).toBe(false);
  });
});

describe('percurso principal', () => {
  it('os quatro destinos resolvem as tarefas centrais', () => {
    expect(tarefaDoHash('#/')).toBe('visao');
    expect(tarefaDoHash('')).toBe('visao');
    expect(tarefaDoHash('#/casos')).toBe('casos');
    expect(tarefaDoHash('#/mandatos')).toBe('mandatos');
    expect(tarefaDoHash('#/pedidos')).toBe('pedidos');
  });

  it('aliases e deep links operacionais continuam na mesma tarefa', () => {
    expect(tarefaDoHash('#/operacao')).toBe('casos');
    expect(tarefaDoHash('#/operacao/caso/p%3A1/revisao/9')).toBe('casos');
    expect(tarefaDoHash('#/casos/caso/p%3A1/plano/2')).toBe('casos');
    expect(tarefaDoHash('#/pedido/abc')).toBe('pedidos');
    expect(paginaDoHash('#/pedido/abc')).toBe('torre');
    expect(paginaDoHash('#/operacao/caso/p%3A1')).toBe('casos');
  });

  it('rota de overlay solto ou hash desconhecido não abre o grupo nem acende destino', () => {
    for (const hash of ['#/revisao', '#/revisao/9', '#/inexistente']) {
      expect(tarefaDoHash(hash), hash).toBeNull();
      expect(auxiliarAberto(tarefaDoHash(hash), null), hash).toBe(false);
    }
    expect(tarefaDoHash('#/admin')).toBe('admin');
    expect(tarefaAuxiliar('admin')).toBe(false);
  });
});
