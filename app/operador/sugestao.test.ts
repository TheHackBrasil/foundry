// Sugestão de política do operador (spec 0021, RF6, T122). Projeção pura
// sobre memórias sintéticas (A7): canal mudo -> canalInicial, faixa
// dominante -> janelaPreferida, já decidida não reaparece.
import { describe, expect, it } from 'vitest';
import type { HistoricoTransportadora, MemoriaSemantica } from './memoria.js';
import { gerarSugestoes, idSugestao, slugTransportadora, sugerirPoliticas } from './sugestao.js';

const AGORA = '2026-11-28T12:00:00Z';

const memoria = (
  historico: HistoricoTransportadora,
  faixasPorCanal: MemoriaSemantica['notas']['faixasPorCanal'] = {},
  canalMelhor: MemoriaSemantica['notas']['canalMelhor'] = null,
): MemoriaSemantica => ({
  historico,
  notas: { canalMelhor, faixasPorCanal, ultimoContatoQueRespondeu: null },
});

describe('sugestão de canalInicial', () => {
  // O caso da spec: 4 e-mails sem resposta, ligação atendida 2x.
  const muda = memoria({
    email: { tentativas: 4, respostas: 0, minutosMedioResposta: null },
    ligacao: { tentativas: 2, respostas: 2, minutosMedioResposta: 3 },
  });

  it('canal com 3+ tentativas e 0 respostas, outro respondendo: sugere o que responde', () => {
    const s = sugerirPoliticas({ JSL: muda }, {}, AGORA);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({
      id: 'jsl:canalInicial',
      transportadora: 'JSL',
      tipo: 'canalInicial',
      ajuste: { canalInicial: 'ligacao' },
    });
    expect(s[0]!.texto).toContain('4 e-mails sem resposta');
    expect(s[0]!.texto).toContain('ligação com 2 respostas');
  });

  it('menos de 3 tentativas no canal mudo não sugere', () => {
    const m = memoria({
      email: { tentativas: 2, respostas: 0, minutosMedioResposta: null },
      ligacao: { tentativas: 2, respostas: 2, minutosMedioResposta: 3 },
    });
    expect(sugerirPoliticas({ JSL: m }, {}, AGORA)).toHaveLength(0);
  });

  it('canal mudo sem outro canal com resposta não sugere', () => {
    const m = memoria({ email: { tentativas: 5, respostas: 0, minutosMedioResposta: null } });
    expect(sugerirPoliticas({ JSL: m }, {}, AGORA)).toHaveLength(0);
  });

  it('aceita o mapa como Map e sugere portal quando é o que responde', () => {
    const m = memoria(
      {
        whatsapp: { tentativas: 3, respostas: 0, minutosMedioResposta: null },
        portal: { tentativas: 2, respostas: 1, minutosMedioResposta: 5 },
      },
      {},
      'portal',
    );
    const s = sugerirPoliticas(new Map([['TSL', m]]), {}, AGORA);
    expect(s.map((x) => x.ajuste.canalInicial)).toEqual(['portal']);
    expect(s[0]!.texto).toContain('3 mensagens de WhatsApp sem resposta');
  });
});

describe('sugestão de janelaPreferida', () => {
  it('faixa com 80%+ das respostas sugere a janela', () => {
    const m = memoria(
      { email: { tentativas: 5, respostas: 5, minutosMedioResposta: 30 } },
      { email: { manha: 4, tarde: 1 } },
    );
    const s = sugerirPoliticas({ JSL: m }, {}, AGORA);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ id: 'jsl:janelaPreferida', tipo: 'janelaPreferida', ajuste: { janelaPreferida: 'manha' } });
    expect(s[0]!.texto).toContain('4 de 5 respostas chegaram de manhã');
  });

  it('faixas divididas ou poucas respostas não sugerem', () => {
    const dividida = memoria(
      { email: { tentativas: 5, respostas: 4, minutosMedioResposta: 30 } },
      { email: { manha: 2, tarde: 2 } },
    );
    expect(sugerirPoliticas({ JSL: dividida }, {}, AGORA)).toHaveLength(0);
    const poucas = memoria(
      { email: { tentativas: 5, respostas: 1, minutosMedioResposta: 30 } },
      { email: { manha: 1 } },
    );
    expect(sugerirPoliticas({ JSL: poucas }, {}, AGORA)).toHaveLength(0);
  });

  it('soma as respostas de todos os canais na mesma faixa', () => {
    const m = memoria(
      {
        email: { tentativas: 4, respostas: 1, minutosMedioResposta: 10 },
        portal: { tentativas: 3, respostas: 3, minutosMedioResposta: 5 },
      },
      { email: { noite: 1 }, portal: { noite: 3 } },
    );
    const s = sugerirPoliticas({ JSL: m }, {}, AGORA);
    expect(s.map((x) => x.ajuste.janelaPreferida)).toEqual(['noite']);
  });
});

describe('decisão e determinismo', () => {
  const m = memoria({
    email: { tentativas: 4, respostas: 0, minutosMedioResposta: null },
    ligacao: { tentativas: 2, respostas: 2, minutosMedioResposta: 3 },
  });

  it('id já decidido não volta como pendente; os demais continuam', () => {
    const m2 = memoria(
      { email: { tentativas: 5, respostas: 5, minutosMedioResposta: 20 } },
      { email: { tarde: 5 } },
    );
    const geradas = gerarSugestoes({ JSL: m, TSL: m2 }, AGORA).map((s) => s.id).sort();
    expect(geradas).toEqual(['jsl:canalInicial', 'tsl:janelaPreferida']);
    const pendentes = sugerirPoliticas(
      { JSL: m, TSL: m2 },
      { 'jsl:canalInicial': { status: 'aprovada', decididaEm: '2026-11-28T10:00:00Z' } },
      AGORA,
    );
    expect(pendentes.map((s) => s.id)).toEqual(['tsl:janelaPreferida']);
  });

  it('sugestoesDecididas ausente vale {}', () => {
    expect(sugerirPoliticas({ JSL: m }, undefined, AGORA)).toHaveLength(1);
  });

  it('id é determinístico: mesma transportadora e tipo dão o mesmo id', () => {
    expect(idSugestao('JSL Transportes', 'canalInicial')).toBe(idSugestao('JSL Transportes', 'canalInicial'));
    expect(slugTransportadora('JSL Transportes Ltda.')).toBe('jsl-transportes-ltda');
    expect(slugTransportadora('Ágil Entregas')).toBe('agil-entregas');
    expect(slugTransportadora('')).toBe('transportadora');
  });
});
