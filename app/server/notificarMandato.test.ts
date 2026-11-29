// Testes da M2: ponte /api/notificar sob mandato e nucleo de efeito seguro
// (spec 0024, RF7 a RF12, RF16). Cobre os cenarios adversariais do relatorio
// proxima-onda-0024.md com contagem exata de intencoes, decisoes, vinculos e
// capturas, nao so status HTTP. A prova de que notificarTarefa nao roda no
// modo mandatado e instrumental: o fluxo legado grava eventos notificacao_*
// no pedido e exige pedido real; o modo mandatado nao grava nenhum desses
// eventos e executa inclusive para pedido sintetico inexistente na agenda.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createLiteDb, type Db } from './db.js';
import { MandateStore } from './mandateStore.js';
import { LedgerStore } from './store.js';
import { EffectExecutorMandato, FalhaDefinitivaAdapter } from './effectExecutor.js';
import type { OrdemEfeitoMandato } from '../shared/mandatePolicy.js';
import { validarDefinicaoMandato, type DefinicaoMandato } from '../shared/mandate.js';
import { definicaoMandatoTeste } from '../shared/mandatePolicy.test.js';
import { buildServer } from './index.js';
import { configDoEnv } from './config.js';

const WS = '44444444-4444-4444-8444-444444444444';
const TOKEN = 'token-teste-aprovador';

function defCom(mutar: (d: DefinicaoMandato) => void = () => {}): DefinicaoMandato {
  const d = structuredClone(definicaoMandatoTeste());
  mutar(d);
  const r = validarDefinicaoMandato(JSON.parse(JSON.stringify(d)));
  if (!r.ok) throw new Error(`fixture inválida: ${r.erros.join(',')}`);
  return r.definicao;
}

function ordemValida(n: 1 | 2, episodio?: string): OrdemEfeitoMandato {
  return {
    acao: 'solicitar_status',
    canal: 'email_loopback',
    pedidoId: `pedido-local-${n}`,
    casoId: `caso-local-${n}`,
    destinatario: `parceiro${n}@loopback.test`,
    ...(episodio ? { episodio } : {}),
    custoEstimadoBrl: 0.01,
    tentativa: 1,
  };
}

async function contagens(db: Db, mandatoId: string) {
  const [i, d, v, c] = await Promise.all([
    db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM mandato_intencoes WHERE mandato_id=$1`, [mandatoId]),
    db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM mandato_decisoes WHERE mandato_id=$1`, [mandatoId]),
    db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM mandato_efeitos_vinculados WHERE mandato_id=$1`, [mandatoId]),
    db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM efeitos_capturados`),
  ]);
  return { intencoes: i[0]!.n, decisoes: d[0]!.n, vinculos: v[0]!.n, capturas: c[0]!.n };
}

describe('núcleo de efeito seguro v2 (M2)', () => {
  let dbs: Db[] = [];
  async function cenario() {
    const db = await createLiteDb();
    dbs.push(db);
    const store = new MandateStore(db, WS);
    await store.init();
    await new LedgerStore(db, WS).init();
    return { db, store };
  }
  afterEach(async () => {
    for (const db of dbs) await db.close().catch(() => undefined);
    dbs = [];
  });

  async function mandatoAtivo(store: MandateStore, def: DefinicaoMandato = defCom()) {
    const mandato = await store.criarProposta(def, 'solicitante_workspace');
    const t = await store.transicionar(mandato.mandatoId, 'aprovar', 'aprovador', 1);
    if (t.tipo !== 'ok') throw new Error('aprovação falhou');
    return mandato.mandatoId;
  }

  it('cenário 7: episódio novo executa efeito novo; mesmo episódio deduplica', async () => {
    const { db, store } = await cenario();
    const def = defCom((d) => {
      d.escopo.alvos = [
        { pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test', episodio: 'ep1' },
        { pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test', episodio: 'ep2' },
      ];
      d.limites.maxEfeitos = 4;
    });
    const id = await mandatoAtivo(store, def);
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r1 = await executor.processarOrdem(id, ordemValida(1, 'ep1'));
    expect(r1.tipo).toBe('executada');
    // Mesmo episodio: repeticao cai na mesma operacao, zero captura nova.
    const r2 = await executor.processarOrdem(id, ordemValida(1, 'ep1'));
    expect(r2.tipo).toBe('repetida');
    // Episodio novo autorizado: efeito de negocio distinto, segunda captura.
    const r3 = await executor.processarOrdem(id, ordemValida(1, 'ep2'));
    expect(r3.tipo).toBe('executada');
    const c = await contagens(db, id);
    expect(c.capturas).toBe(2);
    // Episodio nao autorizado na tupla: ampliacao, zero efeito.
    const r4 = await executor.processarOrdem(id, ordemValida(1, 'ep3'));
    expect(r4.tipo).toBe('ampliacao_proposta');
    expect((await contagens(db, id)).capturas).toBe(2);
  });

  it('cenário 8: falha definitiva sem transporte libera tentativa numerada até o teto', async () => {
    const { db, store } = await cenario();
    const def = defCom((d) => {
      d.limites.maxTentativasPorEfeito = 2;
    });
    const id = await mandatoAtivo(store, def);
    // Sem adaptador algum: falha sem efeito antes da chamada.
    const executorSem = new EffectExecutorMandato(store, { email_loopback: undefined }, { registrarNoLedger: false });
    (executorSem as unknown as { adaptadores: Record<string, unknown> }).adaptadores = {};
    const r1 = await executorSem.processarOrdem(id, ordemValida(1));
    expect(r1.tipo).toBe('falhou');
    let c = await contagens(db, id);
    expect(c.capturas).toBe(0);
    // Reserva liberada: o uso contabilizado do mandato volta a zero.
    const uso = await store.usoDoMandato(id);
    expect(uso.efeitosReservadosOuIniciados).toBe(0);
    expect(uso.custoReservadoBrl).toBe(0);
    // Tentativa 2 numerada, agora com adaptador: executa e registra tentativa 2.
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r2 = await executor.processarOrdem(id, ordemValida(1));
    expect(r2.tipo).toBe('executada');
    expect(r2.intencao?.tentativa).toBe(2);
    c = await contagens(db, id);
    expect(c.capturas).toBe(1);
  });

  it('cenário 8/20: teto de tentativas bloqueia a terceira com zero efeito', async () => {
    const { db, store } = await cenario();
    const def = defCom((d) => {
      d.limites.maxTentativasPorEfeito = 2;
    });
    const id = await mandatoAtivo(store, def);
    const executorSem = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    (executorSem as unknown as { adaptadores: Record<string, unknown> }).adaptadores = {};
    const r1 = await executorSem.processarOrdem(id, ordemValida(1));
    expect(r1.tipo).toBe('falhou');
    const r2 = await executorSem.processarOrdem(id, ordemValida(1));
    expect(r2.tipo).toBe('falhou');
    expect((await store.intencoesPorEfeito(r1.efeitoKey)).map((i) => i.tentativa).sort()).toEqual([1, 2]);
    // Terceira tentativa alem do teto: bloqueio deterministico, zero captura.
    const r3 = await executorSem.processarOrdem(id, ordemValida(1));
    expect(r3.tipo).toBe('bloqueada');
    expect(r3.decisao?.motivos).toContain('limite_tentativas');
    const c = await contagens(db, id);
    expect(c.capturas).toBe(0);
    expect(c.intencoes).toBe(2);
    // Tudo terminal sem efeito libera reserva: uso contabil permanece zero.
    expect((await store.usoDoMandato(id)).efeitosReservadosOuIniciados).toBe(0);
  });

  it('cenário 8: estado incerto nunca tenta de novo sozinho', async () => {
    const { db, store } = await cenario();
    const id = await mandatoAtivo(store, defCom());
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r1 = await executor.processarOrdem(id, ordemValida(1));
    expect(r1.tipo).toBe('executada');
    // Forca o estado incerto na intencao aceita para simular pos-captura sem recibo.
    await db.query(`UPDATE mandato_intencoes SET estado='incerto', finalizado_em=NULL WHERE operacao_id=$1`, [r1.operacaoId]);
    const r2 = await executor.processarOrdem(id, ordemValida(1));
    // Incerto e vivo: repeticao/dedupe sem transporte novo e sem tentativa 2.
    expect(['repetida', 'deduplicada']).toContain(r2.tipo);
    const c = await contagens(db, id);
    expect(c.capturas).toBe(1);
    expect(c.intencoes).toBe(1);
    expect((await store.intencoesPorEfeito(r1.efeitoKey))[0]!.tentativa).toBe(1);
  });

  it('cenário 13/14: precondicao falha na decisao inicial, zero intencao e zero efeito', async () => {
    const { db, store } = await cenario();
    const id = await mandatoAtivo(store, defCom());
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false, precondicoes: async () => 'optout_registrado' });
    const r = await executor.processarOrdem(id, ordemValida(1));
    expect(r.tipo).toBe('bloqueada');
    expect(r.decisao?.motivos).toContain('precondicao_operacional');
    const c = await contagens(db, id);
    expect(c.intencoes).toBe(0);
    expect(c.capturas).toBe(0);
    expect(c.decisoes).toBe(1);
  });

  it('cenário 13/14: precondicao falha na revalidacao cancela terminal sem captura', async () => {
    const { db, store } = await cenario();
    // Janela 0h-1h em Sao Paulo (UTC-3 fixo): os dois instantes de teste sao
    // deterministicos e independentes do relogio real da maquina.
    const def = defCom((d) => {
      d.limites.janela = { inicioHora: 0, fimHora: 1, todosOsDias: true };
    });
    const id = await mandatoAtivo(store, def);
    const foraDaJanela = Date.parse('2026-06-15T15:00:00.000Z'); // 12h em Sao Paulo
    const dentroDaJanela = Date.parse('2026-06-16T03:30:00.000Z'); // 0h30 em Sao Paulo
    let optout = false;
    const precondicoes = async () => (optout ? 'optout_registrado' : null);
    const executorFora = new EffectExecutorMandato(store, {}, { registrarNoLedger: false, agora: () => foraDaJanela, precondicoes });
    const r1 = await executorFora.processarOrdem(id, ordemValida(1));
    expect(r1.tipo).toBe('aguardando');
    expect((await contagens(db, id)).capturas).toBe(0);
    // Opt-out chega antes da retomada: com a janela aberta no relogio injetado,
    // a revalidacao passa pela decisao e cancela terminal na porta de precondicao.
    optout = true;
    const executorDentro = new EffectExecutorMandato(store, {}, { registrarNoLedger: false, agora: () => dentroDaJanela, precondicoes });
    const r2 = await executorDentro.despachar(r1.operacaoId);
    expect(r2.tipo).toBe('bloqueada');
    const final = await store.intencaoPorOperacao(r1.operacaoId);
    expect(final?.estado).toBe('cancelado');
    expect(final?.motivo).toContain('precondicao_operacional');
    const c = await contagens(db, id);
    expect(c.capturas).toBe(0);
    // Cancelado libera reserva: uso contabil zero.
    expect((await store.usoDoMandato(id)).efeitosReservadosOuIniciados).toBe(0);
  });

  it('P1-4: terminal sem efeito de um mandato não consome teto de tentativas de outro', async () => {
    const { db, store } = await cenario();
    const defA = defCom((d) => {
      d.limites.maxTentativasPorEfeito = 1;
    });
    const idA = await mandatoAtivo(store, defA);
    const executorSem = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    (executorSem as unknown as { adaptadores: Record<string, unknown> }).adaptadores = {};
    const f1 = await executorSem.processarOrdem(idA, ordemValida(1));
    expect(f1.tipo).toBe('falhou');
    // Segundo mandato independente sobre o mesmo efeito: executa na tentativa 1.
    const defB = defCom((d) => {
      d.objetivo = 'segundo mandato independente do mesmo efeito';
      d.limites.maxTentativasPorEfeito = 1;
    });
    const idB = await mandatoAtivo(store, defB);
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const rB = await executor.processarOrdem(idB, ordemValida(1));
    expect(rB.tipo).toBe('executada');
    expect(rB.intencao?.tentativa).toBe(1);
    expect((await contagens(db, idB)).capturas).toBe(1);
  });

  it('P1-5: falha definitiva antes do transporte vira falhou, libera reserva e permite retry', async () => {
    const { db, store } = await cenario();
    const id = await mandatoAtivo(store, defCom((d) => {
      d.limites.maxTentativasPorEfeito = 2;
    }));
    const adaptadorDefinitivo = {
      canal: 'email_loopback' as const,
      enviar: async () => {
        throw new FalhaDefinitivaAdapter('validacao_local_definitiva_antes_de_qualquer_transporte');
      },
      consultar: async () => ({ resultado: 'ausente' as const }),
    };
    const executorDef = new EffectExecutorMandato(store, { email_loopback: adaptadorDefinitivo }, { registrarNoLedger: false });
    const r1 = await executorDef.processarOrdem(id, ordemValida(1));
    expect(r1.tipo).toBe('falhou');
    expect((await store.intencaoPorOperacao(r1.operacaoId))?.estado).toBe('falhou');
    expect((await store.usoDoMandato(id)).efeitosReservadosOuIniciados).toBe(0);
    expect((await contagens(db, id)).capturas).toBe(0);
    // Retry numerado dentro do teto executa com adaptador saudavel.
    const executorBom = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r2 = await executorBom.processarOrdem(id, ordemValida(1));
    expect(r2.tipo).toBe('executada');
    expect(r2.intencao?.tentativa).toBe(2);
    // Excecao comum depois de possivel transporte continua incerta e nunca retenta.
    const adaptadorIncerto = {
      canal: 'email_loopback' as const,
      enviar: async () => {
        throw new Error('timeout_ambiguo_de_rede');
      },
      consultar: async () => ({ resultado: 'desconhecido' as const }),
    };
    const id2 = await mandatoAtivo(store, defCom((d) => {
      d.objetivo = 'mandato do cenario incerto pos transporte';
    }));
    const executorInc = new EffectExecutorMandato(store, { email_loopback: adaptadorIncerto }, { registrarNoLedger: false });
    // Alvo 2: o alvo 1 ja foi executado com sucesso pelo primeiro mandato
    // acima e deduplicaria qualquer tentativa de incerteza.
    const r3 = await executorInc.processarOrdem(id2, ordemValida(2));
    expect(r3.tipo).toBe('incerta');
    const r4 = await executorInc.processarOrdem(id2, ordemValida(2));
    expect(['repetida', 'deduplicada']).toContain(r4.tipo);
    expect((await store.intencoesPorEfeito(r3.efeitoKey)).filter((i) => i.mandatoId === id2)).toHaveLength(1);
  });

  it('P2-3: listarEfeitos não duplica captura depois de retry numerado', async () => {
    const { store } = await cenario();
    const id = await mandatoAtivo(store, defCom((d) => {
      d.limites.maxTentativasPorEfeito = 2;
    }));
    const executorSem = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    (executorSem as unknown as { adaptadores: Record<string, unknown> }).adaptadores = {};
    await executorSem.processarOrdem(id, ordemValida(1));
    const executorBom = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r2 = await executorBom.processarOrdem(id, ordemValida(1));
    expect(r2.tipo).toBe('executada');
    // Duas intencoes com a mesma chave, uma captura fisica, uma linha projetada.
    expect(await store.listarEfeitos(id)).toHaveLength(1);
  });

  it('P2-4: dedupe de cobertura factual precede limite de reserva batido', async () => {
    const { store } = await cenario();
    const idA = await mandatoAtivo(store, defCom());
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r1 = await executor.processarOrdem(idA, ordemValida(1));
    expect(r1.tipo).toBe('executada');
    // Mandato B com maxEfeitos 1 ja consumido por outro efeito proprio pede o
    // efeito ja aceito por A: cobertura factual vira vinculo, nao bloqueio.
    const defB = defCom((d) => {
      d.objetivo = 'mandato com teto consumido pedindo efeito coberto';
      d.escopo.alvos = [
        { pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' },
        { pedidoId: 'pedido-local-2', casoId: 'caso-local-2', destinatario: 'parceiro2@loopback.test' },
      ];
      d.limites.maxEfeitos = 1;
    });
    const idB = await mandatoAtivo(store, defB);
    const consumo = await executor.processarOrdem(idB, ordemValida(2));
    expect(consumo.tipo).toBe('executada');
    const rB = await executor.processarOrdem(idB, ordemValida(1));
    expect(rB.tipo).toBe('deduplicada');
    expect((await store.listarVinculos(idB)).length).toBe(1);
    // Bloqueio duro continua dominando dedupe: mandato revogado nao vincula.
    await store.transicionar(idB, 'revogar', 'aprovador', (await store.obter(idB))!.versao);
    const rC = await executor.processarOrdem(idB, ordemValida(1));
    expect(rC.tipo).toBe('bloqueada');
  });
});

describe('ponte /api/notificar em modo mandatado (M2)', () => {
  let db: Db;
  let app: Awaited<ReturnType<typeof buildServer>>['app'];
  let apps: Array<Awaited<ReturnType<typeof buildServer>>['app']> = [];

  async function servidor(fallback = true) {
    db = await createLiteDb();
    const cfg = { ...configDoEnv({}), operadorAprovadorToken: TOKEN, mandatosFallbackLocal: fallback };
    app = (await buildServer(db, { workspacePadrao: WS, config: cfg })).app;
    apps.push(app);
    return { db, app };
  }
  afterEach(async () => {
    for (const a of apps) await a.close().catch(() => undefined);
    apps = [];
  });

  async function mandatoAprovado(def: DefinicaoMandato = defCom()) {
    const r = await app.inject({ method: 'POST', url: '/api/autonomia/mandatos', payload: { definicao: def } });
    expect(r.statusCode).toBe(201);
    const { mandato } = r.json() as { mandato: { mandatoId: string; versao: number } };
    const a = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${mandato.mandatoId}/aprovar`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { versao: mandato.versao },
    });
    expect(a.statusCode).toBe(200);
    return mandato;
  }

  function corpoMandatado(mandato: { mandatoId: string; versao: number }, extra: Record<string, unknown> = {}) {
    return {
      pedidoId: 'pedido-local-1',
      parte: 'transportadora',
      campo: 'status',
      versao: 0,
      mandato: { id: mandato.mandatoId, versao: mandato.versao, casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' },
      ...extra,
    };
  }

  async function contagensBridge() {
    const [i, v, c, ev] = await Promise.all([
      db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM mandato_intencoes`),
      db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM mandato_efeitos_vinculados`),
      db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM efeitos_capturados`),
      db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM events WHERE tipo LIKE 'notificacao%'`),
    ]);
    return { intencoes: i[0]!.n, vinculos: v[0]!.n, capturas: c[0]!.n, eventosLegados: ev[0]!.n };
  }

  it('resultado demonstrável: ordem entra pela ponte, executa no mesmo executor e notificarTarefa não roda', async () => {
    await servidor();
    // A aprovacao em fallback executa o primeiro alvo sincronamente; a ordem
    // de auditoria da ponte mira o segundo alvo aprovado do mesmo mandato.
    const mandato = await mandatoAprovado();
    const corpoAlvo2 = {
      ...corpoMandatado(mandato),
      pedidoId: 'pedido-local-2',
      mandato: { id: mandato.mandatoId, versao: mandato.versao, casoId: 'caso-local-2', destinatario: 'parceiro2@loopback.test' },
    };
    const antes = await contagensBridge();
    const r = await app.inject({ method: 'POST', url: '/api/notificar', payload: corpoAlvo2 });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { modo: string; resultado: string; intencao?: { estado: string } };
    expect(corpo.modo).toBe('mandato');
    expect(corpo.resultado).toBe('executada');
    expect(corpo.intencao?.estado).toBe('aceito');
    const depois = await contagensBridge();
    expect(depois.capturas).toBe(antes.capturas + 1);
    expect(depois.intencoes).toBe(antes.intencoes + 1);
    // Prova instrumental contra notificarTarefa: nenhum evento legado
    // notificacao_intencao/notificacao foi gravado na tabela events, sem
    // excecao de contagem vacuosa.
    expect(depois.eventosLegados).toBe(0);
    // Repeticao da mesma ordem: idempotente, zero captura nova.
    const r2 = await app.inject({ method: 'POST', url: '/api/notificar', payload: corpoAlvo2 });
    expect([200]).toContain(r2.statusCode);
    expect((await contagensBridge()).capturas).toBe(depois.capturas);
  });

  it('cenário 2: mandato inexistente recusa sem intenção legada nem transporte', async () => {
    await servidor();
    const r = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: corpoMandatado({ mandatoId: 'mandato-que-nao-existe', versao: 1 }),
    });
    expect(r.statusCode).toBe(404);
    const c = await contagensBridge();
    expect(c.intencoes).toBe(0);
    expect(c.capturas).toBe(0);
    expect(c.eventosLegados).toBe(0);
  });

  it('cenário 2/3: mandato proposto não executa e versão divergente dá 409', async () => {
    await servidor();
    const r = await app.inject({ method: 'POST', url: '/api/autonomia/mandatos', payload: { definicao: defCom() } });
    const { mandato } = r.json() as { mandato: { mandatoId: string; versao: number } };
    const proposto = await app.inject({ method: 'POST', url: '/api/notificar', payload: corpoMandatado(mandato) });
    // Mandato proposto existe mas nao esta aprovado: a decisao bloqueia e nada executa.
    expect([200, 403]).toContain(proposto.statusCode);
    const corpoProposto = proposto.json() as { resultado: string; decisao?: { motivos: string[] } };
    expect(corpoProposto.resultado).toBe('bloqueada');
    expect(corpoProposto.decisao?.motivos).toContain('mandato_proposto');
    expect((await contagensBridge()).capturas).toBe(0);
    // Versao divergente da lida: conflito antes de qualquer decisao.
    const divergente = await app.inject({ method: 'POST', url: '/api/notificar', payload: corpoMandatado({ mandatoId: mandato.mandatoId, versao: 99 }) });
    expect(divergente.statusCode).toBe(409);
    // A proposta nunca foi aprovada neste cenario: zero intencoes no total.
    expect((await contagensBridge()).intencoes).toBe(0);
  });

  it('cenário 4: mensagem editada no modo mandatado é recusada com zero intenção e zero captura', async () => {
    await servidor();
    const mandato = await mandatoAprovado();
    const antes = await contagensBridge();
    const r = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...corpoMandatado(mandato), mensagem: 'texto editado por humano' },
    });
    expect(r.statusCode).toBe(422);
    expect((r.json() as { codigo: string }).codigo).toBe('mensagem_proibida_modo_mandato');
    const c = await contagensBridge();
    expect(c.intencoes).toBe(antes.intencoes);
    expect(c.capturas).toBe(antes.capturas);
  });

  it('cenário 18: mandato parcial e parte errada são recusados sem fallback silencioso', async () => {
    await servidor();
    const parcial = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { pedidoId: 'pedido-local-1', parte: 'transportadora', mandato: { id: 'x' } },
    });
    expect(parcial.statusCode).toBe(400);
    expect((parcial.json() as { codigo: string }).codigo).toBe('mandato_parcial');
    const parteErrada = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...corpoMandatado({ mandatoId: 'x', versao: 1 }), parte: 'embarcador' },
    });
    expect(parteErrada.statusCode).toBe(400);
    expect((await contagensBridge()).intencoes).toBe(0);
  });

  it('cenário: destinatario real fora do domínio sintético nunca entra pela ponte', async () => {
    await servidor();
    const r = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...corpoMandatado({ mandatoId: 'x', versao: 1 }), mandato: { id: 'x', versao: 1, casoId: 'caso-local-1', destinatario: 'pessoa@empresa.com.br' } },
    });
    expect(r.statusCode).toBe(400);
    expect((r.json() as { codigo: string }).codigo).toBe('destinatario_nao_sintetico');
  });

  it('cenário 16: ordem fora de escopo pela ponte vira ampliação sem intenção nem captura', async () => {
    await servidor();
    const mandato = await mandatoAprovado();
    const antes = await contagensBridge();
    const r = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: corpoMandatado(mandato, { pedidoId: 'pedido-fora-do-mandato' }),
    });
    expect(r.statusCode).toBe(409);
    const corpo = r.json() as { resultado: string };
    expect(corpo.resultado).toBe('ampliacao_proposta');
    const c = await contagensBridge();
    expect(c.intencoes).toBe(antes.intencoes);
    expect(c.capturas).toBe(antes.capturas);
  });

  it('cenário 17: sem executor durável e sem fallback a ponte recusa antes de intenção', async () => {
    await servidor(false);
    const r = await app.inject({ method: 'POST', url: '/api/autonomia/mandatos', payload: { definicao: defCom() } });
    const { mandato } = r.json() as { mandato: { mandatoId: string; versao: number } };
    const resp = await app.inject({ method: 'POST', url: '/api/notificar', payload: corpoMandatado(mandato) });
    expect(resp.statusCode).toBe(503);
    expect((resp.json() as { codigo: string }).codigo).toBe('sem_executor');
    const c = await contagensBridge();
    expect(c.intencoes).toBe(0);
    expect(c.capturas).toBe(0);
  });

  it('P1-2: /ordens preserva episodio e executa alvo com episodio da identidade v2', async () => {
    await servidor();
    const def = defCom((d) => {
      d.escopo.alvos = [
        { pedidoId: 'pedido-local-2', casoId: 'caso-local-2', destinatario: 'parceiro2@loopback.test' },
        { pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test', episodio: 'ep1' },
      ];
    });
    const r = await app.inject({ method: 'POST', url: '/api/autonomia/mandatos', payload: { definicao: def } });
    const { mandato } = r.json() as { mandato: { mandatoId: string; versao: number } };
    await app.inject({ method: 'POST', url: `/api/autonomia/mandatos/${mandato.mandatoId}/aprovar`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { versao: mandato.versao } });
    const ordemEp = {
      ordem: { acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test', episodio: 'ep1' },
    };
    const resp = await app.inject({ method: 'POST', url: `/api/autonomia/mandatos/${mandato.mandatoId}/ordens`, headers: { authorization: `Bearer ${TOKEN}` }, payload: ordemEp });
    expect(resp.statusCode).toBe(200);
    const corpo = resp.json() as { resultado: { tipo: string } };
    expect(corpo.resultado.tipo).toBe('executada');
    const episodios = await db.query<{ episodio: string }>(`SELECT episodio FROM mandato_intencoes`);
    expect(episodios.map((e) => e.episodio)).toContain('ep1');
    // Episodio invalido e recusa explicita, nunca descarte silencioso.
    const invalido = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${mandato.mandatoId}/ordens`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { ordem: { acao: 'solicitar_status', canal: 'email_loopback', pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test', episodio: 'com espaço' } },
    });
    expect(invalido.statusCode).toBe(400);
    expect((invalido.json() as { motivo?: string }).motivo ?? (invalido.json() as { erro: string }).erro).toContain('episodio');
  });

  it('P1-3: corpo misto com canal ou acao divergentes é recusado sem executar', async () => {
    await servidor();
    const mandato = await mandatoAprovado();
    const antes = await contagensBridge();
    for (const extra of [{ canal: 'whatsapp_real' }, { acao: 'avisar_parte' }, { canal: 'whatsapp_real', acao: 'avisar_parte' }]) {
      const r = await app.inject({ method: 'POST', url: '/api/notificar', payload: { ...corpoMandatado(mandato), ...extra } });
      expect(r.statusCode).toBe(400);
    }
    const depois = await contagensBridge();
    expect(depois.capturas).toBe(antes.capturas);
    expect(depois.intencoes).toBe(antes.intencoes);
  });

  it('P2-2: operacaoId de cliente é recusado no modo mandatado', async () => {
    await servidor();
    const mandato = await mandatoAprovado();
    const r = await app.inject({ method: 'POST', url: '/api/notificar', payload: { ...corpoMandatado(mandato), operacaoId: 'opcliente999' } });
    expect(r.statusCode).toBe(400);
    expect((r.json() as { codigo: string }).codigo).toBe('operacao_proibida_modo_mandato');
  });

  it('P2-1: sem_executor precede qualquer validação de domínio no modo mandatado', async () => {
    await servidor(false);
    // Destinatario nao sintetico e mandato parcial tambem recebem 503, porque
    // a fronteira de modo vem antes de qualquer validacao de dominio.
    const naoSintetico = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { pedidoId: 'pedido-local-1', parte: 'transportadora', mandato: { id: 'x', versao: 1, casoId: 'caso-local-1', destinatario: 'pessoa@empresa.com.br' } },
    });
    expect(naoSintetico.statusCode).toBe(503);
    const parcial = await app.inject({ method: 'POST', url: '/api/notificar', payload: { pedidoId: 'pedido-local-1', parte: 'transportadora', mandato: { id: 'x' } } });
    expect(parcial.statusCode).toBe(503);
    const comMensagem = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { pedidoId: 'pedido-local-1', parte: 'transportadora', mensagem: 'texto', mandato: { id: 'x', versao: 1, casoId: 'c', destinatario: 'a@loopback.test' } },
    });
    expect(comMensagem.statusCode).toBe(503);
    const c = await contagensBridge();
    expect(c.intencoes).toBe(0);
    expect(c.capturas).toBe(0);
  });

  it('cenário 4 contraste: modo legado sem mandato continua funcionando com pedido real', async () => {
    await servidor();
    // Ingest real da fixture NF-e: o pedido legado existe de verdade e o
    // caminho legado preserva a edicao humana byte a byte, como antes da M2.
    const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
    const xml = readFileSync(join(FIX, 'nfe-ok.xml'), 'utf8');
    const ingest = await app.inject({ method: 'POST', url: '/api/ingest', payload: { nome: 'nfe-ok.xml', conteudo: xml } });
    expect(ingest.statusCode).toBe(200);
    const pedidoId = (ingest.json() as { pedidoId: string }).pedidoId;
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${pedidoId}` })).json() as { totalEventos: number };
    const mensagem = 'edição humana preservada byte a byte, com acentos e ç';
    const r = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { pedidoId, parte: 'transportadora', mensagem, versao: proj.totalEventos, operacaoId: 'op-legado-contraste-1' },
    });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { modo?: string; mensagem?: string };
    expect(corpo.modo).toBeUndefined();
    expect(corpo.mensagem).toBe(mensagem);
    const eventos = await db.query<{ payload: { mensagem?: string } }>(`SELECT payload FROM events WHERE tipo='notificacao_intencao' AND pedido_id=$1`, [pedidoId]);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.payload.mensagem).toBe(mensagem);
  });
});
