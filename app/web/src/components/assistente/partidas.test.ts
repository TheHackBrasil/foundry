import { describe, expect, it } from 'vitest';
import type { ProjecaoPedido } from '../../../../shared/model.ts';
import { partidasDivergente } from './tipos.ts';

function projecaoComTarefa(parte: 'transportadora' | 'cd'): ProjecaoPedido {
  return {
    pedido: null,
    versoes: [],
    divergencias: [],
    tarefas: [{
      parte,
      titulo: 'Confirmar divergência',
      detalhe: 'Detalhe',
      divergencia: { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha', valorA: 'a', valorB: 'b' },
    }],
    sinais: [],
    notificacoes: [],
    intencoesNotificacao: [],
    revogacoesNotificacao: [],
    totalEventos: 1,
  };
}

describe('partidas de divergência', () => {
  it('usa a parte propagada pelo ledger em vez de hardcode de transportadora', () => {
    const itens = partidasDivergente(projecaoComTarefa('cd'));
    const despacho = itens.find((i) => i.icone === 'despacho')!;
    expect(despacho.comando).toContain('CD');
    expect(despacho.comando).not.toContain('transportadora');
    expect(despacho.apoio).toContain('sem decidir nem enviar');
  });

  it('sem parte endereçável rotula o fluxo como encaminhamento assistido', () => {
    const itens = partidasDivergente(null);
    const despacho = itens.find((i) => i.icone === 'despacho')!;
    expect(despacho.comando).toBe('Mostre os cartões de despacho disponíveis');
    expect(despacho.apoio).toContain('Encaminhamento assistido');
    expect(despacho.apoio).not.toContain('decisão');
  });
});
