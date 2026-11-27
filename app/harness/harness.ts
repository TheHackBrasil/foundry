// Orquestrador da contraparte simulada (frente harness, spec 0019): sobe o
// SMTP sink e a caixa IMAP TLS, aplica o cenario nomeado sobre o modelo de
// dominio e fecha o loop da demo pelas bordas reais (SMTP de entrada, IMAP
// de saida). Com --relatorio <arq>, cada resposta vira linha JSONL com
// runId, cenario, seed e rotulo de dado sintetico.
//
// Uso: npx tsx harness/harness.ts --cenario retorno_prometido --seed demo-1
// Env que o app precisa (impresso no boot):
//   SMTP_HOST=127.0.0.1 SMTP_PORT=<smtp> SMTP_FROM=sistema@forseti.local
//   IMAP_HOST=localhost IMAP_PORT=<imap> IMAP_USER=caixa IMAP_PASS=caixa
//   NODE_EXTRA_CA_CERTS=<cert.pem gerado>

import { writeFileSync } from 'node:fs';

import { criarAdaptadorEmail } from './adaptadores.js';
import { criarCenario, NOMES_CENARIOS } from './cenarios.js';
import { criarDemonstracaoInterativa } from './demo-interativa.js';
import { analisarNamespaceDemo, criarNamespaceDemo } from './namespace-demo.js';
import { criarClientePrimeiroUso, executarPrimeiroUsoReal, iniciarAppPrimeiroUso } from './primeiro-uso.js';
import { iniciarRelatorio } from './relatorio.js';
import { criarServidorImap, type ServidorImap } from './servidor-imap.js';
import { criarServidorSmtp, type EnvelopeSmtp } from './servidor-smtp.js';
import { garantirCertificado } from './tls-dev.js';

interface OpcoesCli {
  cenario: string;
  seed: string;
  namespace: string;
  smtpPorta: number;
  imapPorta: number;
  semImap: boolean;
  atrasoMs: number | null;
  upload: string | null; // URL /api/ingest para entrega alternativa
  workspace: string | null; // cookie foundry_ws do upload
  relatorio: string | null; // caminho .jsonl de saida
  demoInterativa: boolean;
  primeiroUso: boolean;
}

function args(argv: string[]): OpcoesCli {
  const o: OpcoesCli = {
    cenario: 'retorno_prometido',
    seed: `demo-${Date.now().toString(36)}`,
    namespace: '',
    smtpPorta: 2525,
    imapPorta: 10993,
    semImap: false,
    atrasoMs: null,
    upload: null,
    workspace: null,
    relatorio: null,
    demoInterativa: false,
    primeiroUso: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const proximo = () => argv[++i];
    if (a === '--cenario') o.cenario = proximo()!;
    else if (a === '--seed') o.seed = proximo()!;
    else if (a === '--namespace') o.namespace = proximo()!;
    else if (a === '--smtp-porta') o.smtpPorta = Number(proximo());
    else if (a === '--imap-porta') o.imapPorta = Number(proximo());
    else if (a === '--sem-imap') o.semImap = true;
    else if (a === '--atraso-ms') o.atrasoMs = Number(proximo());
    else if (a === '--upload') o.upload = proximo()!;
    else if (a === '--workspace') o.workspace = proximo()!;
    else if (a === '--relatorio') o.relatorio = proximo()!;
    else if (a === '--demo-interativa') o.demoInterativa = true;
    else if (a === '--primeiro-uso') o.primeiroUso = true;
    else if (a === '--cenarios' || a === '--roteiros') {
      console.log(NOMES_CENARIOS.join('\n'));
      process.exit(0);
    } else if (a === '--ajuda' || a === '--help') {
      console.log(
        `uso: tsx harness/harness.ts [--cenario ${NOMES_CENARIOS.join('|')}] ` +
          '[--seed S] [--namespace N] [--smtp-porta 2525] [--imap-porta 10993] ' +
          '[--sem-imap] [--atraso-ms N] [--relatorio saida.jsonl] ' +
          '[--upload http://localhost:3000/api/ingest # bloqueado: use a API server-side /api/demo] ' +
          '[--demo-interativa] [--primeiro-uso]',
      );
      process.exit(0);
    } else {
      throw new RangeError(`opcao desconhecida: ${a}`);
    }
  }
  return o;
}

const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function namespaceDaExecucao(o: OpcoesCli): string {
  // Se ninguem passou --namespace, a convencao 0020 vale para todas as
  // execucoes sinteticas. Quem passa namespace precisa respeitar o mesmo
  // formato, porque a convencao e a fronteira que os filtros reconhecem.
  const namespace = o.namespace || criarNamespaceDemo(o.seed);
  const analise = analisarNamespaceDemo(namespace);
  if (!analise.valido) {
    throw new RangeError(`namespace demo invalido: ${analise.motivos.join(', ')}`);
  }
  return namespace;
}

function exportarJsonl(caminho: string, linhas: readonly Record<string, unknown>[]): void {
  writeFileSync(caminho, `${linhas.map((linha) => JSON.stringify(linha)).join('\n')}\n`, 'utf8');
}

async function executarDemoInterativaCli(o: OpcoesCli): Promise<void> {
  const namespace = namespaceDaExecucao(o);
  const demo = await criarDemonstracaoInterativa({ seed: o.seed, namespace });
  try {
    for (;;) {
      const acao = demo.proximaAcao();
      if (!acao) break;
      console.log(`demo-interativa: proxima acao [${acao.etapa}] ${acao.titulo}`);
      const r = await demo.executarProxima();
      if (!r) break;
      console.log(`PROVA ${JSON.stringify(r)}`);
      if (r.relogio) console.log(`demo-interativa: ${r.relogio.rotulo} (fator ${r.relogio.fator}x)`);
      if (!r.ok) process.exitCode = 1;
    }
    const final = demo.estado();
    console.log(`PROVA_FINAL ${JSON.stringify(final)}`);
    if (o.relatorio) {
      const geradoEm = new Date().toISOString();
      exportarJsonl(o.relatorio, [
        {
          tipo: 'demo_interativa_resumo',
          geradoEm,
          seed: o.seed,
          namespace,
          sintetico: true,
          concluida: final.concluida,
          passos: final.passos.length,
        },
        ...final.passos.map((passo) => ({
          tipo: 'demo_interativa_passo',
          geradoEm,
          seed: o.seed,
          namespace,
          passo,
        })),
      ]);
      console.log(`demo-interativa: relatorio em ${o.relatorio}`);
    }
  } finally {
    await demo.encerrar();
  }
}

async function executarPrimeiroUsoCli(o: OpcoesCli): Promise<void> {
  const alvo = await iniciarAppPrimeiroUso();
  try {
    const resultado = await executarPrimeiroUsoReal(criarClientePrimeiroUso(alvo.baseUrl));
    console.log(`PROVA_PRIMEIRO_USO ${JSON.stringify(resultado)}`);
    if (o.relatorio) {
      exportarJsonl(o.relatorio, [
        {
          tipo: 'primeiro_uso_real_local',
          geradoEm: new Date().toISOString(),
          seed: o.seed,
          sintetico: true,
          resultado,
        },
      ]);
      console.log(`primeiro-uso: relatorio em ${o.relatorio}`);
    }
  } finally {
    await alvo.encerrar();
  }
}

async function main(): Promise<void> {
  const o = args(process.argv.slice(2));
  if (o.upload) {
    throw new Error(
      '--upload segue bloqueado na demo 0020: a resposta .eml solta nao prova o fluxo de cobranca, ' +
        'porque workspace demo nao usa SMTP do ambiente. Use --demo-interativa, --primeiro-uso ou as rotas /api/demo do servidor.',
    );
  }
  if (o.primeiroUso) {
    await executarPrimeiroUsoCli(o);
    return;
  }
  if (o.demoInterativa) {
    await executarDemoInterativaCli(o);
    return;
  }
  const namespace = namespaceDaExecucao(o);
  const cenario = criarCenario(o.cenario, { seed: o.seed, namespace });
  const dominio = cenario.transportadora.dominio;
  const adaptador = criarAdaptadorEmail({
    transportadora: cenario.transportadora,
    remetente: cenario.remetente,
  });
  const log = (m: string): void => console.log(`harness: ${m}`);
  const rel = o.relatorio
    ? iniciarRelatorio({
        runId: dominio.ids.proximo('run'),
        cenario: o.cenario,
        seed: o.seed,
        namespace,
        esperado: cenario.esperado.verificacoes.map((v, i) => ({ nome: `v${i + 1}`, esperado: v.esperado })),
      })
    : null;

  // A entrega por POST /api/ingest segue bloqueada no arranque: o servidor ja
  // tem namespace demo, mas o fluxo solto de upload dependeria de SMTP ambiente,
  // que a fronteira demo recusa por seguranca.
  let imap: ServidorImap | null = null;
  let certInfo = '';
  if (!o.semImap) {
    const cert = garantirCertificado();
    imap = await criarServidorImap({ porta: o.imapPorta, cert: cert.cert, key: cert.key });
    certInfo = cert.nodeExtraCaCerts;
    log(`imap tls em localhost:${imap.porta()} (cert ${cert.cert})`);
  }

  const aoReceber = async (env: EnvelopeSmtp): Promise<void> => {
    log(`cobranca recebida: de=${env.de} para=${env.para.join(',')}`);
    const atraso = o.atrasoMs ?? 1_500;
    if (atraso > 0) await esperar(atraso);
    const resp = await adaptador.responderCobranca(env);
    if (!resp) {
      log('persona em silencio: sem resposta (a escada sobe)');
      rel?.marcar('cobranca recebida; persona decidiu silencio');
      return;
    }
    rel?.marcar(`resposta composta ${resp.messageId}`);
    if (imap) {
      const dep = imap.depositar(resp.raw);
      log(`resposta depositada na caixa (uid ${dep.uid}, ${resp.messageId})`);
    }
    // Resposta fica no sink IMAP local. Upload para app externo foi bloqueado
    // no arranque por seguranca de isolamento.
  };

  const smtp = await criarServidorSmtp({ porta: o.smtpPorta, aoReceber, log });
  log(`smtp em 127.0.0.1:${smtp.porta()} — cenario "${cenario.nome}" seed "${o.seed}"`);
  log(`fato do dominio: ${dominio.fato.status}, previsao real ${dominio.fato.previsaoIso ?? '?'} (${dominio.fato.motivoAtraso ?? 'sem ocorrencia'})`);
  console.log('');
  console.log('Env para o app (app/.env):');
  console.log(`  SMTP_HOST=127.0.0.1 SMTP_PORT=${smtp.porta()} SMTP_FROM=sistema@forseti.local SMTP_DOMAIN=forseti.local`);
  if (imap) {
    console.log(`  IMAP_HOST=localhost IMAP_PORT=${imap.porta()} IMAP_USER=caixa IMAP_PASS=caixa IMAP_POLL_MS=2000`);
    console.log(`  NODE_EXTRA_CA_CERTS=${certInfo}`);
  }
  console.log('');

  const encerrar = (): void => {
    if (rel && o.relatorio) {
      // RF27: cada esperado sai com o observado medido nos livros do
      // dominio e nas respostas compostas. O que a execucao nao exerceu
      // (a voz, por exemplo) sai como falha com a razao no observado —
      // nunca como aprovado nem omitido.
      const obs = { dominio, respostas: adaptador.respostas };
      const evidencias = adaptador.respostas.map((m) => ({ tipo: 'mensagem' as const, ref: m.messageId }));
      for (const [i, v] of cenario.esperado.verificacoes.entries()) {
        const r = v.avaliar(obs);
        rel.verificar({ nome: `v${i + 1}`, esperado: v.esperado, ok: r.ok, observado: r.observado, evidencias });
      }
      rel.exportar(o.relatorio);
      log(`relatorio em ${o.relatorio}`);
    }
    void smtp.encerrar().then(() => imap?.encerrar()).then(() => process.exit(0));
  };
  process.once('SIGINT', encerrar);
  process.once('SIGTERM', encerrar);
}

// Executa so como processo principal (testes importam as pecas, nao o main).
const principal = process.argv[1]?.endsWith('harness.ts') || process.argv[1]?.endsWith('harness.js');
if (principal) {
  try {
    await main();
  } catch (e) {
    console.error(`harness: erro: ${(e as Error).message}`);
    process.exit(1);
  }
}
