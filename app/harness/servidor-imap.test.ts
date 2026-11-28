// Caixa IMAP TLS: prova contra o cliente REAL do sistema (ImapFlow). A
// sequencia replica coletarEIngerir de server/ingest/imap.ts verbatim:
// getMailboxLock -> fetch({seen:false, since}, {source, uid}) -> flagsAdd.
// Em teste, tls.rejectUnauthorized=false substitui o NODE_EXTRA_CA_CERTS
// que o app usaria em producao (env, sem mudanca de codigo).

import { ImapFlow } from 'imapflow';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extrairEml } from '../server/ingest/eml.js';
import { comporResposta } from './mensagens.js';
import { criarServidorImap, type ServidorImap } from './servidor-imap.js';
import { garantirCertificado } from './tls-dev.js';

const PEDIDO = '35260211222333000181550010000048211000004821';

let srv: ServidorImap;

function cliente(): ImapFlow {
  const c = new ImapFlow({
    host: 'localhost',
    port: srv.porta(),
    secure: true, // igual ao sistema
    tls: { rejectUnauthorized: false }, // NODE_EXTRA_CA_CERTS fora do teste
    auth: { user: 'caixa', pass: 'caixa' },
    logger: false,
  });
  c.on('error', () => undefined);
  return c;
}

beforeAll(async () => {
  const cert = garantirCertificado();
  srv = await criarServidorImap({ porta: 0, cert: cert.cert, key: cert.key });
  const resp = comporResposta({
    de: 'Ops <ops@transp-sim.dev>',
    para: 'sistema@forseti.local',
    assuntoOriginal: `Status de entrega - NF-e ${PEDIDO}`,
    inReplyTo: '<cobranca.3.1.0123456789abcdef@forseti.local>',
    corpo: 'em transito, entrega prevista para 30/11/2026',
    dominio: 'transp-sim.dev',
    sequencia: 1,
  });
  srv.depositar(resp.raw);
});

afterAll(async () => {
  await srv.encerrar();
});

describe('servidor-imap', () => {
  it('ImapFlow consome a mensagem e marca como lida (fluxo do sistema)', async () => {
    const c = cliente();
    await c.connect();
    try {
      const lock = await c.getMailboxLock('INBOX');
      const fontes: Buffer[] = [];
      let uid = 0;
      try {
        // Mesma chamada de server/ingest/imap.ts.
        for await (const msg of c.fetch({ seen: false, since: new Date() }, { source: true, uid: true })) {
          if (msg.source) {
            fontes.push(msg.source);
            uid = msg.uid;
          }
        }
        await c.messageFlagsAdd({ uid }, ['\\Seen'], { uid: true });
      } finally {
        lock.release();
      }
      expect(fontes).toHaveLength(1);
      const lida = await extrairEml(fontes[0]!);
      expect(lida.cabecalho.inReplyTo).toBe('<cobranca.3.1.0123456789abcdef@forseti.local>');
      expect(lida.corpo).toContain('em transito');
      // A flag \Seen ficou gravada: novo ciclo nao devolve a mensagem.
      expect(srv.caixa[0]!.visto).toBe(true);
    } finally {
      await c.logout();
    }
  });

  it('segundo ciclo nao devolve mensagem ja lida', async () => {
    const c = cliente();
    await c.connect();
    try {
      const lock = await c.getMailboxLock('INBOX');
      const uids: number[] = [];
      try {
        for await (const msg of c.fetch({ seen: false, since: new Date() }, { source: true, uid: true })) {
          uids.push(msg.uid);
        }
      } finally {
        lock.release();
      }
      expect(uids).toHaveLength(0);
    } finally {
      await c.logout();
    }
  });
});

// Regressao deterministica do SINCE por dia civil (RFC 9051 secao 6.4.4:
// "disregarding time and timezone"). Datas fixas: o ImapFlow formata o since
// pelo dia civil UTC, entao SINCE 28-Nov-2026 sai identico em qualquer
// relogio ou fuso. O caso central e a uid 3: 02:15Z do dia 28 sao 23:15 do
// dia 27 em America/Sao_Paulo; com o parse em fuso local (meia-noite local
// = 03:00Z) ela caia fora embora seja do proprio dia consultado.
describe('servidor-imap SINCE por dia civil', () => {
  const DIA = new Date(Date.UTC(2026, 10, 28, 12)); // SINCE 28-Nov-2026
  let srv2: ServidorImap;

  async function uidsBuscados(query: { seen: boolean }): Promise<number[]> {
    const c = new ImapFlow({
      host: 'localhost',
      port: srv2.porta(),
      secure: true,
      tls: { rejectUnauthorized: false },
      auth: { user: 'caixa', pass: 'caixa' },
      logger: false,
    });
    c.on('error', () => undefined);
    await c.connect();
    try {
      const lock = await c.getMailboxLock('INBOX');
      const uids: number[] = [];
      try {
        for await (const msg of c.fetch({ seen: query.seen, since: DIA }, { uid: true })) {
          uids.push(msg.uid);
        }
      } finally {
        lock.release();
      }
      return uids;
    } finally {
      await c.logout();
    }
  }

  beforeAll(async () => {
    const cert = garantirCertificado();
    srv2 = await criarServidorImap({ porta: 0, cert: cert.cert, key: cert.key });
    const crua = comporResposta({
      de: 'Ops <ops@transp-sim.dev>',
      para: 'sistema@forseti.local',
      assuntoOriginal: `Status de entrega - NF-e ${PEDIDO}`,
      inReplyTo: '<cobranca.3.1.0123456789abcdef@forseti.local>',
      corpo: 'regressao since',
      dominio: 'transp-sim.dev',
      sequencia: 1,
    });
    const fixar = (iso: string, visto: boolean): void => {
      const m = srv2.depositar(crua.raw);
      m.internalDate = new Date(iso);
      m.visto = visto;
    };
    fixar('2026-11-27T23:59:59.000Z', false); // uid 1: um segundo antes do dia
    fixar('2026-11-28T00:00:00.000Z', false); // uid 2: meia-noite UTC exata do dia
    fixar('2026-11-28T02:15:00.000Z', false); // uid 3: madrugada UTC, noite anterior em UTC-3
    fixar('2026-11-29T10:00:00.000Z', false); // uid 4: depois do dia, SINCE inclui
    fixar('2026-11-28T09:00:00.000Z', true); // uid 5: no dia, mas ja vista
  });

  afterAll(async () => {
    await srv2.encerrar();
  });

  it('inclui o dia civil inteiro e os dias seguintes, exclui o dia anterior', async () => {
    expect(await uidsBuscados({ seen: false })).toEqual([2, 3, 4]);
  });

  it('UNSEEN exclui mensagem vista mesmo dentro do dia; SEEN a encontra', async () => {
    const naoVistas = await uidsBuscados({ seen: false });
    expect(naoVistas).not.toContain(5);
    expect(await uidsBuscados({ seen: true })).toEqual([5]);
  });
});
