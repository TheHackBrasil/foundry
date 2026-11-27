import { describe, expect, it } from 'vitest';
import {
  descreverDadoOperacional,
  estadoInicialControles,
  montarValorConfirmado,
  rotuloDocumentoSelecionavel,
} from './dadosOperacionais.ts';

describe('montarValorConfirmado', () => {
  it('monta janela estruturada com início e fim em ISO', () => {
    const r = montarValorConfirmado('janelaRecebimento', {
      ...estadoInicialControles,
      inicioJanela: '2026-12-01T08:00',
      fimJanela: '2026-12-01T12:30',
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        inicio: new Date('2026-12-01T08:00').toISOString(),
        fim: new Date('2026-12-01T12:30').toISOString(),
      },
    });
  });

  it('rejeita janela sem início nem fim em vez de enviar texto vazio', () => {
    const r = montarValorConfirmado('janelaRecebimento', estadoInicialControles);
    expect(r.ok).toBe(false);
  });

  it('monta prazo de resposta como data/hora e rejeita controle vazio', () => {
    const ok = montarValorConfirmado('prazoResposta', { ...estadoInicialControles, prazoResposta: '2026-12-05T17:00' });
    expect(ok).toEqual({ ok: true, valor: new Date('2026-12-05T17:00').toISOString() });
    expect(montarValorConfirmado('prazoResposta', estadoInicialControles).ok).toBe(false);
  });

  it('monta tolerância com quantidade e unidade explícitas', () => {
    const r = montarValorConfirmado('tolerancia', {
      ...estadoInicialControles,
      toleranciaQuantidade: '2',
      toleranciaUnidade: 'horas',
    });
    expect(r).toEqual({ ok: true, valor: { quantidade: 2, unidade: 'horas' } });
  });

  it('rejeita tolerância sem quantidade positiva', () => {
    expect(montarValorConfirmado('tolerancia', { ...estadoInicialControles, toleranciaQuantidade: '0' }).ok).toBe(false);
    expect(montarValorConfirmado('tolerancia', { ...estadoInicialControles, toleranciaQuantidade: '' }).ok).toBe(false);
  });

  it('monta responsável como texto e rejeita vazio', () => {
    expect(montarValorConfirmado('responsavel', { ...estadoInicialControles, responsavel: '  Ana  ' })).toEqual({ ok: true, valor: 'Ana' });
    expect(montarValorConfirmado('responsavel', estadoInicialControles).ok).toBe(false);
  });
});

describe('descreverDadoOperacional', () => {
  it('descreve janela como período legível, nunca objeto cru', () => {
    const r = descreverDadoOperacional('janelaRecebimento', { inicio: '2026-12-01T11:00:00.000Z', fim: '2026-12-01T15:30:00.000Z' });
    expect(r).not.toContain('[object Object]');
    expect(r).not.toContain('{');
    expect(r).toMatch(/das .+ às .+/);
  });

  it('descreve tolerância com unidade de tempo', () => {
    expect(descreverDadoOperacional('tolerancia', { minutos: 120 })).toBe('2 horas');
    expect(descreverDadoOperacional('tolerancia', { minutos: 60 })).toBe('1 hora');
    expect(descreverDadoOperacional('tolerancia', { minutos: 2880 })).toBe('2 dias');
    expect(descreverDadoOperacional('tolerancia', { minutos: 90 })).toBe('90 minutos');
  });

  it('nunca renderiza objeto inesperado como [object Object]', () => {
    expect(descreverDadoOperacional('prazoResposta', { inesperado: true })).toBe('desconhecido');
    expect(descreverDadoOperacional('janelaRecebimento', null)).toBe('desconhecido');
  });
});

describe('rotuloDocumentoSelecionavel', () => {
  it('rotula por tipo, fonte e data legíveis, sem o hash de 64 caracteres', () => {
    const hash = 'a'.repeat(64);
    const rotulo = rotuloDocumentoSelecionavel({
      hash,
      seq: 3,
      tipo: 'pdf',
      fonte: 'pdf',
      ts: '2026-11-20T14:00:00.000Z',
      statusDeclarado: 'entregue',
      serveComprovanteEntrega: true,
    });
    expect(rotulo).not.toContain(hash);
    expect(rotulo).toContain('Documento PDF');
    expect(rotulo).toContain('PDF enviado');
    expect(rotulo).toContain('entregue');
  });

  it('cobre fonte de e-mail da transportadora com nome humano', () => {
    const rotulo = rotuloDocumentoSelecionavel({
      hash: 'b'.repeat(64),
      seq: 4,
      tipo: 'status_declarado',
      fonte: 'email_transportadora',
      ts: '2026-11-20T14:00:00.000Z',
      statusDeclarado: null,
      serveComprovanteEntrega: false,
    });
    expect(rotulo).toContain('e-mail da transportadora');
  });
});
