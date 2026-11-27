// Taxonomia pura da resposta (spec 0019, RF1-RF4): matriz de classes,
// validacao do prazo inequivoco e o destino na coleta dado o aceite do
// canal. Sem banco: tudo puro.

import { describe, expect, it } from 'vitest';
import {
  CLASSES_RESPOSTA,
  classificarResposta,
  destinoDaResposta,
  prazoRetornoValido,
  type ClasseResposta,
} from './resposta.js';

const AGORA = Date.parse('2026-02-01T12:00:00Z');

describe('classificarResposta', () => {
  it('o conjunto e fechado e cobre o RF1', () => {
    expect(CLASSES_RESPOSTA).toEqual([
      'status_informado',
      'retorno_prometido',
      'pergunta_sem_informacao',
      'automatica',
      'nao_relacionada',
    ]);
  });

  it('cabecalho automatico ganha de qualquer conteudo', () => {
    expect(
      classificarResposta({ automatica: true, relacionada: true, campos: { status: 'em_transito' } }),
    ).toBe('automatica');
  });

  it('sem casamento com a thread e nao_relacionada, mesmo com campos', () => {
    expect(
      classificarResposta({ relacionada: false, campos: { status: 'em_transito' } }),
    ).toBe('nao_relacionada');
  });

  it('extracao marcando sem_relacao vence conteudo util', () => {
    expect(
      classificarResposta({
        relacionada: true,
        campos: { status: 'em_transito' },
        leitura: { tipo: 'sem_relacao' },
      }),
    ).toBe('nao_relacionada');
  });

  it('campo vigiado declarado e status_informado', () => {
    expect(
      classificarResposta({ relacionada: true, campos: { previsaoEntrega: '2026-02-10' } }),
    ).toBe('status_informado');
  });

  it('leitura declaracao sem campos continua status_informado', () => {
    expect(
      classificarResposta({ relacionada: true, campos: {}, leitura: { tipo: 'declaracao' } }),
    ).toBe('status_informado');
  });

  it('promessa com ou sem data e retorno_prometido', () => {
    expect(
      classificarResposta({ relacionada: true, campos: {}, leitura: { tipo: 'promessa', retornoAte: '2026-02-03' } }),
    ).toBe('retorno_prometido');
    expect(
      classificarResposta({ relacionada: true, campos: {}, leitura: { tipo: 'promessa' } }),
    ).toBe('retorno_prometido');
    // retornoAte sem tipo explicito tambem conta como promessa.
    expect(
      classificarResposta({ relacionada: true, campos: {}, leitura: { retornoAte: '2026-02-03' } }),
    ).toBe('retorno_prometido');
  });

  it('"vou verificar e retorno" nao e status nem resolucao', () => {
    expect(classificarResposta({ relacionada: true, campos: {} })).toBe('pergunta_sem_informacao');
    expect(
      classificarResposta({ relacionada: true, campos: {}, leitura: { tipo: 'pergunta' } }),
    ).toBe('pergunta_sem_informacao');
  });
});

describe('prazoRetornoValido', () => {
  it('data pura vale o fim do dia UTC', () => {
    expect(prazoRetornoValido('2026-02-03', AGORA)).toBe('2026-02-03T23:59:59.999Z');
  });

  it('data-hora com fuso explicito vale o instante', () => {
    expect(prazoRetornoValido('2026-02-02T15:30:00Z', AGORA)).toBe('2026-02-02T15:30:00.000Z');
    expect(prazoRetornoValido('2026-02-02 10:00:00-03:00', AGORA)).toBe('2026-02-02T13:00:00.000Z');
  });

  it('prazo no passado nao e compromisso', () => {
    expect(prazoRetornoValido('2026-01-30', AGORA)).toBeNull();
    expect(prazoRetornoValido('2026-02-01T11:00:00Z', AGORA)).toBeNull();
  });

  it('formato ambiguo ou ausente nao inventa prazo', () => {
    expect(prazoRetornoValido('amanha cedo', AGORA)).toBeNull();
    expect(prazoRetornoValido('02/03/2026', AGORA)).toBeNull();
    expect(prazoRetornoValido('2026-02-02T15:30', AGORA)).toBeNull(); // sem fuso: ambiguo
    expect(prazoRetornoValido('2026-13-40', AGORA)).toBeNull();
    expect(prazoRetornoValido(null, AGORA)).toBeNull();
    expect(prazoRetornoValido(undefined, AGORA)).toBeNull();
    expect(prazoRetornoValido(42, AGORA)).toBeNull();
  });
});

describe('destinoDaResposta', () => {
  const ctx = (extra: Partial<Parameters<typeof destinoDaResposta>[1]> = {}) => ({
    canalAutenticado: true,
    confiancaOk: true,
    prazo: null,
    ...extra,
  });

  it('status_informado aceito direto satisfaz a coleta', () => {
    expect(destinoDaResposta('status_informado', ctx())).toBe('satisfacao');
  });

  it('status_informado sem assinatura ou sem confianca vai a revisao', () => {
    expect(destinoDaResposta('status_informado', ctx({ canalAutenticado: false }))).toBe('revisao');
    expect(destinoDaResposta('status_informado', ctx({ confiancaOk: false }))).toBe('revisao');
  });

  it('retorno prometido com prazo e canal autenticado vira compromisso', () => {
    expect(destinoDaResposta('retorno_prometido', ctx({ prazo: '2026-02-03T23:59:59.999Z' }))).toBe('compromisso');
  });

  it('retorno prometido com prazo sem assinatura vai a revisao', () => {
    expect(
      destinoDaResposta('retorno_prometido', ctx({ prazo: '2026-02-03T23:59:59.999Z', canalAutenticado: false })),
    ).toBe('revisao_compromisso');
  });

  it('promessa sem prazo valido nao altera cobranca nem escada', () => {
    expect(destinoDaResposta('retorno_prometido', ctx({ prazo: null }))).toBe('registrar');
    expect(destinoDaResposta('retorno_prometido', ctx({ prazo: null, canalAutenticado: false }))).toBe('registrar');
  });

  it('automatica, nao_relacionada e pergunta so registram o recebimento', () => {
    for (const classe of ['automatica', 'nao_relacionada', 'pergunta_sem_informacao'] as ClasseResposta[]) {
      expect(destinoDaResposta(classe, ctx({ canalAutenticado: false }))).toBe('registrar');
    }
  });
});
