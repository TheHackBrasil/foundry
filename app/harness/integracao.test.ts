// T024: costura real pendencia -> cobranca/fluxo -> transportes -> resposta
// da contraparte -> ingest/revisao -> fechamento, sobre o dominio evolutivo.
//
// Fixture corrigida: a previsaoEntrega do pedido nasce numa planilha ingerida
// pelo caminho real (ingerir + parseCsv), fonte semanticamente valida — nao
// injetada dentro do evento nfe.
//
// Doubles (todos declarados, nenhum finge LLM nem voz real):
// - extrator do pipeline: substitui o chatJson/LLM por parser regex
//   deterministico (ExtracaoDeclarada);
// - resolverDkim: substitui o DNS TXT por resposta fixa com a chave gerada
//   no teste (provam o caminho de confianca alta e o de revisao);
// - ClienteClaude falso: substitui a Anthropic na extracao da transcricao;
// - adaptador de voz de teste: substitui Retell (API, telefonia, STT/TTS e
//   o agente de voz). NAO substitui: AdaptadorCanal, webhook HMAC,
//   aoFimDaLigacaoRetell, evidencias, revisao, sinais e o fluxo DBOS.

import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { dkimSign } from 'mailauth';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { projetar } from '../shared/projection.js';
import { projetarCasos } from '../shared/casos.js';
import type { Evento } from '../shared/model.js';
import { criarCobrancaParaPendencia, enviarCobranca } from '../server/cobranca.js';
import { createDb, createLiteDb } from '../server/db.js';
import { extrairEml } from '../server/ingest/eml.js';
import { verificarWorkspace } from '../server/pendencia.js';
import {
  aprovarRevisao,
  conferirComprovante,
  ingerir,
  ouvirSinaisOperador,
  permissaoVisaoNoWorkspace,
  processarRespostaEml,
  type DepsResposta,
  type ExtracaoDeclarada,
} from '../server/pipeline.js';
import { memoriasPorTransportadora } from '../operador/memoria.js';
import type { RespostaClaude } from '../operador/agente/claude.js';
import { gerarSugestoes, sugerirPoliticas, type SugestoesDecididas } from '../operador/sugestao.js';
import { CanalSSE } from '../server/sse.js';
import { criarRemetente, type SmtpConfig } from '../server/smtp.js';
import { LedgerStore } from '../server/store.js';
import { portasDoServidor, portaEvidenciasDoStore, portasWebhookDoStore } from '../server/portas-operador.js';
import { portasPadrao, type ConfigOperador } from '../operador/index.js';
import { criarPortaLedger, FonteLedgerDbos } from '../operador/db-dbos.js';
import { registrarFluxoCaso, snapshotPolitica, type FluxoCaso } from '../operador/fluxo/caso.js';
import { criarCanalEmail } from '../operador/canais/email.js';
import { aoFimDaLigacaoRetell } from '../operador/canais/voz/retell.js';
import { processarWebhook } from '../operador/webhooks.js';
import type { ClienteClaude } from '../operador/agente/claude.js';
import { criarCenario, type Cenario } from './cenarios.js';
import { criarAdaptadorEmail, criarAdaptadorVozTeste } from './adaptadores.js';
import { dataRelativaBr } from './dominio.js';
import { criarServidorSmtp, type ServidorSmtp } from './servidor-smtp.js';

const PEDIDO = '35260211222333000181550010000048211000004821';
const EMAIL_TRANSP = 'ops@transp-sim.dev';
// O banco de teste nao e limpo entre runs e o contador de tentativas do dia
// soma por destino E.164 entre workspaces (RF9): fone fixo reaproveitado
// estourava o limite da politica na sexta execucao do mesmo dia.
const DIGITOS_FONE = randomUUID().replace(/\D/g, '').padEnd(8, '0').slice(0, 8);
const FONE_TRANSP = `+55119${DIGITOS_FONE}`;

// --- doubles declarados ---------------------------------------------------------

const kp = generateKeyPairSync('rsa', { modulusLength: 2048 });
const DKIM_PRIV = kp.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const DKIM_PUB = kp.publicKey
  .export({ format: 'pem', type: 'spki' })
  .toString()
  .replace(/-----(BEGIN|END) PUBLIC KEY-----|\n/g, '');
const resolverDkim = async (_n: string, rr: string): Promise<unknown> => {
  if (rr === 'TXT') return [[`v=DKIM1; k=rsa; p=${DKIM_PUB}`]];
  const e = new Error('ENOTFOUND') as NodeJS.ErrnoException;
  e.code = 'ENOTFOUND';
  throw e;
};
const assinarDkim = async (eml: Buffer): Promise<Buffer> => {
  const r = await dkimSign(eml, {
    signatureData: [{ signingDomain: 'transp-sim.dev', selector: 's1', privateKey: DKIM_PRIV }],
  });
  return Buffer.concat([Buffer.from(r.signatures), eml]);
};

// Extrator deterministico: le a declaracao como o chatJson faria. A frase de
// promessa de retorno e removida antes de extrair a data: prometer retorno
// nao e declarar previsao.
const extrator = async (corpo: string): Promise<ExtracaoDeclarada | null> => {
  const promessa = /retorn[a-z]*\s+(?:com\s+[^.\n]*?\s+)?ate\s+(\d{2})\/(\d{2})\/(\d{4})/i.exec(corpo);
  const semPromessa = corpo.replace(/[^\n.]*retorn[a-z]*[^\n.]*/gi, '');
  const data = /(\d{2})\/(\d{2})\/(\d{4})/.exec(semPromessa);
  const entregue = /\bentregue\b/i.test(semPromessa);
  const campos: ExtracaoDeclarada['campos'] = {};
  if (data) campos.previsaoEntrega = `${data[3]}-${data[2]}-${data[1]}`;
  if (entregue) campos.status = 'entregue';
  else if (data) campos.status = 'em_transito';
  if (Object.keys(campos).length === 0) {
    return {
      campos: {},
      confianca: 0.5,
      ...(promessa
        ? { leitura: { tipo: 'promessa', retornoAte: `${promessa[3]}-${promessa[2]}-${promessa[1]}` } }
        : {}),
    };
  }
  return { campos, confianca: 0.9 };
};

// ClienteClaude falso para a transcricao da ligacao simulada (substitui a
// Anthropic, declarado). Extrai do texto da fala o que um extrator faria.
const clienteClaudeSimulado = (dominio: { relogio: { agora(): Date } }): ClienteClaude => ({
  disponibilidade: { disponivel: true, modelo: 'sim-harness' },
  gerarEstruturado: async (pedido) => {
    const texto = JSON.stringify(pedido.evidencias ?? []) + JSON.stringify(pedido.contexto ?? {});
    const data = /(\d{2})\/(\d{2})\/(\d{4})/.exec(texto);
    void dominio;
    return {
      ok: true,
      modelo: 'sim-harness',
      valor: {
        status: 'em_transito',
        previsaoEntrega: data ? `${data[3]}-${data[2]}-${data[1]}` : null,
        local: null,
        observacao: 'extracao simulada',
        confianca: 0.6,
      },
    };
  },
});

// --- helpers --------------------------------------------------------------------

const esperarPor = async (cond: () => Promise<boolean>, ms = 20_000, passo = 150): Promise<void> => {
  const limite = Date.now() + ms;
  for (;;) {
    if (await cond()) return;
    if (Date.now() > limite) throw new Error('esperarPor: timeout');
    await new Promise((r) => setTimeout(r, passo));
  }
};

interface BaseA {
  store: LedgerStore;
  canal: CanalSSE;
  smtp: ServidorSmtp;
  cenario: Cenario;
  email: ReturnType<typeof criarAdaptadorEmail>;
  smtpCfg: SmtpConfig;
}

// Fixture: pedido nasce da planilha (fonte valida da previsaoEntrega), sem nfe
// sintetico carregando data. Pendencias reais abertas pelo verificador com
// `agora` injetado; a cobranca sai pelo enviarCobranca real ate o sink SMTP.
async function baseComPendencia(nomeCenario: string, seed: string): Promise<BaseA> {
  const namespace = `sim-${seed}`;
  const cenario = criarCenario(nomeCenario, {
    seed,
    namespace,
    t0Iso: new Date().toISOString(),
  });
  const store = new LedgerStore(await createLiteDb(), namespace);
  await store.init();
  const canal = new CanalSSE();
  const prev = dataRelativaBr(new Date(), -2);
  const r = await ingerir(
    store,
    canal,
    'carteira.csv',
    Buffer.from(`chave_nf,data_prevista,status\n${PEDIDO},${prev.br},em_transito`, 'utf8'),
  );
  if (r.pedidoId !== PEDIDO) throw new Error(`planilha nao abriu o pedido: ${JSON.stringify(r)}`);
  await store.upsertContato({
    parte: 'transportadora',
    nome: 'Ops Sim',
    canal: 'email',
    destino: EMAIL_TRANSP,
    fonte: 'manual',
  });
  const smtp = await criarServidorSmtp({ porta: 0 });
  const smtpCfg: SmtpConfig = {
    host: '127.0.0.1',
    port: smtp.porta(),
    from: 'sistema@forseti.local',
    dominio: 'forseti.local',
    timeoutMs: 5_000,
  };
  const email = criarAdaptadorEmail({ transportadora: cenario.transportadora, remetente: cenario.remetente });
  // Tres horas no futuro: documento velho (sem_atualizacao) e previsao vencida
  // (entrega_sem_confirmacao). O verificador cria a cobranca do primeiro caso.
  await verificarWorkspace(store, canal, new Date(Date.now() + 3 * 3_600_000), { horasSemAtualizacao: 1 });
  return { store, canal, smtp, cenario, email, smtpCfg };
}

async function enviarEResponder(b: BaseA, { dkim = true }: { dkim?: boolean } = {}): Promise<{
  eml: Buffer | null;
  cobrancaId: number;
}> {
  const cobranca = await b.store.cobrancaAbertaDoPedido(PEDIDO);
  if (!cobranca) throw new Error('sem cobranca aberta');
  const envio = await enviarCobranca(b.store, cobranca, criarRemetente(b.smtpCfg), b.smtpCfg);
  expect(envio.ok).toBe(true);
  const env = b.smtp.recebidas.at(-1)!;
  const resp = await b.email.responderCobranca(env);
  if (!resp) return { eml: null, cobrancaId: cobranca.id };
  return { eml: dkim ? await assinarDkim(resp.raw) : resp.raw, cobrancaId: cobranca.id };
}

const tipos = (eventos: Evento[]): string[] => eventos.map((e) => e.tipo);
const casosDo = async (store: LedgerStore): Promise<ReturnType<typeof projetarCasos>> =>
  projetarCasos(await store.eventosDoPedido(PEDIDO));

// --- Parte A: PGlite, sempre roda -------------------------------------------------

describe('integracao: pendencia -> cobranca -> SMTP -> persona -> revisao -> fechamento', () => {
  it('cooperativa: claim direto, divergencia e fechamento correto dos casos', async () => {
    const b = await baseComPendencia('cooperativa', 'int-coop');
    const deps: DepsResposta = { extrator, resolverDkim };
    try {
      const casos = await casosDo(b.store);
      expect(casos.map((c) => c.pendencia?.motivo).sort()).toEqual(
        ['entrega_sem_confirmacao', 'sem_atualizacao'].sort(),
      );

      const { eml, cobrancaId } = await enviarEResponder(b);
      expect(eml).not.toBeNull();
      expect(await processarRespostaEml(b.store, b.canal, eml!, await extrairEml(eml!), deps)).toBe(true);
      expect((await b.store.cobrancaPorId(cobrancaId))!.status).toBe('respondida');

      const eventos = await b.store.eventosDoPedido(PEDIDO);
      const claim = eventos.find((e) => e.tipo === 'status_declarado')!;
      const campos = (claim.payload as { campos: { previsaoEntrega?: string; fonte?: string } }).campos;
      expect(campos.previsaoEntrega).toBe(b.cenario.transportadora.dominio.conhecimento.previsaoIso);
      expect((claim.payload as { fonte: string }).fonte).toBe('email_transportadora');

      // divergencia real entre a planilha e a declaracao da transportadora
      const proj = projetar(eventos);
      const div = proj.divergencias.find((d) => d.campo === 'previsaoEntrega');
      expect([div!.fonteA, div!.fonteB]).toContain('planilha');
      expect([div!.fonteA, div!.fonteB]).toContain('email_transportadora');

      // Fechamento correto: sem_atualizacao fecha por declaracao_aceita;
      // entrega_sem_confirmacao segue aberta (nao foi declarada entrega).
      const pendencias = (await casosDo(b.store)).filter((c) => c.origem === 'pendencia');
      const resolvidos = pendencias.filter((c) => c.status === 'resolvido');
      const abertos = pendencias.filter((c) => c.status !== 'resolvido');
      expect(resolvidos.map((c) => c.pendencia?.motivo)).toEqual(['sem_atualizacao']);
      expect(abertos.map((c) => c.pendencia?.motivo)).toEqual(['entrega_sem_confirmacao']);
      const fechamento = eventos.find((e) => e.tipo === 'caso_resolvido')!;
      expect((fechamento.payload as { resolvidoPor: string }).resolvidoPor).toBe('motor');

      // Nao duplica: o mesmo .eml processado de novo nao cria segundo claim.
      await processarRespostaEml(b.store, b.canal, eml!, await extrairEml(eml!), deps);
      const depois = await b.store.eventosDoPedido(PEDIDO);
      expect(depois.filter((e) => e.tipo === 'status_declarado')).toHaveLength(1);
      expect(depois.filter((e) => e.tipo === 'caso_resolvido')).toHaveLength(1);
    } finally {
      await b.smtp.encerrar();
    }
  });

  it('retorno_prometido: promessa vai para revisao, retorno declara e fecha', async () => {
    const b = await baseComPendencia('retorno_prometido', 'int-ret');
    const deps: DepsResposta = { extrator, resolverDkim };
    try {
      // 1a cobranca: promessa sem assinatura vai para revisao. Aprovada,
      // vira compromisso; nao fecha cobranca, nao gera claim nem contato novo.
      const c1 = await enviarEResponder(b, { dkim: false });
      const lida1 = await extrairEml(c1.eml!);
      expect(lida1.corpo).toMatch(/retorn|apurando|verificar/i);
      expect(await processarRespostaEml(b.store, b.canal, c1.eml!, lida1, deps)).toBe(true);
      expect((await b.store.cobrancaPorId(c1.cobrancaId))!.status).toBe('enviada');
      const revisao1 = await b.store.listarRevisao();
      expect(revisao1).toHaveLength(1);
      expect((revisao1[0]!.payload as { campos: unknown }).campos).toEqual({});
      expect(tipos(await b.store.eventosDoPedido(PEDIDO))).toContain('resposta_cobranca');
      expect(tipos(await b.store.eventosDoPedido(PEDIDO))).not.toContain('status_declarado');
      expect((await casosDo(b.store)).every((c) => c.status !== 'resolvido')).toBe(true);

      const aprovada = await aprovarRevisao(b.store, b.canal, revisao1[0]!['id'] as number);
      expect(aprovada).not.toBeNull();
      const compromissos = await b.store.compromissosAbertosDoPedido(PEDIDO);
      expect(compromissos).toHaveLength(1);
      expect(compromissos[0]!.cobrancaId).toBe(c1.cobrancaId);
      expect((await b.store.cobrancaPorId(c1.cobrancaId))!.status).toBe('enviada');

      // A informacao chega para a contraparte. O retorno acontece na mesma
      // thread, sem segunda cobranca: a cobranca aberta continua a mesma e
      // nenhum e-mail novo sai no tick (a escada que leria o compromisso
      // e DBOS — coberta na Parte B, nao nesta rodada sobre PGlite).
      b.cenario.transportadora.dominio.avancar(13 * 3_600_000);
      const enviosAntes = b.smtp.recebidas.length;
      await verificarWorkspace(b.store, b.canal, new Date(), { horasSemAtualizacao: 1 });
      expect(b.smtp.recebidas).toHaveLength(enviosAntes);
      expect((await b.store.cobrancaAbertaDoPedido(PEDIDO))!.id).toBe(c1.cobrancaId);
      const resp2 = await b.email.responderCobranca(b.smtp.recebidas.at(-1)!);
      expect(resp2).not.toBeNull();
      const eml2 = await assinarDkim(resp2!.raw);
      const lida2 = await extrairEml(eml2);
      expect(lida2.corpo).toMatch(/\d{2}\/\d{2}\/\d{4}/);
      expect(await processarRespostaEml(b.store, b.canal, eml2, lida2, deps)).toBe(true);
      expect((await b.store.cobrancaPorId(c1.cobrancaId))!.status).toBe('respondida');

      const eventos = await b.store.eventosDoPedido(PEDIDO);
      expect(eventos.filter((e) => e.tipo === 'status_declarado')).toHaveLength(1);
      const claim = eventos.find((e) => e.tipo === 'status_declarado')!;
      expect((claim.payload as { campos: { previsaoEntrega?: string } }).campos.previsaoEntrega)
        .toBe(b.cenario.transportadora.dominio.conhecimento.previsaoIso);
      const resolvidos = (await casosDo(b.store)).filter(
        (c) => c.origem === 'pendencia' && c.status === 'resolvido',
      );
      expect(resolvidos.map((c) => c.pendencia?.motivo)).toEqual(['sem_atualizacao']);
    } finally {
      await b.smtp.encerrar();
    }
  });

  it('silenciosa: timeout expira a cobranca e o caso segue aberto', async () => {
    process.env['COBRANCA_EXPIRA_HORAS'] = '4'; // lida no verificarWorkspace abaixo
    const b = await baseComPendencia('silenciosa', 'int-sil');
    try {
      // a cobranca criada pelo verificador tem expiraEm = agora real + 1h.
      const { eml, cobrancaId } = await enviarEResponder(b);
      expect(eml).toBeNull(); // silencio da persona
      expect((await b.store.cobrancaPorId(cobrancaId))!.status).toBe('enviada');
      // o verificador roda 5h depois: a cobranca (expiraEm = agora+4h)
      // venceu e expira com evento no ledger.
      await verificarWorkspace(b.store, b.canal, new Date(Date.now() + 5 * 3_600_000), { horasSemAtualizacao: 1 });
      expect((await b.store.cobrancaPorId(cobrancaId))!.status).toBe('expirada');
      const eventos = await b.store.eventosDoPedido(PEDIDO);
      expect(tipos(eventos)).toContain('cobranca_expirada');
      expect((await casosDo(b.store)).every((c) => c.status !== 'resolvido')).toBe(true);
    } finally {
      delete process.env['COBRANCA_EXPIRA_HORAS'];
      await b.smtp.encerrar();
    }
  });

  it('entrega_sem_comprovante: declaracao aceita nao fecha a pendencia fisica sem prova', async () => {
    const b = await baseComPendencia('entrega_sem_comprovante', 'int-ent');
    const deps: DepsResposta = { extrator, resolverDkim };
    try {
      const { eml } = await enviarEResponder(b);
      expect(await processarRespostaEml(b.store, b.canal, eml!, await extrairEml(eml!), deps)).toBe(true);
      const eventos = await b.store.eventosDoPedido(PEDIDO);
      const claim = eventos.find((e) => e.tipo === 'status_declarado')!;
      expect((claim.payload as { campos: { status?: string } }).campos.status).toBe('entregue');
      // sem_atualizacao fecha pela declaracao aceita. entrega_sem_confirmacao
      // permanece aberta porque declaracao de entrega nao e comprovante valido.
      const pendencias = (await casosDo(b.store)).filter((c) => c.origem === 'pendencia');
      expect(pendencias.length).toBe(2);
      expect(pendencias.find((c) => c.pendencia?.motivo === 'sem_atualizacao')?.status).toBe('resolvido');
      expect(pendencias.find((c) => c.pendencia?.motivo === 'entrega_sem_confirmacao')?.status).not.toBe('resolvido');
      expect(eventos.filter((e) => e.tipo === 'caso_resolvido')).toHaveLength(1);
      expect(b.cenario.transportadora.dominio.fato.comprovanteEmitido).toBe(false);
    } finally {
      await b.smtp.encerrar();
    }
  });
});

// --- Cenarios portados da bancada Gui (spec 0032) ----------------------------------
// O gabarito da bancada marca o desfecho esperado. Aqui a "insistencia da
// escada" do Gui vira o ciclo que a base executa de verdade: cobranca expira
// (ou compromisso vence) e o reenvio manual abre o contato seguinte — RF5 da
// 0017 deixa o reenvio manual respeitar a janela. Dois cenarios dependem de
// contratos do gui-dominio (parser de citacao de nota e classe alerta) que
// ainda nao foram publicados em contratos-integracao.md: ficam preparados
// como cenario + oraculo de contraparte e entram .skip na ponta a ponta.

describe('integracao: cenarios portados do Gui (spec 0032)', () => {
  it('resposta_parcial: silencio expira a primeira, o reenvio declara e resolve', async () => {
    // expiraHoras e lido quando a cobranca nasce: o env entra antes da fixture.
    process.env['COBRANCA_EXPIRA_HORAS'] = '4';
    const b = await baseComPendencia('resposta_parcial', 'int-par');
    const deps: DepsResposta = { extrator, resolverDkim };
    try {
      // Contato 1: silencio — a cobranca sai e nao volta resposta.
      const c1 = await enviarEResponder(b);
      expect(c1.eml).toBeNull();
      expect((await b.store.cobrancaPorId(c1.cobrancaId))!.status).toBe('enviada');
      expect(b.cenario.transportadora.dominio.declarado).toHaveLength(0);

      // O verificador expira a cobranca vencida; o caso segue aberto.
      await verificarWorkspace(b.store, b.canal, new Date(Date.now() + 5 * 3_600_000), { horasSemAtualizacao: 1 });
      expect((await b.store.cobrancaPorId(c1.cobrancaId))!.status).toBe('expirada');
      expect(tipos(await b.store.eventosDoPedido(PEDIDO))).toContain('cobranca_expirada');
      expect((await casosDo(b.store)).every((c) => c.status !== 'resolvido')).toBe(true);

      // Reenvio manual do mesmo caso (RF5): contato 2 e respondido.
      const caso = (await casosDo(b.store)).find((c) => c.pendencia?.motivo === 'sem_atualizacao')!;
      const { cobranca: c2, criada } = await criarCobrancaParaPendencia(b.store, PEDIDO, 4, caso.id);
      expect(criada).toBe(true);
      const envio2 = await enviarCobranca(b.store, c2, criarRemetente(b.smtpCfg), b.smtpCfg);
      expect(envio2.ok).toBe(true);
      const resp2 = await b.email.responderCobranca(b.smtp.recebidas.at(-1)!);
      expect(resp2).not.toBeNull();
      const eml2 = await assinarDkim(resp2!.raw);
      expect(await processarRespostaEml(b.store, b.canal, eml2, await extrairEml(eml2), deps)).toBe(true);

      // Gabarito Gui: declaracao. O claim fecha sem_atualizacao.
      const eventos = await b.store.eventosDoPedido(PEDIDO);
      expect(eventos.filter((e) => e.tipo === 'status_declarado')).toHaveLength(1);
      const resolvidos = (await casosDo(b.store)).filter(
        (c) => c.origem === 'pendencia' && c.status === 'resolvido',
      );
      expect(resolvidos.map((c) => c.pendencia?.motivo)).toEqual(['sem_atualizacao']);
      for (const v of b.cenario.esperado.verificacoes) {
        const r = v.avaliar({ dominio: b.cenario.transportadora.dominio, respostas: b.email.respostas });
        expect(r.ok, `${v.esperado} — observado: ${r.observado}`).toBe(true);
      }
    } finally {
      delete process.env['COBRANCA_EXPIRA_HORAS'];
      await b.smtp.encerrar();
    }
  });

  it('promessa_cascata: promessas renovadas vencem uma vez e a declaracao resolve', async () => {
    process.env['COBRANCA_EXPIRA_HORAS'] = '4';
    const b = await baseComPendencia('promessa_cascata', 'int-casc');
    const deps: DepsResposta = { extrator, resolverDkim };
    try {
      // Ciclo 1: promessa -> revisao -> aprovada -> compromisso.
      const c1 = await enviarEResponder(b, { dkim: false });
      const lida1 = await extrairEml(c1.eml!);
      expect(lida1.corpo).toMatch(/retorn|apurando|verificar/i);
      await processarRespostaEml(b.store, b.canal, c1.eml!, lida1, deps);
      const pendentes1 = (await b.store.listarRevisao()).filter((r) => r.status === 'pendente');
      expect(pendentes1).toHaveLength(1);
      await aprovarRevisao(b.store, b.canal, pendentes1[0]!.id);
      expect(await b.store.compromissosAbertosDoPedido(PEDIDO)).toHaveLength(1);

      // +5h: a cobranca expira; o compromisso (retorno "amanha") ainda nao.
      await verificarWorkspace(b.store, b.canal, new Date(Date.now() + 5 * 3_600_000), { horasSemAtualizacao: 1 });
      expect((await b.store.cobrancaPorId(c1.cobrancaId))!.status).toBe('expirada');

      // Ciclo 2: reenvio -> segunda promessa. A promessa nova substitui a
      // aberta do mesmo caso (store.criarCompromisso encerra a anterior) —
      // so um compromisso vigente por caso, o da segunda cobranca.
      const caso = (await casosDo(b.store)).find((c) => c.pendencia?.motivo === 'sem_atualizacao')!;
      const { cobranca: c2, criada: criada2 } = await criarCobrancaParaPendencia(b.store, PEDIDO, 4, caso.id);
      expect(criada2).toBe(true);
      expect((await enviarCobranca(b.store, c2, criarRemetente(b.smtpCfg), b.smtpCfg)).ok).toBe(true);
      const resp2 = await b.email.responderCobranca(b.smtp.recebidas.at(-1)!);
      const lida2 = await extrairEml(resp2!.raw);
      expect(lida2.corpo).toMatch(/retorn|apurando|verificar/i);
      await processarRespostaEml(b.store, b.canal, resp2!.raw, lida2, deps);
      const pendentes2 = (await b.store.listarRevisao()).filter((r) => r.status === 'pendente');
      expect(pendentes2).toHaveLength(1);
      await aprovarRevisao(b.store, b.canal, pendentes2[0]!.id);
      const abertos = await b.store.compromissosAbertosDoPedido(PEDIDO);
      expect(abertos).toHaveLength(1);
      expect(abertos[0]!.cobrancaId).toBe(c2.id);

      // +50h: o compromisso vigente vence (retorno_vencido uma vez) e a
      // segunda cobranca expira — nenhum contato sai sozinho, a escalada
      // automatica e do fluxo do caso (Parte B), nao desta rodada.
      await verificarWorkspace(b.store, b.canal, new Date(Date.now() + 50 * 3_600_000), { horasSemAtualizacao: 1 });
      const eventosAteAqui = await b.store.eventosDoPedido(PEDIDO);
      expect(eventosAteAqui.filter((e) => e.tipo === 'retorno_vencido')).toHaveLength(1);
      expect(eventosAteAqui.filter((e) => e.tipo === 'status_declarado')).toHaveLength(0);
      expect((await b.store.cobrancaPorId(c2.id))!.status).toBe('expirada');

      // Ciclo 3: a contraparte declara de verdade; o claim resolve o caso.
      const { cobranca: c3, criada: criada3 } = await criarCobrancaParaPendencia(b.store, PEDIDO, 4, caso.id);
      expect(criada3).toBe(true);
      expect((await enviarCobranca(b.store, c3, criarRemetente(b.smtpCfg), b.smtpCfg)).ok).toBe(true);
      const resp3 = await b.email.responderCobranca(b.smtp.recebidas.at(-1)!);
      const eml3 = await assinarDkim(resp3!.raw);
      expect(await processarRespostaEml(b.store, b.canal, eml3, await extrairEml(eml3), deps)).toBe(true);
      const eventos = await b.store.eventosDoPedido(PEDIDO);
      expect(eventos.filter((e) => e.tipo === 'status_declarado')).toHaveLength(1);
      const resolvidos = (await casosDo(b.store)).filter(
        (c) => c.origem === 'pendencia' && c.status === 'resolvido',
      );
      expect(resolvidos.map((c) => c.pendencia?.motivo)).toEqual(['sem_atualizacao']);
      for (const v of b.cenario.esperado.verificacoes) {
        const r = v.avaliar({ dominio: b.cenario.transportadora.dominio, respostas: b.email.respostas });
        expect(r.ok, `${v.esperado} — observado: ${r.observado}`).toBe(true);
      }
    } finally {
      delete process.env['COBRANCA_EXPIRA_HORAS'];
      await b.smtp.encerrar();
    }
  });

  it('oraculos de contraparte dos quatro cenarios Gui avaliam nos livros', () => {
    // Dirige a persona direto (sem SMTP) e avalia as verificacoes esperadas —
    // o oraculo do Gui vive nos livros do dominio, independente do pipeline.
    const ctx = (pedidoId: string, threadKey: string) => ({
      canal: 'email' as const,
      pedidoId,
      threadKey,
      textoRecebido: 'qual a posicao da carga?',
    });
    const dirigir = (nome: string, contatos: number) => {
      const c = criarCenario(nome, { seed: `gui-${nome}`, namespace: `ns-${nome}`, t0Iso: new Date().toISOString() });
      for (let i = 0; i < contatos; i += 1) {
        c.transportadora.responder(ctx(PEDIDO, `t${i}`));
      }
      return c;
    };
    for (const [nome, contatos] of [
      ['resposta_parcial', 3],
      ['promessa_cascata', 3],
      ['nota_divergente', 1],
      ['entrega_com_ressalva', 1],
    ] as const) {
      const c = dirigir(nome, contatos);
      for (const v of c.esperado.verificacoes) {
        const r = v.avaliar({ dominio: c.transportadora.dominio, respostas: [] });
        expect(r.ok, `${nome}: ${v.esperado} — observado: ${r.observado}`).toBe(true);
      }
    }
    // Cada montagem tem contador proprio: remontar resposta_parcial zera o par.
    const deNovo = dirigir('resposta_parcial', 1);
    expect(deNovo.transportadora.dominio.declarado).toHaveLength(0);
  });

  it('isolamento de workspace: livro e contatos de um namespace nao vazam no outro', async () => {
    // Armadilha de coordenacao do Gui: preferencias eram globais e vazavam
    // entre workspaces. No LedgerStore o escopo e coluna, nao arquivo — dois
    // stores sobre o mesmo banco provam que e o workspace que isola.
    const db = await createLiteDb();
    const wsA = new LedgerStore(db, 'sim-gui-a');
    const wsB = new LedgerStore(db, 'sim-gui-b');
    await wsA.init();
    await wsB.init();
    try {
      const canal = new CanalSSE();
      const prev = dataRelativaBr(new Date(), -2);
      const r = await ingerir(
        wsA,
        canal,
        'carteira.csv',
        Buffer.from(`chave_nf,data_prevista,status\n${PEDIDO},${prev.br},em_transito`, 'utf8'),
      );
      expect(r.pedidoId).toBe(PEDIDO);
      await wsA.upsertContato({
        parte: 'transportadora',
        nome: 'Ops A',
        canal: 'email',
        destino: 'ops-a@transp-sim.dev',
        fonte: 'manual',
      });
      // O livro de A nao aparece para B: nem eventos, nem contato, nem pedido.
      expect((await wsA.eventosDoPedido(PEDIDO)).length).toBeGreaterThan(0);
      expect(await wsB.eventosDoPedido(PEDIDO)).toHaveLength(0);
      expect((await wsA.contatoDaParte('transportadora', ['email']))?.destino).toBe('ops-a@transp-sim.dev');
      expect(await wsB.contatoDaParte('transportadora', ['email'])).toBeNull();
      expect((await wsB.listarPedidos()).filter((p) => p.pedidoId === PEDIDO)).toHaveLength(0);
    } finally {
      await db.close();
    }
  });

  it('decisao de sugestao e preferencia do workspace novo nao vazam para o vizinho', async () => {
    // O fluxo inteiro da decisao por workspace (spec 0032): mesma
    // transportadora (mesmo id estavel transp:t-gui-1), mesma memoria e a
    // mesma sugestao gerada dos dois lados. Aprovada so em A, ela some da
    // pendentes de A e vira preferencia de A — em B segue proposta e sem
    // preferencia nenhuma. A armadilha original do Gui era config global:
    // aqui a decisao e de `paraWorkspace`, nao do banco inteiro.
    const db = await createLiteDb();
    const wsA = new LedgerStore(db, 'sim-sug-a');
    const wsB = new LedgerStore(db, 'sim-sug-b');
    await wsA.init();
    await wsB.init();
    try {
      // Memoria que emite canalInicial: email mudo (3 aceites sem resposta)
      // e whatsapp respondendo — a mesma evidencia dos dois lados.
      const semear = async (s: LedgerStore): Promise<void> => {
        await s.append(PEDIDO, 'transportadora_vinculada', { transportadoraId: 't-gui-1' });
        for (let i = 0; i < 3; i += 1) await s.append(PEDIDO, 'contato_aceito', { canal: 'email' });
        await s.append(PEDIDO, 'contato_aceito', { canal: 'whatsapp' });
        await s.append(PEDIDO, 'resposta_cobranca', { canal: 'whatsapp', classe: 'status_informado' });
      };
      await semear(wsA);
      await semear(wsB);
      const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const mapaA = memoriasPorTransportadora(await wsA.eventosDoWorkspaceDesde(desde));
      const mapaB = memoriasPorTransportadora(await wsB.eventosDoWorkspaceDesde(desde));
      const agora = new Date().toISOString();
      const [sgA] = gerarSugestoes(mapaA, agora);
      const [sgB] = gerarSugestoes(mapaB, agora);
      expect(sgA?.tipo).toBe('canalInicial');
      expect(sgA?.ajuste).toEqual({ canalInicial: 'whatsapp' });
      expect(sgB?.id).toBe(sgA!.id);

      // O par que a rota /api/operador/sugestoes/decidir grava junto:
      // decididas[id] e preferencias[transportadora] = ajuste.
      const decididas: SugestoesDecididas = {
        [sgA!.id]: { status: 'aprovada', decididaEm: agora },
      };
      await wsA.gravarConfigWorkspace('sugestoes_decididas', decididas);
      await wsA.gravarConfigWorkspace('preferencias_transportadora', {
        [sgA!.transportadora]: sgA!.ajuste,
      });

      // Em A a sugestao nao repropoem e a preferencia existe; em B ela
      // continua pendente e nenhuma preferencia nasceu.
      expect(sugerirPoliticas(mapaA, decididas, agora)).toHaveLength(0);
      expect(sugerirPoliticas(mapaB, {}, agora).map((s) => s.id)).toEqual([sgA!.id]);
      expect(await wsA.lerConfigWorkspace('preferencias_transportadora')).toEqual({
        'transp:t-gui-1': { canalInicial: 'whatsapp' },
      });
      expect(await wsB.lerConfigWorkspace('preferencias_transportadora')).toBeNull();
      expect(await wsB.lerConfigWorkspace('sugestoes_decididas')).toBeNull();
    } finally {
      await db.close();
    }
  });

  it('nota_divergente: resposta que cita outra NF vai para revisao cita_outra_nota', async () => {
    // O contrato chegou com o dominio integrado (spec 0032): citaOutraNota
    // roda dentro de processarRespostaEml antes da extracao — a resposta
    // que fala de outra carga nao toca cobranca, compromisso nem campo.
    const b = await baseComPendencia('nota_divergente', 'int-ndiv');
    const deps: DepsResposta = { extrator, resolverDkim };
    try {
      const { eml } = await enviarEResponder(b);
      expect(eml).not.toBeNull();
      expect(await processarRespostaEml(b.store, b.canal, eml!, await extrairEml(eml!), deps)).toBe(true);

      // O recebimento fica nos livros com a deteccao, e a revisao abre com
      // o motivo do parser — nenhum campo foi promovido nem a cobranca
      // fechou: quem decide e o analista.
      const eventos = await b.store.eventosDoPedido(PEDIDO);
      const resposta = eventos.find((e) => e.tipo === 'resposta_cobranca')!;
      const pl = resposta.payload as { classe: string; deteccao?: string };
      expect(pl.classe).toBe('pergunta_sem_informacao');
      expect(pl.deteccao).toBe('cita_outra_nota');
      expect(eventos.filter((e) => e.tipo === 'status_declarado')).toHaveLength(0);
      expect(eventos.filter((e) => e.tipo === 'caso_resolvido')).toHaveLength(0);

      const revisao = await b.store.listarRevisao();
      expect(revisao).toHaveLength(1);
      expect(revisao[0]!.motivo).toBe('cita_outra_nota');
      expect(revisao[0]!.status).toBe('pendente');
      expect((revisao[0]!.payload as { pedidoId?: string }).pedidoId).toBe(PEDIDO);
      expect((revisao[0]!.payload as { campos?: unknown }).campos).toEqual({});

      for (const v of b.cenario.esperado.verificacoes) {
        const r = v.avaliar({ dominio: b.cenario.transportadora.dominio, respostas: b.email.respostas });
        expect(r.ok, `${v.esperado} — observado: ${r.observado}`).toBe(true);
      }
    } finally {
      await b.smtp.encerrar();
    }
  });

  it('entrega_com_ressalva: declaracao com avaria escala como alerta e avisa o operador', async () => {
    // Mesmo contrato, outra classe: a ressalva de avaria e lida pelo
    // classificador deterministico e escala na hora — revisao
    // 'escalado_alerta' + sinal, sem claim gravado.
    const b = await baseComPendencia('entrega_com_ressalva', 'int-ress');
    const deps: DepsResposta = { extrator, resolverDkim };
    const sinais: Array<{ pedidoId: string; revisaoId?: number }> = [];
    const parar = ouvirSinaisOperador((aviso) => {
      sinais.push({ pedidoId: aviso.pedidoId, revisaoId: aviso.revisaoId });
    });
    try {
      const { eml } = await enviarEResponder(b);
      expect(eml).not.toBeNull();
      const lido = await extrairEml(eml!);
      expect(lido.corpo).toMatch(/avaria/i);
      expect(await processarRespostaEml(b.store, b.canal, eml!, lido, deps)).toBe(true);

      const eventos = await b.store.eventosDoPedido(PEDIDO);
      const resposta = eventos.find((e) => e.tipo === 'resposta_cobranca')!;
      const pl = resposta.payload as { classe: string; deteccao?: string };
      expect(pl.classe).toBe('pergunta_sem_informacao');
      expect(pl.deteccao).toBe('alerta');
      expect(eventos.filter((e) => e.tipo === 'status_declarado')).toHaveLength(0);

      const revisao = await b.store.listarRevisao();
      expect(revisao).toHaveLength(1);
      expect(revisao[0]!.motivo).toBe('escalado_alerta');
      expect(revisao[0]!.status).toBe('pendente');
      expect((revisao[0]!.payload as { dados?: { deteccao?: string } }).dados?.deteccao).toBe('alerta');

      // Escalada acorda o operador na hora: o sinal sai com o id da
      // revisao aberta, que e a peca que o fluxo usa para decidir.
      expect(sinais).toHaveLength(1);
      expect(sinais[0]!.pedidoId).toBe(PEDIDO);
      expect(sinais[0]!.revisaoId).toBe(revisao[0]!.id);

      for (const v of b.cenario.esperado.verificacoes) {
        const r = v.avaliar({ dominio: b.cenario.transportadora.dominio, respostas: b.email.respostas });
        expect(r.ok, `${v.esperado} — observado: ${r.observado}`).toBe(true);
      }
    } finally {
      parar();
      await b.smtp.encerrar();
    }
  });
});

// --- visao do comprovante: os desfechos de borda que o servidor nao cobriu ---------

// O teste de integracao do servidor ja mede permitido+divergente e
// negado; ficam aqui os outros quatro desfechos do contrato (desligada,
// inconclusiva, sem pedido e fora de escopo) e a conferida sem divergencia.
// Em todos, a regra e a mesma: nada sai do caminho atual e a inferencia
// nao e gasta onde nao pode.
describe('integracao: visao do comprovante — desfechos de borda', () => {
  const PEDIDO_V = PEDIDO;

  // Envelope RespostaClaude minimo: o texto e o JSON que a visao devolve.
  const portaFake = (conteudo: string) => {
    const contador = { chamadas: 0 };
    return {
      contador,
      create: async () => {
        contador.chamadas += 1;
        return {
          model: 'visao-fake',
          content: [{ type: 'text', text: conteudo, citations: null }],
          stop_reason: 'end_turn',
          stop_details: null,
        } as RespostaClaude;
      },
    };
  };

  async function storeComPedido(workspace: string, { comCaso = false } = {}): Promise<LedgerStore> {
    const store = new LedgerStore(await createLiteDb(), workspace, 'seed');
    await store.init();
    await store.append(PEDIDO_V, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    if (comCaso) {
      await store.append(PEDIDO_V, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha', a: '2026-01-30', b: '2026-01-31' });
      await store.append(PEDIDO_V, 'status_declarado', {
        fonte: 'email_transportadora',
        campos: { previsaoEntrega: '2026-02-01' },
        dados: {},
      });
    }
    await store.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    return store;
  }

  it('sem porta configurada o desfecho e visao_desligada', async () => {
    const store = await storeComPedido('sim-visao-off', { comCaso: true });
    const canal = new CanalSSE();
    const r = await conferirComprovante(store, canal, { modelo: 'x', permitir: async () => true }, {
      nome: `comprovante-${PEDIDO_V}.png`,
      buf: Buffer.from('img'),
      mimeType: 'image/png',
    });
    expect(r.desfecho).toBe('visao_desligada');
    // Nada saiu do caminho atual: nem evento, nem revisao.
    expect((await store.eventosDoPedido(PEDIDO_V)).filter((e) => e.tipo === 'documento_lido')).toHaveLength(0);
  });

  it('permissao concedida mas nome nao amarra a pedido: sem_pedido, sem gastar inferencia', async () => {
    const store = await storeComPedido('sim-visao-sp');
    const porta = portaFake('{}');
    const deps = { porta: { create: porta.create }, modelo: 'visao-fake', permitir: async () => permissaoVisaoNoWorkspace(store) };
    const r = await conferirComprovante(store, new CanalSSE(), deps, {
      nome: 'foto-do-patio.png',
      buf: Buffer.from('img'),
      mimeType: 'image/png',
    });
    expect(r.desfecho).toBe('sem_pedido');
    expect(porta.contador.chamadas).toBe(0);
  });

  it('pedido sem caso nem marca de canhoto no nome: fora_de_escopo, sem gastar inferencia', async () => {
    const store = await storeComPedido('sim-visao-fs');
    const porta = portaFake('{}');
    const deps = { porta: { create: porta.create }, modelo: 'visao-fake', permitir: async () => permissaoVisaoNoWorkspace(store) };
    // A chave no nome amarra ao pedido, mas nao e marca de comprovante e o
    // pedido nao tem caso de entrega nem declaracao — segue o caminho atual.
    const r = await conferirComprovante(store, new CanalSSE(), deps, {
      nome: `foto-${PEDIDO_V}.png`,
      buf: Buffer.from('img'),
      mimeType: 'image/png',
    });
    expect(r.desfecho).toBe('fora_de_escopo');
    expect(r.pedidoId).toBe(PEDIDO_V);
    expect(porta.contador.chamadas).toBe(0);
  });

  it('leitura inconclusiva: a visao rodou e nao leu — nao_lido, nada escrito', async () => {
    const store = await storeComPedido('sim-visao-nl', { comCaso: true });
    // Envelope integro, mas o conteudo diz que nao e comprovante: leitura
    // null -> nao_lido. A inferencia foi gasta (chamadas=1), o livro nao.
    const porta = portaFake('{"ehComprovante": false}');
    const deps = { porta: { create: porta.create }, modelo: 'visao-fake', permitir: async () => permissaoVisaoNoWorkspace(store) };
    const r = await conferirComprovante(store, new CanalSSE(), deps, {
      nome: `comprovante-${PEDIDO_V}.png`,
      buf: Buffer.from('img'),
      mimeType: 'image/png',
    });
    expect(r.desfecho).toBe('nao_lido');
    expect(porta.contador.chamadas).toBe(1);
    const eventos = await store.eventosDoPedido(PEDIDO_V);
    expect(eventos.filter((e) => e.tipo === 'documento_lido' || e.tipo === 'entrega_conferida')).toHaveLength(0);
  });

  it('leitura que confere com a declaracao: escrito, conferida e sem revisao', async () => {
    const store = await storeComPedido('sim-visao-ok', { comCaso: true });
    // Declarado 2026-02-01; a visao le o mesmo dia — conferida, e nenhuma
    // revisao abre porque a divergencia e a unica que escala.
    const porta = portaFake('{"ehComprovante": true, "assinatura": true, "dataEntrega": "2026-02-01", "recebedor": "Ana", "ressalva": null}');
    const deps = { porta: { create: porta.create }, modelo: 'visao-fake', permitir: async () => permissaoVisaoNoWorkspace(store) };
    const r = await conferirComprovante(store, new CanalSSE(), deps, {
      nome: `comprovante-${PEDIDO_V}.png`,
      buf: Buffer.from('img-confere'),
      mimeType: 'image/png',
    });
    expect(r.desfecho).toBe('escrito');
    expect(r.revisaoId).toBeNull();
    const eventos = await store.eventosDoPedido(PEDIDO_V);
    const conf = eventos.find((e) => e.tipo === 'entrega_conferida');
    expect(conf?.payload['resultado']).toBe('conferida');
    expect(await store.listarRevisao()).toHaveLength(0);

    // A permissao e relida a cada chamada: revogada, a proxima midia nao sai.
    await store.gravarConfigWorkspace('permissao_visao', { visaoComprovante: false });
    const r2 = await conferirComprovante(store, new CanalSSE(), deps, {
      nome: `comprovante-${PEDIDO_V}.png`,
      buf: Buffer.from('img-outra'),
      mimeType: 'image/png',
    });
    expect(r2.desfecho).toBe('sem_permissao');
  });
});

// --- Parte B: Postgres + DBOS (skip sem banco) --------------------------------------

const BASE = process.env['HARNESS_DATABASE_URL'] ?? process.env['DATABASE_URL'] ?? 'postgres://foundry:foundry@localhost:5432/foundry';
const NOME_BANCO = 'foundry_teste_harness';

async function bancoDeTeste(): Promise<string | null> {
  const c = new pg.Client({ connectionString: BASE, connectionTimeoutMillis: 1_500 });
  try {
    await c.connect();
  } catch {
    return null;
  }
  try {
    const r = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [NOME_BANCO]);
    if (r.rows.length === 0) await c.query(`CREATE DATABASE ${NOME_BANCO}`);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code !== '42P04' && code !== '23505') throw e;
  } finally {
    await c.end();
  }
  const url = new URL(BASE);
  url.pathname = `/${NOME_BANCO}`;
  return url.toString();
}

const URL_TESTE = await bancoDeTeste();

describe.skipIf(!URL_TESTE)('integracao: pendencia -> fluxo DBOS -> SMTP -> escalada -> ligacao simulada -> revisao -> fechamento', () => {
  const url = URL_TESTE!;
  const WS = `sim-dbos-${randomUUID().slice(0, 8)}`;
  let db: Awaited<ReturnType<typeof createDb>>;
  let raiz: LedgerStore;
  let fluxo: FluxoCaso;
  let smtp: ServidorSmtp;
  let cenario: Cenario;
  let voz: ReturnType<typeof criarAdaptadorVozTeste>;
  let pararSinais: () => void;

  const store = () => raiz.paraWorkspace(WS);
  const eventosPedido = () => store().eventosDoPedido(PEDIDO);

  beforeAll(async () => {
    db = await createDb(url);
    raiz = new LedgerStore(db, WS);
    await raiz.init();
    cenario = criarCenario('silenciosa', { seed: 'dbos-1', namespace: WS, t0Iso: new Date().toISOString() });
    voz = criarAdaptadorVozTeste({ transportadora: cenario.transportadora, segredo: 'segredo-sim' });
    smtp = await criarServidorSmtp({ porta: 0 });
    const smtpCfg: SmtpConfig = {
      host: '127.0.0.1',
      port: smtp.porta(),
      from: 'sistema@forseti.local',
      dominio: 'forseti.local',
      timeoutMs: 5_000,
    };
    const politica = {
      workspacesHabilitados: [WS],
      destinosPermitidos: [FONE_TRANSP],
      janela: { inicioHora: 0, fimHora: 24, todosOsDias: true },
      tentativasPorDestinoDia: 5,
      tetoCasoBrl: 50,
      tetoDiaBrl: 500,
    };
    const configOp = {
      ativo: true,
      versao: `teste-${randomUUID()}`,
      databaseUrl: url,
      systemDatabaseUrl: url,
      schemaDbos: 'dbos',
      nomeApp: 'foundry-teste-harness',
      politica,
      prazos: { emailH: 0.002, whatsappH: 1, aprovacaoValidadeMin: 30 },
    } satisfies ConfigOperador;
    const fonte = new FonteLedgerDbos({ databaseUrl: url }).registrar();
    const base = portasPadrao(configOp, db, criarPortaLedger(fonte, db));
    const canalSse = new CanalSSE();
    const portas = portasDoServidor({
      raiz,
      base,
      destinosPermitidos: [FONE_TRANSP],
      canais: {
        email: criarCanalEmail({ raiz, expiraHoras: 72, smtp: smtpCfg, remetente: criarRemetente(smtpCfg) }),
        ligacao: voz.canal,
      },
      aoEvento: (ev, ws) => canalSse.evento(ev, ws),
    });
    fluxo = registrarFluxoCaso(portas);
    DBOS.setConfig({
      name: 'foundry-teste-harness',
      systemDatabaseUrl: url,
      systemDatabaseSchemaName: 'dbos',
      applicationVersion: configOp.versao,
      logLevel: 'error',
    });
    await DBOS.launch();
    // Ligacao de sinal real: aprovacao na revisao acorda o fluxo do pedido.
    pararSinais = ouvirSinaisOperador(({ workspaceId, pedidoId }) => {
      void fluxo.acordarPedido(workspaceId, pedidoId);
    });

    // Fixture: planilha como fonte da previsao (ja vencida) + agenda manual.
    const prev = dataRelativaBr(new Date(), -2);
    await ingerir(
      store(),
      canalSse,
      'carteira.csv',
      Buffer.from(`chave_nf,data_prevista,status\n${PEDIDO},${prev.br},em_transito`, 'utf8'),
    );
    await store().upsertContato({ parte: 'transportadora', nome: 'Ops Mail', canal: 'email', destino: EMAIL_TRANSP, fonte: 'manual' });
    await store().upsertContato({ parte: 'transportadora', nome: 'Ops Fone', canal: 'ligacao', destino: FONE_TRANSP, fonte: 'manual' });
  }, 90_000);

  afterAll(async () => {
    pararSinais?.();
    await DBOS.shutdown({ deregister: true }).catch(() => undefined);
    await smtp?.encerrar();
    await db?.close();
  });

  it('escada completa: email sem resposta -> ligacao -> declaracao -> caso fechado', async () => {
    // Pendencia real: documento velho abre o caso; o gatilho assume no fluxo.
    await verificarWorkspace(store(), new CanalSSE(), new Date(Date.now() + 3 * 3_600_000), { horasSemAtualizacao: 1 });
    const casos = await casosDo(store());
    const caso = casos.find((c) => c.origem === 'pendencia')!;
    const entrada = {
      workspace: WS,
      pedidoId: PEDIDO,
      casoId: caso.id,
      seqOrigem: caso.origemSeq,
      ciclo: 1,
      parte: 'transportadora' as const,
      gatilho: 'pendencia_aberta' as const,
      politica: snapshotPolitica(WS, {
        workspacesHabilitados: [WS],
        destinosPermitidos: [FONE_TRANSP],
        janela: { inicioHora: 0, fimHora: 24, todosOsDias: true },
        tentativasPorDestinoDia: 5,
        tetoCasoBrl: 50,
        tetoDiaBrl: 500,
      }, { emailH: 0.002, whatsappH: 1, aprovacaoValidadeMin: 30 }),
    };
    const aberto = await fluxo.abrir(entrada);
    if (!aberto.aberto) throw new Error(`fluxo nao abriu: ${aberto.motivo}`);
    const fluxoId = aberto.fluxoId;

    // Degrau de e-mail real: a cobranca sai pelo adaptador real ate o sink.
    await esperarPor(async () => (await eventosPedido()).some((e) => e.tipo === 'cobranca_enviada'));
    const env = smtp.recebidas.at(-1);
    expect(env).toBeTruthy();
    // a persona e silenciosa no e-mail: nenhuma resposta sai.
    expect(await criarAdaptadorEmail({ transportadora: cenario.transportadora, remetente: cenario.remetente }).responderCobranca(env!)).toBeNull();

    // Prazo do degrau vence (emailH 0.002h ~ 7s, relogio real do DBOS) e a
    // escada sobe para a ligacao: plano proposto espera o OK do analista.
    await esperarPor(async () => (await eventosPedido()).some((e) => e.tipo === 'operador_escalou'), 30_000);
    const escalou = (await eventosPedido()).find((e) => e.tipo === 'operador_escalou')!;
    expect(escalou.payload).toMatchObject({ de: 'email', para: 'ligacao', motivo: 'prazo_vencido' });
    await esperarPor(async () => (await eventosPedido()).some((e) => e.tipo === 'contato_planejado'));
    const plano = (await eventosPedido()).find((e) => e.tipo === 'contato_planejado')!;
    const { planoId } = plano.payload as { planoId: string };

    // Aprovacao do plano: evento real + sinal para o fluxo.
    await store().append(PEDIDO, 'contato_aprovado', { casoId: caso.id, planoId, versao: 1, aprovador: 'analista-teste' });
    await fluxo.aprovar(fluxoId, planoId, 1);

    // A ligacao simulada sai: contato_aceito com o call_id da "Retell".
    await esperarPor(async () =>
      (await eventosPedido()).some((e) => e.tipo === 'contato_aceito' && (e.payload as { canal?: string }).canal === 'ligacao'),
      20_000,
    );
    expect(voz.ligacoes).toHaveLength(1);
    const callId = voz.ligacoes[0]!.callId;

    // O fim de ligacao chega pelo webhook assinado real.
    const aoFim = aoFimDaLigacaoRetell({
      raiz,
      evidencias: portaEvidenciasDoStore(raiz),
      cliente: clienteClaudeSimulado(cenario.transportadora.dominio),
      config: { hostsGravacao: [] },
      acordarPedido: (ws, p) => fluxo.acordarPedido(ws, p),
      aoEvento: () => undefined,
    });
    const portasHook = portasWebhookDoStore(raiz, aoFim);
    const agoraMs = Date.now();
    const resHook = await processarWebhook(voz.webhook, portasHook, voz.requisicaoWebhook(callId, agoraMs), agoraMs);
    expect(resHook).toMatchObject({ status: 200, aceito: true });
    // replay do mesmo webhook: dedupe real, sem efeito duplicado.
    const replay = await processarWebhook(voz.webhook, portasHook, voz.requisicaoWebhook(callId, Date.now()), Date.now());
    expect(replay).toMatchObject({ status: 200, repetido: true });

    await esperarPor(async () => (await eventosPedido()).some((e) => e.tipo === 'ligacao_concluida'));
    const concluida = (await eventosPedido()).find((e) => e.tipo === 'ligacao_concluida')!;
    const hashTranscricao = (concluida.payload as { hashTranscricao?: string }).hashTranscricao!;
    expect(hashTranscricao).toBeTruthy();
    const evTranscricao = await store().evidencia(hashTranscricao);
    expect(evTranscricao).toBeTruthy();
    // a declaracao falada virou item de revisao (nunca status_declarado direto).
    await esperarPor(async () => (await store().listarRevisao()).length > 0);
    const item = (await store().listarRevisao())[0]!;
    expect((item['payload'] as { fonte: string }).fonte).toBe('ligacao_transportadora');
    expect((item['payload'] as { campos: { previsaoEntrega?: string } }).campos.previsaoEntrega)
      .toBe(cenario.transportadora.dominio.conhecimento.previsaoIso);

    // Aprovacao: status_declarado + sinal ao fluxo; o motor fecha o caso.
    const gravados = await aprovarRevisao(store(), new CanalSSE(), item['id'] as number);
    expect(gravados!.some((e) => e.tipo === 'status_declarado')).toBe(true);
    await esperarPor(async () => (await eventosPedido()).some((e) => e.tipo === 'operador_encerrou'), 30_000);
    const encerrou = (await eventosPedido()).find((e) => e.tipo === 'operador_encerrou')!;
    expect(encerrou.payload).toMatchObject({ motivo: 'caso_fechado' });

    const finais = await eventosPedido();
    expect(finais.filter((e) => e.tipo === 'ligacao_concluida')).toHaveLength(1);
    expect(finais.filter((e) => e.tipo === 'status_declarado')).toHaveLength(1);
    expect(finais.some((e) => e.tipo === 'caso_resolvido')).toBe(true);
    const resultado = await aberto.handle.getResult();
    expect(resultado.motivo).toBe('caso_fechado');
  }, 90_000);
});
