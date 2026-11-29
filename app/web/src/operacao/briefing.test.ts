// Compositor do briefing do operador (spec 0032, padrão "anticipation"):
// capa sempre, atividade quando há trabalho, fila só com escalada, decisões
// com narrativa, resolução quando fechou e cta sempre por último. Dia
// zerado ainda vira capa + estado honesto + convite.

import { describe, expect, it } from 'vitest';
import type { ResumoOperador } from './api.ts';
import { briefingTemConteudo, comporSlidesBriefing, dataLonga, haQuanto, rotuloEscopo } from './briefing.ts';
import { narrarDecisao, rotuloMotivoEscalada } from './operador.ts';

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
  custoEstimadoBrl: null,
  custoParcial: false,
  custoPorResolucaoBrl: null,
  escaladas: [],
  ultimasDecisoes: [],
  ...extra,
});

describe('comporSlidesBriefing', () => {
  it('resumo zerado: só capa e cta', () => {
    const slides = comporSlidesBriefing(resumoBase());
    expect(slides.map((s) => s.tipo)).toEqual(['capa', 'cta']);
  });

  it('capa primeiro, cta por último, sempre', () => {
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
    expect(slides.map((s) => s.tipo)).toEqual(['capa', 'atividade', 'fila', 'decisoes', 'resolucao', 'cta']);
  });

  it('fila só existe com escalada e carrega casoId navegável', () => {
    const sem = comporSlidesBriefing(resumoBase({ decisoes: 2 }));
    expect(sem.some((s) => s.tipo === 'fila')).toBe(false);
    const com = comporSlidesBriefing(
      resumoBase({
        decisoes: 2,
        escaladas: [{ casoId: 'abc:9', pedidoId: '35260211222333000181550010000048211000004821', motivo: 'politica', ts: '2026-11-28T14:00:00Z' }],
      }),
    );
    const slide = com.find((s) => s.tipo === 'fila');
    expect(slide?.linhas?.[0]?.casoId).toBe('abc:9');
    expect(slide?.linhas?.[0]?.texto).toContain('…004821');
  });

  it('atividade conta números e omite zeros, mantendo decisões', () => {
    const r = resumoBase({ decisoes: 5, casosAssumidos: 3, emails: 4 });
    const slide = comporSlidesBriefing(r).find((s) => s.tipo === 'atividade');
    const rotulos = slide?.numeros?.map((n) => n.rotulo) ?? [];
    expect(rotulos).toContain('casos assumidos');
    expect(rotulos).toContain('decisões tomadas');
    expect(rotulos).toContain('e-mails enviados');
    expect(rotulos).not.toContain('ligações feitas');
  });

  it('decisões narram com o motivo do operador', () => {
    const r = resumoBase({
      decisoes: 1,
      ultimasDecisoes: [{ casoId: 'p:2', acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta', ts: '2026-11-28T13:00:00Z' }],
    });
    const slide = comporSlidesBriefing(r).find((s) => s.tipo === 'decisoes');
    expect(slide?.linhas?.[0]?.texto).toContain('Liguei');
  });

  it('resolução só entra com resolucoes > 0 e custo null vira travessão, nunca zero', () => {
    expect(comporSlidesBriefing(resumoBase({ decisoes: 1 })).some((s) => s.tipo === 'resolucao')).toBe(false);
    const sem = comporSlidesBriefing(resumoBase({ resolucoes: 2, custoEstimadoBrl: 1 })).find((s) => s.tipo === 'resolucao');
    expect(sem?.numeros?.[1]?.valor).toBe('—');
    const com = comporSlidesBriefing(resumoBase({ resolucoes: 2, custoPorResolucaoBrl: 0.5, custoEstimadoBrl: 1 })).find(
      (s) => s.tipo === 'resolucao',
    );
    expect(com?.numeros?.[1]?.valor).toBe('R$ 0,50');
  });

  it('custo desconhecido sai indisponível; zero medido aparece; parcial é explicitado', () => {
    // Contrato publicado: custoEstimadoBrl null quando nenhum evento trouxe
    // custo; custoParcial marca mistura. Nada pode renderizar undefined/NaN.
    const desconhecido = comporSlidesBriefing(resumoBase({ resolucoes: 1 })).find((s) => s.tipo === 'resolucao');
    expect(desconhecido?.numeros?.[1]?.valor).toBe('—');
    expect(desconhecido?.numeros?.[1]?.ajuda).toBe('custo do dia: indisponível');

    const zeroMedido = comporSlidesBriefing(
      resumoBase({ resolucoes: 2, custoEstimadoBrl: 0, custoParcial: false, custoPorResolucaoBrl: 0 }),
    ).find((s) => s.tipo === 'resolucao');
    // toLocaleString separa "R$" do valor com espaço não quebrável ( ).
    expect(zeroMedido?.numeros?.[1]?.valor).toBe('R$ 0,00');
    expect(zeroMedido?.numeros?.[1]?.ajuda).toBe('custo estimado do dia: R$ 0,00');

    const parcial = comporSlidesBriefing(
      resumoBase({ resolucoes: 2, custoEstimadoBrl: 2, custoParcial: true, custoPorResolucaoBrl: 1 }),
    ).find((s) => s.tipo === 'resolucao');
    expect(parcial?.numeros?.[1]?.ajuda).toBe('custo parcial do dia: R$ 2,00');

    for (const r of [
      resumoBase({ resolucoes: 1 }),
      resumoBase({ resolucoes: 2, custoEstimadoBrl: 0, custoPorResolucaoBrl: 0 }),
      resumoBase({ resolucoes: 2, custoEstimadoBrl: 2, custoParcial: true, custoPorResolucaoBrl: 1 }),
    ]) {
      expect(JSON.stringify(comporSlidesBriefing(r))).not.toMatch(/undefined|NaN/);
    }
  });

  it('escopo declarado aparece na capa; sem o campo, nada é afirmado', () => {
    // Contrato 0032: o servidor manda o rótulo da fronteira (trilha legada,
    // mandatos fora); a capa o exibe verbatim em vez de somar os mundos.
    const comEscopo = comporSlidesBriefing(
      resumoBase({
        escopo: {
          cobertura: 'trilha_operador_legada',
          excluidos: ['mandatos'],
          rotulo: 'Cobrança tradicional do período; decisões e efeitos de mandato ficam fora destas contagens.',
        },
      }),
    ).find((s) => s.tipo === 'capa');
    expect(comEscopo?.texto).toBe(
      'Cobrança tradicional do período; decisões e efeitos de mandato ficam fora destas contagens.',
    );

    const semEscopo = comporSlidesBriefing(resumoBase()).find((s) => s.tipo === 'capa');
    expect(semEscopo?.texto).toBeUndefined();
    expect(rotuloEscopo(resumoBase({ escopo: { cobertura: 'x', excluidos: [], rotulo: '  ' } }))).toBeUndefined();
  });

  it('títulos e ajudas usam plural real, sem "(s)"', () => {
    const r = resumoBase({
      decisoes: 1,
      casosAssumidos: 1,
      ligacoes: 2,
      ligacoesAtendidas: 1,
      respostasLidas: 3,
      declaracoesAutomaticas: 1,
      resolucoes: 1,
      escaladas: [{ casoId: 'p:1', pedidoId: 'p', motivo: 'politica', ts: '2026-11-28T14:00:00Z' }],
    });
    const slides = comporSlidesBriefing(r);
    expect(slides.find((s) => s.tipo === 'atividade')?.titulo).toBe('1 decisão em 1 caso');
    expect(slides.find((s) => s.tipo === 'fila')?.titulo).toBe('1 caso voltou para o analista');
    expect(slides.find((s) => s.tipo === 'resolucao')?.titulo).toBe('1 caso resolvido');
    const ajudas = slides.find((s) => s.tipo === 'atividade')?.numeros?.map((n) => n.ajuda ?? '') ?? [];
    expect(ajudas).toContain('1 atendida');
    expect(ajudas).toContain('1 gravada sem revisão');
    expect(JSON.stringify(slides)).not.toContain('(s)');
  });
});

describe('briefingTemConteudo', () => {
  it('zerado não tem conteúdo', () => {
    expect(briefingTemConteudo(resumoBase())).toBe(false);
  });
  it('tem conteúdo com qualquer sinal de trabalho', () => {
    expect(briefingTemConteudo(resumoBase({ decisoes: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ casosAssumidos: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ resolucoes: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ respostasLidas: 1 }))).toBe(true);
    expect(briefingTemConteudo(resumoBase({ escaladas: [{ casoId: 'p:1', pedidoId: 'p', motivo: 'x', ts: '2026-11-28T10:00:00Z' }] }))).toBe(true);
  });
});

describe('narradores locais', () => {
  it('narrarDecisao conjuga verbo e motivo', () => {
    expect(narrarDecisao({ acao: 'cobrar', canal: 'whatsapp', racional: '2 e-mails sem resposta' }))
      .toBe('Mandei WhatsApp porque 2 e-mails sem resposta');
    expect(narrarDecisao({ acao: 'escalar' })).toBe('Devolvi o caso para o analista');
  });
  it('rotuloMotivoEscalada cobre os motivos conhecidos e degrada com código', () => {
    expect(rotuloMotivoEscalada('politica')).toBe('a política barrou o contato');
    expect(rotuloMotivoEscalada('motivo_novo')).toBe('motivo novo');
  });
});

describe('formatacao', () => {
  it('dataLonga traz dia de semana e mês por extenso', () => {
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
