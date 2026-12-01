// Spec 0017, T710 e T711: a pendencia mede a ultima atualizacao so por
// documento (RF6) e a cobranca nasce uma vez por caso de pendencia aberto,
// sem renascer depois de respondida, expirada ou erro_envio (RF13). Banco
// PGlite em memoria, um workspace por teste; e-mail sintetico em transp.dev.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { projetarCasos } from '../shared/casos.js';
import type { Cobranca, Evento } from '../shared/model.js';
import { createLiteDb } from './db.js';
import { compararRisco, detectarPendencias, ordenarPorRisco, sinaisDeRiscoPedido, verificarWorkspace } from './pendencia.js';
import { ouvirSinaisOperador, type AvisoOperador } from './sinais-operador.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';

const H = 3_600_000;
const PEDIDO = '35260123456789000123550010000000011000000019';
const CONFIG = { horasSemAtualizacao: 24 };
const ENVS = ['COBRANCA_AUTO', 'COBRANCA_EXPIRA_HORAS', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_FROM', 'SMTP_TIMEOUT_MS'];

let base: LedgerStore;
const canal = new CanalSSE();
const envAntes: Record<string, string | undefined> = {};

beforeAll(async () => {
  for (const k of ENVS) {
    envAntes[k] = process.env[k];
    delete process.env[k];
  }
  base = new LedgerStore(await createLiteDb(), 'seed');
  await base.init();
});

afterAll(() => {
  for (const k of ENVS) {
    if (envAntes[k] === undefined) delete process.env[k];
    else process.env[k] = envAntes[k];
  }
});

const ws = (nome: string): LedgerStore => base.paraWorkspace(`ws-${nome}`);
const ha = (horas: number): string => new Date(Date.now() - horas * H).toISOString();
const daqui = (horas: number): Date => new Date(Date.now() + horas * H);
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Tipo de evento fora do modelo atual: o operador vai gravar eventos novos
// e nenhum deles e documento.
const tipoDoOperador = 'contato_iniciado' as string as Evento['tipo'];

async function nfe(store: LedgerStore, ts: string, campos: Record<string, unknown> = {}): Promise<void> {
  await store.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida', ...campos }, dados: {} }, ts);
}

async function tick(store: LedgerStore, agora = new Date()): Promise<number> {
  return verificarWorkspace(store, canal, agora, CONFIG);
}

async function cobrancas(store: LedgerStore): Promise<Cobranca[]> {
  return (await store.listarCobrancas()).filter((c) => c.workspaceId === store.workspace && c.pedidoId === PEDIDO);
}

// Caso de pendencia gravado a mao, sem cobranca: o mesmo estado de um caso
// legado ou de uma rodada que caiu entre o append e a cobranca.
async function pendenciaManual(store: LedgerStore): Promise<Evento> {
  return store.append(PEDIDO, 'pendencia_aberta', {
    motivo: 'sem_atualizacao',
    detalhe: 'caso gravado pelo teste',
    token: randomUUID(),
  });
}

describe('spec 0017 T710: so documento renova a ultima atualizacao', () => {
  const ev = (tipo: string, ts: string, seq: number, payload: Record<string, unknown> = {}): Evento => ({
    pedidoId: PEDIDO,
    seq,
    tipo: tipo as Evento['tipo'],
    payload,
    ts,
    prevHash: '',
    hash: '',
  });

  it('evento derivado ou do operador depois do ultimo documento nao impede a pendencia', () => {
    const agora = new Date();
    const doc = ev('nfe', ha(48), 1, { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const depois = ['mandato', 'notificacao', 'caso_atribuido', 'sinal', tipoDoOperador].map((t, i) =>
      ev(t, ha(1), i + 2),
    );
    const motivos = detectarPendencias([doc, ...depois], agora, 24).map((p) => p.motivo);
    expect(motivos).toContain('sem_atualizacao');
  });

  it('janela acelerada do ensaio não expõe fração de hora crua', () => {
    const agora = new Date();
    const doc = ev('nfe', ha(48), 1, { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const detalhe = detectarPendencias([doc], agora, 0.001).find((p) => p.motivo === 'sem_atualizacao')?.detalhe ?? '';
    expect(detalhe).toContain('janela acelerada');
    expect(detalhe).not.toContain('0.001h');
  });

  it('documento novo renova a ultima atualizacao (controle)', () => {
    const agora = new Date();
    const velho = ev('nfe', ha(48), 1, { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const novo = ev('planilha', ha(1), 2, { fonte: 'planilha', campos: { status: 'em_transito' }, dados: {} });
    expect(detectarPendencias([velho, novo], agora, 24).map((p) => p.motivo)).not.toContain('sem_atualizacao');
  });

  it('no verificador, notificacao, mandato e evento do operador recentes nao seguram a pendencia', async () => {
    const store = ws('t710');
    await nfe(store, ha(48));
    await store.append(PEDIDO, 'notificacao', { parte: 'transportadora', texto: 'aviso' });
    await store.append(PEDIDO, 'mandato', { texto: 'avisar a transportadora' });
    await store.append(PEDIDO, tipoDoOperador, { chave: 'k1' });
    expect(await tick(store)).toBe(1);
    expect(await store.pendenciaExiste(PEDIDO, 'sem_atualizacao')).toBe(true);
  });
});

describe('spec 0017 T711: cobranca uma vez por caso de pendencia aberto', () => {
  it('caso novo ganha a primeira cobranca, criada depois da abertura', async () => {
    const store = ws('primeira');
    await nfe(store, ha(48));
    expect(await tick(store)).toBe(1);
    const lista = await cobrancas(store);
    expect(lista).toHaveLength(1);
    // A transportadora da seed usa WhatsApp: a cobranca nasce sem envio.
    expect(['pendente', 'pendente_envio']).toContain(lista[0]!.status);
    const caso = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.origem === 'pendencia')!;
    expect(Date.parse(lista[0]!.criadaEm)).toBeGreaterThanOrEqual(Date.parse(caso.abertoEm));
  });

  it('caso legado aberto sem cobranca ganha a primeira na rodada seguinte', async () => {
    const store = ws('legado');
    await nfe(store, ha(1));
    await pendenciaManual(store);
    expect(await tick(store)).toBe(0);
    expect(await cobrancas(store)).toHaveLength(1);
  });

  it('caso novo no mesmo pedido, depois da cobranca anterior respondida, ganha a sua', async () => {
    const store = ws('segundo-caso');
    const previsao = daqui(240).toISOString().slice(0, 10);
    await nfe(store, ha(48), { previsaoEntrega: previsao });
    expect(await tick(store)).toBe(1);
    const [primeira] = await cobrancas(store);
    await store.atualizarCobranca(primeira!.id, { respondida: true });
    await pausa(5);
    // Previsao vencida: abre entrega_sem_confirmacao, outro caso.
    const depois = daqui(264);
    expect(await tick(store, depois)).toBe(1);
    expect(await cobrancas(store)).toHaveLength(2);
    for (let i = 1; i <= 3; i += 1) await tick(store, new Date(depois.getTime() + i * H));
    expect(await cobrancas(store)).toHaveLength(2);
  });

  const terminais: Array<{
    status: Cobranca['status'];
    levar: (store: LedgerStore, c: Cobranca) => Promise<Date>;
  }> = [
    {
      status: 'respondida',
      levar: async (store, c) => {
        await store.atualizarCobranca(c.id, { respondida: true });
        return new Date();
      },
    },
    {
      status: 'erro_envio',
      levar: async (store, c) => {
        await store.atualizarCobranca(c.id, { status: 'erro_envio', motivo: 'smtp recusou' });
        return new Date();
      },
    },
    {
      status: 'expirada',
      levar: async (store) => {
        // A propria rodada expira a cobranca vencida (COBRANCA_EXPIRA_HORAS).
        const agora = daqui(73);
        await tick(store, agora);
        return agora;
      },
    },
  ];

  for (const { status, levar } of terminais) {
    it(`depois de ${status}, tres rodadas seguidas nao criam segunda cobranca`, async () => {
      const store = ws(`terminal-${status}`);
      await nfe(store, ha(48));
      expect(await tick(store)).toBe(1);
      const [cobranca] = await cobrancas(store);
      const agora = await levar(store, cobranca!);
      expect((await store.cobrancaPorId(cobranca!.id))!.status).toBe(status);
      for (let i = 1; i <= 3; i += 1) await tick(store, new Date(agora.getTime() + i * H));
      const lista = await cobrancas(store);
      expect(lista).toHaveLength(1);
      expect(lista[0]!.status).toBe(status);
    });
  }

  it('COBRANCA_AUTO=1 com SMTP recusando: uma tentativa, sem cobranca nova a cada rodada', async () => {
    const store = ws('auto-smtp');
    await store.upsertContato({
      parte: 'transportadora',
      nome: 'Ops Transp',
      canal: 'email',
      destino: 'ops@transp.dev',
      fonte: 'manual',
    });
    await nfe(store, ha(48));
    process.env['COBRANCA_AUTO'] = '1';
    // Porta 1 do loopback: conexao recusada ou timeout curto, nunca envio.
    process.env['SMTP_HOST'] = '127.0.0.1';
    process.env['SMTP_PORT'] = '1';
    process.env['SMTP_FROM'] = 'sistema@foundry.dev';
    process.env['SMTP_TIMEOUT_MS'] = '1000';
    try {
      expect(await tick(store)).toBe(1);
      expect((await cobrancas(store)).map((c) => c.status)).toEqual(['erro_envio']);
      for (let i = 0; i < 3; i += 1) await tick(store);
      expect((await cobrancas(store)).map((c) => c.status)).toEqual(['erro_envio']);
    } finally {
      for (const k of ENVS) delete process.env[k];
    }
  }, 15_000);

  it('caso resolvido por caso_resolvido nao gera cobranca', async () => {
    const store = ws('resolvido');
    await nfe(store, ha(1));
    const origem = await pendenciaManual(store);
    await store.append(PEDIDO, 'caso_resolvido', { casoId: `${PEDIDO}:${origem.seq}`, texto: 'resolvido pelo analista' });
    for (let i = 0; i < 3; i += 1) await tick(store);
    expect(await cobrancas(store)).toHaveLength(0);
  });

  it('pedido com status_declarado entregue nao gera cobranca', async () => {
    const store = ws('entregue');
    await nfe(store, ha(1));
    await pendenciaManual(store);
    await store.append(PEDIDO, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { status: 'entregue' },
      dados: {},
    });
    for (let i = 0; i < 3; i += 1) await tick(store);
    expect(await cobrancas(store)).toHaveLength(0);
  });

  it('caso resolvido depois da primeira cobranca vencida nao gera outra', async () => {
    const store = ws('resolvido-depois');
    await nfe(store, ha(48));
    expect(await tick(store)).toBe(1);
    const [cobranca] = await cobrancas(store);
    await store.atualizarCobranca(cobranca!.id, { status: 'erro_envio', motivo: 'smtp recusou' });
    const caso = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.origem === 'pendencia')!;
    await store.append(PEDIDO, 'caso_resolvido', { casoId: caso.id, texto: 'transportadora respondeu por telefone' });
    for (let i = 0; i < 3; i += 1) await tick(store);
    expect(await cobrancas(store)).toHaveLength(1);
  });
});

// Costuras da spec 0019 no tick: o retorno prometido vencido vira evento
// uma vez (RF5) e o caso fechado cancela o que ainda nao saiu (RF7).
describe('spec 0019: retorno vencido e fechamento do caso no tick', () => {
  it('compromisso vencido grava retorno_vencido uma vez', async () => {
    const store = ws('retorno-venc');
    await nfe(store, ha(1));
    await store.criarCompromisso({
      pedidoId: PEDIDO,
      casoId: 'caso:x',
      canal: 'email',
      venceEm: new Date(Date.now() - 1000).toISOString(),
    });
    await tick(store);
    const eventos = await store.eventosDoPedido(PEDIDO);
    expect(eventos.filter((e) => e.tipo === 'retorno_vencido')).toHaveLength(1);
    await tick(store);
    expect((await store.eventosDoPedido(PEDIDO)).filter((e) => e.tipo === 'retorno_vencido')).toHaveLength(1);
  });

  it('caso resolvido cancela cobranca pendente e compromisso aberto dele', async () => {
    const store = ws('cancela-fechado');
    await nfe(store, ha(48));
    await tick(store); // abre pendencia e a cobranca pendente do caso
    const caso = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.origem === 'pendencia')!;
    const [cobranca] = await cobrancas(store);
    expect(cobranca!.casoId).toBe(caso.id);
    expect(['pendente', 'pendente_envio']).toContain(cobranca!.status);
    await store.criarCompromisso({
      pedidoId: PEDIDO,
      casoId: caso.id,
      canal: 'email',
      venceEm: daqui(24).toISOString(),
    });

    await store.append(PEDIDO, 'caso_resolvido', { casoId: caso.id, texto: 'transportadora respondeu' });
    await tick(store);

    const fechada = await store.cobrancaPorId(cobranca!.id);
    expect(fechada?.status).toBe('cancelada');
    expect(fechada?.motivo).toBe('caso_fechado');
    expect(await store.compromissosAbertosDoPedido(PEDIDO)).toHaveLength(0);
    const eventos = await store.eventosDoPedido(PEDIDO);
    expect(
      eventos.some(
        (e) => e.tipo === 'cobranca_cancelada' && e.payload['cobrancaId'] === cobranca!.id && e.payload['casoId'] === caso.id,
      ),
    ).toBe(true);
    // idempotente: mais ticks nao repetem o cancelamento
    await tick(store);
    expect((await store.eventosDoPedido(PEDIDO)).filter((e) => e.tipo === 'cobranca_cancelada')).toHaveLength(1);
  });

  it('compromisso vencido acorda o fluxo do pedido pelo sinal em memoria', async () => {
    const avisos: AvisoOperador[] = [];
    const parar = ouvirSinaisOperador((a) => avisos.push(a));
    try {
      const store = ws('venc-aviso');
      await nfe(store, ha(1));
      await store.criarCompromisso({
        pedidoId: PEDIDO,
        casoId: 'caso:x',
        canal: 'email',
        venceEm: new Date(Date.now() - 1000).toISOString(),
      });
      await tick(store);
      const doPedido = avisos.filter((a) => a.pedidoId === PEDIDO);
      expect(doPedido).toHaveLength(1);
      expect(doPedido[0]).toMatchObject({ workspaceId: store.workspace, fonte: 'compromisso' });
    } finally {
      parar();
    }
  });

  it('caso reaberto pela recorrencia ganha cobranca do ciclo novo', async () => {
    const store = ws('ciclo-cobranca');
    await nfe(store, ha(48));
    await tick(store); // caso + cobranca do primeiro ciclo
    const caso = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.origem === 'pendencia')!;
    const [primeira] = await cobrancas(store);
    expect(primeira!.casoId).toBe(caso.id);

    await store.append(PEDIDO, 'caso_resolvido', { casoId: caso.id, texto: 'resolvido fora do sistema' });
    await tick(store); // o fechado cancela a cobranca pendente dele
    expect((await store.cobrancaPorId(primeira!.id))!.status).toBe('cancelada');

    // Documento depois da resolucao e o pedido parou de novo: a mesma
    // excecao canonica reabre o caso — e o ciclo novo cobra de novo.
    await store.append(PEDIDO, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { status: 'em_transito' },
      dados: {},
    });
    await tick(store, daqui(48));
    const depois = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.id === caso.id)!;
    expect(depois).toMatchObject({ status: 'aberto', ciclos: 1, recorrencias: 1 });

    const lista = await cobrancas(store);
    expect(lista).toHaveLength(2);
    const nova = lista.find((c) => c.id !== primeira!.id)!;
    expect(nova.casoId).toBe(caso.id);
    expect(depois.cicloInicioEm).toBeTruthy();
    expect(Date.parse(nova.criadaEm)).toBeGreaterThanOrEqual(Date.parse(depois.cicloInicioEm!));
  });

  it('mesmo episodio parado nao reabre; documento depois da resolucao e recorrencia', async () => {
    const store = ws('pend-recorre');
    await nfe(store, ha(48));
    await tick(store);
    const caso = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.origem === 'pendencia')!;
    await store.append(PEDIDO, 'caso_resolvido', { casoId: caso.id, texto: 'resolvido fora do sistema' });

    // Mesmo episodio ainda parado: a resolucao manual vale, nao reabre.
    await tick(store);
    let depois = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.id === caso.id)!;
    expect(depois.status).toBe('resolvido');
    expect(depois.recorrencias ?? 0).toBe(0);

    // Episodio novo: chegou documento, o pedido parou de novo — a mesma
    // excecao canonica volta e reabre o caso principal.
    await store.append(PEDIDO, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { status: 'em_transito' },
      dados: {},
    });
    await tick(store, daqui(48));
    depois = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.id === caso.id)!;
    expect(depois.status).toBe('aberto');
    expect(depois.ciclos).toBe(1);
    expect(depois.recorrencias).toBe(1);
    const evs = await store.eventosDoPedido(PEDIDO);
    expect(evs.filter((e) => e.tipo === 'pendencia_aberta')).toHaveLength(1); // sem duplicata
    expect(evs.filter((e) => e.tipo === 'caso_recorrencia')).toHaveLength(1);
  });
});

describe('spec 0020 RF1: varredura proativa', () => {
  const COM_VARREDURA = { horasSemAtualizacao: 24, horasVarredura: 24 };

  it('previsão para amanhã sem entrega abre pendência e uma só', async () => {
    const store = ws('rf1');
    await nfe(store, ha(1), { previsaoEntrega: daqui(20).toISOString() });
    expect(await verificarWorkspace(store, canal, new Date(), COM_VARREDURA)).toBe(1);
    expect(await verificarWorkspace(store, canal, new Date(), COM_VARREDURA)).toBe(0);
    const caso = projetarCasos(await store.eventosDoPedido(PEDIDO)).find((c) => c.origem === 'pendencia')!;
    expect(caso.pendencia?.motivo).toBe('previsao_proxima_sem_confirmacao');
  });

  it('previsão longe, já entregue ou varredura desligada não abre', async () => {
    const longe = ws('rf1-longe');
    await nfe(longe, ha(1), { previsaoEntrega: daqui(72).toISOString() });
    expect(await verificarWorkspace(longe, canal, new Date(), COM_VARREDURA)).toBe(0);
    const entregue = ws('rf1-entregue');
    await nfe(entregue, ha(1), { status: 'entregue', previsaoEntrega: daqui(5).toISOString() });
    expect(await verificarWorkspace(entregue, canal, new Date(), COM_VARREDURA)).toBe(0);
    const desligada = ws('rf1-off');
    await nfe(desligada, ha(1), { previsaoEntrega: daqui(5).toISOString() });
    expect(await verificarWorkspace(desligada, canal, new Date(), CONFIG)).toBe(0);
  });

  it('pedido com pendência aberta não ganha segundo caso pela varredura', async () => {
    const store = ws('rf1-dupla');
    await nfe(store, ha(1), { previsaoEntrega: daqui(5).toISOString() });
    await pendenciaManual(store);
    expect(await verificarWorkspace(store, canal, new Date(), COM_VARREDURA)).toBe(0);
  });
});

describe('spec 0021 RF7: fila da varredura por risco', () => {
  const ev = (tipo: string, ts: string, seq: number, payload: Record<string, unknown> = {}): Evento => ({
    pedidoId: PEDIDO,
    seq,
    tipo: tipo as Evento['tipo'],
    payload,
    ts,
    prevHash: '',
    hash: '',
  });
  const doc = (ts: string, campos: Record<string, unknown>, seq = 1): Evento =>
    ev('nfe', ts, seq, { fonte: 'nfe', campos, dados: {} });
  const AGORA = new Date();

  it('sinais: previsão vencida, horas até a previsão e escalada anterior', () => {
    const vencida = sinaisDeRiscoPedido([doc(ha(48), { previsaoEntrega: ha(3) })], AGORA);
    expect(vencida.previsaoVencida).toBe(true);
    expect(vencida.horasParaPrevisao).toBeLessThan(0);

    const futura = sinaisDeRiscoPedido([doc(ha(1), { previsaoEntrega: daqui(10).toISOString() })], AGORA);
    expect(futura.previsaoVencida).toBe(false);
    expect(futura.horasParaPrevisao).toBeCloseTo(10, 0);

    const sem = sinaisDeRiscoPedido([doc(ha(1), { status: 'emitida' })], AGORA);
    expect(sem.horasParaPrevisao).toBe(Number.POSITIVE_INFINITY);

    const escalado = sinaisDeRiscoPedido(
      [doc(ha(1), {}), ev('operador_escalou', ha(0.5), 2, { de: 'email', para: 'whatsapp', motivo: 'prazo_vencido' })],
      AGORA,
    );
    expect(escalado.escaladoAntes).toBe(true);
    expect(sinaisDeRiscoPedido([doc(ha(1), {})], AGORA).escaladoAntes).toBe(false);
  });

  it('compararRisco: vencida, depois menos horas, depois escalada; empate estável', () => {
    const s = (vencida: boolean, horas: number, escalado = false) => ({
      previsaoVencida: vencida,
      horasParaPrevisao: horas,
      escaladoAntes: escalado,
    });
    // vencida antes de qualquer não vencida
    expect(compararRisco(s(true, -1), s(false, 0))).toBeLessThan(0);
    // entre vencidas, a mais atrasada primeiro (horas mais negativas)
    expect(compararRisco(s(true, -50), s(true, -2))).toBeLessThan(0);
    // entre futuras, menos horas até a previsão primeiro; sem previsão por último
    expect(compararRisco(s(false, 4), s(false, 20))).toBeLessThan(0);
    expect(compararRisco(s(false, Number.POSITIVE_INFINITY), s(false, 500))).toBeGreaterThan(0);
    // desempate: quem já foi escalado sobe
    expect(compararRisco(s(false, 4, true), s(false, 4))).toBeLessThan(0);
    // empate total: estável na ordem de entrada
    const itens = ['a', 'b', 'c'];
    expect(ordenarPorRisco(itens, () => s(false, 4))).toEqual(['a', 'b', 'c']);
    // não mexe no array de entrada
    expect(itens).toEqual(['a', 'b', 'c']);
  });

  it('no verificador, o pedido de previsão vencida é varrido antes do mais recente do banco', async () => {
    const store = ws('rf7');
    // listarPedidos devolve o mais recente primeiro: o pedido comum vem na
    // frente na ordem do banco; a fila por risco inverte.
    const atrasado = '35260123456789000123550010000000011000000029';
    const comum = '35260123456789000123550010000000011000000039';
    await store.append(
      atrasado,
      'nfe',
      { fonte: 'nfe', campos: { status: 'em_transito', previsaoEntrega: ha(3) }, dados: {} },
      ha(48),
    );
    await pausa(5);
    await store.append(comum, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} }, ha(48));
    expect(await tick(store)).toBeGreaterThanOrEqual(2);
    // Cada caso de pendência aberto ganha uma cobrança na hora: a ordem dos
    // ids mostra qual pedido foi varrido primeiro.
    const lista = (await store.listarCobrancas())
      .filter((c) => c.workspaceId === store.workspace)
      .sort((a, b) => a.id - b.id);
    expect(lista).toHaveLength(2);
    expect(lista.map((c) => c.pedidoId)).toEqual([atrasado, comum]);
  });
});
