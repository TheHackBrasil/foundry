// Teste estatico da fixture do ensaio (brief demo-ensaio): prova que os
// dados do manifesto produzem um documento que o parser real aceita e duas
// definicoes de mandato que a politica real valida. Nao sobe servidor nem
// banco; a execucao de ponta a ponta e dos scripts em scripts/demo-mandatos/.

import { describe, expect, it } from 'vitest';
import { parseCsv } from '../../server/ingest/csv.js';
import { validarDefinicaoMandato } from '../../shared/mandate.js';
import {
  alvoForaDoEscopo,
  csvDoPedido,
  dataPrevisao,
  definicaoMandatoPausa,
  definicaoMandatoPrincipal,
  lerManifesto,
} from './fixture.js';

const manifesto = lerManifesto();
const agora = new Date('2026-11-29T18:00:00.000Z');
const casos = { semAtualizacao: `${manifesto.fixture.pedidoId}:7`, entregaSemConfirmacao: `${manifesto.fixture.pedidoId}:8` };

describe('fixture do ensaio de mandatos', () => {
  it('CSV do pedido passa no parser real com previsao no passado', () => {
    const docs = parseCsv(csvDoPedido(manifesto, agora));
    expect(docs).toHaveLength(1);
    const doc = docs[0]!;
    expect(doc.pedidoId).toBe(manifesto.fixture.pedidoId);
    expect(doc.docTipo).toBe('planilha');
    expect(doc.campos.status).toBe('em_transito');
    expect(Date.parse(doc.campos.previsaoEntrega!)).toBeLessThan(agora.getTime());
  });

  it('contatos da agenda usam so destinos loopback controlados', () => {
    for (const c of manifesto.fixture.contatos) {
      expect(c.canal).toBe('email');
      expect(c.destino.endsWith('@loopback.test')).toBe(true);
    }
    expect(new Set(manifesto.fixture.contatos.map((c) => `${c.parte}|${c.canal}`)).size).toBe(manifesto.fixture.contatos.length);
  });

  it('definicao principal valida na politica real e aprova duas tuplas exatas', () => {
    const definicao = definicaoMandatoPrincipal(manifesto, casos, agora);
    const r = validarDefinicaoMandato(definicao);
    expect(r.ok).toBe(true);
    expect(definicao.escopo.alvos).toHaveLength(2);
    expect(definicao.escopo.casos.sort()).toEqual([casos.entregaSemConfirmacao, casos.semAtualizacao].sort());
    for (const a of definicao.escopo.alvos) {
      expect(a.destinatario.endsWith('@loopback.test')).toBe(true);
    }
    expect(definicao.limites.maxEfeitos).toBe(2);
    expect(Date.parse(definicao.vigencia.iniciaEm)).toBeLessThan(agora.getTime());
    expect(Date.parse(definicao.vigencia.expiraEm)).toBeGreaterThan(agora.getTime());
  });

  it('definicao de pausa valida, com vigencia futura e escopo declarado para a combinacao cruzada', () => {
    const definicao = definicaoMandatoPausa(manifesto, casos, agora);
    const r = validarDefinicaoMandato(definicao);
    expect(r.ok).toBe(true);
    expect(Date.parse(definicao.vigencia.iniciaEm)).toBeGreaterThan(agora.getTime());
    // A tupla cruzada do teste de bloqueio tem tudo declarado, nada aprovado.
    const cruzado = alvoForaDoEscopo(manifesto, casos);
    expect(definicao.escopo.pedidos).toContain(cruzado.pedidoId);
    expect(definicao.escopo.casos).toContain(cruzado.casoId);
    expect(definicao.escopo.destinatarios).toContain(cruzado.destinatario);
    const aprovada = definicao.escopo.alvos.some(
      (a) => a.pedidoId === cruzado.pedidoId && a.casoId === cruzado.casoId && a.destinatario === cruzado.destinatario,
    );
    expect(aprovada).toBe(false);
    // O primeiro alvo repete o alvo 1 do mandato principal: e a alimentacao
    // da deduplicacao contra efeito ja aceito.
    const principal = definicaoMandatoPrincipal(manifesto, casos, agora);
    expect(definicao.escopo.alvos[0]).toEqual(principal.escopo.alvos[0]);
  });

  it('data da previsao acompanha o relogio da execucao', () => {
    expect(dataPrevisao(agora, -2)).toBe('2026-11-27');
  });
});
