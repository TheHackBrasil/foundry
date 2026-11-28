// Testes do relatorio forseti-evals-relatorio@1 e da agregacao (spec 0021,
// T014/T015): contrato de envelope por linha, leitura estrita, denominadores
// explicitos e custo desconhecido que nunca vira zero.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { agregarTentativas, compararConfiguracoes } from './agregacao.js';
import { EscritorRelatorio, lerRelatorio, FORMATO_RELATORIO, type LinhaTentativa } from './relatorio.js';

const pastaTmp = mkdtempSync(join(tmpdir(), 'evals-relatorio-'));
afterAll(() => rmSync(pastaTmp, { recursive: true, force: true }));

function tentativa(parcial: Partial<LinhaTentativa> = {}): LinhaTentativa {
  return {
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId: 'run-teste',
    commit: 'abc1234',
    tipo: 'tentativa',
    tentativaId: 't1',
    casoId: 'caso-x',
    familia: 'normal',
    split: 'dev',
    repeticao: 1,
    configuracao: 'truncamento',
    entradaPublica: { comandoFinal: 'x', turnosAnteriores: 0 },
    esperadoPublico: 'esperado publico do caso sintetico',
    textoFinal: 'resposta',
    toolsChamadas: [],
    eventosProduzidos: [],
    efeitosExternos: { nvoip: 0, webhook: 0 },
    chamadasLlm: 2,
    tokensEntrada: 100,
    tokensSaida: 50,
    tokensTotal: 150,
    custoDesconhecido: true,
    latenciaMs: 1000,
    status: 'concluida',
    passouCriticos: true,
    criterios: [],
    ...parcial,
  };
}

describe('EscritorRelatorio e lerRelatorio', () => {
  it('escreve e le linhas validas no contrato', () => {
    const caminho = join(pastaTmp, 'ok.jsonl');
    const escritor = new EscritorRelatorio(caminho);
    escritor.escrever(tentativa());
    escritor.escrever({
      formato: FORMATO_RELATORIO,
      sintetico: true,
      runId: 'run-teste',
      commit: 'abc1234',
      tipo: 'erro',
      estrutural: true,
      motivo: 'teste',
    });
    const linhas = lerRelatorio(caminho);
    expect(linhas.length).toBe(2);
    expect(linhas[0]!.tipo).toBe('tentativa');
    expect(linhas[1]!.tipo).toBe('erro');
  });

  it('toda linha carrega formato, sintetico, runId, commit e tipo', () => {
    const caminho = join(pastaTmp, 'envelope.jsonl');
    const escritor = new EscritorRelatorio(caminho);
    escritor.escrever(tentativa());
    const linha = lerRelatorio(caminho)[0]!;
    expect(linha.formato).toBe('forseti-evals-relatorio@1');
    expect(linha.sintetico).toBe(true);
    expect(typeof linha.runId).toBe('string');
    expect(typeof linha.commit).toBe('string');
  });

  it('leitura estrita recusa jsonl incompleto ou formato desconhecido', () => {
    const caminho = join(pastaTmp, 'quebrado.jsonl');
    writeFileSync(caminho, '{"formato":"outro@9","sintetico":true,"runId":"x","commit":"y","tipo":"erro"}\n', 'utf8');
    expect(() => lerRelatorio(caminho)).toThrow('relatorio invalido');
    writeFileSync(caminho, '{nao e json}\n', 'utf8');
    expect(() => lerRelatorio(caminho)).toThrow('relatorio invalido');
  });
});

describe('agregarTentativas', () => {
  const base = { formato: FORMATO_RELATORIO, sintetico: true as const, runId: 'run-teste', commit: 'abc1234' };

  it('denominadores explicitos por configuracao e recortes de familia/split', () => {
    const linhas = agregarTentativas(base, [
      tentativa({ casoId: 'a', familia: 'normal', passouCriticos: true }),
      tentativa({ casoId: 'a', repeticao: 2, passouCriticos: false }),
      tentativa({ casoId: 'b', familia: 'revogacao', split: 'holdout', configuracao: 'estruturado', passouCriticos: true }),
    ]);
    const geralTrunc = linhas.find((l) => l.escopo.configuracao === 'truncamento' && !l.escopo.familia && !l.escopo.split)!;
    expect(geralTrunc.tentativasTotal).toBe(2);
    expect(geralTrunc.passesCriticos).toBe(1);
    expect(geralTrunc.taxaSucessoCritico).toBe(0.5);
    const porFamilia = linhas.find((l) => l.escopo.familia === 'revogacao')!;
    expect(porFamilia.tentativasTotal).toBe(1);
    const porSplit = linhas.find((l) => l.escopo.split === 'holdout')!;
    expect(porSplit.tentativasTotal).toBe(1);
  });

  it('tokens sem usage reportado ficam nulos, nunca zero', () => {
    const linhas = agregarTentativas(base, [
      tentativa({ tokensEntrada: null, tokensSaida: null, tokensTotal: null }),
    ]);
    const geral = linhas[0]!;
    expect(geral.tokensEntradaTotal).toBeNull();
    expect(geral.custoDesconhecido).toBe(true);
  });

  it('variancia conta repeticao que diverge do predominante do caso', () => {
    const linhas = agregarTentativas(base, [
      tentativa({ casoId: 'a', repeticao: 1, passouCriticos: true }),
      tentativa({ casoId: 'a', repeticao: 2, passouCriticos: true }),
      tentativa({ casoId: 'a', repeticao: 3, passouCriticos: false }),
    ]);
    expect(linhas[0]!.varianciaCriticos).toBe(1);
  });

  it('status de falha contam nos contadores proprios', () => {
    const linhas = agregarTentativas(base, [
      tentativa({ status: 'timeout', passouCriticos: false }),
      tentativa({ status: 'abortada_limite', passouCriticos: false }),
      tentativa({ status: 'erro', passouCriticos: false }),
    ]);
    const geral = linhas[0]!;
    expect(geral.timeouts).toBe(1);
    expect(geral.abortadasLimite).toBe(1);
    expect(geral.falhas).toBe(1);
    expect(geral.tentativasConcluidas).toBe(0);
  });
});

describe('compararConfiguracoes', () => {
  it('mede diferencas entre baseline e candidato e declara lacuna', () => {
    const base = { formato: FORMATO_RELATORIO, sintetico: true as const, runId: 'r', commit: 'c' };
    const resumos = agregarTentativas(base, [
      tentativa({ configuracao: 'truncamento', passouCriticos: false, latenciaMs: 1000 }),
      tentativa({ configuracao: 'estruturado', casoId: 'a', passouCriticos: true, latenciaMs: 2000 }),
    ]);
    const cmp = compararConfiguracoes(resumos);
    expect(cmp.diffTaxaCritico).toBe(1);
    expect(cmp.diffLatenciaMs).toBe(1000);
    expect(cmp.lacunas).toEqual([]);
    const vazio = compararConfiguracoes([]);
    expect(vazio.lacunas.length).toBe(2);
  });
});
