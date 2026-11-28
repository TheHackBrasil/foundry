// CLI dos evals operacionais (spec 0021, RF17). Uso, da pasta app/:
//
//   npx tsx harness/evals/cli.ts corpus            valida e reescreve corpus.v1.json
//   npx tsx harness/evals/cli.ts smoke             smoke estrutural com LLM de mentira
//   npx tsx harness/evals/cli.ts matriz            benchmark real (exige LLM_API_URL/LLM_API_KEY)
//
// Opcoes: --casos id1,id2  --repeticoes N  --max-casos N  --saida caminho
//         --max-chamadas N --max-duracao-tentativa MS --max-duracao-run MS
//         --configuracoes truncamento,estruturado
//
// O smoke estrutural nunca vira benchmark: o relatorio sai com
// classificacao estrutural_mock e llmReal:false. Sem credencial de LLM, a
// matriz falha cedo com erro estrutural claro e ainda grava o relatorio de
// indisponibilidade. Nenhum valor de segredo e lido, pedido ou impresso —
// apenas presenca/ausencia e nome de variavel.

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { config as carregarEnv } from 'dotenv';
import { construirCorpus, serializarCorpus } from './corpus/construir.js';
import { gerarArtefato, checarSincronia } from './corpus/gerar.js';
import { executarRun, fabricaClienteEstrutural, gravarRelatorioIndisponibilidade, LIMITES_PADRAO, type LimitesRun } from './runner.js';
import { llmConfigDoEnv } from '../../server/llm.js';

const PASTA = dirname(fileURLToPath(import.meta.url));
const PASTA_APP = join(PASTA, '..', '..');

interface Opcoes {
  comando: string;
  casos?: string[];
  repeticoes: number;
  maxCasos?: number;
  saida?: string;
  configuracoes: Array<'truncamento' | 'estruturado'>;
  limites: LimitesRun;
}

function erroUso(mensagem: string): never {
  console.error(`erro: ${mensagem}`);
  console.error('uso: npx tsx harness/evals/cli.ts corpus|smoke|matriz [--casos a,b] [--repeticoes N] [--max-casos N] [--saida arq.jsonl]');
  process.exit(2);
}

function inteiroOpcao(nome: string, valor: string): number {
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n < 1) erroUso(`${nome} precisa ser inteiro positivo, recebeu "${valor}"`);
  return n;
}

function parseArgs(argv: string[]): Opcoes {
  const [comando, ...resto] = argv;
  if (!comando || !['corpus', 'smoke', 'matriz'].includes(comando)) {
    erroUso(`comando desconhecido "${comando ?? ''}"`);
  }
  const opcoes: Opcoes = {
    comando: comando!,
    repeticoes: 3,
    configuracoes: ['truncamento', 'estruturado'],
    limites: { ...LIMITES_PADRAO },
  };
  for (let i = 0; i < resto.length; i += 1) {
    const arg = resto[i]!;
    const valor = resto[i + 1];
    const exigir = (): string => {
      if (valor === undefined || valor.startsWith('--')) erroUso(`${arg} precisa de valor`);
      i += 1;
      return valor;
    };
    switch (arg) {
      case '--casos':
        opcoes.casos = exigir().split(',').map((s) => s.trim()).filter(Boolean);
        break;
      case '--repeticoes':
        opcoes.repeticoes = inteiroOpcao('--repeticoes', exigir());
        break;
      case '--max-casos':
        opcoes.maxCasos = inteiroOpcao('--max-casos', exigir());
        break;
      case '--saida':
        opcoes.saida = exigir();
        break;
      case '--max-chamadas':
        opcoes.limites.maxChamadasLlm = inteiroOpcao('--max-chamadas', exigir());
        break;
      case '--max-duracao-tentativa':
        opcoes.limites.maxDuracaoTentativaMs = inteiroOpcao('--max-duracao-tentativa', exigir());
        break;
      case '--max-duracao-run':
        opcoes.limites.maxDuracaoRunMs = inteiroOpcao('--max-duracao-run', exigir());
        break;
      case '--configuracoes': {
        const lista = exigir().split(',').map((s) => s.trim());
        for (const c of lista) {
          if (c !== 'truncamento' && c !== 'estruturado') erroUso(`configuracao desconhecida "${c}"`);
        }
        opcoes.configuracoes = lista as Array<'truncamento' | 'estruturado'>;
        break;
      }
      default:
        erroUso(`opcao desconhecida "${arg}"`);
    }
  }
  return opcoes;
}

function caminhoSaidaPadrao(rotulo: string): string {
  const pasta = join(PASTA, 'relatorios');
  mkdirSync(pasta, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return join(pasta, `evals-${rotulo}-${stamp}.jsonl`);
}

function hostDoProvedor(urlBruta: string): string | undefined {
  // So o hostname: path e query podem carregar segredo embutido e nunca
  // entram no relatorio.
  try {
    return new URL(urlBruta).hostname;
  } catch {
    return undefined;
  }
}

async function main(): Promise<number> {
  const opcoes = parseArgs(process.argv.slice(2));

  if (opcoes.comando === 'corpus') {
    const r = gerarArtefato();
    console.log(`corpus validado e reescrito: ${r.caminho} (${r.bytes} bytes)`);
    const sync = checarSincronia();
    console.log(sync.detalhe);
    return 0;
  }

  const corpus = construirCorpus();
  const hashCorpus = createHash('sha256').update(serializarCorpus(corpus), 'utf8').digest('hex').slice(0, 16);

  // .env legitimo do ambiente local entra em silencio (dotenv nao imprime
  // nada): credencial carregada e usada, nunca exposta. Sem .env ou sem as
  // chaves, a matriz falha cedo com erro estrutural.
  const caminhoEnv = join(PASTA_APP, '.env');
  if (existsSync(caminhoEnv)) {
    carregarEnv({ path: caminhoEnv, quiet: true });
  }

  const saida = opcoes.saida ?? caminhoSaidaPadrao(opcoes.comando);

  if (opcoes.comando === 'smoke') {
    const repeticoes = opcoes.repeticoes === 3 ? 1 : opcoes.repeticoes;
    const resultado = await executarRun({
      corpus,
      hashCorpus,
      configuracoes: opcoes.configuracoes,
      repeticoes,
      limites: {
        ...opcoes.limites,
        maxChamadasLlm: Math.min(opcoes.limites.maxChamadasLlm, 8),
      },
      ...(opcoes.casos ? { casosFiltro: opcoes.casos } : {}),
      maxCasos: opcoes.maxCasos ?? 2,
      llmReal: false,
      llmClienteFabrica: fabricaClienteEstrutural,
      modeloProduto: 'mock-estrutural',
      caminhoSaida: saida,
    });
    console.log(`smoke estrutural (estrutural_mock, llmReal:false — NAO e benchmark)`);
    console.log(`relatorio: ${resultado.caminhoRelatorio}`);
    console.log(`tentativas: ${resultado.tentativas}, erros estruturais: ${resultado.errosEstruturais}`);
    return resultado.errosEstruturais > 0 ? 1 : 0;
  }

  // matriz: benchmark real. Credencial ausente e erro estrutural cedo —
  // antes de montar cenario ou gastar orcamento — com relatorio de
  // indisponibilidade gravado; nunca benchmark fabricado.
  const cfgLlm = llmConfigDoEnv();
  if (!cfgLlm) {
    const resultado = gravarRelatorioIndisponibilidade(
      {
        corpus,
        hashCorpus,
        configuracoes: opcoes.configuracoes,
        repeticoes: opcoes.repeticoes,
        limites: opcoes.limites,
        modeloProduto: 'desconhecido-sem-credencial',
        caminhoSaida: saida,
      },
      'LLM_API_URL/LLM_API_KEY ausentes no ambiente (nem .env legitimo as trouxe)',
    );
    console.error('erro estrutural: LLM_API_URL/LLM_API_KEY ausentes no ambiente (nem .env legitimo as trouxe)');
    console.error(`benchmark real NAO executado; relatorio de indisponibilidade em: ${resultado.caminhoRelatorio}`);
    return 1;
  }

  console.log(`benchmark real: modelo de produto "${cfgLlm.modelo}" (uso reportado pelo provedor quando houver)`);
  const resultado = await executarRun({
    corpus,
    hashCorpus,
    configuracoes: opcoes.configuracoes,
    repeticoes: opcoes.repeticoes,
    limites: opcoes.limites,
    ...(opcoes.casos ? { casosFiltro: opcoes.casos } : {}),
    ...(opcoes.maxCasos !== undefined ? { maxCasos: opcoes.maxCasos } : {}),
    llmReal: true,
    modeloProduto: cfgLlm.modelo,
    ...(hostDoProvedor(cfgLlm.url) ? { hostProvedor: hostDoProvedor(cfgLlm.url) } : {}),
    caminhoSaida: saida,
  });
  console.log(`relatorio: ${resultado.caminhoRelatorio}`);
  console.log(`tentativas: ${resultado.tentativas}, erros estruturais: ${resultado.errosEstruturais}`);
  if (resultado.indisponivel) {
    console.error(`indisponibilidade registrada: ${resultado.motivoIndisponibilidade}`);
    return 1;
  }
  return resultado.errosEstruturais > 0 ? 1 : 0;
}

main().then(
  (codigo) => process.exit(codigo),
  (e) => {
    console.error(`erro estrutural do runner: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  },
);
