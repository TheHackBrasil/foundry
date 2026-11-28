// Contrato fixture x parser (spec 0021, T040/T041): a fixture pública que
// alimenta o laboratório precisa ler limpa pelo parser real. Se alguém editar
// o JSONL à mão e quebrar uma linha, este teste falha antes da tela.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { organizarEvals, organizarOperacional } from './organizar.ts';
import { parsearIndice, parsearRelatorioJsonl } from './parser.ts';

const PASTA = join(import.meta.dirname, '../../public/laboratorio');

function ler(arquivo: string): string {
  return readFileSync(join(PASTA, arquivo), 'utf8');
}

describe('fixture pública do laboratório', () => {
  it('index.json é válido e aponta para arquivos que existem', () => {
    // Preparação
    const indice = parsearIndice(JSON.parse(ler('index.json')));

    // Verificação
    expect(indice.ok).toBe(true);
    if (!indice.ok) return;
    expect(indice.indice.relatorios.length).toBeGreaterThanOrEqual(1);
    expect(indice.indice.entradasDescartadas).toBe(0);
    for (const entrada of indice.indice.relatorios) {
      expect(() => ler(entrada.arquivo), entrada.arquivo).not.toThrow();
    }
  });

  it('evals-smoke.jsonl lê sem nenhum erro de linha', () => {
    // Ação
    const r = parsearRelatorioJsonl(ler('evals-smoke.jsonl'));

    // Verificação
    expect(r.formato).toBe('evals');
    expect(r.erros).toEqual([]);
  });

  it('evals-smoke.jsonl traz as duas configurações, tentativas, evidências e resumos', () => {
    // Ação
    const runs = organizarEvals(parsearRelatorioJsonl(ler('evals-smoke.jsonl')).linhas);

    // Verificação
    expect(runs).toHaveLength(1);
    const run = runs[0];
    expect(run?.run?.configuracoes).toEqual(['truncamento', 'estruturado']);
    expect(run?.tentativas.length).toBeGreaterThanOrEqual(4);
    expect(run?.evidenciasPorTentativa.size).toBeGreaterThanOrEqual(1);
    expect(run?.resumos.filter((x) => !x.familia && !x.split).map((x) => x.configuracao).sort()).toEqual(['estruturado', 'truncamento']);
    expect(run?.resumos.some((x) => x.familia)).toBe(true);
    expect(run?.errosRun.length).toBeGreaterThanOrEqual(1);
    // Toda linha é sintética e as classificações de evidência cobrem os três tipos
    const classes = new Set<string>();
    for (const evs of run?.evidenciasPorTentativa.values() ?? []) {
      for (const ev of evs) classes.add(ev.classificacao);
    }
    expect(classes).toEqual(new Set(['fato_fisico', 'conhecimento_contraparte', 'declaracao']));
  });

  it('operacional-demo.jsonl lê no formato antigo sem erro de linha', () => {
    // Ação
    const r = parsearRelatorioJsonl(ler('operacional-demo.jsonl'));

    // Verificação
    expect(r.formato).toBe('operacional');
    expect(r.erros).toEqual([]);
    const cenarios = organizarOperacional(r.linhas);
    expect(cenarios).toHaveLength(1);
    expect(cenarios[0]?.verificacoes.length).toBeGreaterThanOrEqual(1);
    expect(cenarios[0]?.resumo).not.toBeNull();
  });
});
