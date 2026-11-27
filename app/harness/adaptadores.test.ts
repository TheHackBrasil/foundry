// T022: o mesmo dominio serve email e voz. O adaptador de email usa o sink
// SMTP real do harness e compoe .eml; o de voz substitui a Retell (API,
// telefonia, agente de voz) mas roda o webhook assinado de verdade.
// Nada aqui valida LLM nem voz real: os doubles estao declarados no modulo.

import { describe, expect, it } from 'vitest';
import { criarCenario, type Cenario } from './cenarios.js';
import { criarAdaptadorEmail, criarAdaptadorVozTeste } from './adaptadores.js';
import { extrairEml } from '../server/ingest/eml.js';
import { processarWebhook, type PortasWebhook, type TentativaWebhook } from '../operador/webhooks.js';
import type { PedidoEnvio } from '../operador/fluxo/caso.js';

const OPTS = { seed: 's-voz', namespace: 'ws-voz', t0Iso: '2026-02-10T12:00:00Z' };

function cobrancaFake(messageId: string, pedidoId: string): { de: string; para: string[]; raw: Buffer; recebidaEm: Date } {
  const raw = Buffer.from(
    [
      `From: sistema@forseti.local`,
      `To: ops@transp-sim.dev`,
      `Subject: Status de entrega - NF-e ${pedidoId}`,
      `Message-ID: ${messageId}`,
      '',
      `Sobre a entrega referente a NF-e ${pedidoId}: qual a previsao?`,
    ].join('\r\n'),
    'utf8',
  );
  return { de: 'sistema@forseti.local', para: ['ops@transp-sim.dev'], raw, recebidaEm: new Date() };
}

function pedidoLigacao(cenario: Cenario): PedidoEnvio {
  return {
    chave: 'chave-efeito-1',
    canal: 'ligacao',
    workspace: cenario.transportadora.dominio.namespace,
    pedidoId: '3526'.padEnd(44, '0'),
    casoId: 'caso-1',
    contatoId: 7,
    destino: '+5511999990000',
  };
}

describe('adaptador de email', () => {
  it('responde a cobranca com .eml parseavel e threading da thread', async () => {
    const c = criarCenario('cooperativa', OPTS);
    const email = criarAdaptadorEmail({ transportadora: c.transportadora, remetente: c.remetente });
    const env = cobrancaFake('<cobranca.42@forseti.local>', '4'.repeat(44));
    const r = await email.responderCobranca(env);
    expect(r).not.toBeNull();
    const lida = await extrairEml(r!.raw);
    expect(lida.cabecalho.inReplyTo).toBe('<cobranca.42@forseti.local>');
    expect(lida.cabecalho.references).toContain('<cobranca.42@forseti.local>');
    expect(lida.corpo).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    // Message-ID seedado: reproduzivel numa execucao identica
    const c2 = criarCenario('cooperativa', OPTS);
    const email2 = criarAdaptadorEmail({ transportadora: c2.transportadora, remetente: c2.remetente });
    const r2 = await email2.responderCobranca(cobrancaFake('<cobranca.42@forseti.local>', '4'.repeat(44)));
    expect(r2!.messageId).toBe(r!.messageId);
    // dado sintetico rotulado (A7)
    expect(r!.raw.toString('utf8')).toContain('X-Forseti-Simulacao: harness');
  });

  it('persona silenciosa nao compoe resposta', async () => {
    const c = criarCenario('silenciosa', OPTS);
    const email = criarAdaptadorEmail({ transportadora: c.transportadora, remetente: c.remetente });
    expect(await email.responderCobranca(cobrancaFake('<a@b>', '4'.repeat(44)))).toBeNull();
    expect(email.respostas).toHaveLength(0);
  });
});

describe('adaptador de voz de teste', () => {
  it('enviar simula a ligacao sobre o mesmo dominio e devolve idExterno', async () => {
    const c = criarCenario('cooperativa', OPTS);
    const voz = criarAdaptadorVozTeste({ transportadora: c.transportadora, segredo: 'segredo-sim' });
    const r = await voz.canal.enviar(pedidoLigacao(c));
    expect(r.status).toBe('aceito');
    if (r.status !== 'aceito') return;
    const lig = voz.ligacoes.find((l) => l.callId === r.idExterno)!;
    // a persona falou o que consta no livro de conhecimento
    const falasTransp = lig.transcript.filter((t) => t.role === 'user');
    expect(falasTransp.length).toBeGreaterThan(0);
    expect(falasTransp.map((f) => f.content).join(' ')).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    // e a declaracao entrou no livro de declaracoes como 'ligacao'
    expect(c.transportadora.dominio.declarado.every((d) => d.canal === 'ligacao')).toBe(true);
    expect(voz.canal.canal).toBe('ligacao');
    expect(voz.canal.fornecedor).toBe('retell');
    expect(await voz.canal.consultar('qualquer')).toEqual({ status: 'desconhecido' });
    // canal errado e destino vazio recusam no contrato
    expect(await voz.canal.enviar({ ...pedidoLigacao(c), canal: 'email' })).toEqual({
      status: 'recusado',
      motivo: 'canal_incompativel',
    });
  });

  it('o webhook assinado entra pelo processarWebhook real', async () => {
    const c = criarCenario('cooperativa', OPTS);
    const voz = criarAdaptadorVozTeste({ transportadora: c.transportadora, segredo: 'segredo-sim' });
    const r = await voz.canal.enviar(pedidoLigacao(c));
    if (r.status !== 'aceito') throw new Error('esperava aceito');
    const callId = r.idExterno;

    const tentativa: TentativaWebhook = {
      workspaceId: c.transportadora.dominio.namespace,
      pedidoId: pedidoLigacao(c).pedidoId,
      casoId: 'caso-1',
      chave: 'chave-efeito-1',
    };
    const aceitos: unknown[] = [];
    const portas: PortasWebhook = {
      tentativas: { porIdExterno: async (_f, id) => (id === callId ? tentativa : null) },
      dedupe: { registrarSeInedito: async () => true },
      aoReceber: async (ev) => void aceitos.push(ev),
    };

    const agoraMs = Date.now();
    const req = voz.requisicaoWebhook(callId, agoraMs);
    const res = await processarWebhook(voz.webhook, portas, req, agoraMs);
    expect(res).toEqual({ status: 200, aceito: true, repetido: false });
    expect(aceitos).toHaveLength(1);
    const ev = aceitos[0] as { corpo: { call: { call_id: string } } };
    expect(ev.corpo.call.call_id).toBe(callId);

    // assinatura invalida nao entra
    const reqRuim = voz.requisicaoWebhook(callId, agoraMs);
    reqRuim.cabecalhos = { 'x-retell-signature': 'v=1,d=' + '0'.repeat(64) };
    const resRuim = await processarWebhook(voz.webhook, portas, reqRuim, agoraMs);
    expect(resRuim).toMatchObject({ aceito: false, motivo: 'assinatura_invalida' });
  });

  it('silenciosa atende a ligacao mesmo sem responder email', async () => {
    const c = criarCenario('silenciosa', OPTS);
    const voz = criarAdaptadorVozTeste({ transportadora: c.transportadora, segredo: 's' });
    await voz.canal.enviar(pedidoLigacao(c));
    const lig = voz.ligacoes[0]!;
    expect(lig.transcript.some((t) => t.role === 'user' && /\d{2}\/\d{2}\/\d{4}/.test(t.content))).toBe(true);
  });
});
