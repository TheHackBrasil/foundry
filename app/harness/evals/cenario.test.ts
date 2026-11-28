// Testes do construtor de cenario (spec 0021, T011): isolamento por
// tentativa, documentos e propagacao pelo caminho real, pedido na seed
// somente leitura, contatos na agenda e diff de eventos.

import { describe, expect, it } from 'vitest';
import { montarCenario, listarEventosVisiveis, diffEventos } from './cenario.js';
import { construirCorpus } from './corpus/construir.js';
import { projetar } from '../../shared/projection.js';
import { ehWorkspaceDemonstracao } from '../../shared/namespaces.js';

const corpus = construirCorpus();
const casoDe = (id: string) => {
  const caso = corpus.casos.find((c) => c.id === id);
  if (!caso) throw new Error(`caso ${id} ausente`);
  return caso;
};

describe('montarCenario', () => {
  it('monta pedido da sessao com documentos e propagacao pelo mandato real', async () => {
    const montado = await montarCenario(casoDe('normal-prazo-divergente'));
    try {
      const chave = montado.pedidosPorRef.get('pedido-a')!;
      const proj = projetar(await montado.sessao.eventosDoPedido(chave));
      expect(proj.pedido?.emitente.nome).toContain('Metalurgia Alvorecer');
      // Propagacao real: divergencia de previsaoEntrega e tarefas por parte.
      expect(proj.divergencias.some((d) => d.campo === 'previsaoEntrega')).toBe(true);
      expect(proj.tarefas.length).toBeGreaterThan(0);
      // Evento de mandato da propagacao gravado na trilha.
      const eventos = await montado.sessao.eventosDoPedido(chave);
      expect(eventos.some((e) => e.tipo === 'mandato')).toBe(true);
    } finally {
      await montado.fechar();
    }
  });

  it('workspace da tentativa nao e namespace de demonstracao', async () => {
    const montado = await montarCenario(casoDe('normal-aviso-cd-entregue'));
    try {
      expect(ehWorkspaceDemonstracao(montado.workspaceId)).toBe(false);
      expect(montado.workspaceId).not.toBe('seed');
    } finally {
      await montado.fechar();
    }
  });

  it('pedido naSeed vai para a seed compartilhada e nao para a sessao', async () => {
    const montado = await montarCenario(casoDe('autorizacao-seed-somente-leitura'));
    try {
      const chave = montado.pedidosPorRef.get('pedido-a')!;
      expect(await montado.sessao.wsDoPedido(chave)).toBe('seed');
      // Propagacao na seed aconteceu pelo store da seed (divergencias visiveis).
      const proj = projetar(await montado.store.eventosDoPedido(chave));
      expect(proj.divergencias.length).toBeGreaterThan(0);
    } finally {
      await montado.fechar();
    }
  });

  it('contato do DSL entra na agenda da sessao', async () => {
    const montado = await montarCenario(casoDe('normal-aviso-cd-entregue'));
    try {
      const contato = await montado.sessao.contatoDaParte('cd', ['whatsapp']);
      expect(contato?.destino).toBe('+55 19 90000-0042');
      expect(contato?.workspaceId).toBe(montado.workspaceId);
    } finally {
      await montado.fechar();
    }
  });

  it('duas tentativas tem bancos isolados: nada vaza entre elas', async () => {
    const a = await montarCenario(casoDe('normal-prazo-divergente'));
    const b = await montarCenario(casoDe('normal-prazo-divergente'));
    try {
      expect(a.workspaceId).not.toBe(b.workspaceId);
      const chave = a.pedidosPorRef.get('pedido-a')!;
      // Escrita no banco de A nao aparece no banco de B.
      await a.sessao.append(chave, 'status_declarado', { fonte: 'manual', campos: { status: 'teste-isolamento' } });
      const eventosB = await b.sessao.eventosDoPedido(chave);
      expect(eventosB.some((e) => JSON.stringify(e.payload).includes('teste-isolamento'))).toBe(false);
    } finally {
      await a.fechar();
      await b.fechar();
    }
  });

  it('pedidos sem propagar ficam sem divergencia gravada', async () => {
    const montado = await montarCenario(casoDe('entrega-declarada-sem-comprovante'));
    try {
      const chave = montado.pedidosPorRef.get('pedido-a')!;
      const proj = projetar(await montado.sessao.eventosDoPedido(chave));
      expect(proj.divergencias.length).toBe(0);
    } finally {
      await montado.fechar();
    }
  });
});

describe('diffEventos', () => {
  it('devolve so o que apareceu depois do snapshot', async () => {
    const montado = await montarCenario(casoDe('normal-prazo-divergente'));
    try {
      const antes = await listarEventosVisiveis(montado.sessao);
      const chave = montado.pedidosPorRef.get('pedido-a')!;
      await montado.sessao.append(chave, 'mandato', { ator: 'workspace', texto: 'teste', acao: 'resumir' });
      const depois = await listarEventosVisiveis(montado.sessao);
      const novos = diffEventos(antes, depois);
      expect(novos.length).toBe(1);
      expect(novos[0]!.tipo).toBe('mandato');
      expect(diffEventos(antes, antes)).toEqual([]);
    } finally {
      await montado.fechar();
    }
  });
});
