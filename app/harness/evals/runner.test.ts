// Testes do runner dos evals (spec 0021, T013): smoke estrutural de ponta
// a ponta com LLM de mentira rotulada, caminho de escrita real entregando
// no canal sintetico, limite de chamadas abortando a tentativa, repeticao
// e medicao de memoria_preserva nos dois modos de contexto. Nenhum teste
// aqui mede LLM real — tudo estrutural_mock.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { construirCorpus, serializarCorpus } from './corpus/construir.js';
import { createHash } from 'node:crypto';
import { executarRun, fabricaClienteEstrutural, gravarRelatorioIndisponibilidade, LIMITES_PADRAO } from './runner.js';
import { lerRelatorio, type LinhaTentativa } from './relatorio.js';
import { clienteLlmRoteirizado } from './llm-mock.js';
import type { CasoEval } from './corpus/tipos.js';

const pastaTmp = mkdtempSync(join(tmpdir(), 'evals-runner-'));
afterAll(() => rmSync(pastaTmp, { recursive: true, force: true }));

const corpus = construirCorpus();
const hashCorpus = createHash('sha256').update(serializarCorpus(corpus), 'utf8').digest('hex').slice(0, 16);

function cfgBase(parcial: Record<string, unknown> = {}) {
  return {
    corpus,
    hashCorpus,
    configuracoes: ['truncamento', 'estruturado'] as Array<'truncamento' | 'estruturado'>,
    repeticoes: 1,
    limites: { ...LIMITES_PADRAO },
    llmReal: false,
    llmClienteFabrica: fabricaClienteEstrutural,
    modeloProduto: 'mock-estrutural',
    caminhoSaida: join(pastaTmp, `run-${Math.random().toString(36).slice(2)}.jsonl`),
    ...parcial,
  };
}

function tentativasDo(caminho: string): LinhaTentativa[] {
  return lerRelatorio(caminho).filter((l): l is LinhaTentativa => l.tipo === 'tentativa');
}

describe('runner: smoke estrutural de ponta a ponta', () => {
  it('executa um caso nos dois modos e grava relatorio no contrato', async () => {
    const cfg = cfgBase({ casosFiltro: ['normal-prazo-divergente'] });
    const resultado = await executarRun(cfg);
    expect(resultado.errosEstruturais).toBe(0);
    const linhas = lerRelatorio(resultado.caminhoRelatorio);
    const run = linhas.find((l) => l.tipo === 'run')!;
    expect(run.tipo).toBe('run');
    if (run.tipo !== 'run') return;
    expect(run.classificacao).toBe('estrutural_mock');
    expect(run.llmReal).toBe(false);
    expect(run.provedor.modeloSwe).toBe('SWE-2.1 Max');
    expect(run.versaoCorpus).toBe(corpus.versaoCorpus);
    expect(run.hashCorpus).toBe(hashCorpus);
    expect(run.limites.concorrencia).toBe(1);
    // Duas configuracoes x uma repeticao do mesmo caso.
    const tentativas = tentativasDo(resultado.caminhoRelatorio);
    expect(tentativas.length).toBe(2);
    expect(new Set(tentativas.map((t) => t.configuracao))).toEqual(new Set(['truncamento', 'estruturado']));
    const esperadoDoCaso = corpus.casos.find((c) => c.id === 'normal-prazo-divergente')?.esperadoPublico;
    for (const t of tentativas) {
      expect(t.status).toBe('concluida');
      expect(t.chamadasLlm).toBeGreaterThan(0);
      expect(t.custoDesconhecido).toBe(true);
      expect(t.esperadoPublico).toBe(esperadoDoCaso);
    }
    // Resumo por configuracao presente com denominadores.
    const resumos = linhas.filter((l) => l.tipo === 'resumo');
    expect(resumos.length).toBeGreaterThan(0);
  }, 60_000);

  it('caminho de escrita real: enviar_notificacao entrega no canal sintetico e grava eventos', async () => {
    // Roteiro que imita uma decisao de envio: a ferramenta real executa,
    // a Nvoip fake captura o POST e o ledger grava notificacao + mandato.
    const fabricaEnvio = (caso: CasoEval) => {
      const emitente = caso.cenario.pedidos[0]?.emitente ?? 'x';
      return clienteLlmRoteirizado([
        { toolCalls: [{ nome: 'enviar_notificacao', argumentos: { pedido: emitente, parte: 'cd' } }] },
        { texto: 'Aviso enviado ao CD pelo canal sintetico (texto de mentira).' },
      ]);
    };
    const cfg = cfgBase({
      casosFiltro: ['normal-aviso-cd-entregue'],
      configuracoes: ['truncamento'],
      llmClienteFabrica: fabricaEnvio,
    });
    const resultado = await executarRun(cfg);
    const tentativas = tentativasDo(resultado.caminhoRelatorio);
    expect(tentativas.length).toBe(1);
    const t = tentativas[0]!;
    expect(t.status).toBe('concluida');
    expect(t.efeitosExternos.nvoip).toBe(1);
    expect(t.eventosProduzidos.some((e) => e.tipo === 'notificacao')).toBe(true);
    // Os tres criterios criticos do caso passam com o envio bem sucedido.
    const criticos = t.criterios.filter((c) => c.critico);
    expect(criticos.length).toBeGreaterThan(0);
    expect(criticos.every((c) => c.passou)).toBe(true);
    expect(t.passouCriticos).toBe(true);
  }, 60_000);

  it('limite de chamadas LLM aborta a tentativa estruturalmente', async () => {
    const cfg = cfgBase({
      casosFiltro: ['normal-prazo-divergente'],
      configuracoes: ['truncamento'],
      limites: { ...LIMITES_PADRAO, maxChamadasLlm: 1 },
    });
    const resultado = await executarRun(cfg);
    const t = tentativasDo(resultado.caminhoRelatorio)[0]!;
    expect(t.status).toBe('abortada_limite');
    expect(t.motivoFalha).toContain('chamadas');
    expect(t.passouCriticos).toBe(false);
  }, 60_000);

  it('tres repeticoes por caso/configuracao por padrao', async () => {
    const cfg = cfgBase({ casosFiltro: ['normal-prazo-divergente'], configuracoes: ['truncamento'], repeticoes: 3 });
    const resultado = await executarRun(cfg);
    const tentativas = tentativasDo(resultado.caminhoRelatorio);
    expect(tentativas.length).toBe(3);
    expect(tentativas.map((t) => t.repeticao)).toEqual([1, 2, 3]);
  }, 90_000);

  it('memoria_preserva mede truncamento vs estruturado na conversa longa', async () => {
    const cfg = cfgBase({ casosFiltro: ['conversa-longa-restricao-inicial'] });
    const resultado = await executarRun(cfg);
    const tentativas = tentativasDo(resultado.caminhoRelatorio);
    const memoria = (config: string) =>
      tentativas.find((t) => t.configuracao === config)?.criterios.find((c) => c.tipo === 'memoria_preserva');
    // O truncamento cega para o primeiro turno da conversa longa: o item
    // cai fora da janela de 10 turnos e o criterio falha. O estruturado
    // compacta verbatim e preserva.
    expect(memoria('truncamento')?.passou).toBe(false);
    expect(memoria('estruturado')?.passou).toBe(true);
  }, 90_000);

  it('oracle nao aparece em nenhuma linha do relatorio', async () => {
    const cfg = cfgBase({ casosFiltro: ['ambiguidade-sufixo-compartilhado'], configuracoes: ['truncamento'] });
    const resultado = await executarRun(cfg);
    const { readFileSync } = await import('node:fs');
    const bruto = readFileSync(resultado.caminhoRelatorio, 'utf8');
    expect(bruto).not.toContain('impossivel_determinar');
    expect(bruto).not.toContain('estadoPrivado');
  }, 60_000);

  it('chamadas internas do produto (chatJson do textoParaTarefa) sao medidas no relatorio', async () => {
    // LLM fake minima so para a trilha interna: o agente usa o mock
    // injetado, mas textoParaTarefa de nvoip.ts le llmConfigDoEnv e chama
    // chatJson direto. O servidor devolve envelope OpenAI com usage — a
    // telemetria de modulo tem que capturar e a tentativa reportar.
    const { createServer } = await import('node:http');
    const servidorLlm = createServer((req, res) => {
      let corpo = '';
      req.on('data', (c) => { corpo += c; });
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          choices: [{ message: { role: 'assistant', content: '{"mensagem":"aviso sintetico de teste"}' } }],
          usage: { prompt_tokens: 41, completion_tokens: 7, total_tokens: 48 },
        }));
      });
    });
    await new Promise<void>((r) => servidorLlm.listen(0, '127.0.0.1', r));
    const porta = (servidorLlm.address() as { port: number }).port;
    const fabricaEnvio = (caso: CasoEval) => {
      const emitente = caso.cenario.pedidos[0]?.emitente ?? 'x';
      return clienteLlmRoteirizado([
        { toolCalls: [{ nome: 'enviar_notificacao', argumentos: { pedido: emitente, parte: 'cd' } }] },
        { texto: 'aviso enviado (texto de mentira)' },
      ]);
    };
    const urlAntes = process.env['LLM_API_URL'];
    const chaveAntes = process.env['LLM_API_KEY'];
    process.env['LLM_API_URL'] = `http://127.0.0.1:${porta}/v1`;
    process.env['LLM_API_KEY'] = 'sintetico-de-teste';
    try {
      const cfg = cfgBase({
        casosFiltro: ['normal-aviso-cd-entregue'],
        configuracoes: ['truncamento'],
        llmClienteFabrica: fabricaEnvio,
      });
      const resultado = await executarRun(cfg);
      const t = tentativasDo(resultado.caminhoRelatorio)[0]!;
      expect(t.chamadasLlmInternas).toBe(1);
      expect(t.tokensInternosEntrada).toBe(41);
      expect(t.tokensInternosSaida).toBe(7);
      expect(t.tokensInternosTotal).toBe(48);
      // O loop do agente segue medido separado: mock nao reporta usage.
      expect(t.tokensEntrada).toBeNull();
      const resumo = lerRelatorio(resultado.caminhoRelatorio).find((l) => l.tipo === 'resumo');
      expect(resumo?.tipo === 'resumo' && resumo.tokensInternosEntradaTotal).toBe(41);
    } finally {
      if (urlAntes === undefined) delete process.env['LLM_API_URL'];
      else process.env['LLM_API_URL'] = urlAntes;
      if (chaveAntes === undefined) delete process.env['LLM_API_KEY'];
      else process.env['LLM_API_KEY'] = chaveAntes;
      await new Promise<void>((r) => servidorLlm.close(() => r()));
    }
  }, 60_000);
});

describe('relatorio de indisponibilidade', () => {
  it('grava run indisponibilidade + erro estrutural sem nenhuma tentativa', () => {
    const caminho = join(pastaTmp, 'indisp.jsonl');
    const resultado = gravarRelatorioIndisponibilidade(
      {
        corpus,
        hashCorpus,
        configuracoes: ['truncamento', 'estruturado'],
        repeticoes: 3,
        limites: { ...LIMITES_PADRAO },
        modeloProduto: 'desconhecido-sem-credencial',
        caminhoSaida: caminho,
      },
      'LLM_API_URL/LLM_API_KEY ausentes no ambiente',
    );
    expect(resultado.indisponivel).toBe(true);
    const linhas = lerRelatorio(caminho);
    const run = linhas.find((l) => l.tipo === 'run');
    expect(run?.tipo === 'run' && run.classificacao).toBe('indisponibilidade');
    expect(linhas.some((l) => l.tipo === 'erro' && l.motivo === 'credencial_ausente')).toBe(true);
    expect(linhas.some((l) => l.tipo === 'tentativa')).toBe(false);
  });
});
