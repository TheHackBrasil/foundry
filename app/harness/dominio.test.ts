// T020: modelo de dominio evolutivo — livros separados, evolucao por eventos
// e tempo, relogio controlavel, ids e rng reproduziveis por seed.

import { describe, expect, it } from 'vitest';
import {
  criarDominio,
  criarRelogio,
  variante,
  DIA_MS,
  HORA_MS,
} from './dominio.js';

const T0 = '2026-02-10T12:00:00Z';
const OPTS = { seed: 'alfa', namespace: 'ws-sim-1', t0Iso: T0 };

describe('dominio: relogio e rng', () => {
  it('relogio avanca so quando mandado', () => {
    const r = criarRelogio(new Date(T0));
    expect(r.agora().toISOString()).toBe(new Date(T0).toISOString());
    r.avancar(2 * HORA_MS);
    expect(r.decorridoMs()).toBe(2 * HORA_MS);
    expect(r.agora().toISOString()).toBe('2026-02-10T14:00:00.000Z');
  });

  it('rng e ids sao reproduziveis por seed e namespace', () => {
    const a = criarDominio(OPTS);
    const b = criarDominio(OPTS);
    const c = criarDominio({ ...OPTS, namespace: 'ws-sim-2' });
    expect([a.rng(), a.rng(), a.rng()]).toEqual([b.rng(), b.rng(), b.rng()]);
    expect(a.ids.proximo('msg')).toBe(b.ids.proximo('msg'));
    expect(a.ids.proximo('msg')).not.toBe(a.ids.proximo('msg'));
    expect(a.ids.proximo('msg')).not.toBe(c.ids.proximo('msg'));
  });

  it('variante depende da chave, nao so da seed', () => {
    const ops = ['x', 'y', 'z'] as const;
    const porChave = new Set(['a', 'b', 'c', 'd', 'e'].map((k) => variante('s1', k, ops)));
    expect(porChave.size).toBeGreaterThan(1); // chaves diferentes -> textos diferentes
    expect(variante('s1', 'a', ops)).toBe(variante('s1', 'a', ops)); // estavel
  });
});

describe('dominio: livros separados', () => {
  it('fato, conhecimento e declarado nao se misturam', () => {
    const d = criarDominio(OPTS);
    d.fato.previsaoIso = '2026-02-15';
    // o fato mudou mas a contraparte ainda nao sabe
    expect(d.saber()!.previsaoIso).toBeNull();
    d.agendar(HORA_MS, { tipo: 'informacao', previsaoIso: '2026-02-15', local: 'Curitiba' });
    d.avancar(30 * 60_000); // ainda nao chegou a informacao
    expect(d.saber()!.previsaoIso).toBeNull();
    d.avancar(30 * 60_000); // agora sim
    expect(d.saber()!.previsaoIso).toBe('2026-02-15');
    expect(d.saber()!.local).toBe('Curitiba');
    // declaracao vai para o livro de declaracoes, sem tocar o fato
    d.registrarDeclaracao('email', { previsaoEntrega: '2026-02-15' }, 'previsao 15/02');
    expect(d.declarado).toHaveLength(1);
    expect(d.fato.previsaoIso).toBe('2026-02-15');
  });

  it('ocorrencia muda o fato, nao o conhecimento: a divergencia e real', () => {
    const d = criarDominio({
      ...OPTS,
      conhecimentoInicial: { status: 'em_transito', previsaoIso: '2026-02-12' },
    });
    d.fato.previsaoIso = '2026-02-12';
    d.agendar(HORA_MS, {
      tipo: 'ocorrencia',
      motivo: 'veiculo quebrou',
      novaPrevisaoIso: '2026-02-18',
    });
    d.avancar(2 * HORA_MS);
    expect(d.fato.previsaoIso).toBe('2026-02-18');
    expect(d.saber()!.previsaoIso).toBe('2026-02-12'); // ela ainda declara o velho
  });

  it('redespacho e um quarto livro explicito e opcional', () => {
    const d = criarDominio(OPTS);
    expect(d.redespacho).toBeNull();
    expect(d.saber('subcontratado')).toBeNull();
    d.agendar(0, { tipo: 'redespacho', subcontratado: 'Transp B' });
    d.agendar(HORA_MS, { tipo: 'informacao', para: 'subcontratado', local: 'Dep. B' });
    d.avancar(0);
    expect(d.redespacho?.subcontratado).toBe('Transp B');
    d.avancar(2 * HORA_MS);
    expect(d.saber('subcontratado')!.local).toBe('Dep. B');
    expect(d.saber()!.local).toBeNull(); // a contratada nao ficou sabendo
  });

  it('historico e append-only em ordem de aplicacao', () => {
    const d = criarDominio(OPTS);
    d.agendar(2 * HORA_MS, { tipo: 'movimentacao', local: 'B' });
    d.agendar(HORA_MS, { tipo: 'movimentacao', local: 'A' });
    d.avancar(3 * HORA_MS);
    expect(d.historico.map((h) => (h.evento as { local: string }).local)).toEqual(['A', 'B']);
    const n = d.historico.length;
    d.avancar(DIA_MS);
    expect(d.historico.length).toBe(n); // nada foi apagado nem reescrito
  });

  it('sequencia por chave de thread e independente', () => {
    const d = criarDominio(OPTS);
    expect(d.proximaSequencia('email:p1')).toBe(1);
    expect(d.proximaSequencia('email:p1')).toBe(2);
    expect(d.proximaSequencia('ligacao:c1')).toBe(1);
  });
});
