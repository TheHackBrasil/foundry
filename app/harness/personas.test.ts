// T021: os cinco cenarios nomeados sobre o modelo de dominio. A decisao sai
// do estado dos livros (nao do numero da mensagem) e a redacao varia por
// seed sem hardcode na sequencia.

import { describe, expect, it } from 'vitest';
import { criarCenario, NOMES_BANCADA, NOMES_CENARIOS, DOMINIO_TRANSP, roteiro } from './cenarios.js';
import { EstadoPersonas, dataRelativa, decidir, type ContextoContato } from './personas.js';
import { HORA_MS } from './dominio.js';

const T0 = '2026-02-10T12:00:00Z';
const OPTS = { seed: 's1', namespace: 'ws-1', t0Iso: T0 };

// Relogio e pedido da suite de roteiros de bancada (spec 0021).
const AGORA = new Date('2026-11-28T12:00:00Z');
const PEDIDO = '35260211222333000181550010000048211000004821';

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

  // --- roteiros de bancada (spec 0021): decisao deterministica por
  // sequencia da thread, dois livros (verdade x declarado), datas relativas.
  it('roteiro cooperativa responde ja na primeira cobranca com status e previsao', () => {
    const r = roteiro('cooperativa');
    const d = decidir(r, { sequencia: 1, pedidoId: PEDIDO, agora: AGORA });
    expect(d.tipo).toBe('responder');
    if (d.tipo !== 'responder') return;
    expect(d.corpo).toContain(PEDIDO);
    expect(d.corpo).toContain('em transito');
    expect(d.corpo).toContain('30/11/2026'); // hoje + previsaoDias=2
  });

  it('roteiro evasiva enrola na primeira e diverge na segunda cobranca', () => {
    const r = roteiro('evasiva');
    const primeira = decidir(r, { sequencia: 1, pedidoId: PEDIDO, agora: AGORA });
    const segunda = decidir(r, { sequencia: 2, pedidoId: PEDIDO, agora: AGORA });
    expect(primeira.tipo).toBe('responder');
    expect(segunda.tipo).toBe('responder');
    if (primeira.tipo !== 'responder' || segunda.tipo !== 'responder') return;
    expect(primeira.corpo).toContain('verificar');
    // Segunda resposta declara o livro otimista: em transito + hoje+2, enquanto
    // a verdade do roteiro e atrasada com hoje+6 (quebra na serra).
    expect(segunda.corpo).toContain('em transito');
    expect(segunda.corpo).toContain('30/11/2026');
    expect(r.verdade.statusReal).toBe('atrasada');
    expect(r.declarado.previsaoDias).toBeLessThan(r.verdade.previsaoRealDias);
  });

  it('roteiro silenciosa nunca responde', () => {
    const r = roteiro('silenciosa');
    expect(decidir(r, { sequencia: 1, pedidoId: PEDIDO, agora: AGORA }).tipo).toBe('silencio');
    expect(decidir(r, { sequencia: 9, pedidoId: PEDIDO, agora: AGORA }).tipo).toBe('silencio');
  });

  it('resposta_parcial so responde metade das cobrancas', () => {
    const r = roteiro('resposta_parcial');
    expect(decidir(r, { sequencia: 1, pedidoId: PEDIDO, agora: AGORA }).tipo).toBe('silencio');
    const segunda = decidir(r, { sequencia: 2, pedidoId: PEDIDO, agora: AGORA });
    expect(segunda.tipo).toBe('responder');
    if (segunda.tipo !== 'responder') return;
    expect(segunda.corpo).toContain('em transito');
    expect(decidir(r, { sequencia: 3, pedidoId: PEDIDO, agora: AGORA }).tipo).toBe('silencio');
    expect(decidir(r, { sequencia: 4, pedidoId: PEDIDO, agora: AGORA }).tipo).toBe('responder');
  });

  it('portal_only nunca fala por escrito (o status dela so existe no portal)', () => {
    const r = roteiro('portal_only');
    for (const sequencia of [1, 2, 5]) {
      expect(decidir(r, { sequencia, pedidoId: PEDIDO, agora: AGORA }).tipo).toBe('silencio');
    }
    expect(r.declarado.status).toBe('em_transito');
  });

  it('atraso_cascata promete retorno duas vezes e so declara na terceira', () => {
    const r = roteiro('atraso_cascata');
    const primeira = decidir(r, { sequencia: 1, pedidoId: PEDIDO, agora: AGORA });
    const segunda = decidir(r, { sequencia: 2, pedidoId: PEDIDO, agora: AGORA });
    const terceira = decidir(r, { sequencia: 3, pedidoId: PEDIDO, agora: AGORA });
    for (const d of [primeira, segunda]) {
      expect(d.tipo).toBe('responder');
      if (d.tipo !== 'responder') continue;
      expect(d.corpo).toContain('retorno');
      expect(d.corpo).not.toContain('em atraso');
    }
    expect(terceira.tipo).toBe('responder');
    if (terceira.tipo !== 'responder') return;
    expect(terceira.corpo).toContain('em atraso');
    expect(terceira.corpo).toContain('03/12/2026'); // hoje + previsaoDias=5
    expect(r.verdade.statusReal).toBe('atrasada');
  });

  it('conta mensagens por chave de thread', () => {
    const e = new EstadoPersonas();
    expect(e.proximaSequencia('a')).toBe(1);
    expect(e.proximaSequencia('b')).toBe(1);
    expect(e.proximaSequencia('a')).toBe(2);
  });

  it('dataRelativa devolve ISO e dd/mm/aaaa', () => {
    expect(dataRelativa(AGORA, 2)).toEqual({ iso: '2026-11-30', br: '30/11/2026' });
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

  it('os seis roteiros de bancada nomeados existem', () => {
    expect(NOMES_BANCADA).toEqual(['cooperativa', 'evasiva', 'silenciosa', 'resposta_parcial', 'portal_only', 'atraso_cascata']);
    for (const n of NOMES_BANCADA) expect(roteiro(n).nome).toBe(n);
  });
});
