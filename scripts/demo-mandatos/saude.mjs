// saude.mjs: leitura honesta do estado do ensaio. Nao cria nem altera nada:
// reporta processo, portas, /api/health, lideranca DBOS vista no log,
// sessao demo conhecida e modoExecucao dos mandatos ja criados. Sai 1 se o
// servidor nao responde ou se algo essencial falta; cada falha vem com o
// proximo passo sugerido.

import { existsSync, readFileSync } from 'node:fs';
import {
  ARQ_LOG,
  ARQ_PID,
  baseUrl,
  lerEnvLocal,
  lerManifestoLocal,
  pidEhDoServidorDestaFrente,
  pidServidor,
  processoVivo,
  reqJson,
  relatorioArtefatosLocal,
} from './lib.mjs';

let problema = 0;
const marcar = (ok, msgOk, msgRuim) => {
  console.log(`${ok ? 'ok  ' : 'falha'}  ${ok ? msgOk : msgRuim}`);
  if (!ok) problema = 1;
};

const env = lerEnvLocal();
if (!env?.PORT) {
  console.log('falha  demo.env ausente: o ensaio nao foi iniciado. Rode node scripts/demo-mandatos/iniciar.mjs');
  process.exit(1);
}

const pid = pidServidor();
const vivo = pid !== null && processoVivo(pid) && pidEhDoServidorDestaFrente(pid);
marcar(vivo, `servidor no ar (pid ${pid})`, `servidor fora do ar ou pid estranho (pid=${pid}); rode iniciar.mjs`);

let saudavel = false;
try {
  const h = await reqJson(`${baseUrl(env)}/api/health`);
  saudavel = h.status === 200;
} catch {
  saudavel = false;
}
marcar(saudavel, `api responde em ${baseUrl(env)}`, `api nao responde em ${baseUrl(env)}; veja .local/servidor.log`);

const log = existsSync(ARQ_LOG) ? readFileSync(ARQ_LOG, 'utf8') : '';
const lider = log.includes('lider, versao') || /"msg":"lider/.test(log);
const falhou = /launch falhou/i.test(log);
if (lider) console.log('ok    operador lider DBOS (modo duravel disponivel)');
else if (falhou) console.log('aviso launch DBOS falhou; mandatos caem no modo local_degradado');
else console.log('aviso lideranca ainda nao confirmada no log (pode estar subindo)');

const local = lerManifestoLocal();
if (!local) {
  marcar(false, '', 'manifesto.local.json ausente; rode preparar.mjs');
} else {
  console.log(`ok    sessao demo ${local.namespace}`);
  console.log(`      pedido ${local.pedidoId}`);
  console.log(`      casos  ${local.casos?.semAtualizacao} | ${local.casos?.entregaSemConfirmacao}`);
  const lista = await reqJson(`${baseUrl(env)}/api/autonomia/mandatos`, { cookie: local.namespace }).catch(() => null);
  const mandatos = lista?.corpo?.mandatos ?? [];
  if (mandatos.length === 0) {
    console.log('info  nenhum mandato criado ainda; rode ensaio.mjs ou crie pela UI');
  } else {
    for (const m of mandatos) {
      console.log(`ok    mandato ${m.mandato.mandatoId.slice(0, 12)}... ${m.mandato.estado} modo=${m.modoExecucao ?? '?'} efeitos=${m.efeitos?.length ?? 0}`);
    }
  }
}

const artefatos = relatorioArtefatosLocal();
if (artefatos.length > 0) console.log(`info  .local/: ${artefatos.join(', ')}`);
process.exit(problema);
