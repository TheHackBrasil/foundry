// Testes adversariais das correcoes P0/P1/P2 do primeiro marco de mandatos.
// Cada teste reproduz um ataque ou falha da revisao independente e fixa o
// comportamento corrigido: tupla exata de escopo, custo autoritativo, kill
// switch na fronteira, credencial autenticada, pausa sem perda de espera,
// recuperacao de despachando, dedupe so de efeito vivo e fallback restrito.

import { afterEach, describe, expect, it } from 'vitest';
import { createLiteDb } from './db.js';
import { MandateStore } from './mandateStore.js';
import { LedgerStore } from './store.js';
import { EffectExecutorMandato, type EstadoKillSwitchLido } from './effectExecutor.js';
import { avaliarMandato, type OrdemEfeitoMandato } from '../shared/mandatePolicy.js';
import { validarDefinicaoMandato, type DefinicaoMandato } from '../shared/mandate.js';
import { definicaoMandatoTeste } from '../shared/mandatePolicy.test.js';
import { buildServer } from './index.js';
import { configDoEnv } from './config.js';

const WS = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'token-teste-aprovador';

// Fixture base: pedido-local-1/2, caso-local-1/2, parceiro1/2@loopback.test,
// maxEfeitos 2, tetoCustoBrl 1. defCom clona, muta e revalida.
function defCom(mutar: (d: DefinicaoMandato) => void = () => {}): DefinicaoMandato {
  const d = structuredClone(definicaoMandatoTeste());
  mutar(d);
  const r = validarDefinicaoMandato(JSON.parse(JSON.stringify(d)));
  if (!r.ok) throw new Error(`fixture inválida: ${r.erros.join(',')}`);
  return r.definicao;
}

function ordem(pedidoId: string, casoId: string, destinatario: string, custo = 0.01): OrdemEfeitoMandato {
  return { acao: 'solicitar_status', canal: 'email_loopback', pedidoId, casoId, destinatario, custoEstimadoBrl: custo, tentativa: 1 };
}

function ordemValida(n: 1 | 2, custo = 0.01): OrdemEfeitoMandato {
  return ordem(`pedido-local-${n}`, `caso-local-${n}`, `parceiro${n}@loopback.test`, custo);
}

describe('correcoes adversariais de mandatos', () => {
  async function cenario() {
    const db = await createLiteDb();
    const store = new MandateStore(db, WS);
    await store.init();
    await new LedgerStore(db, WS).init();
    return { db, store };
  }

  async function mandatoAtivo(store: MandateStore, def: DefinicaoMandato = defCom()) {
    const mandato = await store.criarProposta(def, 'solicitante_workspace');
    const t = await store.transicionar(mandato.mandatoId, 'aprovar', 'aprovador', 1);
    if (t.tipo !== 'ok') throw new Error('aprovação falhou');
    return mandato.mandatoId;
  }

  async function intencaoManual(store: MandateStore, mandatoId: string, operacaoId: string, efeitoKey: string, estado: 'reservada' | 'despachando' | 'cancelado') {
    const insercao = await store.inserirIntencao({
      operacaoId, efeitoKey, mandatoId, mandatoVersao: 1,
      acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test',
      conteudo: {}, payloadHash: 'h_manual', custoEstimadoBrl: 0.01, tentativa: 1, episodio: '', estado,
      idExterno: null, recibo: null, motivo: null, retomarEm: null,
    });
    if (insercao !== 'inserida') throw new Error(`intenção manual não inserida: ${insercao}`);
  }

  it('P0-1: combinacao cruzada de pedido, caso e destinatario nao executa', async () => {
    const { store } = await cenario();
    const def = defCom();
    // Campos validos individualmente, tupla nao aprovada: ampliacao, zero efeito.
    const cruzada = ordem('pedido-local-1', 'caso-local-2', 'parceiro2@loopback.test');
    const uso = { efeitosReservadosOuIniciados: 0, custoReservadoBrl: 0 };
    const decisao = avaliarMandato({ definicao: def, estado: 'ativo', uso, ordem: cruzada, agoraMs: Date.now() });
    expect(decisao.tipo).toBe('propor_ampliacao');
    if (decisao.tipo === 'propor_ampliacao') expect(decisao.motivos).toContain('combinacao_fora_do_escopo');

    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const id = await mandatoAtivo(store, def);
    const r = await executor.processarOrdem(id, cruzada);
    expect(r.tipo).toBe('ampliacao_proposta');
    expect(await store.listarEfeitos(id)).toHaveLength(0);
    const cruzadaDest = ordem('pedido-local-1', 'caso-local-1', 'parceiro2@loopback.test');
    const r2 = await executor.processarOrdem(id, cruzadaDest);
    expect(r2.tipo).toBe('ampliacao_proposta');
    expect(await store.listarEfeitos(id)).toHaveLength(0);
    // E a tupla exata continua executando normalmente.
    const r3 = await executor.processarOrdem(id, ordemValida(1));
    expect(r3.tipo).toBe('executada');
  });

  it('P0-2: custo divergente do cliente e substituido pelo autoritativo na decisao', async () => {
    const { store } = await cenario();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const id = await mandatoAtivo(store, defCom((d) => { d.limites.tetoCustoBrl = 0.02; d.escopo.alvos.push({ pedidoId: 'pedido-local-3', casoId: 'caso-local-3', destinatario: 'parceiro3@loopback.test' }); d.escopo.pedidos.push('pedido-local-3'); d.escopo.casos.push('caso-local-3'); d.escopo.destinatarios.push('parceiro3@loopback.test'); d.limites.maxEfeitos = 5; }));
    // Cliente declara custo zero para caber no teto: o executor reescreve
    // com o custo autoritativo de 0.01, entao o terceiro efeito bloqueia.
    const r1 = await executor.processarOrdem(id, ordemValida(1, 0));
    expect(r1.tipo).toBe('executada');
    const intencoes = await store.listarIntencoes(id);
    expect(intencoes[0]!.custoEstimadoBrl).toBeCloseTo(0.01, 5);
    await executor.processarOrdem(id, ordemValida(2, 0));
    const r3 = await executor.processarOrdem(id, ordem('pedido-local-3', 'caso-local-3', 'parceiro3@loopback.test', 0));
    expect(['bloqueada', 'ampliacao_proposta']).toContain(r3.tipo);
    const uso = await store.usoDoMandato(id);
    expect(uso.custoReservadoBrl).toBeCloseTo(0.02, 5);
  });

  it('P0-3: kill switch global bloqueia decisao e revalidacao com zero efeito', async () => {
    const { store } = await cenario();
    const chave: EstadoKillSwitchLido = { global: false, workspaces: [] };
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false, killSwitch: async () => chave });
    const id = await mandatoAtivo(store);
    chave.global = true;
    const r = await executor.processarOrdem(id, ordemValida(1));
    expect(r.tipo).toBe('bloqueada');
    if (r.tipo === 'bloqueada') expect(r.decisao?.motivos).toContain('kill_switch_global');
    expect(await store.listarEfeitos(id)).toHaveLength(0);

    // Revalidacao imediata: intencao reservada antes do acionamento nao despacha.
    await intencaoManual(store, id, 'op_manual_kill', 'k_manual', 'reservada');
    const d = await executor.despachar('op_manual_kill');
    expect(d.tipo).toBe('aguardando');
    expect(await store.listarEfeitos(id)).toHaveLength(0);
    const depois = await store.intencaoPorOperacao('op_manual_kill');
    expect(depois?.estado).toBe('aguardando');
    expect(depois?.motivo).toContain('kill_switch_global');
  });

  it('P0-3: kill switch por workspace vale so para o workspace listado', async () => {
    const { store } = await cenario();
    const chave: EstadoKillSwitchLido = { global: false, workspaces: [WS] };
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false, killSwitch: async () => chave });
    const id = await mandatoAtivo(store);
    const r = await executor.processarOrdem(id, ordemValida(1));
    expect(r.tipo).toBe('bloqueada');
    if (r.tipo === 'bloqueada') expect(r.decisao?.motivos).toContain('kill_switch_workspace');
    chave.workspaces = ['outro-workspace'];
    const r2 = await executor.processarOrdem(id, ordemValida(1));
    expect(r2.tipo).toBe('executada');
  });

  it('P1-2: pausa preserva intencao aguardando e retomada a revalida', async () => {
    const { store } = await cenario();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const id = await mandatoAtivo(store);
    await intencaoManual(store, id, 'op_pausa', 'k_pausa', 'reservada');
    const atual = await store.obter(id);
    await store.transicionar(id, 'pausar', 'aprovador', atual!.versao, null);
    const d = await executor.despachar('op_pausa');
    expect(d.tipo).toBe('aguardando');
    const pausada = await store.intencaoPorOperacao('op_pausa');
    expect(pausada?.estado).toBe('aguardando');
    expect(pausada?.finalizadoEm).toBeNull();
    expect(await store.listarEfeitos(id)).toHaveLength(0);
    // Segunda varredura nao regrava decisao identica (sem ruido).
    const decisoesAntes = (await store.decisoes(id)).length;
    await executor.despachar('op_pausa');
    expect((await store.decisoes(id)).length).toBe(decisoesAntes);
    // Retomada: a mesma intencao e revalidada e executa.
    const depoisPausa = await store.obter(id);
    await store.transicionar(id, 'retomar', 'aprovador', depoisPausa!.versao, null);
    const d2 = await executor.despachar('op_pausa');
    expect(d2.tipo).toBe('executada');
  });

  it('P1-2: revogacao segue terminal e cancela intencao nao iniciada', async () => {
    const { store } = await cenario();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const id = await mandatoAtivo(store);
    await intencaoManual(store, id, 'op_revoga', 'k_revoga', 'reservada');
    const atual = await store.obter(id);
    await store.transicionar(id, 'revogar', 'aprovador', atual!.versao, null);
    const d = await executor.despachar('op_revoga');
    expect(d.tipo).toBe('bloqueada');
    const cancelada = await store.intencaoPorOperacao('op_revoga');
    expect(cancelada?.estado).toBe('cancelado');
  });

  it('P1-3: intencao despachando entra na recuperacao e reconcilia sem reenvio', async () => {
    const { store } = await cenario();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const id = await mandatoAtivo(store);
    await intencaoManual(store, id, 'op_desp', 'k_desp', 'despachando');
    const pendentes = await store.pendentes(new Date().toISOString());
    expect(pendentes.map((p) => p.operacaoId)).toContain('op_desp');
    // Recuperacao roteia despachando para reconciliar: sem captura no
    // adaptador a incerteza e conservadora e vira incerto, sem reenvio cego.
    const r = await executor.recuperarPendentes();
    expect(r).toBe(1);
    const depois = await store.intencaoPorOperacao('op_desp');
    expect(depois?.estado).toBe('incerto');
    expect(await store.listarEfeitos(id)).toHaveLength(0);
  });

  it('P1-4: intencao cancelada sem efeito nao impede nova intencao do mesmo efeito', async () => {
    const { store } = await cenario();
    const id = await mandatoAtivo(store);
    await intencaoManual(store, id, 'op_cancelada', 'k_reuso', 'cancelado');
    const insercao = await store.inserirIntencao({
      operacaoId: 'op_nova', efeitoKey: 'k_reuso', mandatoId: id, mandatoVersao: 1,
      acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test',
      conteudo: {}, payloadHash: 'h_manual', custoEstimadoBrl: 0.01, tentativa: 1, episodio: '', estado: 'reservada',
      idExterno: null, recibo: null, motivo: null, retomarEm: null,
    });
    expect(insercao).toBe('inserida');
  });

  it('P1-4: dedupe de efeito aceito registra vinculo auditavel sem segundo transporte', async () => {
    const { db, store } = await cenario();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const idA = await mandatoAtivo(store, defCom((d) => { d.limites.maxEfeitos = 4; }));
    const defB = defCom((d) => {
      d.limites.maxEfeitos = 4;
      d.escopo = { pedidos: ['pedido-local-1'], casos: ['caso-local-1'], destinatarios: ['parceiro1@loopback.test'], alvos: [{ pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' }] };
      d.limites.maxEfeitos = 2;
    });
    const idB = await mandatoAtivo(store, defB);
    const r1 = await executor.processarOrdem(idA, ordemValida(1));
    expect(r1.tipo).toBe('executada');
    const capturasAntes = await db.query('SELECT COUNT(*)::int AS n FROM efeitos_capturados WHERE workspace_id=$1', [WS]);
    const r2 = await executor.processarOrdem(idB, ordemValida(1));
    expect(r2.tipo).toBe('deduplicada');
    // Nenhum transporte novo: a contagem de capturas nao muda.
    const capturasDepois = await db.query('SELECT COUNT(*)::int AS n FROM efeitos_capturados WHERE workspace_id=$1', [WS]);
    expect(capturasDepois[0]!['n']).toBe(capturasAntes[0]!['n']);
    // Vinculo auditavel no mandato solicitante com origem aceita.
    const vinculos = await store.listarVinculos(idB);
    expect(vinculos).toHaveLength(1);
    expect(vinculos[0]!.mandatoOrigem).toBe(idA);
    expect(vinculos[0]!.estadoOrigem).toBe('aceito');
    // Cobertura: o mandato B conta o vinculo aceito e conclui.
    await executor.executarMandato(idB);
    const depois = await store.obter(idB);
    expect(depois?.estado).toBe('concluido');
    // E a decisao de dedupe ficou registrada de forma auditavel.
    const decisoes = await store.decisoes(idB);
    expect(decisoes.some((d) => String((d.detalhe as Record<string, unknown>)?.['dedupe'] ? JSON.stringify(d.detalhe) : '').includes('operacaoOrigem') || JSON.stringify(d.detalhe).includes('dedupe'))).toBe(true);
  });

  it('P1-4: dedupe repetido nao duplica vinculo nem decisao', async () => {
    const { store } = await cenario();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const idA = await mandatoAtivo(store);
    const defB = defCom((d) => {
      d.escopo = { pedidos: ['pedido-local-1'], casos: ['caso-local-1'], destinatarios: ['parceiro1@loopback.test'], alvos: [{ pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' }] };
    });
    const idB = await mandatoAtivo(store, defB);
    await executor.processarOrdem(idA, ordemValida(1));
    const r1 = await executor.processarOrdem(idB, ordemValida(1));
    const r2 = await executor.processarOrdem(idB, ordemValida(1));
    expect(r1.tipo).toBe('deduplicada');
    expect(r2.tipo).toBe('deduplicada');
    expect(await store.listarVinculos(idB)).toHaveLength(1);
  });
});

describe('rotas adversariais', () => {
  const WS_HTTP = '44444444-4444-4444-8444-444444444444';
  let app: Awaited<ReturnType<typeof buildServer>>['app'] | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  async function subir(fallback: boolean) {
    const db = await createLiteDb();
    const cfg = { ...configDoEnv({}), operadorAprovadorToken: TOKEN, mandatosFallbackLocal: fallback };
    app = (await buildServer(db, { workspacePadrao: WS_HTTP, config: cfg })).app;
  }

  async function criar() {
    const r = await app!.inject({ method: 'POST', url: '/api/autonomia/mandatos', payload: { definicao: definicaoMandatoTeste() } });
    expect(r.statusCode).toBe(201);
    return (r.json() as { mandato: { mandatoId: string; versao: number } }).mandato;
  }

  it('P1-1: aprovacao sem credencial recusa mesmo com aprovacao aberta do backoffice', async () => {
    process.env['OPERADOR_APROVACAO_ABERTA'] = '1';
    try {
      await subir(true);
      const m = await criar();
      const r = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, payload: { versao: m.versao } });
      expect(r.statusCode).toBe(401);
      const comCredencial = await app!.inject({
        method: 'POST',
        url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`,
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: { versao: m.versao },
      });
      expect(comCredencial.statusCode).toBe(200);
    } finally {
      delete process.env['OPERADOR_APROVACAO_ABERTA'];
    }
  });

  it('P0-2: custo divergente no corpo da ordem e recusado com motivo explicito', async () => {
    await subir(true);
    const m = await criar();
    await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: m.versao } });
    const base = { acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' };
    const zero = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: { ...base, custoEstimadoBrl: 0 } } });
    expect(zero.statusCode).toBe(400);
    expect((zero.json() as { motivo: string }).motivo).toBe('custo_divergente');
    const semCusto = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: base } });
    expect(semCusto.statusCode).toBe(200);
    const exato = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: { ...base, custoEstimadoBrl: 0.01 } } });
    expect(exato.statusCode).toBe(200);
  });

  it('P2-1: sem lider e sem fallback configurado, aprovacao nao executa efeito local', async () => {
    await subir(false);
    const m = await criar();
    const r = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: m.versao } });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { intencoes: unknown[]; modoExecucao: string };
    expect(corpo.intencoes).toHaveLength(0);
    expect(corpo.modoExecucao).toBe('sem_executor');
  });

  it('P2-1: fallback configurado executa e sinaliza modo degradado', async () => {
    await subir(true);
    const m = await criar();
    const r = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: m.versao } });
    const corpo = r.json() as { intencoes: unknown[]; modoExecucao: string };
    expect(corpo.modoExecucao).toBe('local_degradado');
    expect(corpo.intencoes.length).toBeGreaterThanOrEqual(1);
  });

  it('R2: rota explicita de ordens recusa em sem_executor com zero intencao e zero efeito', async () => {
    // Reproducao da sonda sem_executor_rota_ordens da revisao R2: sem lider
    // duravel e sem fallback configurado, a rota POST /ordens nao pode
    // produzir efeito. A recusa e 503 deterministico antes de qualquer
    // intencao, e o detalhe continua reportando sem_executor.
    await subir(false);
    const m = await criar();
    await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: m.versao } });
    const base = { acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' };
    const r = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: base } });
    expect(r.statusCode).toBe(503);
    expect((r.json() as { motivo: string }).motivo).toBe('sem_executor');
    const detalhe = await app!.inject({ method: 'GET', url: `/api/autonomia/mandatos/${m.mandatoId}` });
    const corpo = detalhe.json() as { intencoes: unknown[]; efeitos: unknown[]; modoExecucao: string };
    expect(corpo.intencoes).toHaveLength(0);
    expect(corpo.efeitos).toHaveLength(0);
    expect(corpo.modoExecucao).toBe('sem_executor');
    // Mesmo payload valido repetido continua recusado: nada vaza pela repeticao.
    const r2 = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: base } });
    expect(r2.statusCode).toBe(503);
    const depois = await app!.inject({ method: 'GET', url: `/api/autonomia/mandatos/${m.mandatoId}` });
    expect((depois.json() as { intencoes: unknown[] }).intencoes).toHaveLength(0);
  });

  it('R2: em fallback permitido a rota explicita executa e reporta local_degradado', async () => {
    await subir(true);
    const m = await criar();
    await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: m.versao } });
    const base = { acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' };
    const r = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: base } });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { resultado: { tipo: string }; detalhe: { modoExecucao: string; intencoes: Array<{ estado: string }> } };
    // A aprovacao em fallback executa o primeiro efeito sincronamente, entao
    // a mesma ordem e deterministicamente repetida: o que importa aqui e que
    // a rota passou pelo pipeline do executor (decisao mais dedupe) em vez de
    // recusar, e que o modo reportado e o degradado.
    expect(corpo.resultado.tipo).toBe('repetida');
    expect(corpo.detalhe.modoExecucao).toBe('local_degradado');
    expect(corpo.detalhe.intencoes.some((i) => i.estado === 'aceito')).toBe(true);
  });

  it('R2: em modo duravel a rota explicita executa mesmo sem fallback local', async () => {
    // Instancia lider com workflow duravel disponivel: duravelDisponivel
    // verdadeiro vem de um operador injetado com lideranca e fluxo de
    // mandatos. O fallback local segue desligado e a rota executa com a
    // semantica atual, reportando modoExecucao duravel.
    const db = await createLiteDb();
    const cfg = { ...configDoEnv({}), operadorAprovadorToken: TOKEN, mandatosFallbackLocal: false };
    const operadorFalso = {
      fluxo: () => null,
      habilitado: () => false,
      entradaDoCaso: () => { throw new Error('não usado neste teste'); },
      operador: { lider: true },
      fluxoMandatos: () => ({ rodar: async () => {} }),
    };
    app = (await buildServer(db, { workspacePadrao: WS_HTTP, config: cfg, operador: operadorFalso as never })).app;
    const m = await criar();
    await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: m.versao } });
    const base = { acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' };
    const r = await app!.inject({ method: 'POST', url: `/api/autonomia/mandatos/${m.mandatoId}/ordens`, payload: { ordem: base } });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { resultado: { tipo: string }; detalhe: { modoExecucao: string } };
    expect(corpo.resultado.tipo).toBe('executada');
    expect(corpo.detalhe.modoExecucao).toBe('duravel');
  });
});
