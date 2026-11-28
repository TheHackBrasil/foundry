import { describe, expect, it } from 'vitest';
import { estadoEntrega } from './entrega.js';
import type { Evento } from './model.js';

const PEDIDO = '35260123456789000123550010000000011000000099';
const CASO = `${PEDIDO}:1`;
const OUTRO_CASO = `${PEDIDO}:3`;
const HASH_DOC = 'b'.repeat(64);

function ev(seq: number, tipo: Evento['tipo'], payload: Record<string, unknown>, hash = String(seq).padStart(64, '0')): Evento {
  return {
    pedidoId: PEDIDO,
    seq,
    tipo,
    payload,
    ts: new Date(Date.parse('2026-01-20T10:00:00Z') + seq * 1000).toISOString(),
    prevHash: '0'.repeat(64),
    hash,
  };
}

const abertura = () => ev(1, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao' });
const canhoto = () => ev(2, 'pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} }, HASH_DOC);

describe('estadoEntrega com documento probatório do pedido', () => {
  it('marca documento existente como pendente de vínculo quando a prova pertence a outro caso', () => {
    // Preparação
    const eventos = [
      abertura(),
      canhoto(),
      ev(3, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao' }),
      ev(4, 'comprovante_vinculado', { casoId: OUTRO_CASO, evidenciaHash: HASH_DOC, valido: true }),
    ];

    // Ação
    const estado = estadoEntrega(eventos, CASO);

    // Verificação
    expect(estado.comprovada).toBe(false);
    expect(estado.comprovantePendente).toBe(true);
    expect(estado.documentoProbatorioPedido).toBe(true);
    expect(estado.documentoProbatorioPendenteVinculo).toBe(true);
  });

  it('desmarca a pendência de vínculo somente quando a validação pertence ao próprio caso', () => {
    // Preparação
    const eventos = [
      abertura(),
      canhoto(),
      ev(3, 'comprovante_vinculado', { casoId: CASO, evidenciaHash: HASH_DOC, valido: true }),
    ];

    // Ação
    const estado = estadoEntrega(eventos, CASO);

    // Verificação
    expect(estado.comprovada).toBe(true);
    expect(estado.evidenciaHash).toBe(HASH_DOC);
    expect(estado.documentoProbatorioPedido).toBe(true);
    expect(estado.documentoProbatorioPendenteVinculo).toBe(false);
  });

  it('não apresenta declaração de status como documento probatório disponível', () => {
    // Preparação
    const eventos = [
      abertura(),
      ev(2, 'status_declarado', { fonte: 'email_transportadora', campos: { status: 'entregue' }, dados: {} }),
    ];

    // Ação
    const estado = estadoEntrega(eventos, CASO);

    // Verificação
    expect(estado.declarada).toBe(true);
    expect(estado.comprovantePendente).toBe(true);
    expect(estado.documentoProbatorioPedido).toBe(false);
    expect(estado.documentoProbatorioPendenteVinculo).toBe(false);
  });
});
