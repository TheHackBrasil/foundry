// Testes das sub-rotas do laboratório e da resolução do hash em rotas.ts
// (spec 0021, T043). rotas.test.ts é território de outra frente; a cobertura
// da rota nova fica aqui, dentro do escopo da frente evals-web.

import { describe, expect, it } from 'vitest';
import { paginaDoHash, tarefaDoHash } from '../rotas.ts';
import {
  ehHashLaboratorio,
  hashComparacaoLab,
  hashRelatorioLab,
  hashTentativaLab,
  lerRotaLab,
} from './rotaLab.ts';

describe('lerRotaLab', () => {
  it('resolve o índice no hash raiz e com barra final', () => {
    expect(lerRotaLab('#/laboratorio')).toEqual({ tela: 'indice' });
    expect(lerRotaLab('#/laboratorio/')).toEqual({ tela: 'indice' });
  });

  it('resolve relatório, comparação e tentativa com segmentos codificados', () => {
    expect(lerRotaLab('#/laboratorio/evals-smoke.jsonl')).toEqual({
      tela: 'relatorio',
      arquivo: 'evals-smoke.jsonl',
    });
    expect(lerRotaLab('#/laboratorio/evals-smoke.jsonl/comparacao')).toEqual({
      tela: 'comparacao',
      arquivo: 'evals-smoke.jsonl',
    });
    expect(lerRotaLab('#/laboratorio/evals-smoke.jsonl/t/t-1')).toEqual({
      tela: 'tentativa',
      arquivo: 'evals-smoke.jsonl',
      tentativaId: 't-1',
    });
  });

  it('decodifica arquivo com caracteres escapados', () => {
    const hash = hashRelatorioLab('relatorio final.jsonl');
    expect(hash).toBe('#/laboratorio/relatorio%20final.jsonl');
    expect(lerRotaLab(hash)).toEqual({ tela: 'relatorio', arquivo: 'relatorio final.jsonl' });
  });

  it('ida e volta da tentativa preserva o id', () => {
    const hash = hashTentativaLab('evals-smoke.jsonl', 'entrega-sem-prova--truncamento--r1');
    expect(lerRotaLab(hash)).toEqual({
      tela: 'tentativa',
      arquivo: 'evals-smoke.jsonl',
      tentativaId: 'entrega-sem-prova--truncamento--r1',
    });
  });

  it('prefixo colado não é rota do laboratório', () => {
    expect(ehHashLaboratorio('#/laboratorioxyz')).toBe(false);
    expect(ehHashLaboratorio('#/laboratorio')).toBe(true);
    expect(ehHashLaboratorio('#/laboratorio/x.jsonl')).toBe(true);
  });

  it('hash de comparação compartilhável', () => {
    expect(hashComparacaoLab('a.jsonl')).toBe('#/laboratorio/a.jsonl/comparacao');
  });
});

describe('rotas.ts: integração da tarefa laboratório', () => {
  it('tarefaDoHash resolve o laboratório sem confundir com outras tarefas', () => {
    expect(tarefaDoHash('#/laboratorio')).toBe('laboratorio');
    expect(tarefaDoHash('#/laboratorio/evals-smoke.jsonl/comparacao')).toBe('laboratorio');
    expect(tarefaDoHash('#/pedidos')).toBe('pedidos');
    expect(tarefaDoHash('#/')).toBe('visao');
  });

  it('paginaDoHash renderiza a página própria do laboratório', () => {
    expect(paginaDoHash('#/laboratorio')).toBe('laboratorio');
    expect(paginaDoHash('#/laboratorio/x.jsonl/t/t-1')).toBe('laboratorio');
  });
});
