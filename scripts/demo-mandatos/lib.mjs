// Helpers compartilhados do ensaio de mandatos (brief demo-ensaio).
// Os dados da fixture saem do manifesto versionado em
// app/harness/demo-mandatos/manifesto.json; o estado efemero fica em
// app/harness/demo-mandatos/.local/ (ignorado pelo git). Este modulo nao e
// read-only por natureza: ele so le e escreve os arquivos locais do ensaio,
// sempre por convencao declarada no header de cada script.

import { existsSync, mkdirSync, readFileSync, readlinkSync, writeFileSync, readdirSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIR_APP = join(RAIZ, 'app');
export const DIR_FIXTURE = join(DIR_APP, 'harness', 'demo-mandatos');
export const DIR_LOCAL = join(DIR_FIXTURE, '.local');
export const ARQ_ENV = join(DIR_LOCAL, 'demo.env');
export const ARQ_PID = join(DIR_LOCAL, 'servidor.pid');
export const ARQ_LOG = join(DIR_LOCAL, 'servidor.log');
export const ARQ_MANIFESTO_LOCAL = join(DIR_LOCAL, 'manifesto.local.json');
export const ARQ_COMPOSE = join(RAIZ, 'scripts', 'demo-mandatos', 'compose.postgres.yml');
export const PROJETO_COMPOSE = 'foundry-demo-ensaio';

export function falhar(msg, extra) {
  console.error(`falha: ${msg}`);
  if (extra !== undefined) console.error(typeof extra === 'string' ? extra : JSON.stringify(extra, null, 2));
  process.exit(1);
}

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export async function esperar(rotulo, fn, { timeoutMs = 30_000, intervaloMs = 400 } = {}) {
  const limite = Date.now() + timeoutMs;
  let ultimo;
  while (Date.now() < limite) {
    ultimo = await fn();
    if (ultimo) return ultimo;
    await dormir(intervaloMs);
  }
  return null;
}

export function lerManifestoEstatico() {
  return JSON.parse(readFileSync(join(DIR_FIXTURE, 'manifesto.json'), 'utf8'));
}

export function garantirDirLocal() {
  mkdirSync(DIR_LOCAL, { recursive: true });
}

export function lerEnvLocal() {
  if (!existsSync(ARQ_ENV)) return null;
  const out = {};
  for (const linha of readFileSync(ARQ_ENV, 'utf8').split('\n')) {
    const t = linha.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0) out[t.slice(0, i)] = t.slice(i + 1);
  }
  return out;
}

export function escreverEnvLocal(vars) {
  garantirDirLocal();
  const corpo = Object.entries(vars)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  writeFileSync(ARQ_ENV, `# estado local do ensaio demo-mandatos (gerado por iniciar.mjs)\n${corpo}\n`);
}

export function lerManifestoLocal() {
  if (!existsSync(ARQ_MANIFESTO_LOCAL)) return null;
  return JSON.parse(readFileSync(ARQ_MANIFESTO_LOCAL, 'utf8'));
}

export function escreverManifestoLocal(obj) {
  garantirDirLocal();
  writeFileSync(ARQ_MANIFESTO_LOCAL, `${JSON.stringify(obj, null, 2)}\n`);
}

export function headGit() {
  try {
    return execSync('git rev-parse HEAD', { cwd: RAIZ, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

// Prova uma porta TCP escutando nela em 127.0.0.1 e soltando em seguida.
export function portaLivre(porta) {
  return new Promise((resolvePromise) => {
    const s = createServer();
    s.once('error', () => resolvePromise(false));
    s.once('listening', () => s.close(() => resolvePromise(true)));
    s.listen(porta, '127.0.0.1');
  });
}

export async function primeiraPortaLivre(candidatas) {
  for (const p of candidatas) {
    if (await portaLivre(p)) return p;
  }
  return null;
}

export function faixa(inicio, fim) {
  return Array.from({ length: fim - inicio + 1 }, (_, i) => inicio + i);
}

export async function reqJson(url, { metodo = 'GET', corpo, cookie, token } = {}) {
  const headers = {};
  if (corpo !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers['cookie'] = `foundry_ws=${cookie}`;
  if (token) headers['authorization'] = `Bearer ${token}`;
  const r = await fetch(url, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  let dados = null;
  try {
    dados = await r.json();
  } catch {
    dados = null;
  }
  return { status: r.status, corpo: dados };
}

export function baseUrl(env) {
  return `http://127.0.0.1:${env.PORT}`;
}

// ===== derivados da fixture (espelham app/harness/demo-mandatos/fixture.ts) =====

export function csvDoPedido(manifesto, agora = new Date()) {
  const doc = manifesto.fixture.documento;
  const previsao = new Date(agora.getTime() + doc.previsaoOffsetDias * 86_400_000).toISOString().slice(0, 10);
  return `${doc.cabecalhoCsv}\n${manifesto.fixture.pedidoId},${previsao},${doc.status}\n`;
}

function baseMandato(manifesto, objetivo, alvos, iniciaEm, expiraEm, limites) {
  return {
    versaoSchema: manifesto.mandato.versaoSchema,
    objetivo,
    escopo: {
      pedidos: [...new Set(alvos.map((a) => a.pedidoId))],
      casos: [...new Set(alvos.map((a) => a.casoId))],
      destinatarios: [...new Set(alvos.map((a) => a.destinatario))],
      alvos,
    },
    acoes: [...manifesto.mandato.acoes],
    canais: [...manifesto.mandato.canais],
    regraDestinatarios: manifesto.mandato.regraDestinatarios,
    vigencia: { iniciaEm, expiraEm },
    limites: { ...limites },
    parada: { ...manifesto.mandato.parada },
  };
}

export function definicaoMandatoPrincipal(manifesto, casos, agora = new Date()) {
  const [transportadora, fornecedor] = manifesto.fixture.contatos;
  const alvos = [
    { pedidoId: manifesto.fixture.pedidoId, casoId: casos.semAtualizacao, destinatario: transportadora.destino },
    { pedidoId: manifesto.fixture.pedidoId, casoId: casos.entregaSemConfirmacao, destinatario: fornecedor.destino },
  ];
  const iniciaEm = new Date(agora.getTime() - 60_000).toISOString();
  const expiraEm = new Date(agora.getTime() + manifesto.mandato.horasVigencia * 3_600_000).toISOString();
  return baseMandato(manifesto, manifesto.mandato.objetivo, alvos, iniciaEm, expiraEm, manifesto.mandato.limites);
}

export function definicaoMandatoPausa(manifesto, casos, agora = new Date()) {
  const [transportadora, fornecedor] = manifesto.fixture.contatos;
  const pedidoId = manifesto.fixture.pedidoId;
  const definicao = baseMandato(
    manifesto,
    manifesto.mandatoPausa.objetivo,
    [
      { pedidoId, casoId: casos.semAtualizacao, destinatario: transportadora.destino },
      { pedidoId, casoId: casos.entregaSemConfirmacao, destinatario: transportadora.destino },
    ],
    new Date(agora.getTime() + manifesto.mandatoPausa.segundosAteInicio * 1_000).toISOString(),
    new Date(agora.getTime() + manifesto.mandatoPausa.segundosAteInicio * 1_000 + manifesto.mandatoPausa.horasVigencia * 3_600_000).toISOString(),
    manifesto.mandatoPausa.limites,
  );
  definicao.escopo.casos = [casos.semAtualizacao, casos.entregaSemConfirmacao];
  definicao.escopo.destinatarios = [transportadora.destino, fornecedor.destino];
  return definicao;
}

export function alvoForaDoEscopo(manifesto, casos) {
  const [, fornecedor] = manifesto.fixture.contatos;
  return { pedidoId: manifesto.fixture.pedidoId, casoId: casos.semAtualizacao, destinatario: fornecedor.destino };
}

// Monta a fixture num namespace demo ja criado: ingest da planilha, contatos
// loopback e espera do tick de pendencias abrir os dois casos. Usada por
// preparar.mjs (sessao nova) e resetar.mjs (geracao seguinte).
export async function prepararSessao(base2, cookieNs, manifesto2, { rotulo = 'preparo' } = {}) {
  const ingest = await reqJson(`${base2}/api/ingest`, {
    metodo: 'POST',
    cookie: cookieNs,
    corpo: { nome: manifesto2.fixture.documento.nome, conteudo: csvDoPedido(manifesto2) },
  });
  if (ingest.status !== 200 || !ingest.corpo?.ok) falhar(`ingest recusado (HTTP ${ingest.status})`, ingest.corpo);
  console.log(`[${rotulo}] planilha ingerida: ${manifesto2.fixture.documento.nome} (${ingest.corpo.eventos ?? '?'} eventos)`);

  // Contatos em partes distintas: o upsert por (workspace, parte, canal)
  // nao colapsa os dois.
  for (const c of manifesto2.fixture.contatos) {
    const put = await reqJson(`${base2}/api/contatos`, { metodo: 'PUT', cookie: cookieNs, corpo: c });
    if (put.status !== 200) falhar(`PUT /api/contatos ${c.parte} falhou (HTTP ${put.status})`, put.corpo);
    console.log(`[${rotulo}] contato ${c.parte}: ${c.nome} <${c.destino}>`);
  }

  const limite = Date.now() + 90_000;
  let casosPorMotivo = null;
  while (Date.now() < limite) {
    const lista = await reqJson(`${base2}/api/casos`, { cookie: cookieNs });
    const daSessao = (lista.corpo?.casos ?? lista.corpo ?? []).filter((c) => c.daSessao !== false && c.origem === 'pendencia');
    const porMotivo = {};
    for (const c of daSessao) {
      const motivo = c.pendencia?.motivo;
      if (motivo && c.status !== 'resolvido') porMotivo[motivo] = c.id;
    }
    const faltam = manifesto2.fixture.pendenciasEsperadas.filter((mot) => !porMotivo[mot]);
    if (faltam.length === 0) {
      casosPorMotivo = porMotivo;
      break;
    }
    await dormir(1_000);
  }
  if (!casosPorMotivo) falhar('os dois casos de pendencia nao abriram em 90s; confira PENDENCIA_TICK_MS/PENDENCIA_HORAS do demo.env e o log do servidor');
  for (const [motivo, id] of Object.entries(casosPorMotivo)) console.log(`[${rotulo}] caso aberto: ${motivo} -> ${id}`);

  const pedidos = await reqJson(`${base2}/api/pedidos`, { cookie: cookieNs });
  const itens = pedidos.corpo?.pedidos ?? pedidos.corpo ?? [];
  const achou = itens.some((p) => p.pedidoId === manifesto2.fixture.pedidoId || p.id === manifesto2.fixture.pedidoId);
  if (!achou) falhar(`pedido ${manifesto2.fixture.pedidoId} nao apareceu em /api/pedidos`, pedidos.corpo);
  console.log(`[${rotulo}] pedido presente na projecao: ${manifesto2.fixture.pedidoId}`);

  const casos = { semAtualizacao: casosPorMotivo['sem_atualizacao'], entregaSemConfirmacao: casosPorMotivo['entrega_sem_confirmacao'] };
  const agora = new Date();
  return {
    casos,
    definicaoMandato: definicaoMandatoPrincipal(manifesto2, casos, agora),
    definicaoMandatoPausa: definicaoMandatoPausa(manifesto2, casos, agora),
    alvoForaDoEscopo: alvoForaDoEscopo(manifesto2, casos),
  };
}

// ===== docker compose do postgres dedicado =====

export function compose(args, env = {}) {
  const r = spawnSync('docker', ['compose', '-p', PROJETO_COMPOSE, '-f', ARQ_COMPOSE, ...args], {
    cwd: RAIZ,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  return { status: r.status, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
}

// O healthcheck do Docker usa `docker exec`, que falha quando /tmp (tmpfs
// compartilhada) esta cheia; o postgres aceita conexao antes disso. O gate
// honesto e uma conexao TCP aberta por 200 ms na porta publicada.
export function postgresAceitandoTcp(porta, timeoutMs = 5_000) {
  return new Promise((resolvePromise) => {
    const s = connect({ host: '127.0.0.1', port: porta }, () => {
      setTimeout(() => {
        s.destroy();
        resolvePromise(true);
      }, 200);
    });
    s.once('error', () => resolvePromise(false));
    s.setTimeout(timeoutMs, () => {
      s.destroy();
      resolvePromise(false);
    });
  });
}

export async function postgresSaudavel(porta, timeoutMs = 60_000) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (await postgresAceitandoTcp(porta)) return true;
    await dormir(1_000);
  }
  return false;
}

// ===== processo do servidor =====

export function pidServidor() {
  if (!existsSync(ARQ_PID)) return null;
  const pid = Number(readFileSync(ARQ_PID, 'utf8').trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

export function processoVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Confirma que o pid e do servidor desta frente (cwd == app/ deste worktree)
// antes de qualquer sinal: nunca toca processo de outra sessao.
export function pidEhDoServidorDestaFrente(pid) {
  try {
    return resolve(readlinkSync(`/proc/${pid}/cwd`)) === DIR_APP;
  } catch {
    return false;
  }
}

export function relatorioArtefatosLocal() {
  if (!existsSync(DIR_LOCAL)) return [];
  return readdirSync(DIR_LOCAL).sort();
}
