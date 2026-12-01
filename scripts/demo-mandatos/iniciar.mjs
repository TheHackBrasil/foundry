// iniciar.mjs: sobe o ensaio local. Postgres dedicado (container proprio do
// projeto foundry-demo-ensaio) + servidor app deste worktree em processo
// filho, com env do manifesto. Escreve .local/demo.env, .local/servidor.pid
// e .local/servidor.log. Idempotente na mesma configuracao; se DEMO_MODO ou
// PENDENCIA_HORAS divergirem, reinicia no modo pedido. --limpar recria o volume.
// Nao e read-only: sobe container e processo, escreve so dentro de .local/.

import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import {
  ARQ_LOG,
  ARQ_PID,
  DIR_APP,
  baseUrl,
  compose,
  dormir,
  escreverEnvLocal,
  faixa,
  falhar,
  garantirDirLocal,
  headGit,
  lerEnvLocal,
  lerManifestoEstatico,
  pidEhDoServidorDestaFrente,
  pidServidor,
  postgresAceitandoTcp,
  postgresSaudavel,
  primeiraPortaLivre,
  processoVivo,
  reqJson,
} from './lib.mjs';

const manifesto = lerManifestoEstatico();
const modoEnsaio = process.argv.includes('--ensaio') || process.env.DEMO_ENSAIO_RAPIDO === '1';
const limparVolume = process.argv.includes('--limpar');
const pendenciaHorasDesejada = modoEnsaio
  ? manifesto.env.PENDENCIA_HORAS
  : (process.env.DEMO_INTERATIVA_HORAS ?? '24');
const modoDesejado = modoEnsaio ? 'ensaio' : 'interativo';
garantirDirLocal();

// 1. Ja no ar?
const envPrevio = lerEnvLocal();
const pidPrevio = pidServidor();
if (envPrevio && pidPrevio && processoVivo(pidPrevio) && pidEhDoServidorDestaFrente(pidPrevio)) {
  const saude = await reqJson(`${baseUrl(envPrevio)}/api/health`);
  if (saude.status === 200) {
    const modoAtual = envPrevio.DEMO_MODO ?? 'interativo';
    const pendenciaAtual = envPrevio.PENDENCIA_HORAS ?? '24';
    const mesmaConfiguracao = modoAtual === modoDesejado && String(pendenciaAtual) === String(pendenciaHorasDesejada);
    if (mesmaConfiguracao && !limparVolume) {
      console.log(`ensaio ja esta no ar em ${baseUrl(envPrevio)} (pid ${pidPrevio}). Nada a fazer.`);
      process.exit(0);
    }
    console.log(`servidor saudavel em configuracao diferente (${modoAtual}/PENDENCIA_HORAS=${pendenciaAtual}); reiniciando em ${modoDesejado}/PENDENCIA_HORAS=${pendenciaHorasDesejada}`);
    process.kill(pidPrevio, 'SIGTERM');
    const limiteParada = Date.now() + 8_000;
    while (processoVivo(pidPrevio) && Date.now() < limiteParada) await dormir(300);
    if (processoVivo(pidPrevio)) {
      process.kill(pidPrevio, 'SIGKILL');
      await dormir(500);
    }
    if (existsSync(ARQ_PID)) rmSync(ARQ_PID);
  }
}

if (limparVolume) {
  const portaPgAnterior = envPrevio?.DATABASE_URL?.match(/:(\d+)\/foundry/)?.[1];
  const down = compose(['down', '-v'], portaPgAnterior ? { DEMO_PG_PORT: portaPgAnterior } : {});
  if (down.status !== 0) falhar('docker compose down -v do postgres dedicado falhou', down.stderr || down.stdout);
  console.log('volume do postgres dedicado limpo (--limpar); casos legados removidos');
}

// 2. Portas. Postgres: reusa a porta do demo.env anterior quando o
// container ja esta nela (evita recriar o container e acumular geracoes);
// senao pega a primeira livre em 5560+. App: primeira livre em 3310+.
const portaApp = await primeiraPortaLivre(faixa(3310, 3359));
if (!portaApp) falhar('nenhuma porta livre entre 3310 e 3359 para o servidor');
const portaPgPrevia = Number(envPrevio?.DATABASE_URL?.match(/:(\d+)\/foundry/)?.[1]);
const portaPg = Number.isInteger(portaPgPrevia) && portaPgPrevia > 0 && (await postgresAceitandoTcp(portaPgPrevia, 1_000))
  ? portaPgPrevia
  : await primeiraPortaLivre(faixa(5560, 5589));
if (!portaPg) falhar('nenhuma porta livre entre 5560 e 5589 para o postgres');

// 3. Env do servidor a partir do manifesto (sem segredos; token e credencial
// de ensaio local, documentada no manifesto).
const env = {
  ...manifesto.env,
  DEMO_MODO: modoDesejado,
  PENDENCIA_HORAS: pendenciaHorasDesejada,
  PORT: String(portaApp),
  DATABASE_URL: `postgres://foundry:foundry@127.0.0.1:${portaPg}/foundry`,
};
delete env.comentario;
escreverEnvLocal(env);

// 4. Postgres dedicado. Sem --wait: o healthcheck roda por docker exec, que
// falha com /tmp (tmpfs) cheia; o gate de prontidao e a sonda TCP abaixo.
const up = compose(['up', '-d'], { DEMO_PG_PORT: String(portaPg) });
if (up.status !== 0) falhar('docker compose up do postgres dedicado falhou', up.stderr || up.stdout);
if (!(await postgresSaudavel(portaPg, 60_000))) falhar('postgres dedicado nao aceitou conexao em 60s (container foundry-pg-demo-ensaio)');
console.log(`postgres dedicado no ar em 127.0.0.1:${portaPg} (container foundry-pg-demo-ensaio)`);

// 5. Servidor app: processo filho destacado, log em .local/servidor.log.
const logFd = openSync(ARQ_LOG, 'a');
const tsx = join(DIR_APP, 'node_modules', '.bin', 'tsx');
if (!existsSync(tsx)) falhar(`tsx nao encontrado em ${tsx}; rode npm ci --prefix app`);
// O processo do ensaio nao herda o ambiente da shell: chaves de LLM,
// IMAP/SMTP, anchors ou tunel eventualmente presentes fora daqui nao podem
// vazar para o percurso. PATH/HOME sao o minimo para localizar node e cache;
// DOTENV_PATH aponta para um arquivo vazio porque este ensaio nao usa .env.
const envBasico = Object.fromEntries(
  ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ']
    .filter((k) => typeof process.env[k] === 'string' && process.env[k] !== '')
    .map((k) => [k, process.env[k]]),
);
if (!envBasico.PATH) falhar('PATH ausente na shell; sem ele o tsx nao localiza o node');
const envFilho = {
  ...envBasico,
  ...env,
  DOTENV_PATH: '/dev/null',
  DOTENV_QUIET: 'true',
};
const filho = spawn(tsx, ['server/index.ts'], {
  cwd: DIR_APP,
  env: envFilho,
  detached: true,
  stdio: ['ignore', logFd, logFd],
});
filho.unref();
writeFileSync(ARQ_PID, `${filho.pid}\n`);
console.log(`servidor subindo (pid ${filho.pid}), modo ${env.DEMO_MODO} com PENDENCIA_HORAS=${env.PENDENCIA_HORAS}; log em app/harness/demo-mandatos/.local/servidor.log`);

// 6. Espera /api/health.
const ok = await (async () => {
  const limite = Date.now() + 45_000;
  while (Date.now() < limite) {
    try {
      const r = await reqJson(`${baseUrl(env)}/api/health`);
      if (r.status === 200) return true;
    } catch {
      // ainda subindo
    }
    await dormir(500);
  }
  return false;
})();
if (!ok) {
  falhar('servidor nao respondeu /api/health em 45s; veja o fim do log em app/harness/demo-mandatos/.local/servidor.log');
}

// 7. Sinais de modo: o log do servidor registra a lideranca DBOS; o detalhe
// do mandato reporta modoExecucao ('duravel' com lider, 'local_degradado'
// com o fallback, 'sem_executor' sem os dois).
await dormir(1_500);
const log = existsSync(ARQ_LOG) ? readFileSync(ARQ_LOG, 'utf8') : '';
const lider = log.includes("'lider,'") || log.includes('lider, versao') || /"msg":"lider/.test(log);
const falhaLaunch = /launch falhou/i.test(log);
console.log('');
console.log(`ensaio no ar:`);
console.log(`  api:      ${baseUrl(env)}`);
console.log(`  postgres: 127.0.0.1:${portaPg} (foundry-pg-demo-ensaio)`);
console.log(`  operador: ${lider ? 'lider DBOS (modo duravel esperado)' : falhaLaunch ? 'launch falhou: modo local_degradado provavel' : 'lideranca ainda nao confirmada no log'}`);
console.log(`  token:    ${env.OPERADOR_APROVADOR_TOKEN} (credencial de ensaio, nao secreta)`);
console.log(`  head:     ${headGit() ?? 'desconhecido'}`);
console.log('');
console.log('proximo passo: node scripts/demo-mandatos/preparar.mjs');
