// preparar.mjs: monta a fixture no servidor do ensaio, tudo pela API real.
// Cria sessao demo nova, ingere a planilha sintetica, grava os contatos
// loopback e espera o tick de pendencias abrir os dois casos. Escreve
// .local/manifesto.local.json com namespace, casoId reais e as duas
// definicoes de mandato prontas para POST. Nao e read-only: chama rotas de
// escrita da API e escreve em .local/.

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import {
  RAIZ,
  baseUrl,
  escreverManifestoLocal,
  falhar,
  headGit,
  lerEnvLocal,
  lerManifestoEstatico,
  pidEhDoServidorDestaFrente,
  pidServidor,
  prepararSessao,
  processoVivo,
  reqJson,
} from './lib.mjs';

let env = lerEnvLocal();
if (!env?.PORT) falhar('demo.env ausente; rode node scripts/demo-mandatos/iniciar.mjs primeiro');
const manifesto = lerManifestoEstatico();

if (env.DEMO_MODO !== 'ensaio') {
  console.log('preparo: reiniciando o app em modo de ensaio acelerado (o postgres dedicado continua de pé)');
  const pid = pidServidor();
  if (pid && processoVivo(pid) && pidEhDoServidorDestaFrente(pid)) {
    process.kill(pid, 'SIGTERM');
    const limite = Date.now() + 15_000;
    while (processoVivo(pid) && Date.now() < limite) await new Promise((r) => setTimeout(r, 250));
  }
  const sub = spawnSync(process.execPath, [join(RAIZ, 'scripts', 'demo-mandatos', 'iniciar.mjs'), '--ensaio'], { encoding: 'utf8', timeout: 120_000 });
  if (sub.status !== 0) falhar('iniciar em modo de ensaio falhou', sub.stderr || sub.stdout);
  env = lerEnvLocal();
  if (!env?.PORT) falhar('demo.env ausente apos reiniciar em modo de ensaio');
}
const base = baseUrl(env);

const saude = await reqJson(`${base}/api/health`).catch(() => null);
if (!saude || saude.status !== 200) falhar(`servidor nao responde em ${base}; rode iniciar.mjs ou veja .local/servidor.log`);

const sessao = await reqJson(`${base}/api/demo/sessoes`, { metodo: 'POST', corpo: { seed: manifesto.fixture.seedDemo } });
if (sessao.status !== 200 || !sessao.corpo?.namespace) falhar(`POST /api/demo/sessoes falhou (HTTP ${sessao.status})`, sessao.corpo);
const namespace = sessao.corpo.namespace;
console.log(`sessao demo criada: ${namespace}`);

const fixture = await prepararSessao(base, namespace, manifesto);

const local = {
  geradoEm: new Date().toISOString(),
  head: headGit(),
  base,
  namespace,
  pedidoId: manifesto.fixture.pedidoId,
  documento: manifesto.fixture.documento.nome,
  contatos: manifesto.fixture.contatos,
  casos: fixture.casos,
  definicaoMandato: fixture.definicaoMandato,
  definicaoMandatoPausa: fixture.definicaoMandatoPausa,
  alvoForaDoEscopo: fixture.alvoForaDoEscopo,
  credencialAprovador: env.OPERADOR_APROVADOR_TOKEN,
  nota: 'Credencial de ensaio local, nao secreta. Os casoId reais sao os do namespace desta execucao.',
};
escreverManifestoLocal(local);
console.log('');
console.log('manifesto.local.json escrito em app/harness/demo-mandatos/.local/');
console.log(`  casos: ${fixture.casos.semAtualizacao} | ${fixture.casos.entregaSemConfirmacao}`);
console.log('proximo passo: node scripts/demo-mandatos/ensaio.mjs');
