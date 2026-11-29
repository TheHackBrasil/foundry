// Solicitacao de posicao por viagem (spec 0020, RF33-RF35): uma mensagem
// logica cobre varias cargas da mesma viagem, cada carga conserva cobranca
// e ledger proprios, o destinatario vem exclusivamente da agenda da
// transportadora dona da viagem, a resposta forte por chave casa exatamente
// uma carga e a resposta so da viagem e ambigua por desenho. E-mail
// sintetico em transp.dev; banco PGlite em memoria; nenhum dado real.

import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { dkimSign } from 'mailauth';
import { assuntoECorpoViagem, enviarCobranca, enviarSolicitacaoViagem, messageIdDaSolicitacaoViagem, prepararSolicitacaoViagem, solicitarPosicaoViagem } from './cobranca.js';
import { createLiteDb } from './db.js';
import { extrairEml } from './ingest/eml.js';
import { processarRespostaEml } from './pipeline.js';
import { calcularMetricasOperacionais, type EventoComWorkspace } from '../shared/metricas-operacionais.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import type { Remetente, SmtpConfig } from './smtp.js';
import { ValorStore } from './valor-store.js';

const CHAVE_A = '35260123456789000123550010000000011000000031';
const CHAVE_B = '35260123456789000123550010000000011000000032';
const CHAVE_C = '35260123456789000123550010000000011000000033';
const EMAIL_A = 'ops-a@transp-sim.dev';
const EMAIL_B = 'ops-b@transp-sim.dev';
const EMAIL_LEGADO = 'legado@agenda-antiga.dev';
const CRLF = '\r\n';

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

function emlResposta(opts: { inReplyTo?: string; corpo?: string; assunto?: string }): Buffer {
  return Buffer.from(
    [
      `From: Ops Transportadora <${EMAIL_A}>`,
      'To: sistema@foundry.dev',
      `Subject: ${opts.assunto ?? 'Re: Posicao de entrega'}`,
      'Message-ID: <resp-viagem-1@transp.dev>',
      ...(opts.inReplyTo ? [`In-Reply-To: ${opts.inReplyTo}`] : []),
      '',
      opts.corpo ?? 'em transito',
    ].join(CRLF),
  );
}

const smtpTeste: SmtpConfig = { host: 'smtp.teste.dev', port: 587, from: 'sistema@foundry.dev', dominio: 'foundry.dev', timeoutMs: 1_000 };

function remetenteFalso(enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }>): Remetente {
  return {
    async enviar(m) {
      enviadas.push(m);
    },
  };
}

// Cenario base: duas NF-e, transportadora A dona da viagem V-1 com as duas
// cargas, transportadora B no mesmo workspace com contato proprio e um
// e-mail legado na agenda antiga que jamais pode ser escolhido aqui.
async function cenario(workspace: string) {
  const db = await createLiteDb();
  const store = new LedgerStore(db, workspace);
  await store.init();
  for (const chave of [CHAVE_A, CHAVE_B]) {
    await store.append(chave, 'nfe', { fonte: 'nfe', campos: { status: 'emitida', previsaoEntrega: '2026-01-30' }, dados: {} });
  }
  await store.upsertContato({ parte: 'transportadora', nome: 'Legado', canal: 'email', destino: EMAIL_LEGADO, fonte: 'manual' });
  const valor = new ValorStore(store.banco, store.workspace);
  const ta = await valor.criarTransportadora({ nome: 'Transportadora A' });
  const tb = await valor.criarTransportadora({ nome: 'Transportadora B' });
  await valor.adicionarContatoTransportadora(ta.id, { nome: 'Ops A', canal: 'email', destino: EMAIL_A });
  await valor.adicionarContatoTransportadora(tb.id, { nome: 'Ops B', canal: 'email', destino: EMAIL_B });
  const viagem = await valor.criarViagem({ transportadoraId: ta.id, codigo: 'V-1', tipo: 'viagem' });
  await valor.associarCarga(viagem!.id, CHAVE_A, CHAVE_A);
  await valor.associarCarga(viagem!.id, CHAVE_B, CHAVE_B);
  return { store, valor, viagem: viagem! };
}

const extratorAlto = async () => ({
  campos: { previsaoEntrega: '2026-02-01', status: 'em_transito' as const },
  confianca: 0.9,
});

async function enviarViagem(workspace: string) {
  const c = await cenario(workspace);
  const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
  const r = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
  if (r.status !== 'executada') throw new Error(`cenario quebrou: ${r.motivo}`);
  return { ...c, enviadas, resultado: r };
}

describe('spec 0020 RF33: envio agrupado por viagem', () => {
  it('duas transportadoras no mesmo workspace: a mensagem vai so para o contato da dona da viagem', async () => {
    const { enviadas, resultado } = await enviarViagem('ws-viagem-contatos');
    expect(resultado.ok).toBe(true);
    expect(enviadas).toHaveLength(1);
    // Nem o contato da outra transportadora nem o legado da agenda antiga.
    expect(enviadas[0]!.para).toBe(EMAIL_A);
    expect(enviadas[0]!.para).not.toBe(EMAIL_B);
    expect(enviadas[0]!.para).not.toBe(EMAIL_LEGADO);
  });

  it('viagem com dois pedidos: uma unica mensagem logica cobre as duas cargas', async () => {
    const { enviadas, resultado, store, viagem } = await enviarViagem('ws-viagem-duas-cargas');
    expect(resultado.ok).toBe(true);
    expect(enviadas).toHaveLength(1);
    const msg = enviadas[0]!;
    expect(msg.assunto).toContain('V-1');
    expect(msg.corpo).toContain(`chave:${CHAVE_A}`);
    expect(msg.corpo).toContain(`chave:${CHAVE_B}`);
    expect(msg.corpo).toContain('viagem:V-1');
    expect(msg.messageId).toBe(resultado.solicitacao.messageId);

    // Cada carga conserva cobranca propria, tocada pela mesma mensagem.
    expect(resultado.cobrancas).toHaveLength(2);
    const ids = resultado.cobrancas.map((c) => c.id);
    expect(new Set(ids).size).toBe(2);
    for (const chave of [CHAVE_A, CHAVE_B]) {
      const eventos = await store.eventosDoPedido(chave);
      const envio = eventos.find((e) => e.tipo === 'cobranca_enviada')!;
      expect(envio).toBeTruthy();
      expect(envio.payload['solicitacaoViagemId']).toBe(resultado.solicitacao.id);
      expect(envio.payload['viagemId']).toBe(viagem.id);
    }
    expect((await store.cobrancaPorId(ids[0]!))!.status).toBe('enviada');
    expect((await store.cobrancaPorId(ids[1]!))!.status).toBe('enviada');
    expect((await store.cobrancaPorId(ids[0]!))!.destinatario).toBe(EMAIL_A);
  });

  it('retry idempotente: nem cobranca nem envio duplicam dentro da janela', async () => {
    const { store, valor, viagem, enviadas, resultado } = await enviarViagem('ws-viagem-retry');
    const r2 = await solicitarPosicaoViagem(store, viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
    if (r2.status !== 'executada') throw new Error(`retry quebrou: ${r2.motivo}`);
    const segunda = r2;
    expect(segunda.status).toBe('executada');
    expect(segunda.criada).toBe(false);
    expect(segunda.naJanela).toBe(true);
    expect(segunda.ok).toBe(false);
    // Uma so mensagem saiu; a solicitacao e as cobrancas sao as mesmas.
    expect(enviadas).toHaveLength(1);
    expect(segunda.solicitacao.id).toBe(resultado.solicitacao.id);
    expect(segunda.cobrancas.map((c) => c.id)).toEqual(resultado.cobrancas.map((c) => c.id));
    for (const chave of [CHAVE_A, CHAVE_B]) {
      const eventos = await store.eventosDoPedido(chave);
      expect(eventos.filter((e) => e.tipo === 'cobranca_enviada')).toHaveLength(1);
    }
    // A preparacao repetida nao duplica vinculo nem cobranca.
    const prep = await prepararSolicitacaoViagem(store, viagem.id, 72);
    expect(prep.status).toBe('preparada');
    expect((await valor.cargasDaSolicitacao(resultado.solicitacao.id))).toHaveLength(2);
    // Message-ID deterministico na tentativa: repetir nao muda o id.
    const sol = (await valor.solicitacaoViagem(resultado.solicitacao.id))!;
    expect(sol.tentativas).toBe(1);
    expect(sol.messageId).toBe(enviadas[0]!.messageId);
  });

  it('carga associada depois da preparacao nao entra no corpo sem cobranca nem evento', async () => {
    const c = await cenario('ws-viagem-recorte');
    const prep = await prepararSolicitacaoViagem(c.store, c.viagem.id, 72);
    if (prep.status !== 'preparada') throw new Error('preparacao falhou');
    await c.store.append(CHAVE_C, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await c.valor.associarCarga(c.viagem.id, CHAVE_C, CHAVE_C);

    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
    const r = await enviarSolicitacaoViagem(c.store, prep.solicitacao, prep.cobrancas, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });

    expect(r.ok).toBe(true);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]!.corpo).toContain(`chave:${CHAVE_A}`);
    expect(enviadas[0]!.corpo).toContain(`chave:${CHAVE_B}`);
    expect(enviadas[0]!.corpo).not.toContain(`chave:${CHAVE_C}`);
    expect((await c.store.eventosDoPedido(CHAVE_C)).filter((e) => e.tipo === 'cobranca_enviada')).toHaveLength(0);
    expect(r.eventos.map((e) => e.pedidoId).sort()).toEqual([CHAVE_A, CHAVE_B].sort());
  });

  it('duas chamadas concorrentes produzem uma unica mensagem e um unico evento por carga', async () => {
    const c = await cenario('ws-viagem-corrida');
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
    const remetenteLento: Remetente = {
      async enviar(m) {
        await new Promise((resolve) => setTimeout(resolve, 75));
        enviadas.push(m);
      },
    };

    const [r1, r2] = await Promise.all([
      solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteLento, smtp: smtpTeste }),
      solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteLento, smtp: smtpTeste }),
    ]);

    const executadas = [r1, r2].filter((r) => r.status === 'executada');
    expect(executadas).toHaveLength(1);
    expect([r1, r2].some((r) => r.status === 'erro' && r.motivo === 'envio_em_andamento')).toBe(true);
    expect(enviadas).toHaveLength(1);
    expect(executadas.filter((r) => r.ok)).toHaveLength(1);
    for (const chave of [CHAVE_A, CHAVE_B]) {
      const eventos = await c.store.eventosDoPedido(chave);
      expect(eventos.filter((e) => e.tipo === 'cobranca_enviada')).toHaveLength(1);
    }
    if (executadas[0]?.status !== 'executada') throw new Error('envio vencedor ausente');
    expect((await c.valor.solicitacaoViagem(executadas[0].solicitacao.id))!.tentativas).toBe(1);
    expect((await c.valor.solicitacoesDaViagem(c.viagem.id))).toHaveLength(1);
  });

  it('carga nova durante SMTP em voo nao duplica envio nem quebra a confirmacao', async () => {
    const c = await cenario('ws-viagem-carga-durante-smtp');
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
    let liberarSmtp!: () => void;
    let marcarSmtp!: () => void;
    const portao = new Promise<void>((resolve) => { liberarSmtp = resolve; });
    const smtpEntrou = new Promise<void>((resolve) => { marcarSmtp = resolve; });
    const remetenteTravado: Remetente = {
      async enviar(m) {
        marcarSmtp();
        await portao;
        enviadas.push(m);
      },
    };

    const primeiro = solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteTravado, smtp: smtpTeste });
    await smtpEntrou;
    await c.store.append(CHAVE_C, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await c.valor.associarCarga(c.viagem.id, CHAVE_C, CHAVE_C);
    const durante = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteTravado, smtp: smtpTeste });
    expect(durante.status).toBe('erro');
    if (durante.status !== 'erro') throw new Error('corrida durante SMTP nao foi rejeitada');
    expect(durante.motivo).toBe('envio_em_andamento');

    liberarSmtp();
    const r1 = await primeiro;
    expect(r1.status).toBe('executada');
    if (r1.status !== 'executada') throw new Error('primeiro envio nao confirmou');
    expect(r1.ok).toBe(true);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]!.corpo).not.toContain(`chave:${CHAVE_C}`);
    expect((await c.valor.solicitacoesDaViagem(c.viagem.id))).toHaveLength(1);

    const depois = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste, intervaloHoras: 0 });
    expect(depois.status).toBe('executada');
    if (depois.status !== 'executada') throw new Error('nova solicitacao apos confirmacao falhou');
    expect(depois.ok).toBe(true);
    expect(enviadas).toHaveLength(2);
    expect(enviadas[1]!.corpo).toContain(`chave:${CHAVE_C}`);
    expect(enviadas[1]!.messageId).not.toBe(enviadas[0]!.messageId);
    const sols = await c.valor.solicitacoesDaViagem(c.viagem.id);
    expect(sols).toHaveLength(2);
    expect(sols.filter((s) => s.status === 'enviada')).toHaveLength(1);
    expect(sols.filter((s) => s.status === 'encerrada')).toHaveLength(1);
  });

  it('carga sem chave NF-e valida nao vira pseudo referencia forte', async () => {
    const c = await cenario('ws-viagem-chave-ausente');
    await c.store.append('BR-7731', 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await c.valor.associarCarga(c.viagem.id, 'BR-7731', null);
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];

    const r = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
    expect(r.status).toBe('erro');
    if (r.status !== 'erro') throw new Error('solicitacao sem chave foi aceita');
    expect(r.motivo).toBe('carga_sem_chave_nfe');
    expect(enviadas).toHaveLength(0);
  });

  it('nem chave invalida nem identificador interno viram pseudo-chave no texto da mensagem', () => {
    const invalida = assuntoECorpoViagem({ codigo: 'V-9', tipo: 'viagem' }, [{ pedidoId: 'BR-7731', chaveNfe: 'abc' }]);
    expect(invalida.corpo).not.toContain('chave:abc');
    expect(invalida.corpo).not.toContain('chave:BR-7731');
    const ausente = assuntoECorpoViagem({ codigo: 'V-9', tipo: 'viagem' }, [
      { pedidoId: 'BR-7731', chaveNfe: null },
      { pedidoId: CHAVE_A, chaveNfe: CHAVE_A },
    ]);
    expect(ausente.corpo).not.toContain('chave:BR-7731');
    expect(ausente.corpo).toContain(`chave:${CHAVE_A}`);
    // Chave de 44 digitos valida na associacao e usada mesmo quando o pedidoId e interno.
    const forte = assuntoECorpoViagem({ codigo: 'V-9', tipo: 'viagem' }, [{ pedidoId: 'BR-7731', chaveNfe: CHAVE_B }]);
    expect(forte.corpo).toContain(`chave:${CHAVE_B}`);
  });

  it('carga corrigida com chave valida destrava a solicitacao e sai com a referencia forte', async () => {
    const c = await cenario('ws-viagem-chave-corrigida');
    await c.store.append('BR-7731', 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await c.valor.associarCarga(c.viagem.id, 'BR-7731', null);
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];

    const bloqueada = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
    expect(bloqueada.status).toBe('erro');

    // A recusa nao congela a thread: corrigida a associacao, o envio sai na
    // mesma thread aberta e a carga entra pela chave forte de verdade.
    await c.valor.associarCarga(c.viagem.id, 'BR-7731', CHAVE_C);
    const r = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
    expect(r.status).toBe('executada');
    if (r.status !== 'executada') throw new Error('solicitacao corrigida falhou');
    expect(r.ok).toBe(true);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]!.corpo).toContain(`chave:${CHAVE_C}`);
    expect(enviadas[0]!.corpo).not.toContain('chave:BR-7731');
  });

  it('retry do mesmo recorte apos falha de SMTP repete Message-ID e corpo', async () => {
    const c = await cenario('ws-viagem-retry-msgid');
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
    const remetenteFalho: Remetente = {
      async enviar() {
        throw new Error('smtp fora do ar');
      },
    };

    const primeira = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalho, smtp: smtpTeste });
    expect(primeira.status).toBe('executada');
    if (primeira.status !== 'executada') throw new Error('primeira tentativa quebrou');
    expect(primeira.ok).toBe(false);
    expect(enviadas).toHaveLength(0);
    const antes = (await c.valor.solicitacaoViagem(primeira.solicitacao.id))!;
    expect(antes.status).toBe('pendente_envio');
    expect(antes.tentativas).toBe(0);
    expect(antes.messageId).toBeTruthy();

    const retry = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
    expect(retry.status).toBe('executada');
    if (retry.status !== 'executada') throw new Error('retry quebrou');
    expect(retry.ok).toBe(true);
    // Falha antes da confirmacao nao incrementa tentativa: a mesma tentativa
    // deriva o mesmo Message-ID e o corpo cobre o mesmo recorte, entao um
    // envio ambiguo e deduplicado no servidor de destino.
    expect(retry.solicitacao.id).toBe(primeira.solicitacao.id);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]!.messageId).toBe(antes.messageId);
    expect(enviadas[0]!.corpo).toContain(`chave:${CHAVE_A}`);
    expect(enviadas[0]!.corpo).toContain(`chave:${CHAVE_B}`);
    expect(retry.solicitacao.tentativas).toBe(1);
    for (const chave of [CHAVE_A, CHAVE_B]) {
      const eventos = await c.store.eventosDoPedido(chave);
      expect(eventos.filter((e) => e.tipo === 'cobranca_enviada')).toHaveLength(1);
    }
  });

  it('carga nova em thread nao confirmada espera: retry congela recorte e Message-ID', async () => {
    const c = await cenario('ws-viagem-congelada');
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
    const remetenteFalho: Remetente = {
      async enviar() {
        throw new Error('smtp fora do ar');
      },
    };

    const primeira = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalho, smtp: smtpTeste });
    if (primeira.status !== 'executada') throw new Error('primeira tentativa quebrou');
    const antes = (await c.valor.solicitacaoViagem(primeira.solicitacao.id))!;
    // A carga chega depois da tentativa e antes da confirmacao.
    await c.store.append(CHAVE_C, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await c.valor.associarCarga(c.viagem.id, CHAVE_C, CHAVE_C);

    const retry = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste });
    if (retry.status !== 'executada') throw new Error('retry quebrou');
    expect(retry.ok).toBe(true);
    // A thread congelada repete exatamente a pergunta anterior: nem recorte
    // novo, nem Message-ID novo, nem cobranca da carga que ainda espera.
    expect(retry.solicitacao.id).toBe(primeira.solicitacao.id);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]!.messageId).toBe(antes.messageId);
    expect(enviadas[0]!.corpo).not.toContain(`chave:${CHAVE_C}`);
    expect((await c.store.eventosDoPedido(CHAVE_C)).filter((e) => e.tipo === 'cobranca_enviada')).toHaveLength(0);
    expect(await c.store.cobrancaAbertaDoPedido(CHAVE_C)).toBeNull();
    expect((await c.valor.cargasDaSolicitacao(primeira.solicitacao.id))).toHaveLength(2);

    // Confirmada a thread, a carga que esperava entra numa solicitacao nova.
    const depois = await solicitarPosicaoViagem(c.store, c.viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste, intervaloHoras: 0 });
    if (depois.status !== 'executada') throw new Error('solicitacao apos confirmacao falhou');
    expect(depois.ok).toBe(true);
    expect(depois.solicitacao.id).not.toBe(primeira.solicitacao.id);
    expect(enviadas).toHaveLength(2);
    expect(enviadas[1]!.corpo).toContain(`chave:${CHAVE_C}`);
    expect(enviadas[1]!.messageId).not.toBe(enviadas[0]!.messageId);
  });

  it('carga nova apos a confirmacao gera solicitacao separada com o recorte correto', async () => {
    const { store, valor, viagem, enviadas, resultado } = await enviarViagem('ws-viagem-recorte-novo');
    await store.append(CHAVE_C, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await valor.associarCarga(viagem.id, CHAVE_C, CHAVE_C);

    const r = await solicitarPosicaoViagem(store, viagem.id, { remetente: remetenteFalso(enviadas), smtp: smtpTeste, intervaloHoras: 0 });
    expect(r.status).toBe('executada');
    if (r.status !== 'executada') throw new Error('nova solicitacao falhou');
    expect(r.ok).toBe(true);
    expect(r.criada).toBe(true);
    expect(r.solicitacao.id).not.toBe(resultado.solicitacao.id);
    // O recorte da thread nova cobre a viagem inteira atual: cada carga tem
    // cobranca propria ligada a ela e a chave forte correspondente no corpo.
    expect(enviadas).toHaveLength(2);
    const corpo = enviadas[1]!.corpo;
    for (const chave of [CHAVE_A, CHAVE_B, CHAVE_C]) {
      expect(corpo).toContain(`chave:${chave}`);
      const eventos = await store.eventosDoPedido(chave);
      expect(eventos.some((e) => e.tipo === 'cobranca_enviada' && e.payload['solicitacaoViagemId'] === r.solicitacao.id)).toBe(true);
    }
    expect(r.cobrancas).toHaveLength(3);
    expect((await valor.cargasDaSolicitacao(r.solicitacao.id))).toHaveLength(3);
    // A thread anterior fechou: nunca duas abertas na mesma viagem.
    const sols = await valor.solicitacoesDaViagem(viagem.id);
    expect(sols.filter((s) => s.status !== 'encerrada')).toHaveLength(1);
    expect((await valor.solicitacaoViagem(resultado.solicitacao.id))!.status).toBe('encerrada');
  });

  it('cobranca ligada a viagem aberta nao sai pelo envio individual nem usa contato legado', async () => {
    const c = await cenario('ws-viagem-bloqueio-individual');
    const prep = await prepararSolicitacaoViagem(c.store, c.viagem.id, 72);
    if (prep.status !== 'preparada') throw new Error('preparacao falhou');
    const cobranca = prep.cobrancas[0]!;

    expect(cobranca.contatoId).toBeNull();
    expect(cobranca.destinatario).toBe(EMAIL_A);
    expect(cobranca.destinatario).not.toBe(EMAIL_LEGADO);
    const enviadas: Array<{ para: string; assunto: string; corpo: string; messageId?: string }> = [];
    const r = await enviarCobranca(c.store, cobranca, remetenteFalso(enviadas), smtpTeste);

    expect(r.ok).toBe(false);
    expect(r.codigo).toBe('cobranca_em_viagem');
    expect(r.motivo).toContain('solicitação agrupada');
    expect(enviadas).toHaveLength(0);
  });

  it('derivacao do Message-ID e estavel e verificavel', () => {
    const id = messageIdDaSolicitacaoViagem(7, 2, '0123456789abcdef', 'foundry.dev');
    expect(id).toBe('<viagem.7.2.0123456789abcdef@foundry.dev>');
  });
});

describe('spec 0020 RF34/RF35: resposta forte e resposta ambigua', () => {
  it('resposta forte com chave:<44> na thread da viagem aplica so naquela carga', async () => {
    const { store, enviadas, resultado } = await enviarViagem('ws-viagem-forte');
    const msgId = enviadas[0]!.messageId!;
    const raw = await assinarDkim(emlResposta({
      inReplyTo: msgId,
      corpo: `chave:${CHAVE_A} entrega prevista para 01/02/2026, em transito`,
    }));
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim });
    expect(ok).toBe(true);

    // A carga citada fecha; a outra segue aberta e sem claim.
    const evA = await store.eventosDoPedido(CHAVE_A);
    expect(evA.some((e) => e.tipo === 'status_declarado')).toBe(true);
    const cobA = resultado.cobrancas.find((c) => c.pedidoId === CHAVE_A)!;
    expect((await store.cobrancaPorId(cobA.id))!.status).toBe('respondida');
    const evB = await store.eventosDoPedido(CHAVE_B);
    expect(evB.some((e) => e.tipo === 'status_declarado')).toBe(false);
    const cobB = resultado.cobrancas.find((c) => c.pedidoId === CHAVE_B)!;
    expect((await store.cobrancaPorId(cobB.id))!.status).toBe('enviada');
  });

  it('chave de carga fora da viagem na thread vai para revisao e nao aplica nada', async () => {
    const { store, enviadas } = await enviarViagem('ws-viagem-crossload');
    await store.append(CHAVE_C, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const cobC = (await store.criarCobrancaPendente(CHAVE_C, null, null, new Date(Date.now() + 3_600_000))).cobranca;
    const raw = await assinarDkim(emlResposta({
      inReplyTo: enviadas[0]!.messageId!,
      corpo: `chave:${CHAVE_C} em transito`,
    }));
    const lido = await extrairEml(raw);

    expect(await processarRespostaEml(store, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim })).toBe(true);

    expect((await store.eventosDoPedido(CHAVE_C)).map((e) => e.tipo)).toEqual(['nfe']);
    expect((await store.cobrancaPorId(cobC.id))!.status).toBe('pendente');
    expect((await store.eventosDoPedido(CHAVE_A)).some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect((await store.eventosDoPedido(CHAVE_B)).some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect((await store.listarRevisao()).some((r) => r.motivo === 'referencia_ambigua')).toBe(true);
  });

  it('multiplas chaves na thread da viagem sao ambiguidade, nunca escolha da primeira', async () => {
    const { store, enviadas } = await enviarViagem('ws-viagem-duas-chaves');
    const raw = await assinarDkim(emlResposta({
      inReplyTo: enviadas[0]!.messageId!,
      corpo: `chave:${CHAVE_A} em transito; chave:${CHAVE_B} entregue`,
    }));
    const lido = await extrairEml(raw);

    expect(await processarRespostaEml(store, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim })).toBe(true);

    expect((await store.eventosDoPedido(CHAVE_A)).some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect((await store.eventosDoPedido(CHAVE_B)).some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect((await store.listarRevisao()).some((r) => r.motivo === 'referencia_ambigua')).toBe(true);
  });

  it('cobranca aberta divergente da vinculada a viagem tambem vira revisao', async () => {
    const { store, enviadas, resultado } = await enviarViagem('ws-viagem-cobranca-divergente');
    const cobA = resultado.cobrancas.find((c) => c.pedidoId === CHAVE_A)!;
    await store.atualizarCobranca(cobA.id, { status: 'cancelada' });
    const divergente = (await store.criarCobrancaPendente(CHAVE_A, null, null, new Date(Date.now() + 3_600_000))).cobranca;
    expect(divergente.id).not.toBe(cobA.id);
    const raw = await assinarDkim(emlResposta({
      inReplyTo: enviadas[0]!.messageId!,
      corpo: `chave:${CHAVE_A} em transito`,
    }));
    const lido = await extrairEml(raw);

    expect(await processarRespostaEml(store, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim })).toBe(true);

    expect((await store.eventosDoPedido(CHAVE_A)).some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect((await store.cobrancaPorId(cobA.id))!.status).toBe('cancelada');
    expect((await store.cobrancaPorId(divergente.id))!.status).toBe('pendente');
    expect((await store.listarRevisao()).some((r) => r.motivo === 'referencia_ambigua')).toBe(true);
  });

  it('resposta so com o Message-ID da viagem e ambigua: revisao, nunca aplica em todas', async () => {
    const { store, enviadas, resultado } = await enviarViagem('ws-viagem-ambigua');
    const msgId = enviadas[0]!.messageId!;
    const raw = await assinarDkim(emlResposta({
      inReplyTo: msgId,
      corpo: 'sobre a viagem, previsao de entrega para amanha no fim do dia',
    }));
    const lido = await extrairEml(raw);
    const ok = await processarRespostaEml(store, new CanalSSE(), raw, lido, { extrator: extratorAlto, resolverDkim });
    expect(ok).toBe(true);

    for (const chave of [CHAVE_A, CHAVE_B]) {
      const eventos = await store.eventosDoPedido(chave);
      expect(eventos.some((e) => e.tipo === 'status_declarado')).toBe(false);
    }
    for (const cob of resultado.cobrancas) {
      expect((await store.cobrancaPorId(cob.id))!.status).toBe('enviada');
    }
    // A revisao registra a ambiguidade da referencia.
    const revisoes = await store.listarRevisao();
    expect(revisoes.some((r) => r.motivo === 'referencia_ambigua')).toBe(true);
  });

  it('referencia textual viagem:<codigo> sem chave tambem e ambigua; com chave, aplica so nela', async () => {
    // Sem chave: revisao.
    const amb = await enviarViagem('ws-viagem-texto-amb');
    const rawAmb = await assinarDkim(emlResposta({
      corpo: 'viagem:V-1 chega amanha, motorista a caminho',
    }));
    const lidoAmb = await extrairEml(rawAmb);
    expect(await processarRespostaEml(amb.store, new CanalSSE(), rawAmb, lidoAmb, { extrator: extratorAlto, resolverDkim })).toBe(true);
    expect((await amb.store.eventosDoPedido(CHAVE_A)).some((e) => e.tipo === 'status_declarado')).toBe(false);
    expect((await amb.store.eventosDoPedido(CHAVE_B)).some((e) => e.tipo === 'status_declarado')).toBe(false);

    // Com a chave de uma carga: aplica somente nela.
    const forte = await enviarViagem('ws-viagem-texto-forte');
    const rawForte = await assinarDkim(emlResposta({
      corpo: `viagem:V-1 — chave:${CHAVE_B} entrega prevista para 01/02/2026, em transito`,
    }));
    const lidoForte = await extrairEml(rawForte);
    expect(await processarRespostaEml(forte.store, new CanalSSE(), rawForte, lidoForte, { extrator: extratorAlto, resolverDkim })).toBe(true);
    expect((await forte.store.eventosDoPedido(CHAVE_B)).some((e) => e.tipo === 'status_declarado')).toBe(true);
    expect((await forte.store.eventosDoPedido(CHAVE_A)).some((e) => e.tipo === 'status_declarado')).toBe(false);
  });
});

describe('spec 0020 RF33: metrica deduplicada pela mensagem logica', () => {
  it('duas cargas da mesma solicitacao contam um so trabalho automatico', async () => {
    const { store } = await enviarViagem('ws-viagem-metrica');
    const eventos: EventoComWorkspace[] = [];
    for (const chave of [CHAVE_A, CHAVE_B]) {
      for (const evento of await store.eventosDoPedido(chave)) {
        eventos.push({ workspaceId: store.workspace, evento });
      }
    }
    const r = calcularMetricasOperacionais({
      eventos,
      totalPedidos: 2,
      totalCasos: 0,
      agoraMs: Date.now(),
      workspaceFiltro: store.workspace,
      incluirDemonstracao: true,
    });
    const trabalho = r.metricas.find((m) => m.codigo === 'trabalho_automatico')!;
    // Dois eventos cobranca_enviada, uma unica mensagem logica: valor 1.
    expect(eventos.filter((e) => e.evento.tipo === 'cobranca_enviada')).toHaveLength(2);
    expect(trabalho.valor).toBe(1);
    expect(trabalho.composicao).toHaveLength(1);
  });
});
