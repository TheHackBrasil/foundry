// Verificacoes do cenario avaliadas sobre o que a execucao observou
// (RF27): cada esperado sai com ok e o observado medido nos livros do
// dominio e nas respostas compostas. O que a execucao nao exerceu sai
// como falha com a razao no observado — nunca como aprovada nem omitida.

import { describe, expect, it } from 'vitest';
import { criarCenario, type Cenario, type ObservacaoExecucao } from './cenarios.js';

const OP = { seed: 'seed-t', namespace: 'ns-t' };
const obs = (c: Cenario): ObservacaoExecucao => ({ dominio: c.transportadora.dominio, respostas: [] });
const email = (pedidoId: string) => ({
  canal: 'email' as const,
  pedidoId,
  threadKey: 't1',
  textoRecebido: 'qual a previsao de entrega?',
});

describe('verificacao do cenario sobre a execucao (RF27)', () => {
  it('sem nenhum contato, cada esperado sai como falha com o motivo no observado', () => {
    for (const nome of ['cooperativa', 'retorno_prometido', 'contraditoria']) {
      const c = criarCenario(nome, OP);
      const rs = c.esperado.verificacoes.map((v) => v.avaliar(obs(c)));
      expect(rs.length).toBeGreaterThan(0);
      for (const r of rs) {
        expect(r.ok).toBe(false);
        expect(r.observado.length).toBeGreaterThan(0);
      }
    }
    // silenciosa e a excecao invertida: nenhum e-mail e o comportamento
    // esperado — so a checagem da ligacao (ausente no CLI) falha.
    const s = criarCenario('silenciosa', OP);
    const [semEmail, ligacao] = s.esperado.verificacoes.map((v) => v.avaliar(obs(s)));
    expect(semEmail!.ok).toBe(true);
    expect(ligacao!.ok).toBe(false);
    expect(ligacao!.observado).toContain('ligacao');
  });

  it('cooperativa: resposta com a previsao do livro aprova as duas checagens', () => {
    const c = criarCenario('cooperativa', OP);
    const d = c.transportadora.responder(email('p1'));
    expect(d.tipo).toBe('responder');
    const rs = c.esperado.verificacoes.map((v) => v.avaliar(obs(c)));
    expect(rs.map((r) => r.ok)).toEqual([true, true]);
  });

  it('retorno_prometido: a primeira resposta e promessa com prazo, sem previsao', () => {
    const c = criarCenario('retorno_prometido', OP);
    const d = c.transportadora.responder(email('p1'));
    expect(d.tipo).toBe('responder');
    const [promessa, depois] = c.esperado.verificacoes.map((v) => v.avaliar(obs(c)));
    expect(promessa!.ok).toBe(true);
    // Sem o evento de informacao na agenda, a segunda checagem falha dizendo
    // o que faltou — e o observado explica, nao esconde.
    expect(depois!.ok).toBe(false);
    expect(depois!.observado).toContain('informacao');
  });
});
