// Compositor do briefing do operador (padrao "anticipation"): capa sempre,
// atividade quando ha trabalho, para_voce so com escalada, decisoes com
// narrativa, resolucao quando fechou e cta sempre por ultimo. Sem conteudo
// o briefing nao abre (briefingTemConteudo).

import { describe, expect, it } from 'vitest';
import type { ResumoOperador } from './api.ts';
import { briefingTemConteudo, comporSlidesBriefing, dataLonga, haQuanto } from './briefing.ts';

const resumoBase = (extra: Partial<ResumoOperador> = {}): ResumoOperador => ({
  desde: '2026-11-28T03:00:00.000Z',
  casosAssumidos: 0,
  decisoes: 0,
  emails: 0,
  ligacoes: 0,
  ligacoesAtendidas: 0,
  respostasLidas: 0,
  declaracoesAutomaticas: 0,
  coletasConcluidas: 0,
  resolucoes: 0,
  custoPorResolucaoBrl: null,
  escaladas: [],
  custoEstimadoBrl: 0,
  ultimasDecisoes: [],
  ...extra,
});

describe('comporSlidesBriefing', () => {
  it('resumo zerado: so capa e cta', () => {
    const slides = comporSlidesBriefing(resumoBase());
    expect(slides.map((s) => s.tipo)).toEqual(['capa', 'cta']);
  });

  it('capa primeiro, cta por ultimo, sempre', () => {
    const r = resumoBase({
      decisoes: 4,
      casosAssumidos: 2,
      emails: 3,
      ligacoes: 1,
      escaladas: [{ casoId: 'p:7', pedidoId: 'p', motivo: 'politica', ts: '2026-11-28T14:00:00Z' }],
      ultimasDecisoes: [{ casoId: 'p:7', acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta', ts: '2026-11-28T13:00:00Z' }],
      resolucoes: 1,
      custoPorResolucaoBrl: 0.42,
      custoEstimadoBrl: 0.9,
    });
    const slides = comporSlidesBriefing(r);
    expect(slides[0]!.tipo).toBe('capa');
    expect(slides[slides.length - 1]!.tipo).toBe('cta');
    expect(slides.map((s) => s.tipo)).toEqual(['capa', 'atividade', 'para_voce', 'decisoes', 'resolucao', 'cta']);
  });

  it('para_voce so existe com escalada e carrega casoId navegavel', () => {
    const sem = comporSlidesBriefing(resumoBase({ decisoes: 2 }));
    expect(sem.some((s) => s.tipo === 'para_voce')).toBe(false);
    const com = comporSlidesBriefing(
      resumoBase({
        decisoes: 2,
        escaladas: [{ casoId: 'abc:9', pedidoId: '35260211222333000181550010000048211000004821', motivo: 'politica', ts: '2026-11-28T14:00:00Z' }],
      }),
    );
    const slide = com.find((s) => s.tipo === 'para_voce');
    expect(slide?.linhas?.[0]?.casoId).toBe('abc:9');
    expect(slide?.linhas?.[0]?.texto).toContain('…004821');
  });

  it('atividade conta numeros e omite zeros, mantendo decisoes', () => {
    const r = resumoBase({ decisoes: 5, casosAssumidos: 3, emails: 4 });
    const slide = comporSlidesBriefing(r).find((s) => s.tipo === 'atividade');
    const rotulos = slide?.numeros?.map((n) => n.rotulo) ?? [];
    expect(rotulos).toContain('casos assumidos');
    expect(rotulos).toContain('decisões tomadas');
    expect(rotulos).toContain('e-mails enviados');
    expect(rotulos).not.toContain('ligações feitas');
  });

  it('decisoes narram com o motivo do operador', () => {
    const r = resumoBase({
      decisoes: 1,
      ultimasDecisoes: [{ casoId: 'p:2', acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta', ts: '2026-11-28T13:00:00Z' }],
    });
    const slide = comporSlidesBriefing(r).find((s) => s.tipo === 'decisoes');
    expect(slide?.linhas?.[0]?.texto).toContain('Liguei');
  });

  it('resolucao so entra com resolucoes > 0', () => {
    expect(comporSlidesBriefing(resumoBase({ decisoes: 1 })).some((s) => s.tipo === 'resolucao')).toBe(false);
    const slide = comporSlidesBriefing(resumoBase({ resolucoes: 2, custoPorResolucaoBrl: 0.5, custoEstimadoBrl: 1 })).find(
      (s) => s.tipo === 'resolucao',
    );
    expect(slide?.numeros?.[1]?.valor).toBe('R$ 0,50');
  });
});

describe('briefingTemConteudo', () => {
  it('zerado nao abre', () => {
    expect(briefingTemConteudo(resumoBase())).toBe(false);
  });
  it('abre com qualquer sinal de trabalho', () => {
    expect(briefingTemConteudo(resumoBase({ decisoes: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ casosAssumidos: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ resolucoes: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ respostasLidas: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ escaladas: [{ casoId: 'p:1', pedidoId: 'p', motivo: 'x', ts: '2026-11-28T10:00:00Z' }] }))).toBe(true);
  });
});

describe('formatacao', () => {
  it('dataLonga traz dia de semana e mes por extenso', () => {
    expect(dataLonga(new Date('2026-11-28T15:00:00Z'))).toContain('novembro');
  });
  it('haQuanto degrada de agora para minutos, horas e dias', () => {
    const agora = new Date('2026-11-28T15:00:00Z');
    expect(haQuanto('2026-11-28T14:59:50Z', agora)).toBe('agora');
    expect(haQuanto('2026-11-28T14:30:00Z', agora)).toBe('há 30 min');
    expect(haQuanto('2026-11-28T12:00:00Z', agora)).toBe('há 3 h');
    expect(haQuanto('2026-11-26T15:00:00Z', agora)).toBe('há 2 d');
  });
});
