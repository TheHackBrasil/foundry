// Memória por transportadora (spec 0020, RF2). Eventos sintéticos (A7).
import { describe, expect, it } from 'vitest';
import type { Evento } from '../shared/model.js';
import { calcularMemoria } from './memoria.js';

const ev = (pedidoId: string, tipo: string, payload: Record<string, unknown>, ts: string): Evento =>
  ({ seq: 1, pedidoId, tipo, payload, ts }) as Evento;

describe('memória por transportadora', () => {
  it('conta tentativas e respostas por canal e mede o tempo até a resposta', () => {
    const m = calcularMemoria([
      ev('A', 'contato_aceito', { canal: 'email' }, '2026-11-27T10:00:00Z'),
      ev('A', 'resposta_classificada', { canal: 'email', classe: 'status' }, '2026-11-27T10:30:00Z'),
      ev('B', 'contato_aceito', { canal: 'email' }, '2026-11-27T11:00:00Z'),
      ev('B', 'contato_aceito', { canal: 'ligacao' }, '2026-11-27T12:00:00Z'),
      ev('B', 'ligacao_concluida', { canal: 'ligacao', resultado: 'user_hangup', duracaoS: 120 }, '2026-11-27T12:03:00Z'),
      ev('C', 'contato_aceito', { canal: 'ligacao' }, '2026-11-27T13:00:00Z'),
      ev('C', 'ligacao_concluida', { canal: 'ligacao', resultado: 'invalid_destination', duracaoS: 0 }, '2026-11-27T13:00:05Z'),
    ]);
    expect(m.email).toEqual({ tentativas: 2, respostas: 1, minutosMedioResposta: 30 });
    expect(m.ligacao).toEqual({ tentativas: 2, respostas: 1, minutosMedioResposta: 3 });
    expect(m.whatsapp).toBeUndefined();
  });

  it('resposta automática não conta como resposta', () => {
    const m = calcularMemoria([
      ev('A', 'contato_aceito', { canal: 'email' }, '2026-11-27T10:00:00Z'),
      ev('A', 'resposta_classificada', { canal: 'email', classe: 'automatica' }, '2026-11-27T10:01:00Z'),
    ]);
    expect(m.email).toEqual({ tentativas: 1, respostas: 0, minutosMedioResposta: null });
  });
});
