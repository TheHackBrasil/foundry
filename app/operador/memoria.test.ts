// Memória por transportadora (spec 0020, RF2; spec 0021, RF5). Eventos sintéticos (A7).
import { describe, expect, it } from 'vitest';
import type { Evento } from '../shared/model.js';
import { calcularMemoria, calcularMemoriaSemantica, memoriasPorTransportadora } from './memoria.js';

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

  // Spec 0021, T121: o canal portal conta tentativa e resposta como os demais.
  it('canal portal conta tentativa e resposta', () => {
    const m = calcularMemoria([
      ev('A', 'contato_aceito', { canal: 'portal' }, '2026-11-27T10:00:00Z'),
      ev('A', 'resposta_classificada', { canal: 'portal', classe: 'status' }, '2026-11-27T10:20:00Z'),
    ]);
    expect(m.portal).toEqual({ tentativas: 1, respostas: 1, minutosMedioResposta: 20 });
  });

  it('deduplica a dupla emissão de e-mail pelo emlHash sem deixar resposta automática consumir a chave', () => {
    const eventos = [
      ev('A', 'contato_aceito', { canal: 'email' }, '2026-11-27T10:00:00Z'),
      ev('A', 'resposta_cobranca', { canal: 'email', classe: 'automatica', emlHash: 'h1' }, '2026-11-27T10:29:00Z'),
      ev('A', 'resposta_cobranca', { canal: 'email', classe: 'status_informado', emlHash: 'h1' }, '2026-11-27T10:30:00Z'),
      ev('A', 'resposta_classificada', { canal: 'email', classe: 'status', emlHash: 'h1' }, '2026-11-27T10:31:00Z'),
    ];
    expect(calcularMemoria(eventos).email).toEqual({ tentativas: 1, respostas: 1, minutosMedioResposta: 30 });
    const semantica = calcularMemoriaSemantica(eventos);
    expect(semantica.historico.email).toEqual({ tentativas: 1, respostas: 1, minutosMedioResposta: 30 });
    expect(semantica.notas.faixasPorCanal).toEqual({ email: { manha: 1 } });
    expect(semantica.notas.ultimoContatoQueRespondeu).toEqual({ canal: 'email', em: '2026-11-27T10:30:00Z' });
  });
});

describe('memória semântica (spec 0021, RF5)', () => {
  it('devolve o histórico junto com as notas: canal melhor, faixa por canal e último contato', () => {
    const m = calcularMemoriaSemantica([
      // e-mail tenta 4x sem resposta
      ev('A', 'contato_aceito', { canal: 'email' }, '2026-11-25T10:00:00Z'),
      ev('B', 'contato_aceito', { canal: 'email' }, '2026-11-25T11:00:00Z'),
      ev('C', 'contato_aceito', { canal: 'email' }, '2026-11-26T10:00:00Z'),
      ev('D', 'contato_aceito', { canal: 'email' }, '2026-11-27T10:00:00Z'),
      // ligação atendida 2x à tarde (18h e 19h UTC = 15h e 16h em Brasília)
      ev('A', 'contato_iniciado', { canal: 'ligacao', chave: 'k1', contatoId: 42 }, '2026-11-26T17:55:00Z'),
      ev('A', 'contato_aceito', { canal: 'ligacao', chave: 'k1' }, '2026-11-26T18:00:00Z'),
      ev('A', 'ligacao_concluida', { canal: 'ligacao', chave: 'k1', resultado: 'user_hangup', duracaoS: 90 }, '2026-11-26T18:03:00Z'),
      ev('B', 'contato_iniciado', { canal: 'ligacao', chave: 'k2', contatoId: 42 }, '2026-11-27T18:55:00Z'),
      ev('B', 'contato_aceito', { canal: 'ligacao', chave: 'k2' }, '2026-11-27T19:00:00Z'),
      ev('B', 'ligacao_concluida', { canal: 'ligacao', chave: 'k2', resultado: 'agent_hangup', duracaoS: 60 }, '2026-11-27T19:02:00Z'),
    ]);
    expect(m.historico.email).toEqual({ tentativas: 4, respostas: 0, minutosMedioResposta: null });
    expect(m.historico.ligacao).toEqual({ tentativas: 2, respostas: 2, minutosMedioResposta: 3 });
    expect(m.notas.canalMelhor).toBe('ligacao');
    // 18h e 19h UTC = 15h e 16h em Brasília: as duas respostas na tarde.
    expect(m.notas.faixasPorCanal).toEqual({ ligacao: { tarde: 2 } });
    expect(m.notas.ultimoContatoQueRespondeu).toEqual({
      canal: 'ligacao',
      em: '2026-11-27T19:02:00Z',
      contatoId: 42,
    });
  });

  it('canalMelhor pede 2+ tentativas e ao menos uma resposta; faixa da madrugada entra na noite', () => {
    const m = calcularMemoriaSemantica([
      // só 1 tentativa com resposta: não disputa
      ev('A', 'contato_aceito', { canal: 'email' }, '2026-11-27T10:00:00Z'),
      ev('A', 'resposta_classificada', { canal: 'email', classe: 'status' }, '2026-11-27T10:10:00Z'),
      // 2 tentativas sem resposta: disputa, mas taxa 0 não vence
      ev('B', 'contato_aceito', { canal: 'whatsapp' }, '2026-11-27T11:00:00Z'),
      ev('C', 'contato_aceito', { canal: 'whatsapp' }, '2026-11-27T12:00:00Z'),
      // resposta às 03h UTC = meia-noite em Brasília: noite
      ev('D', 'contato_aceito', { canal: 'portal' }, '2026-11-28T02:00:00Z'),
      ev('D', 'resposta_classificada', { canal: 'portal', classe: 'status' }, '2026-11-28T03:00:00Z'),
    ]);
    expect(m.notas.canalMelhor).toBeNull();
    expect(m.notas.faixasPorCanal).toEqual({ email: { manha: 1 }, portal: { noite: 1 } });
    expect(m.notas.ultimoContatoQueRespondeu).toEqual({ canal: 'portal', em: '2026-11-28T03:00:00Z' });
  });

  it('sem contato identificável nos payloads a nota sai sem nome nem destino', () => {
    const m = calcularMemoriaSemantica([
      ev('A', 'contato_aceito', { canal: 'email' }, '2026-11-27T10:00:00Z'),
      ev('A', 'resposta_classificada', { canal: 'email', classe: 'status' }, '2026-11-27T10:30:00Z'),
    ]);
    expect(m.notas.ultimoContatoQueRespondeu).toEqual({ canal: 'email', em: '2026-11-27T10:30:00Z' });
  });
});

describe('memoriasPorTransportadora', () => {
  it('conta conversa concluída no WhatsApp no histórico e nas faixas (spec 0027, RF10)', () => {
    const eventos = [
      ev('A', 'transportadora_vinculada', { transportadoraId: 't1' }, '2026-11-27T11:50:00Z'),
      ev('A', 'contato_iniciado', { canal: 'whatsapp', chave: 'w1', contatoId: 7 }, '2026-11-27T11:55:00Z'),
      ev('A', 'contato_aceito', { canal: 'whatsapp', chave: 'w1' }, '2026-11-27T12:00:00Z'),
      ev('A', 'conversa_concluida', { canal: 'whatsapp', chave: 'w1', resultado: 'respondida', mensagensTransportadora: 2 }, '2026-11-27T12:10:00Z'),
    ];
    const memoria = memoriasPorTransportadora(eventos).get('transp:t1');
    expect(memoria?.historico.whatsapp).toEqual({ tentativas: 1, respostas: 1, minutosMedioResposta: 10 });
    expect(memoria?.notas.faixasPorCanal).toEqual({ whatsapp: { manha: 1 } });
    expect(memoria?.notas.ultimoContatoQueRespondeu).toMatchObject({ canal: 'whatsapp', em: '2026-11-27T12:10:00Z', contatoId: 7 });
  });
});
