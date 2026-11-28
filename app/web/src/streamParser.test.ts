import { describe, expect, it } from 'vitest';
import { parseEventoStream } from './apiOps.ts';
import { acumularBlocoUnico } from './components/assistente/conversaUtils.ts';
import type { BlocoGenUI } from '../../shared/model.ts';

const json = (v: unknown): string => JSON.stringify(v);

describe('parser de eventos SSE do assistente', () => {
  it('aceita bloco sem partes quando o tipo não exige partes', () => {
    const ev = parseEventoStream(json({
      tipo: 'bloco',
      bloco: { id: 'execucao-geral', tipo: 'execucao_resultado', titulo: 'Execução e resultado' },
    }));
    expect(ev?.tipo).toBe('bloco');
  });

  it('aceita os tipos estruturais usados pelo compositor', () => {
    const blocos: BlocoGenUI[] = [
      { id: 'cmp', tipo: 'comparador_conflito', titulo: 'Conflito', campo: 'pesoTotal', fonteA: 'nfe', fonteB: 'cte' },
      { id: 'sim', tipo: 'simulador_interativo', titulo: 'Simular', campoInicial: 'previsaoEntrega' },
      { id: 'linha', tipo: 'linha_tempo_causal', titulo: 'Linha', incluirSinais: false },
    ];
    for (const bloco of blocos) {
      expect(parseEventoStream(json({ tipo: 'bloco', bloco }))?.tipo).toBe('bloco');
    }
  });

  it('rejeita tipo desconhecido, shape essencial ausente e enum inválido', () => {
    for (const bloco of [
      { id: 'x', tipo: 'html_livre', titulo: 'X' },
      { id: 'x', tipo: 'cartoes_despacho', titulo: 'X', rascunhos: [] },
      { id: 'x', tipo: 'checklist_papel', titulo: 'X', parte: 'root', camposPrioritarios: [] },
    ]) {
      expect(parseEventoStream(json({ tipo: 'bloco', bloco }))).toBeNull();
    }
  });

  it('evento repetido atualiza o card por identidade em vez de empilhar cópia', () => {
    const antes: BlocoGenUI[] = [
      { id: 'execucao-geral', tipo: 'execucao_resultado', titulo: 'Execução antiga' },
    ];
    const repetido: BlocoGenUI = { id: 'execucao-geral', tipo: 'execucao_resultado', titulo: 'Execução atual' };
    const depois = acumularBlocoUnico(antes, repetido);
    expect(depois).toHaveLength(1);
    expect(depois[0]?.titulo).toBe('Execução atual');
  });
});
