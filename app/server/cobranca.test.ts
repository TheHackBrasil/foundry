// Cobranca de status a transportadora (spec 0010): ciclo de vida, envio
// SMTP injetado, resposta .eml virando claim status_declarado com selo
// DKIM, matching por In-Reply-To e por chave de 44 digitos, e as rotas
// /api/cobrancas. E-mail sintetico em transp.dev; chave RSA gerada no
// proprio teste — nenhum dado real. Banco PGlite em memoria.

import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dkimSign } from 'mailauth';
import type { Caso, Cobranca, Evento } from '../shared/model.js';
import { calcularMetricasOperacionais } from '../shared/metricas-operacionais.js';
import { montarContextoDecisao } from '../operador/agente/decisor.js';
import {
  assuntoECorpo,
  criarCobrancaParaPendencia,
  dentroDaJanela,
  enviarCobranca,
} from './cobranca.js';
import { createLiteDb } from './db.js';
import { buildServer } from './index.js';
import { extrairEml } from './ingest/eml.js';
import { aprovarRevisao, notaDaChave, prazoPrometido, processarRespostaEml } from './pipeline.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import type { Remetente, SmtpConfig } from './smtp.js';
import { ValorStore } from './valor-store.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const ler = (f: string): string => readFileSync(join(FIX, f), 'utf8');
const CHAVE = '35260123456789000123550010000000011000000019';
const EMAIL_TRANSP = 'ops@transp.dev';
const CRLF = '\r\n';

// Par RSA do dominio transp.dev para assinar a resposta de teste; o
// resolver DNS falso devolve a chave publica como registro DKIM.
const kp = generateKeyPairSync('rsa', { modulusLength: 2048 });
const DKIM_PRIV = kp.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const DKIM_PUB = kp.publicKey
  .export({ format: 'pem', type: 'spki' })
  .toString()
  .replace(/-----(BEGIN|END) PUBLIC KEY-----|\n/g, '');
const resolverDkim = async (_name: string, rr: string): Promise<unknown> => {
  if (rr === 'TXT') return [[`v=DKIM1; k=rsa; p=${DKIM_PUB}`]];
  const e = new Error('ENOTFOUND') as NodeJS.ErrnoException;
  e.code = 'ENOTFOUND';
  throw e;
};

async function assinarDkim(eml: Buffer): Promise<Buffer> {
  const r = await dkimSign(eml, {
    signatureData: [{ signingDomain: 'transp.dev', selector: 's1', privateKey: DKIM_PRIV }],
  });
  expect(r.errors ?? []).toHaveLength(0);
  return Buffer.concat([Buffer.from(r.signatures), eml]);
}

// Resposta .eml da transportadora: texto puro, sem anexo.
function emlResposta(opts: {
  inReplyTo?: string;
  corpo?: string;
  assunto?: string;
  de?: string;
  cabecalhos?: string[];
}): Buffer {
  return Buffer.from(
    [
      `From: ${opts.de ?? `Ops Transportadora <${EMAIL_TRANSP}>`}`,
      'To: sistema@foundry.dev',
      `Subject: ${opts.assunto ?? 'Re: Status de entrega'}`,
      'Message-ID: <resp-1@transp.dev>',
      ...(opts.inReplyTo ? [`In-Reply-To: ${opts.inReplyTo}`] : []),
      ...(opts.cabecalhos ?? []),
      '',
      opts.corpo ?? 'entrega prevista para 30/01, em transito',
    ].join(CRLF),
  );
}

async function storeNova(workspace: string) {
  const db = await createLiteDb();
  const store = new LedgerStore(db, workspace);
  await store.init();
  // O pedido existe: cobranca e claim presupodem a NF-e gravada.
  await store.append(CHAVE, 'nfe', {
    fonte: 'nfe',
    campos: { status: 'emitida', previsaoEntrega: '2026-01-30' },
    dados: {},
  });
  return store;
}

async function contatoEmail(store: LedgerStore) {
  await store.upsertContato({
    parte: 'transportadora',
    nome: 'Ops Transp',
    canal: 'email',
    destino: EMAIL_TRANSP,
    fonte: 'manual',
  });
}

// Falha injetada no append dentro da transacao de confirmacao: o update de
// status precisa voltar junto, deixando o envio incerto em vez de meio aceito.
class StoreQuebraAppend extends LedgerStore {
  override async transaction<T>(fn: (store: LedgerStore) => Promise<T>): Promise<T> {
    return super.transaction(async (txStore) => {
      txStore.append = async () => {
        throw new Error('falha injetada depois do aceite SMTP');
      };
      return fn(txStore);
    });
  }
}

describe('spec 0010: ciclo de vida da cobranca', () => {
  it('nasce pendente com destinatario da agenda e e idempotente por pedido', async () => {
    const store = await storeNova('ws-cob-1');
    await contatoEmail(store);
    const a = await criarCobrancaParaPendencia(store, CHAVE, 72);
    expect(a.criada).toBe(true);
    expect(a.cobranca.status).toBe('pendente');
    expect(a.cobranca.destinatario).toBe(EMAIL_TRANSP);
    const b = await criarCobrancaParaPendencia(store, CHAVE, 72);
    expect(b.criada).toBe(false);
    expect(b.cobranca.id).toBe(a.cobranca.id);
  });

  it('sem canal de e-mail na agenda nasce pendente_envio com motivo visivel', async () => {
    const store = await storeNova('ws-cob-2');
    const r = await criarCobrancaParaPendencia(store, CHAVE, 72);
    const atual = await store.cobrancaPorId(r.cobranca.id);
    expect(r.criada).toBe(true);
    expect(atual?.destinatario).toBeUndefined();
    expect(atual?.status).toBe('pendente_envio');
    expect(atual?.motivo).toContain('nao e-mail');
  });

  it('envio sem SMTP marca pendente_envio; com remetente, enviada + Message-Id', async () => {
    const store = await storeNova('ws-cob-3');
    await contatoEmail(store);
    const { cobranca } = await criarCobrancaParaPendencia(store, CHAVE, 72);

    delete process.env['SMTP_HOST'];
    delete process.env['SMTP_FROM'];
    const semSmtp = await enviarCobranca(store, cobranca, null);
    expect(semSmtp.ok).toBe(false);
    expect(semSmtp.status).toBe('pendente_envio');

    const enviadas: Array<{ para: string; assunto: string; messageId: string }> = [];
    const remetenteFalso: Remetente = {
      async enviar(m) {
        enviadas.push(m);
      },
    };
    process.env['SMTP_HOST'] = 'smtp.teste.dev';
    process.env['SMTP_FROM'] = 'sistema@foundry.dev';
    try {
      const comSmtp = await enviarCobranca(store, cobranca, remetenteFalso);
      expect(comSmtp.ok).toBe(true);
      expect(enviadas).toHaveLength(1);
      expect(enviadas[0]!.para).toBe(EMAIL_TRANSP);
      expect(enviadas[0]!.assunto).toContain(CHAVE);
      const atual = (await store.cobrancaPorId(cobranca.id))!;
      expect(atual.status).toBe('enviada');
      expect(atual.messageId).toBe(enviadas[0]!.messageId);
      expect(atual.messageId).toMatch(/^<.+@smtp\.teste\.dev>$/);
    } finally {
      delete process.env['SMTP_HOST'];
      delete process.env['SMTP_FROM'];
    }
  });

  it('falha no append da confirmacao nao deixa cobranca enviada sem fato no ledger', async () => {
    const db = await createLiteDb();
    const store = new StoreQuebraAppend(db, 'ws-cob-atomica');
    await store.init();
    await store.append(CHAVE, 'nfe', {
      fonte: 'nfe',
      campos: { status: 'emitida', previsaoEntrega: '2026-01-30' },
      dados: {},
    });
    await contatoEmail(store);
    const { cobranca } = await criarCobrancaParaPendencia(store, CHAVE, 72);
    const remetenteFalso: Remetente = { async enviar() {} };

    process.env['SMTP_HOST'] = 'smtp.teste.dev';
    process.env['SMTP_FROM'] = 'sistema@foundry.dev';
    try {
      await expect(enviarCobranca(store, cobranca, remetenteFalso)).rejects.toThrow('falha injetada depois do aceite SMTP');
    } finally {
      delete process.env['SMTP_HOST'];
      delete process.env['SMTP_FROM'];
    }

    const atual = (await store.cobrancaPorId(cobranca.id))!;
    expect(atual.status).toBe('pendente');
    expect(atual.messageId).toBeTruthy();
    expect(await store.enviosDaCobranca(cobranca)).toBe(0);
  });

  it('janela anti-spam usa o ultimo envio', () => {
    const base = { enviadaEm: new Date().toISOString() } as Cobranca;
    expect(dentroDaJanela(base, 24)).toBe(true);
    const velha = { enviadaEm: new Date(Date.now() - 25 * 3_600_000).toISOString() } as Cobranca;
    expect(dentroDaJanela(velha, 24)).toBe(false);
    expect(dentroDaJanela({} as Cobranca, 24)).toBe(false);
  });

  it('assunto do servidor carrega a chave de 44 digitos para matching', () => {
    const { assunto, corpo } = assuntoECorpo(CHAVE);
    expect(assunto).toContain(CHAVE);
    expect(corpo).toContain(CHAVE);
  });
});

describe('contato da transportadora vinculada e SMTP demo', () => {
  it('duas transportadoras no mesmo workspace conservam destinatarios independentes no envio', async () => {
    const store = await storeNova('ws-cob-duas-transp');
    await contatoEmail(store); // agenda legada: nao pode vencer a transportadora do CT-e
    const outraChave = '35260123456789000123550010000000011000000020';
    await store.append(outraChave, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const valor = new ValorStore(store.banco, store.workspace);
    const a = await valor.criarTransportadora({ nome: 'Transportadora A' });
    const b = await valor.criarTransportadora({ nome: 'Transportadora B' });
    await valor.adicionarContatoTransportadora(a.id, { nome: 'Ops A', canal: 'email', destino: 'ops-a@transp-sim.dev' });
    await valor.adicionarContatoTransportadora(b.id, { nome: 'Ops B', canal: 'email', destino: 'ops-b@transp-sim.dev' });
    await store.append(CHAVE, 'transportadora_vinculada', { transportadoraId: a.id, cnpj: null, motivo: 'teste', chaveCte: null });
    await store.append(outraChave, 'transportadora_vinculada', { transportadoraId: b.id, cnpj: null, motivo: 'teste', chaveCte: null });

    const ca = (await criarCobrancaParaPendencia(store, CHAVE, 72)).cobranca;
    const cb = (await criarCobrancaParaPendencia(store, outraChave, 72)).cobranca;
    expect(ca.destinatario).toBe('ops-a@transp-sim.dev');
    expect(cb.destinatario).toBe('ops-b@transp-sim.dev');
    expect(ca.contatoId).toBeNull();
    expect(cb.contatoId).toBeNull();

    const enviadas: Array<{ para: string }> = [];
    const remetenteFalso: Remetente = { async enviar(m) { enviadas.push(m); } };
    process.env['SMTP_HOST'] = 'smtp.teste.dev';
    process.env['SMTP_FROM'] = 'sistema@foundry.dev';
    try {
      expect((await enviarCobranca(store, ca, remetenteFalso)).ok).toBe(true);
      expect((await enviarCobranca(store, cb, remetenteFalso)).ok).toBe(true);
    } finally {
      delete process.env['SMTP_HOST'];
      delete process.env['SMTP_FROM'];
    }
    expect(enviadas.map((m) => m.para)).toEqual(['ops-a@transp-sim.dev', 'ops-b@transp-sim.dev']);
    expect((await store.cobrancaPorId(ca.id))!.destinatario).toBe('ops-a@transp-sim.dev');
    expect((await store.cobrancaPorId(cb.id))!.destinatario).toBe('ops-b@transp-sim.dev');
  });

  it('demo aceita so SMTP loopback explicitamente injetado e nunca configuracao de ambiente', async () => {
    const store = await storeNova('demo-costura-ab12cd-g1');
    await contatoEmail(store);
    const enviadas: Array<{ para: string }> = [];
    const remetenteFalso: Remetente = { async enviar(m) { enviadas.push(m); } };
    const baseCfg: SmtpConfig = {
      host: '127.0.0.1',
      port: 2525,
      from: 'sistema@forseti.local',
      dominio: 'forseti.local',
      timeoutMs: 1_000,
    };

    const primeira = (await criarCobrancaParaPendencia(store, CHAVE, 72)).cobranca;
    process.env['SMTP_HOST'] = '127.0.0.1';
    process.env['SMTP_FROM'] = 'sistema@forseti.local';
    try {
      const ambiente = await enviarCobranca(store, primeira, remetenteFalso);
      expect(ambiente.ok).toBe(false);
      expect(ambiente.motivo).toContain('loopback explicitamente injetado');
    } finally {
      delete process.env['SMTP_HOST'];
      delete process.env['SMTP_FROM'];
    }
    expect(enviadas).toHaveLength(0);

    const externo = await enviarCobranca(store, primeira, remetenteFalso, { ...baseCfg, host: 'smtp.exemplo.dev' });
    expect(externo.ok).toBe(false);
    const localhost = await enviarCobranca(store, primeira, remetenteFalso, { ...baseCfg, host: 'localhost' });
    expect(localhost.ok).toBe(false);
    expect(enviadas).toHaveLength(0);

    const loopback = await enviarCobranca(store, primeira, remetenteFalso, baseCfg);
    expect(loopback.ok).toBe(true);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]!.para).toBe(EMAIL_TRANSP);
  });
});

describe('spec 0010: resposta vira claim verificavel', () => {
  let store: LedgerStore;
  let canal: CanalSSE;
  let cobranca: Cobranca;
  const MSG_ID = '<cobranca-1@foundry.dev>';

  beforeAll(async () => {
    store = await storeNova('ws-cob-resp');
    canal = new CanalSSE();
    await contatoEmail(store);
    const r = await criarCobrancaParaPendencia(store, CHAVE, 72);
    cobranca = r.cobranca;
    // Marca como enviada com Message-Id conhecido: e a ponte do In-Reply-To.
    await store.atualizarCobranca(cobranca.id, { status: 'enviada', messageId: MSG_ID });
    cobranca = (await store.cobrancaPorId(cobranca.id))!;
  });

  const extratorAlto = async () => ({
    campos: { previsaoEntrega: '2026-02-01', status: 'em_transito' as const },
    confianca: 0.9,
  });

  it('resposta com DKIM valido e confianca alta vira claim status_declarado', async () => {
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG_ID, corpo: 'entrega prevista para 01/02/2026, em transito' }));
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, canal, raw, lido, {
      extrator: extratorAlto,
      resolverDkim,
    });
    expect(ok).toBe(true);

    const eventos = await store.eventosDoPedido(CHAVE);
    const claim = eventos.find((e) => e.tipo === 'status_declarado')!;
    expect(claim).toBeTruthy();
    const dados = claim.payload['dados'] as Record<string, unknown>;
    expect(dados['dkim']).toBe('pass');
    expect(dados['dkimAssinante']).toBe('transp.dev');
    expect(dados['cobrancaId']).toBe(cobranca.id);
    expect(dados['remetente']).toBe(EMAIL_TRANSP);
    expect(dados['emlHash']).toMatch(/^[0-9a-f]{64}$/);
    // A evidencia bruta fica enderecada pelo hash: fora circula so ele.
    expect(await store.evidencia(dados['emlHash'] as string)).not.toBeNull();

    // A cobranca fecha ao receber a resposta.
    expect((await store.cobrancaPorId(cobranca.id))!.status).toBe('respondida');
  });

  it('extracao divergente do parser vai a revisao, nao vira claim (spec 0032)', async () => {
    const s = await storeNova('ws-cob-divergente');
    await contatoEmail(s);
    const r = await criarCobrancaParaPendencia(s, CHAVE, 72);
    await s.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<div-1@foundry.dev>' });
    // O corpo diz 30/01/2026 e o extrator diz 2026-02-01 (o mock dos casos
    // positivos): a divergencia real nao promove, vai a revisao.
    const raw = await assinarDkim(
      emlResposta({ inReplyTo: '<div-1@foundry.dev>', corpo: 'entrega prevista para 30/01/2026, em transito' }),
    );
    const lido = await extrairEml(raw);
    expect(await processarRespostaEml(s, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim })).toBe(true);
    const eventos = await s.eventosDoPedido(CHAVE);
    expect(eventos.some((e) => e.tipo === 'resposta_cobranca')).toBe(true);
    expect(eventos.some((e) => e.tipo === 'status_declarado')).toBe(false);
    const fila = await s.listarRevisao();
    expect(fila.some((i) => i.motivo === 'campos_divergentes')).toBe(true);
    expect((await s.cobrancaPorId(r.cobranca.id))!.status).toBe('enviada');
  });

  it('extracao que declara entregue em "sera entregue amanha" vai a revisao (spec 0032)', async () => {
    const s = await storeNova('ws-cob-entregue-futuro');
    await contatoEmail(s);
    const r = await criarCobrancaParaPendencia(s, CHAVE, 72);
    await s.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<fut-1@foundry.dev>' });
    // Extracao LLM indevida: declara entregue onde o corpo promete futuro.
    const extratorEntregue = async () => ({ campos: { status: 'entregue' as const }, confianca: 0.9 });
    const raw = await assinarDkim(
      emlResposta({ inReplyTo: '<fut-1@foundry.dev>', corpo: 'sera entregue amanha, motorista a caminho' }),
    );
    const lido = await extrairEml(raw);
    expect(await processarRespostaEml(s, new CanalSSE(), raw, lido, { extrator: extratorEntregue, resolverDkim })).toBe(true);
    const eventos = await s.eventosDoPedido(CHAVE);
    // Nada promove: o parser leu "a caminho" (em_transito) e recusou o
    // futuro; a extracao diverge no mesmo campo e abre revisao.
    expect(eventos.some((e) => e.tipo === 'status_declarado')).toBe(false);
    const fila = await s.listarRevisao();
    expect(fila.some((i) => i.motivo === 'campos_divergentes')).toBe(true);
  });

  it('resposta sem assinatura DKIM vai para revisao, nao vira claim', async () => {
    const store2 = await storeNova('ws-cob-sem-dkim');
    await contatoEmail(store2);
    const r = await criarCobrancaParaPendencia(store2, CHAVE, 72);
    await store2.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<c2@foundry.dev>' });

    const raw = emlResposta({ inReplyTo: '<c2@foundry.dev>' });
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store2, new CanalSSE(), raw, lido, {
      extrator: extratorAlto,
      resolverDkim,
    });
    expect(ok).toBe(true);
    const eventos = await store2.eventosDoPedido(CHAVE);
    expect(eventos.every((e) => e.tipo !== 'status_declarado')).toBe(true);
    // RF2: o recebimento fica registrado, mas a cobranca so fecha quando a
    // declaracao e aceita — revisao pendente nao satisfaz a coleta.
    expect(eventos.some((e) => e.tipo === 'resposta_cobranca' && e.payload['classe'] === 'status_informado')).toBe(true);
    expect(eventos.every((e) => e.tipo !== 'cobranca_respondida')).toBe(true);
    const fila = await store2.listarRevisao();
    expect(fila).toHaveLength(1);
    expect(fila[0]!['motivo']).toBe('dkim_nao_verificado');
    expect((await store2.cobrancaPorId(r.cobranca.id))!.status).toBe('enviada');
    // Aprovada, a declaracao satisfaz a coleta: respondida + evento.
    await aprovarRevisao(store2, new CanalSSE(), fila[0]!['id'] as number);
    expect((await store2.cobrancaPorId(r.cobranca.id))!.status).toBe('respondida');
    const depois = await store2.eventosDoPedido(CHAVE);
    expect(depois.some((e) => e.tipo === 'status_declarado')).toBe(true);
    expect(depois.some((e) => e.tipo === 'cobranca_respondida' && e.payload['cobrancaId'] === r.cobranca.id)).toBe(true);
  });

  // Terminal nao renasce (spec 0019, RF27): o recebimento e o claim valem,
  // mas cancelada/erro_envio nao voltam a respondida por resposta tardia.
  for (const status of ['cancelada', 'erro_envio'] as const) {
    it(`resposta tardia a cobranca ${status}: recebimento fica, satisfacao nao`, async () => {
      const s = await storeNova(`ws-cob-tardia-${status}`);
      await contatoEmail(s);
      const r = await criarCobrancaParaPendencia(s, CHAVE, 72);
      await s.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: `<tard-${status}@foundry.dev>` });
      await s.atualizarCobranca(r.cobranca.id, { status, motivo: 'fechada antes da resposta' });

      const raw = await assinarDkim(emlResposta({ inReplyTo: `<tard-${status}@foundry.dev>`, corpo: 'entrega prevista para 01/02/2026, em transito' }));
      const lido = await extrairEml(raw);
      const ok = await processarRespostaEml(s, new CanalSSE(), raw, lido, {
        extrator: extratorAlto,
        resolverDkim,
      });
      expect(ok).toBe(true);
      const eventos = await s.eventosDoPedido(CHAVE);
      // O recebimento e o claim continuam valendo; so a satisfacao nao reabre.
      expect(eventos.some((e) => e.tipo === 'resposta_cobranca' && e.payload['cobrancaId'] === r.cobranca.id)).toBe(true);
      expect(eventos.some((e) => e.tipo === 'status_declarado')).toBe(true);
      expect(eventos.every((e) => e.tipo !== 'cobranca_respondida')).toBe(true);
      expect((await s.cobrancaPorId(r.cobranca.id))!.status).toBe(status);
    });
  }

  it('aprovacao tardia nao reabre cobranca cancelada', async () => {
    const s = await storeNova('ws-cob-apr-cancelada');
    await contatoEmail(s);
    const r = await criarCobrancaParaPendencia(s, CHAVE, 72);
    await s.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<apr-canc@foundry.dev>' });

    // Sem DKIM a declaracao vai a revisao; a cobranca e cancelada antes do veredito.
    const raw = emlResposta({ inReplyTo: '<apr-canc@foundry.dev>' });
    const lido = await extrairEml(raw);
    await processarRespostaEml(s, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim });
    const fila = await s.listarRevisao();
    expect(fila).toHaveLength(1);
    await s.atualizarCobranca(r.cobranca.id, { status: 'cancelada', motivo: 'caso_fechado' });

    await aprovarRevisao(s, new CanalSSE(), fila[0]!['id'] as number);
    const eventos = await s.eventosDoPedido(CHAVE);
    expect(eventos.some((e) => e.tipo === 'status_declarado')).toBe(true); // o doc vale
    expect(eventos.every((e) => e.tipo !== 'cobranca_respondida')).toBe(true);
    expect((await s.cobrancaPorId(r.cobranca.id))!.status).toBe('cancelada');
  });

  it('sem In-Reply-To, a chave de 44 digitos no corpo ainda acha a cobranca aberta', async () => {
    const store3 = await storeNova('ws-cob-chave');
    await contatoEmail(store3);
    const r = await criarCobrancaParaPendencia(store3, CHAVE, 72);
    await store3.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<c3@foundry.dev>' });

    const raw = await assinarDkim(
      emlResposta({ corpo: `Sobre a NF ${CHAVE}: entrega prevista 01/02/2026, em transito.` }),
    );
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store3, new CanalSSE(), raw, lido, {
      extrator: extratorAlto,
      resolverDkim,
    });
    expect(ok).toBe(true);
    const eventos = await store3.eventosDoPedido(CHAVE);
    expect(eventos.some((e) => e.tipo === 'status_declarado')).toBe(true);
  });

  it('e-mail que nao responde cobranca conhecida devolve false (fluxo generico)', async () => {
    const raw = emlResposta({ inReplyTo: '<ninguem@outro.dev>', corpo: 'bom dia, segue tabela' });
    const lido = await extrairEml(raw);
    expect(await processarRespostaEml(store, new CanalSSE(), raw, lido)).toBe(false);
  });

  it('out-of-office automatico nao fecha a cobranca nem vira claim ou revisao', async () => {
    const store4 = await storeNova('ws-cob-ooo');
    await contatoEmail(store4);
    const r = await criarCobrancaParaPendencia(store4, CHAVE, 72);
    await store4.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<c4@foundry.dev>' });

    const raw = emlResposta({
      inReplyTo: '<c4@foundry.dev>',
      cabecalhos: ['Auto-Submitted: auto-replied'],
      corpo: 'estou fora do escritorio ate dia 10',
    });
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store4, new CanalSSE(), raw, lido, {
      extrator: extratorAlto,
      resolverDkim,
    });
    expect(ok).toBe(true);
    const eventos = await store4.eventosDoPedido(CHAVE);
    expect(eventos.every((e) => e.tipo !== 'status_declarado')).toBe(true);
    expect(await store4.listarRevisao()).toHaveLength(0);
    // A cobranca segue aberta: resposta automatica nao e resposta.
    expect((await store4.cobrancaPorId(r.cobranca.id))!.status).toBe('enviada');
  });

  it('bounce do mailer-daemon nao fecha a cobranca', async () => {
    const store5 = await storeNova('ws-cob-bounce');
    await contatoEmail(store5);
    const r = await criarCobrancaParaPendencia(store5, CHAVE, 72);
    await store5.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: '<c5@foundry.dev>' });

    const raw = emlResposta({
      inReplyTo: '<c5@foundry.dev>',
      de: 'Mail Delivery System <mailer-daemon@transp.dev>',
      cabecalhos: ['Auto-Submitted: auto-generated', 'Return-Path: <>'],
      corpo: 'delivery failed: mailbox unavailable',
    });
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store5, new CanalSSE(), raw, lido, {
      extrator: extratorAlto,
      resolverDkim,
    });
    expect(ok).toBe(true);
    expect((await store5.cobrancaPorId(r.cobranca.id))!.status).toBe('enviada');
    expect(await store5.listarRevisao()).toHaveLength(0);
  });
});

// Taxonomia da resposta (spec 0019, RF1-RF4): o recebimento e sempre
// registrado; so a declaracao aceita fecha a cobranca; a promessa com
// prazo valido vira compromisso; a resposta inutil nao trava a escada.
describe('spec 0019: classes de resposta na cobranca', () => {
  const MSG = '<classe@foundry.dev>';
  async function cenario(ws: string) {
    const store = await storeNova(ws);
    await contatoEmail(store);
    const r = await criarCobrancaParaPendencia(store, CHAVE, 72);
    await store.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: MSG });
    return { store, cobranca: r.cobranca };
  }

  it('resposta evasiva e pergunta_sem_informacao: registra e nada muda', async () => {
    const { store, cobranca } = await cenario('ws-cl-evasiva');
    const raw = emlResposta({ inReplyTo: MSG, corpo: 'vou verificar e te retorno' });
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, {
      extrator: async () => ({ campos: {}, confianca: 0.4, leitura: { tipo: 'pergunta' } }),
      resolverDkim,
    });
    expect(ok).toBe(true);
    const eventos = await store.eventosDoPedido(CHAVE);
    const resp = eventos.find((e) => e.tipo === 'resposta_cobranca')!;
    expect(resp.payload['classe']).toBe('pergunta_sem_informacao');
    expect(resp.payload['cobrancaId']).toBe(cobranca.id);
    expect((await store.cobrancaPorId(cobranca.id))!.status).toBe('enviada');
    expect(await store.listarRevisao()).toHaveLength(0);
    expect(eventos.every((e) => e.tipo !== 'status_declarado' && e.tipo !== 'cobranca_respondida')).toBe(true);
  });

  it('promessa com prazo valido e DKIM vira compromisso; cobranca segue aberta', async () => {
    const { store, cobranca } = await cenario('ws-cl-promessa');
    const em7dias = new Date(Date.now() + 7 * 24 * 3600e3).toISOString().slice(0, 10);
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: `retorno ate ${em7dias}` }));
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, {
      extrator: async () => ({ campos: {}, confianca: 0.8, leitura: { tipo: 'promessa', retornoAte: em7dias } }),
      resolverDkim,
    });
    expect(ok).toBe(true);
    const comps = await store.compromissosAbertosDoPedido(CHAVE);
    expect(comps).toHaveLength(1);
    expect(comps[0]!.cobrancaId).toBe(cobranca.id);
    expect(comps[0]!.canal).toBe('email');
    expect(comps[0]!.evidenciaHash).toMatch(/^[0-9a-f]{64}$/);
    const eventos = await store.eventosDoPedido(CHAVE);
    const resp = eventos.find((e) => e.tipo === 'resposta_cobranca')!;
    expect(resp.payload['classe']).toBe('retorno_prometido');
    expect(resp.payload['venceEm']).toBe(`${em7dias}T23:59:59.999Z`);
    expect(resp.payload['compromissoId']).toBe(comps[0]!.id);
    expect((await store.cobrancaPorId(cobranca.id))!.status).toBe('enviada');
    expect(await store.listarRevisao()).toHaveLength(0);
  });

  it('promessa sem prazo valido so registra o recebimento (RF4)', async () => {
    const { store, cobranca } = await cenario('ws-cl-semprazo');
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: 'retorno assim que possivel' }));
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, {
      extrator: async () => ({ campos: {}, confianca: 0.8, leitura: { tipo: 'promessa', retornoAte: 'amanha cedo' } }),
      resolverDkim,
    });
    expect(ok).toBe(true);
    expect(await store.compromissosAbertosDoPedido(CHAVE)).toHaveLength(0);
    expect((await store.cobrancaPorId(cobranca.id))!.status).toBe('enviada');
    expect(await store.listarRevisao()).toHaveLength(0);
    const eventos = await store.eventosDoPedido(CHAVE);
    expect(eventos.some((e) => e.tipo === 'resposta_cobranca' && e.payload['classe'] === 'retorno_prometido')).toBe(true);
  });

  it('promessa sem DKIM vai a revisao; aprovada, vira compromisso', async () => {
    const { store, cobranca } = await cenario('ws-cl-rev-prom');
    const em7dias = new Date(Date.now() + 7 * 24 * 3600e3).toISOString().slice(0, 10);
    const raw = emlResposta({ inReplyTo: MSG, corpo: `retorno ate ${em7dias}` });
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, {
      extrator: async () => ({ campos: {}, confianca: 0.9, leitura: { tipo: 'promessa', retornoAte: em7dias } }),
      resolverDkim,
    });
    expect(ok).toBe(true);
    expect(await store.compromissosAbertosDoPedido(CHAVE)).toHaveLength(0);
    const fila = await store.listarRevisao();
    expect(fila).toHaveLength(1);
    const gravados = await aprovarRevisao(store, new CanalSSE(), fila[0]!['id'] as number);
    expect(gravados).not.toBeNull();
    const comps = await store.compromissosAbertosDoPedido(CHAVE);
    expect(comps).toHaveLength(1);
    expect(comps[0]!.cobrancaId).toBe(cobranca.id);
    expect(comps[0]!.venceEm).toBe(`${em7dias}T23:59:59.999Z`);
    // Promessa nao e declaracao: aprovada, nao gera doc nem fecha a cobranca.
    const eventos = await store.eventosDoPedido(CHAVE);
    expect(eventos.every((e) => e.tipo !== 'status_declarado' && e.tipo !== 'cobranca_respondida')).toBe(true);
    expect((await store.cobrancaPorId(cobranca.id))!.status).toBe('enviada');
  });

  it('extracao indisponivel registra recebimento e abre revisao', async () => {
    const { store } = await cenario('ws-cl-semextr');
    const raw = emlResposta({ inReplyTo: MSG, corpo: 'qualquer coisa' });
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, {
      extrator: async () => null,
      resolverDkim,
    });
    expect(ok).toBe(true);
    const eventos = await store.eventosDoPedido(CHAVE);
    expect(eventos.some((e) => e.tipo === 'resposta_cobranca')).toBe(true);
    const fila = await store.listarRevisao();
    expect(fila.some((i) => i['motivo'] === 'dkim_nao_verificado')).toBe(true);
  });
});

describe('spec 0010: rotas /api/cobrancas', () => {
  let s: Awaited<ReturnType<typeof buildServer>>;
  let cookie = '';
  let ws = '';
  let cobrancaId = 0;

  beforeAll(async () => {
    s = await buildServer(await createLiteDb());
    await s.app.ready();
    const res = await s.app.inject({ method: 'GET', url: '/api/pedidos' });
    const bruto = res.headers['set-cookie'];
    cookie = (Array.isArray(bruto) ? String(bruto[0]) : String(bruto)).split(';')[0]!;
    ws = cookie.split('=')[1]!;

    // Pedido da sessao + contato de e-mail na agenda.
    await s.app.inject({
      method: 'POST',
      url: '/api/ingest',
      headers: { cookie },
      payload: { nome: 'nfe-ok.xml', conteudoBase64: Buffer.from(ler('nfe-ok.xml')).toString('base64') },
    });
    await s.app.inject({
      method: 'PUT',
      url: '/api/contatos',
      headers: { cookie },
      payload: { parte: 'transportadora', nome: 'Ops Transp', canal: 'email', destino: EMAIL_TRANSP },
    });
    const sessao = s.store.paraWorkspace(ws);
    const r = await criarCobrancaParaPendencia(sessao, CHAVE, 72);
    cobrancaId = r.cobranca.id;
  });

  afterAll(async () => {
    await s.app.close();
  });

  it('GET lista a cobranca da sessao', async () => {
    const r = await s.app.inject({ method: 'GET', url: '/api/cobrancas', headers: { cookie } });
    expect(r.statusCode).toBe(200);
    const { cobrancas } = r.json() as { cobrancas: Cobranca[] };
    expect(cobrancas.some((c) => c.id === cobrancaId)).toBe(true);
  });

  it('POST enviar sem SMTP responde 503 e marca pendente_envio', async () => {
    delete process.env['SMTP_HOST'];
    delete process.env['SMTP_FROM'];
    const r = await s.app.inject({
      method: 'POST',
      url: `/api/cobrancas/${cobrancaId}/enviar`,
      headers: { cookie },
    });
    expect(r.statusCode).toBe(503);
    const corpo = r.json() as { cobranca: Cobranca };
    expect(corpo.cobranca.status).toBe('pendente_envio');
  });

  it('POST enviar em cobranca ja respondida responde 409', async () => {
    const sessao = s.store.paraWorkspace(ws);
    await sessao.atualizarCobranca(cobrancaId, { respondida: true });
    const r = await s.app.inject({
      method: 'POST',
      url: `/api/cobrancas/${cobrancaId}/enviar`,
      headers: { cookie },
    });
    expect(r.statusCode).toBe(409);
  });

  it('POST enviar dentro da janela anti-spam responde 409', async () => {
    const sessao = s.store.paraWorkspace(ws);
    // Uma segunda cobranca enviada agora: reenviar na hora bate na janela.
    const r2 = await sessao.criarCobrancaPendente(
      '35260100000000000100550010000099991000099991',
      null,
      EMAIL_TRANSP,
      new Date(Date.now() + 72 * 3_600_000),
    );
    await sessao.atualizarCobranca(r2.cobranca.id, { status: 'enviada', messageId: '<j@x.dev>' });
    const r = await s.app.inject({
      method: 'POST',
      url: `/api/cobrancas/${r2.cobranca.id}/enviar`,
      headers: { cookie },
    });
    expect(r.statusCode).toBe(409);
    expect(r.body).toContain('anti-spam');
  });

  it('POST enviar em id desconhecido responde 404', async () => {
    const r = await s.app.inject({
      method: 'POST',
      url: '/api/cobrancas/999999/enviar',
      headers: { cookie },
    });
    expect(r.statusCode).toBe(404);
  });

  it('POST /api/simulate com pendenciaHoras mostra pendencia e cobranca sugerida', async () => {
    // T431: "e se o pedido ficar 48h sem evento?" — a deteccao real roda
    // com o relogio adiantado e nada grava.
    const r = await s.app.inject({
      method: 'POST',
      url: '/api/simulate',
      headers: { cookie },
      payload: { pedidoId: CHAVE, pendenciaHoras: 48 },
    });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as {
      simulacao: boolean;
      pendencias: Array<{ motivo: string }>;
      cobrancaSugerida: { destinatario: string | null; assunto: string };
    };
    expect(corpo.simulacao).toBe(true);
    expect(corpo.pendencias.map((p) => p.motivo)).toContain('sem_atualizacao');
    expect(corpo.cobrancaSugerida.destinatario).toBe(EMAIL_TRANSP);
    expect(corpo.cobrancaSugerida.assunto).toContain(CHAVE);
    // Simulacao nao persiste: nem pendencia nem cobranca nova nascem.
    const sessao = s.store.paraWorkspace(ws);
    expect(await sessao.pendenciaExiste(CHAVE, 'sem_atualizacao')).toBe(false);

    // Sem campos nem pendenciaHoras, o contrato antigo responde 400.
    const vazio = await s.app.inject({
      method: 'POST',
      url: '/api/simulate',
      headers: { cookie },
      payload: { pedidoId: CHAVE },
    });
    expect(vazio.statusCode).toBe(400);
    const invalido = await s.app.inject({
      method: 'POST',
      url: '/api/simulate',
      headers: { cookie },
      payload: { pedidoId: CHAVE, pendenciaHoras: -1 },
    });
    expect(invalido.statusCode).toBe(400);
  });

  it('resposta .eml pelo /api/ingest registra recebimento e abre revisao sem DKIM', async () => {
    const sessao = s.store.paraWorkspace(ws);
    const r3 = await sessao.criarCobrancaPendente(
      '35260100000000000100550010000099993000099993',
      null,
      EMAIL_TRANSP,
      new Date(Date.now() + 72 * 3_600_000),
    );
    await sessao.atualizarCobranca(r3.cobranca.id, { status: 'enviada', messageId: '<r3@foundry.dev>' });

    const raw = emlResposta({ inReplyTo: '<r3@foundry.dev>' });
    const res = await s.app.inject({
      method: 'POST',
      url: '/api/ingest',
      headers: { cookie },
      payload: { nome: 'resposta.eml', conteudoBase64: raw.toString('base64') },
    });
    expect(res.statusCode).toBe(200);
    const atual = (await sessao.cobrancaPorId(r3.cobranca.id))!;
    // RF2: recebimento registrado; a cobranca so fecha com a declaracao
    // aceita, e aqui ela esta esperando a revisao.
    expect(atual.status).toBe('enviada');
    const eventos3 = await sessao.eventosDoPedido('35260100000000000100550010000099993000099993');
    expect(eventos3.some((e) => e.tipo === 'resposta_cobranca')).toBe(true);
    // Sem DKIM e sem LLM no teste: revisao, nunca claim silencioso.
    const fila = await sessao.listarRevisao();
    expect(fila.some((i) => i['motivo'] === 'dkim_nao_verificado')).toBe(true);
  });
});

describe('spec 0019: resposta lida, classificada e com confiança composta', () => {
  const MSG = '<cobranca-0019@foundry.dev>';
  const hoje = () => '2026-01-20';
  const extrator = async () => ({ campos: { previsaoEntrega: '2026-02-01', status: 'em_transito' as const }, confianca: 0.8 });

  async function cenario(workspace: string) {
    const store = await storeNova(workspace);
    await contatoEmail(store);
    const r = await criarCobrancaParaPendencia(store, CHAVE, 72);
    await store.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: MSG });
    return store;
  }

  it('forte (cinco sinais) entra sem revisão e acorda o operador', async () => {
    const store = await cenario('ws-0019-forte');
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: 'Entrega prevista para 01/02/2026, em transito.' }));
    expect(await processarRespostaEml(store, new CanalSSE(), raw, await extrairEml(raw), { extrator, resolverDkim, hoje })).toBe(true);
    const evs = await store.eventosDoPedido(CHAVE);
    const lida = evs.find((e) => e.tipo === 'resposta_classificada')!;
    expect(lida.payload).toMatchObject({ classe: 'status', forte: true, sinais: ['dkim', 'conversa', 'remetente', 'schema', 'concordancia'] });
    expect(evs.some((e) => e.tipo === 'status_declarado')).toBe(true);
    expect(await store.listarRevisao()).toHaveLength(0);
    expect(await store.sinaisOperadorPendentes(CHAVE)).toHaveLength(1);
  });

  it('alerta escala para a revisão sem virar declaração', async () => {
    const store = await cenario('ws-0019-alerta');
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: 'A carga chegou avariada, duas caixas amassadas.' }));
    await processarRespostaEml(store, new CanalSSE(), raw, await extrairEml(raw), { extrator, resolverDkim, hoje });
    const evs = await store.eventosDoPedido(CHAVE);
    expect(evs.find((e) => e.tipo === 'resposta_classificada')!.payload).toMatchObject({ classe: 'alerta' });
    expect(evs.some((e) => e.tipo === 'status_declarado')).toBe(false);
    const fila = await store.listarRevisao();
    expect(fila.map((i) => (i as { motivo?: unknown }).motivo)).toContain('escalado_alerta');
  });

  it('sem assinatura a mesma resposta vai para a revisão', async () => {
    const store = await cenario('ws-0019-sem-dkim');
    const raw = emlResposta({ inReplyTo: MSG, corpo: 'Entrega prevista para 01/02/2026, em transito.' });
    await processarRespostaEml(store, new CanalSSE(), raw, await extrairEml(raw), { extrator, resolverDkim, hoje });
    const evs = await store.eventosDoPedido(CHAVE);
    expect(evs.find((e) => e.tipo === 'resposta_classificada')!.payload).toMatchObject({ classe: 'status', forte: false });
    expect(evs.some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect(await store.listarRevisao()).toHaveLength(1);
  });
});

describe('spec 0019: promessa, pergunta e documento novo', () => {
  const MSG = '<cobranca-0019b@foundry.dev>';
  const hoje = () => '2026-01-20';
  const agora = () => Date.parse('2026-01-20T13:00:00Z'); // 10h em São Paulo
  const extratorVazio = async () => ({ campos: {}, confianca: 0.2 });

  async function cenario(workspace: string) {
    const store = await storeNova(workspace);
    await contatoEmail(store);
    const r = await criarCobrancaParaPendencia(store, CHAVE, 72);
    await store.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: MSG });
    return store;
  }

  async function cenarioComCaso(workspace: string) {
    const store = await storeNova(workspace);
    await contatoEmail(store);
    const origem = await store.append(CHAVE, 'divergencia', {
      campo: 'previsaoEntrega',
      fonteA: 'nfe',
      fonteB: 'cte',
      valorA: '2026-01-30',
      valorB: '2026-01-31',
      tipo: 'contradicao',
    });
    const casoId = `${CHAVE}:${origem.seq}`;
    const r = await criarCobrancaParaPendencia(store, CHAVE, 72, casoId);
    await store.atualizarCobranca(r.cobranca.id, { status: 'enviada', messageId: MSG });
    const caso: Caso = {
      id: casoId,
      pedidoId: CHAVE,
      origem: 'divergencia',
      origemSeq: origem.seq!,
      status: 'aberto',
      divergencia: {
        campo: 'previsaoEntrega',
        fonteA: 'nfe',
        fonteB: 'cte',
        valorA: '2026-01-30',
        valorB: '2026-01-31',
        tipo: 'contradicao',
      },
      abertoEm: origem.ts,
      ciclos: 0,
    };
    return { store, caso, casoId };
  }

  function esperarRespostaVisivel(evs: Evento[], caso: Caso, workspace: string) {
    const ctx = montarContextoDecisao({
      eventos: evs,
      caso,
      canaisDisponiveis: ['email'],
      agoraMs: Date.now(),
    });
    expect(ctx.ultimosResultados).toContain('email:resposta');

    const metricas = calcularMetricasOperacionais({
      eventos: evs.map((evento) => ({ workspaceId: workspace, evento })),
      totalPedidos: 1,
      totalCasos: 1,
      agoraMs: Date.now(),
      seedWorkspace: 'seed',
    });
    const respostas = metricas.metricas.find((m) => m.codigo === 'respostas_utilizaveis')!;
    const recebimento = evs.find((e) => e.tipo === 'resposta_cobranca')!;
    expect(respostas.valor).toBe(1);
    expect(respostas.composicao.map((c) => c.eventoSeq)).toContain(recebimento.seq);
  }

  it('promessa com hora grava o prazo prometido e não abre revisão', async () => {
    const store = await cenario('ws-0019-promessa');
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: 'Vou verificar com o motorista e te retorno ate as 15h.' }));
    await processarRespostaEml(store, new CanalSSE(), raw, await extrairEml(raw), { extrator: extratorVazio, resolverDkim, hoje, agora });
    const lida = (await store.eventosDoPedido(CHAVE)).find((e) => e.tipo === 'resposta_classificada')!;
    expect(lida.payload).toMatchObject({ classe: 'promessa_com_prazo', prometidoAte: '2026-01-20T18:00:00.000Z' });
    expect(await store.listarRevisao()).toHaveLength(0);
  });

  it('pergunta recebe resposta na mesma conversa e grava o recebimento compartilhado', async () => {
    const { store, caso, casoId } = await cenarioComCaso('ws-0019-pergunta');
    const enviados: Array<Record<string, unknown>> = [];
    const remetente = { enviar: async (m: Record<string, unknown>) => void enviados.push(m) };
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: 'Qual nota fiscal?' }));
    await processarRespostaEml(store, new CanalSSE(), raw, await extrairEml(raw), { extrator: extratorVazio, resolverDkim, hoje, agora, remetente: remetente as never });
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({ para: EMAIL_TRANSP, inReplyTo: '<resp-1@transp.dev>' });
    expect(String(enviados[0]!['corpo'])).toContain(CHAVE);
    const evs = await store.eventosDoPedido(CHAVE);
    const decidiu = evs.find((e) => e.tipo === 'operador_decidiu')!;
    expect(decidiu.payload).toMatchObject({ acao: 'responder', canal: 'email', motivo: 'respondeu_pergunta' });
    expect(evs.filter((e) => e.tipo === 'resposta_classificada')).toHaveLength(1);
    expect(evs.filter((e) => e.tipo === 'resposta_cobranca')).toHaveLength(1);
    expect(evs.find((e) => e.tipo === 'resposta_classificada')!.payload).toMatchObject({ casoId, classe: 'pergunta' });
    expect(evs.find((e) => e.tipo === 'resposta_cobranca')!.payload).toMatchObject({ casoId, classe: 'pergunta_sem_informacao', deteccao: 'pergunta' });
    esperarRespostaVisivel(evs, caso, store.workspace);
    expect(await store.listarRevisao()).toHaveLength(0);
  });

  it('sem conteúdo grava classificação Gui e recebimento compartilhado sem virar status', async () => {
    const { store, caso, casoId } = await cenarioComCaso('ws-0019-sem-conteudo');
    const extratorSemConteudo = async () => ({ campos: {}, confianca: 0.2, leitura: { tipo: 'declaracao' as const, retornoAte: null } });
    const raw = await assinarDkim(emlResposta({ inReplyTo: MSG, corpo: 'Ok, recebido.' }));
    await processarRespostaEml(store, new CanalSSE(), raw, await extrairEml(raw), { extrator: extratorSemConteudo, resolverDkim, hoje, agora });
    const evs = await store.eventosDoPedido(CHAVE);
    expect(evs.filter((e) => e.tipo === 'resposta_classificada')).toHaveLength(1);
    expect(evs.filter((e) => e.tipo === 'resposta_cobranca')).toHaveLength(1);
    expect(evs.find((e) => e.tipo === 'resposta_classificada')!.payload).toMatchObject({ casoId, classe: 'sem_conteudo' });
    expect(evs.find((e) => e.tipo === 'resposta_cobranca')!.payload).toMatchObject({ casoId, classe: 'pergunta_sem_informacao', deteccao: 'sem_conteudo' });
    esperarRespostaVisivel(evs, caso, store.workspace);
    expect(await store.listarRevisao()).toHaveLength(0);
  });

  it('prazoPrometido e notaDaChave', () => {
    expect(prazoPrometido('09:00', Date.parse('2026-01-20T13:00:00Z'))).toBe('2026-01-21T12:00:00.000Z'); // 9h já passou: amanhã
    expect(prazoPrometido(undefined, Date.parse('2026-01-20T13:00:00Z'))).toBe('2026-01-20T15:00:00.000Z');
    expect(notaDaChave('35260211222333000181550010000048211000004821')).toEqual({ serie: '1', numero: '4821' });
    expect(notaDaChave('123')).toBeNull();
  });
});
