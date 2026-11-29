// T021: os cinco cenarios nomeados sobre o modelo de dominio. A decisao sai
// do estado dos livros (nao do numero da mensagem) e a redacao varia por
// seed sem hardcode na sequencia.

import { describe, expect, it } from 'vitest';
import { criarCenario, NOMES_CENARIOS, DOMINIO_TRANSP } from './cenarios.js';
import type { ContextoContato } from './personas.js';
import { HORA_MS } from './dominio.js';

const T0 = '2026-02-10T12:00:00Z';
const OPTS = { seed: 's1', namespace: 'ws-1', t0Iso: T0 };

const email = (texto = ''): ContextoContato => ({
  canal: 'email',
  pedidoId: '3526...',
  threadKey: '<cobranca.1@forseti>',
  textoRecebido: texto,
});
const ligacao = (pergunta: string): ContextoContato => ({
  canal: 'ligacao',
  pedidoId: '3526...',
  threadKey: 'call-1',
  textoRecebido: pergunta,
});

describe('cenarios nomeados', () => {
  it('tem os cinco cenarios exigidos mais os quatro portados do Gui', () => {
    expect(NOMES_CENARIOS.sort()).toEqual(
      [
        'contraditoria',
        'cooperativa',
        'entrega_com_ressalva',
        'entrega_sem_comprovante',
        'nota_divergente',
        'promessa_cascata',
        'resposta_parcial',
        'retorno_prometido',
        'silenciosa',
      ].sort(),
    );
  });

  it('cooperativa responde de primeira com a previsao do conhecimento', () => {
    const c = criarCenario('cooperativa', OPTS);
    const d = c.transportadora.responder(email());
    expect(d.tipo).toBe('responder');
    if (d.tipo !== 'responder') return;
    expect(d.campos['previsaoEntrega']).toBe(c.transportadora.dominio.conhecimento.previsaoIso);
    expect(d.corpo).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    // a declaracao foi para o livro
    expect(c.transportadora.dominio.declarado).toHaveLength(1);
    expect(c.remetente).toContain(DOMINIO_TRANSP);
  });

  it('retorno_prometido: sem informacao promete retorno; informada, declara', () => {
    const c = criarCenario('retorno_prometido', OPTS);
    const d = c.transportadora.dominio;
    const r1 = c.transportadora.responder(email());
    expect(r1.tipo).toBe('responder');
    if (r1.tipo !== 'responder') return;
    expect(r1.campos['previsaoEntrega']).toBeUndefined(); // nao inventa data
    expect(r1.corpo).toMatch(/retorn|verificar|apurando/i);
    expect(r1.corpo).toMatch(/\d{2}\/\d{2}\/\d{4}/); // promessa com prazo
    // a informacao chega no dominio, a proxima resposta ja traz a data
    d.avancar(13 * HORA_MS);
    const r2 = c.transportadora.responder(email());
    if (r2.tipo !== 'responder') throw new Error('esperava resposta');
    expect(r2.campos['previsaoEntrega']).toBe(d.conhecimento.previsaoIso);
    expect(r2.corpo).toContain(d.conhecimento.local!);
  });

  it('silenciosa: nada por email, responde na ligacao', () => {
    const c = criarCenario('silenciosa', OPTS);
    expect(c.transportadora.responder(email()).tipo).toBe('silencio');
    expect(c.transportadora.responder(email()).tipo).toBe('silencio');
    const fala = c.transportadora.responder(ligacao('Qual a previsao?'));
    expect(fala.tipo).toBe('fala');
    if (fala.tipo === 'fala') expect(fala.texto).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });

  it('contraditoria acumula duas previsoes diferentes no livro declarado', () => {
    const c = criarCenario('contraditoria', OPTS);
    const d = c.transportadora.dominio;
    const r1 = c.transportadora.responder(email());
    if (r1.tipo !== 'responder') throw new Error('esperava resposta');
    d.avancar(13 * HORA_MS); // a informacao nova muda o conhecimento
    const r2 = c.transportadora.responder(email());
    if (r2.tipo !== 'responder') throw new Error('esperava resposta');
    const previsoes = d.declarado.map((x) => x.campos['previsaoEntrega']);
    expect(new Set(previsoes).size).toBe(2); // contradicao registrada nos livros
  });

  it('entrega_sem_comprovante declara entrega sem emitir comprovante', () => {
    const c = criarCenario('entrega_sem_comprovante', OPTS);
    const d = c.transportadora.dominio;
    const r = c.transportadora.responder(email('status da carga?'));
    if (r.tipo !== 'responder') throw new Error('esperava resposta');
    expect(r.campos['statusEntrega']).toBe('entregue');
    expect(d.fato.entregue).toBe(true);
    expect(d.fato.comprovanteEmitido).toBe(false);
    const r2 = c.transportadora.responder(email('manda o comprovante'));
    if (r2.tipo !== 'responder') throw new Error('esperava resposta');
    expect(r2.corpo).toMatch(/canhoto|comprovante/i);
  });
});

describe('variedade textual por seed', () => {
  it('mesma seed reproduz o texto; seeds diferentes variam', () => {
    const corpos = (seed: string): string[] => {
      const c = criarCenario('cooperativa', { ...OPTS, seed });
      const r = c.transportadora.responder(email());
      return r.tipo === 'responder' ? [r.corpo] : [];
    };
    expect(corpos('s1')).toEqual(corpos('s1'));
    const diferentes = ['s2', 's3', 's4', 's5'].map((s) => corpos(s)[0]);
    expect(new Set(diferentes).size).toBeGreaterThan(1);
  });
});
