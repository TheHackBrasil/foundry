// ensaio.mjs: percorre o fluxo de autonomia de ponta a ponta pela API real
// e grava a evidencia em .local/ensaio-<ts>.json. Fases:
//   A  mandato principal: cria, aprova uma vez, observa dois efeitos.
//   B  releitura: GETs repetidos sem efeito novo; reenvio da tupla aprovada.
//   B2 reload com restart do processo: o app morre e sobe de novo pelo
//      iniciar.mjs (mesmo postgres); o mandato concluido, os efeitos e a
//      dedupe tem que responder iguais no processo novo.
//   C  mandato de pausa: vigencia futura; tupla cruzada fora do escopo.
//   D  pausa, retomada e revogacao com a intencao cancelada sem efeito.
// Sai 0 so se todas as checagens passarem; cada falha e listada no fim.
// Nao e read-only: cria e transiciona mandatos no namespace demo.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  DIR_LOCAL,
  RAIZ,
  baseUrl,
  dormir,
  esperar,
  falhar,
  garantirDirLocal,
  headGit,
  lerEnvLocal,
  lerManifestoLocal,
  pidEhDoServidorDestaFrente,
  pidServidor,
  processoVivo,
  reqJson,
} from './lib.mjs';

const env = lerEnvLocal();
const local = lerManifestoLocal();
if (!env?.PORT || !local) falhar('falta demo.env ou manifesto.local.json; rode iniciar.mjs e preparar.mjs');
// `base` e rebindavel: a fase B2 reinicia o processo do app e o iniciar
// pode escolher outra porta — o demo.env e relido ali.
let base = baseUrl(env);
const cookie = local.namespace;
const token = env.OPERADOR_APROVADOR_TOKEN;
const falhas = [];
const passos = [];
const passo = (nome, dados) => {
  passos.push({ passo: nome, em: new Date().toISOString(), ...dados });
  console.log(`[ensaio] ${nome}`);
};

function checar(condicao, msg) {
  if (!condicao) falhas.push(msg);
  return condicao;
}

const aut = (metodo, caminho, corpo, comToken = false) =>
  reqJson(`${base}${caminho}`, { metodo, cookie, corpo, token: comToken ? token : undefined });

async function detalheMandato(id) {
  const r = await aut('GET', `/api/autonomia/mandatos/${id}`);
  if (r.status !== 200) falhar(`GET mandato ${id} falhou (HTTP ${r.status})`, r.corpo);
  return r.corpo;
}

async function esperarEstado(id, predicado, rotulo, timeoutMs = 40_000) {
  const limite = Date.now() + timeoutMs;
  let d = await detalheMandato(id);
  while (Date.now() < limite) {
    if (predicado(d)) return d;
    await dormir(400);
    d = await detalheMandato(id);
  }
  falhar(`${rotulo} nao aconteceu em ${timeoutMs / 1000}s (estado atual: ${d.mandato?.estado}, intencoes: ${d.intencoes.map((i) => i.estado).join(',') || 'nenhuma'})`);
}

// ===== A: mandato principal, uma aprovacao, dois efeitos =====

const criado = await aut('POST', '/api/autonomia/mandatos', { definicao: local.definicaoMandato });
if (criado.status !== 201 && criado.status !== 200) falhar(`POST /api/autonomia/mandatos falhou (HTTP ${criado.status})`, criado.corpo);
const m1 = criado.corpo.mandato?.mandatoId ?? criado.corpo.mandato?.id;
if (!m1) falhar('resposta sem mandatoId', criado.corpo);
passo('A1.proposta_criada', { mandatoId: m1, estado: criado.corpo.mandato?.estado, modoExecucao: criado.corpo.modoExecucao });
if (criado.corpo.modoExecucao !== 'duravel') {
  falhar(`modoExecucao esperado duravel, veio ${criado.corpo.modoExecucao ?? 'ausente'}; sem lider DBOS real este ensaio nao e evidencia da demo`);
}

const aprovar = await aut('POST', `/api/autonomia/mandatos/${m1}/aprovar`, { versao: criado.corpo.mandato?.versao ?? 1 }, true);
if (aprovar.status !== 200) falhar(`aprovar falhou (HTTP ${aprovar.status})`, aprovar.corpo);
passo('A2.aprovado', { estado: aprovar.corpo.mandato?.estado, versao: aprovar.corpo.mandato?.versao });

const d1 = await esperarEstado(m1, (d) => d.mandato.estado === 'concluido', 'conclusao do mandato principal');
const aceitos1 = d1.intencoes.filter((i) => i.estado === 'aceito');
passo('A3.concluido', {
  estado: d1.mandato.estado,
  modoExecucao: d1.modoExecucao,
  intencoes: d1.intencoes.map((i) => ({ operacaoId: i.operacaoId, casoId: i.casoId, estado: i.estado, idExterno: i.idExterno })),
  efeitos: d1.efeitos.map((e) => ({ destinatario: e.destinatario, assunto: e.assunto })),
  intervencoesPosAprovacao: d1.intervencoesPosAprovacao,
});
checar(aceitos1.length === 2, `esperava 2 intencoes aceitas, veio ${aceitos1.length}`);
checar(d1.efeitos.length === 2, `esperava 2 efeitos capturados, veio ${d1.efeitos.length}`);
checar(d1.intervencoesPosAprovacao === 0, `intervencoesPosAprovacao esperado 0, veio ${d1.intervencoesPosAprovacao}`);
checar(d1.transicoes.filter((t) => t.ator === 'aprovador').length === 1, 'esperava exatamente 1 transicao do aprovador');
const dests = new Set(d1.efeitos.map((e) => e.destinatario));
checar(local.contatos.every((c) => dests.has(c.destino)), 'efeitos nao cobriram os dois contatos loopback');

// ===== B: releitura sem efeito novo =====

const leituras = [];
for (let i = 0; i < 3; i += 1) {
  leituras.push(await detalheMandato(m1));
  await dormir(400);
}
checar(leituras.every((d) => d.efeitos.length === 2 && d.intencoes.length === 2), 'releituras mudaram efeitos ou intencoes');
const reenvio = await aut('POST', `/api/autonomia/mandatos/${m1}/ordens`, {
  ordem: { acao: 'solicitar_status', canal: 'email_loopback', ...local.definicaoMandato.escopo.alvos[0] },
});
passo('B1.releitura_e_reenvio', {
  efeitosEstaveis: leituras.map((d) => d.efeitos.length),
  reenvio: { status: reenvio.status, tipo: reenvio.corpo?.resultado?.tipo, motivos: reenvio.corpo?.resultado?.decisao?.motivos },
});
checar(reenvio.status === 200, `reenvio da tupla aprovada retornou HTTP ${reenvio.status}`);
const depoisReenvio = await detalheMandato(m1);
checar(depoisReenvio.efeitos.length === 2, `reenvio gerou efeito novo (efeitos=${depoisReenvio.efeitos.length})`);

// ===== B2: reload com restart do processo =====
// O estado duravel nao pode depender da memoria do processo: o app morre,
// sobe de novo pelo iniciar.mjs (o postgres dedicado fica de pe) e o
// mandato concluido responde igual — estado, efeitos, intencoes aceitas e
// lideranca duravel. O mesmo reenvio da fase B continua no-op: a dedupe
// e do livro, nao do processo que executou.
const pidAntes = pidServidor();
if (pidAntes !== null && pidEhDoServidorDestaFrente(pidAntes)) {
  process.kill(pidAntes, 'SIGTERM');
  const morreu = await esperar('app encerrou', async () => !processoVivo(pidAntes), { timeoutMs: 15_000 });
  if (!morreu) {
    process.kill(pidAntes, 'SIGKILL');
    await dormir(1_000);
  }
  checar(!processoVivo(pidAntes), `servidor nao encerrou (pid ${pidAntes})`);
  const sub = spawnSync(process.execPath, [join(RAIZ, 'scripts', 'demo-mandatos', 'iniciar.mjs'), '--ensaio'], { encoding: 'utf8', timeout: 120_000 });
  checar(sub.status === 0, `iniciar apos restart falhou: ${(sub.stderr || sub.stdout || '').split('\n').slice(-6).join(' | ')}`);
  const envNovo = lerEnvLocal();
  if (envNovo?.PORT) base = baseUrl(envNovo);
  const d1r = await detalheMandato(m1);
  passo('B2.restart_reload', {
    pidAntes,
    pidDepois: pidServidor(),
    base,
    estado: d1r.mandato?.estado,
    modoExecucao: d1r.modoExecucao,
    efeitos: d1r.efeitos.length,
    intencoes: d1r.intencoes.map((i) => i.estado),
  });
  checar(d1r.mandato?.estado === 'concluido', `mandato mudou de estado apos restart: ${d1r.mandato?.estado}`);
  checar(d1r.efeitos.length === 2, `efeitos mudaram apos restart (${d1r.efeitos.length})`);
  checar(d1r.intencoes.filter((i) => i.estado === 'aceito').length === 2, 'intencoes aceitas mudaram apos restart');
  checar(d1r.modoExecucao === 'duravel', `modoExecucao apos restart: ${d1r.modoExecucao ?? 'ausente'}`);
  const reenvio2 = await aut('POST', `/api/autonomia/mandatos/${m1}/ordens`, {
    ordem: { acao: 'solicitar_status', canal: 'email_loopback', ...local.definicaoMandato.escopo.alvos[0] },
  });
  const depoisReenvio2 = await detalheMandato(m1);
  passo('B3.reenvio_pos_restart', { status: reenvio2.status, tipo: reenvio2.corpo?.resultado?.tipo, efeitos: depoisReenvio2.efeitos.length });
  checar(reenvio2.status === 200, `reenvio pos-restart retornou HTTP ${reenvio2.status}`);
  checar(depoisReenvio2.efeitos.length === 2, `reenvio pos-restart gerou efeito novo (${depoisReenvio2.efeitos.length})`);
} else {
  falhas.push(`B2.restart: pid do servidor ausente ou nao e desta frente (pid=${pidAntes}); restart nao executado`);
}

// ===== C: mandato de pausa com vigencia futura; bloqueio de escopo =====

const criado2 = await aut('POST', '/api/autonomia/mandatos', { definicao: local.definicaoMandatoPausa });
if (criado2.status !== 201 && criado2.status !== 200) falhar(`POST mandato de pausa falhou (HTTP ${criado2.status})`, criado2.corpo);
const m2 = criado2.corpo.mandato?.mandatoId;
passo('C1.proposta_pausa_criada', { mandatoId: m2, estado: criado2.corpo.mandato?.estado });

const aprovar2 = await aut('POST', `/api/autonomia/mandatos/${m2}/aprovar`, { versao: criado2.corpo.mandato?.versao ?? 1 }, true);
if (aprovar2.status !== 200) falhar(`aprovar mandato de pausa falhou (HTTP ${aprovar2.status})`, aprovar2.corpo);
passo('C2.aprovado_vigencia_futura', { estado: aprovar2.corpo.mandato?.estado });

const d2a = await esperarEstado(
  m2,
  (d) => d.intencoes.some((i) => i.estado === 'aguardando'),
  'intencao aguardando a vigencia',
);
const vinculo = (d2a.vinculos ?? [])[0];
passo('C3.aguardando_e_dedup', {
  intencoes: d2a.intencoes.map((i) => ({ casoId: i.casoId, estado: i.estado, motivo: i.motivo, retomarEm: i.retomarEm })),
  vinculos: (d2a.vinculos ?? []).map((v) => ({ operacaoOrigem: v.operacaoOrigem, mandatoOrigem: v.mandatoOrigem, estadoOrigem: v.estadoOrigem })),
  decisoes: d2a.decisoes.map((dd) => ({ tipo: dd.tipo, motivos: dd.motivos })),
});
checar(d2a.intencoes.some((i) => i.estado === 'aguardando'), 'nenhuma intencao aguardando no mandato de pausa');
checar(Boolean(vinculo), 'esperava 1 vinculo de deduplicacao contra o mandato principal');

const fora = await aut('POST', `/api/autonomia/mandatos/${m2}/ordens`, {
  ordem: { acao: 'solicitar_status', canal: 'email_loopback', ...local.alvoForaDoEscopo },
});
passo('C4.bloqueio_escopo', {
  status: fora.status,
  tipo: fora.corpo?.resultado?.tipo,
  decisao: fora.corpo?.resultado?.decisao,
});
checar(fora.corpo?.resultado?.tipo === 'ampliacao_proposta', `esperava ampliacao_proposta, veio ${fora.corpo?.resultado?.tipo}`);
checar(
  (fora.corpo?.resultado?.decisao?.motivos ?? []).includes('combinacao_fora_do_escopo'),
  `motivo combinacao_fora_do_escopo ausente: ${JSON.stringify(fora.corpo?.resultado?.decisao?.motivos)}`,
);
const d2b = await detalheMandato(m2);
checar(d2b.efeitos.length === 0, `mandato de pausa produziu efeito (${d2b.efeitos.length})`);

// ===== D: pausa, retomada, revogacao =====

async function transicao(acao, esperado) {
  const d = await detalheMandato(m2);
  const r = await aut('POST', `/api/autonomia/mandatos/${m2}/${acao}`, { versao: d.mandato.versao, motivo: 'ensaio' }, true);
  if (r.status !== 200 || r.corpo.mandato?.estado !== esperado) {
    falhar(`${acao} falhou (HTTP ${r.status}, estado=${r.corpo?.mandato?.estado})`, r.corpo);
  }
  return r.corpo;
}

const pausado = await transicao('pausar', 'pausado');
passo('D1.pausado', { estado: pausado.mandato.estado, versao: pausado.mandato.versao });
const retomado = await transicao('retomar', 'ativo');
passo('D2.retomado', { estado: retomado.mandato.estado, versao: retomado.mandato.versao });
const revogado = await transicao('revogar', 'revogado');
passo('D3.revogado', { estado: revogado.mandato.estado, versao: revogado.mandato.versao });

// A intencao aguardando so e revalidada quando retomarEm passa (curto-
// circuito de espera no executor): com a vigencia de ~45s da fixture e o
// mandato ja revogado, a revalidacao a cancela sem efeito. Margem folgada.
const d2fim = await esperarEstado(m2, (d) => d.intencoes.every((i) => !['aguardando', 'reservada', 'despachando', 'incerto'].includes(i.estado)), 'cancelamento da intencao', 90_000);
passo('D4.intencao_final', {
  intencoes: d2fim.intencoes.map((i) => ({ estado: i.estado, motivo: i.motivo })),
  efeitos: d2fim.efeitos.length,
});
checar(d2fim.efeitos.length === 0, `mandato revogado produziu efeito (${d2fim.efeitos.length})`);
checar(d2fim.intencoes.every((i) => i.estado === 'cancelado'), `intencao nao cancelada: ${d2fim.intencoes.map((i) => i.estado).join(',')}`);

// ===== consolidacao =====

const d1fim = await detalheMandato(m1);
checar(d1fim.efeitos.length === 2, 'efeitos do mandato principal mudaram no fim do ensaio');

const evidencia = {
  geradoEm: new Date().toISOString(),
  head: headGit(),
  base,
  namespace: cookie,
  modoExecucao: d1fim.modoExecucao ?? d1.modoExecucao,
  resumo: {
    mandatoPrincipal: { id: m1, estado: d1fim.mandato.estado, efeitos: d1fim.efeitos.length, intervencoesPosAprovacao: d1fim.intervencoesPosAprovacao },
    mandatoPausa: { id: m2, estado: d2fim.mandato.estado, efeitos: d2fim.efeitos.length },
  },
  passos,
  falhas,
  snapshots: { mandatoPrincipal: d1fim, mandatoPausa: d2fim },
};
garantirDirLocal();
const arq = join(DIR_LOCAL, `ensaio-${evidencia.geradoEm.replaceAll(':', '-').replaceAll('.', '_')}.json`);
writeFileSync(arq, `${JSON.stringify(evidencia, null, 2)}\n`);

console.log('');
console.log(`modoExecucao observado: ${evidencia.modoExecucao ?? 'nao reportado'}`);
console.log(`mandato principal: ${d1fim.mandato.estado}, ${d1fim.efeitos.length} efeitos, ${d1fim.intervencoesPosAprovacao} intervencoes apos aprovacao`);
console.log(`mandato de pausa: ${d2fim.mandato.estado}, ${d2fim.efeitos.length} efeitos`);
console.log(`evidencia: ${arq}`);
if (falhas.length > 0) {
  console.log('');
  console.log('falhas:');
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('ensaio OK');
