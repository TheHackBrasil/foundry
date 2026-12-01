// parar.mjs: derruba so o que iniciar.mjs subiu. Mata o processo do
// servidor cujo pid esta em .local/servidor.pid e cujo cwd confirma ser o
// app/ deste worktree (nunca envia sinal a pid alheio), e para o container
// do projeto compose proprio. O volume do postgres dedicado fica intacto,
// exceto com --limpar, que derruba com down -v.

import { existsSync, rmSync } from 'node:fs';
import {
  ARQ_PID,
  compose,
  dormir,
  lerEnvLocal,
  pidEhDoServidorDestaFrente,
  pidServidor,
  processoVivo,
} from './lib.mjs';

const pid = pidServidor();
if (!pid) {
  console.log('sem servidor.pid; nada a derrubar do lado do app');
} else if (!processoVivo(pid)) {
  console.log(`pid ${pid} ja nao existe`);
} else if (!pidEhDoServidorDestaFrente(pid)) {
  console.log(`pid ${pid} existe mas o cwd nao e o app/ deste worktree; nao vou tocar`);
} else {
  process.kill(pid, 'SIGTERM');
  const limite = Date.now() + 8_000;
  while (processoVivo(pid) && Date.now() < limite) await dormir(300);
  if (processoVivo(pid)) {
    process.kill(pid, 'SIGKILL');
    await dormir(500);
  }
  console.log(`servidor pid ${pid} derrubado`);
}
if (existsSync(ARQ_PID)) rmSync(ARQ_PID);

const limparVolume = process.argv.includes('--limpar');
const env = lerEnvLocal();
const porta = env?.DATABASE_URL?.match(/:(\d+)\/foundry/)?.[1];
const acao = limparVolume ? ['down', '-v'] : ['stop'];
const stop = compose(acao, porta ? { DEMO_PG_PORT: porta } : {});
if (stop.status === 0) {
  console.log(limparVolume ? 'postgres dedicado removido com volume limpo (--limpar)' : 'postgres dedicado parado (container e volume preservados)');
} else {
  console.log(`compose ${acao.join(' ')} retornou ${stop.status}: ${stop.stderr || stop.stdout || 'sem saida'}`);
}
console.log('para subir de novo: node scripts/demo-mandatos/iniciar.mjs');
