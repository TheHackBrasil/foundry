// Resumo do operador e aviso de exceção (spec 0019 RF11; spec 0020 RF4, RF5
// e RF7). Eventos sintéticos (A7).
import { describe, expect, it } from 'vitest';
import type { Evento } from '../shared/model.js';
import { calcularResumo, emitirExcecao, inicioDoDiaSaoPaulo, ouvirExcecoes, textoAvisoExcecao, textoResumoDiario } from './resumo.js';

const ev = (seq: number, tipo: string, payload: Record<string, unknown>): Evento =>
  ({ seq, pedidoId: '35260211222333000181550010000048211000004821', tipo, payload, ts: `2026-11-28T1${seq % 10}:00:00.000Z` }) as Evento;

describe('resumo do operador', () => {
  const eventos = [
    ev(1, 'operador_assumiu', { casoId: 'p:1' }),
    ev(2, 'operador_decidiu', { casoId: 'p:1', acao: 'cobrar', canal: 'email', racional: 'Caso recém-aberto.', custoEstimadoBrl: 0.12 }),
    ev(3, 'contato_iniciado', { canal: 'email', custoEstimadoBrl: 0 }),
    ev(4, 'cobranca_enviada', {}),
    ev(5, 'contato_iniciado', { canal: 'ligacao', custoEstimadoBrl: 2 }),
    ev(6, 'ligacao_concluida', { resultado: 'user_hangup' }),
    ev(7, 'resposta_classificada', { classe: 'status' }),
    ev(8, 'status_declarado', { dados: { confiancaComposta: 'forte' } }),
    ev(9, 'operador_encerrou', { casoId: 'p:1', motivo: 'coleta_concluida' }),
    ev(10, 'operador_encerrou', { casoId: 'p:2', motivo: 'escalado_pelo_operador' }),
  ];

  it('conta o dia, soma o custo estimado e lista as escaladas', () => {
    const r = calcularResumo(eventos, '2026-11-28T03:00:00.000Z');
    expect(r).toMatchObject({
      casosAssumidos: 1,
      decisoes: 1,
      emails: 1,
      ligacoes: 1,
      ligacoesAtendidas: 1,
      respostasLidas: 1,
      declaracoesAutomaticas: 1,
      coletasConcluidas: 1,
      custoEstimadoBrl: 2.12,
    });
    expect(r.escaladas).toEqual([expect.objectContaining({ casoId: 'p:2', motivo: 'escalado_pelo_operador' })]);
    expect(r.ultimasDecisoes[0]).toMatchObject({ acao: 'cobrar', canal: 'email', racional: 'Caso recém-aberto.' });
  });

  it('textos do e-mail diário e do aviso citam o motivo sem texto de terceiro', () => {
    const r = calcularResumo(eventos, '2026-11-28T03:00:00.000Z');
    const t = textoResumoDiario(r, 'https://exemplo.teste/#/operacao');
    expect(t.assunto).toContain('1 para você');
    expect(t.corpo).toContain('o operador decidiu escalar');
    const a = textoAvisoExcecao({ workspaceId: 'ws', pedidoId: '35260211222333000181550010000048211000004821', casoId: 'p:2', motivo: 'alerta' }, 'https://x/#/operacao');
    expect(a.corpo).toContain('alerta');
    expect(a.assunto).toContain('004821');
  });

  it('início do dia é meia-noite de São Paulo', () => {
    expect(inicioDoDiaSaoPaulo(Date.parse('2026-11-28T02:30:00Z'))).toBe('2026-11-27T03:00:00.000Z');
    expect(inicioDoDiaSaoPaulo(Date.parse('2026-11-28T15:00:00Z'))).toBe('2026-11-28T03:00:00.000Z');
  });

  it('exceção chega ao ouvinte e ouvinte que lança não derruba', () => {
    const recebidos: string[] = [];
    const parar1 = ouvirExcecoes(() => {
      throw new Error('smtp caiu');
    });
    const parar2 = ouvirExcecoes((a) => recebidos.push(a.motivo));
    emitirExcecao({ workspaceId: 'ws', pedidoId: 'p', motivo: 'alerta' });
    parar1();
    parar2();
    expect(recebidos).toEqual(['alerta']);
  });
});
