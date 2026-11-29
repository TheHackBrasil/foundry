// Adaptador WhatsApp por sessao pareada (spec 0025): mesmas fronteiras
// da 0024 (politica, roteiro, canal), transporte injetado. A sessao
// roundtripa por BufferJSON numa porta de config, e o parser de entrada
// distingue eco proprio, self-chat e lixo. Fixtures sinteticas (A7): o
// socket e falso, nunca bate na rede.

import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { WASocket, WAMessage } from '@whiskeysockets/baileys';
import { BufferJSON, initAuthCreds } from '@whiskeysockets/baileys';
import { montarRoteiro, type RoteiroPlano } from '../roteiro.js';
import {
  configWhatsappBaileysDoEnv,
  criarCanalWhatsappBaileys,
  entradaDeMensagemBaileys,
  iniciarSocketBaileys,
  useDbAuthState,
  type MensageriaBaileys,
  type OpcoesSocketBaileys,
} from './whatsapp-baileys.js';
import { textoWhatsapp } from './whatsapp.js';

const CHAVE_NF = '35260211222333000181550010000048211000004821';
const DESTINO = '+5511900000000';
const HASH = 'b'.repeat(64);

const roteiro = (canal: 'whatsapp' | 'ligacao' = 'whatsapp'): RoteiroPlano =>
  montarRoteiro({
    canal,
    chaveNota: CHAVE_NF,
    motivo: 'divergencia',
    contato: { nome: 'Transportadora Teste', destino: DESTINO },
    empresa: 'Embarcador Teste',
    pessoa: 'Maria do rastreio',
  });

const pedido = (extra: Record<string, unknown> = {}) => ({
  chave: 'ws:pedido:3:1:whatsapp:1',
  canal: 'whatsapp' as const,
  workspace: 'ws',
  pedidoId: CHAVE_NF,
  casoId: `${CHAVE_NF}:3`,
  contatoId: 7,
  destino: '(11) 90000-0000',
  hashRoteiro: HASH,
  ...extra,
});

const adaptador = (mensageria: () => MensageriaBaileys | null, lerRoteiro: () => Promise<RoteiroPlano | null> = async () => roteiro()) =>
  criarCanalWhatsappBaileys({ destinosPermitidos: [DESTINO], lerRoteiro, mensageria });

describe('config do env', () => {
  it('so com WA_BAILEYS=1; numero vira digitos ou null', () => {
    expect(configWhatsappBaileysDoEnv({})).toBeNull();
    expect(configWhatsappBaileysDoEnv({ WA_BAILEYS: '0' })).toBeNull();
    expect(configWhatsappBaileysDoEnv({ WA_BAILEYS: '1' })).toEqual({ numeroPareamento: null });
    expect(configWhatsappBaileysDoEnv({ WA_BAILEYS: '1', WA_BAILEYS_NUMERO: '+55 (11) 99988-7766' })).toEqual({
      numeroPareamento: '5511999887766',
    });
  });
});

describe('sessao no banco', () => {
  const porta = () => {
    let valor: unknown = null;
    const gravadas: unknown[] = [];
    return {
      ler: async () => valor,
      gravar: async (v: unknown) => {
        valor = v;
        gravadas.push(v);
      },
      gravadas,
      get valor() {
        return valor;
      },
    };
  };

  it('creds e keys sobrevivem ao salvar/recarregar (roundtrip BufferJSON)', async () => {
    const p = porta();
    const a = await useDbAuthState({ sessao: p });
    await a.state.keys.set({
      'pre-key': { k1: { keyPair: { public: Buffer.from('pub'), private: Buffer.from('priv') }, preKeyId: 1, signature: Buffer.from('sig') } },
    } as never);
    await a.saveCreds();

    const b = await useDbAuthState({ sessao: p });
    expect(b.state.creds).toEqual(a.state.creds);
    const lidas = await b.state.keys.get('pre-key', ['k1']);
    expect((lidas['k1'] as unknown as { keyPair: { private: Buffer } }).keyPair.private).toEqual(Buffer.from('priv'));
  });

  it('set mescla e apaga por null; escritas concorrentes sao serializadas', async () => {
    const p = porta();
    const a = await useDbAuthState({ sessao: p });
    await Promise.all([
      a.state.keys.set({ session: { j1: { _sessions: { s: 1 } } } } as never),
      a.state.keys.set({ session: { j2: { _sessions: { s: 2 } } } } as never),
    ]);
    const doc = p.valor as { keys: Record<string, unknown> };
    expect(Object.keys(doc.keys)).toEqual(expect.arrayContaining(['session.j1', 'session.j2']));

    await a.state.keys.set({ session: { j1: null } } as never);
    const depois = await a.state.keys.get('session', ['j1', 'j2']);
    expect(depois['j1'] ?? null).toBeNull(); // apagada: o cache da baileys devolve null
    expect(depois['j2']).toBeDefined();
  });

  it('limpar apaga a linha (novo pareamento)', async () => {
    const p = porta();
    const a = await useDbAuthState({ sessao: p });
    await a.saveCreds();
    await a.limpar();
    expect(p.valor).toBeNull();
  });
});

const msg = (key: Record<string, unknown>, message?: Record<string, unknown>) =>
  ({ key, message }) as unknown as WAMessage;

const JID_OUTRO = '5511900000000@s.whatsapp.net';
const JID_PROPRIO = '5511999887766@s.whatsapp.net';

describe('parser de entrada', () => {
  const texto = { conversation: ' chega amanha ate 15h ' };

  it('texto de outro JID vira {de digitos, texto, id}', () => {
    const e = entradaDeMensagemBaileys(msg({ remoteJid: JID_OUTRO, id: 'id1' }, texto), JID_PROPRIO, new Set());
    expect(e).toEqual({ de: '5511900000000', texto: 'chega amanha ate 15h', id: 'id1' });
  });

  it('extendedTextMessage tambem entra; vazio e midia ficam fora', () => {
    const e = entradaDeMensagemBaileys(
      msg({ remoteJid: JID_OUTRO, id: 'id2' }, { extendedTextMessage: { text: 'ok, sai hoje' } }),
      JID_PROPRIO,
      new Set(),
    );
    expect(e?.texto).toBe('ok, sai hoje');
    expect(entradaDeMensagemBaileys(msg({ remoteJid: JID_OUTRO, id: 'id3' }, { imageMessage: {} }), JID_PROPRIO, new Set())).toBeNull();
    expect(entradaDeMensagemBaileys(msg({ remoteJid: JID_OUTRO, id: 'id4' }, { conversation: '   ' }), JID_PROPRIO, new Set())).toBeNull();
  });

  it('@lid com remoteJidAlt entra pelo numero; @lid sem numero fica fora', () => {
    const comPn = {
      key: { remoteJid: '127075415527426@lid', remoteJidAlt: '5511997985075@s.whatsapp.net', id: 'L1', fromMe: false },
      message: { conversation: 'oi' },
    } as unknown as WAMessage;
    expect(entradaDeMensagemBaileys(comPn, null, new Set())).toEqual({ de: '5511997985075', texto: 'oi', id: 'L1' });
    const semPn = { key: { remoteJid: '127075415527426@lid', id: 'L2' }, message: { conversation: 'oi' } } as unknown as WAMessage;
    expect(entradaDeMensagemBaileys(semPn, null, new Set())).toBeNull();
  });

  it('grupo, broadcast e @lid ficam fora; mensagem sem id tambem', () => {
    for (const jid of ['5511@g.us', 'status@broadcast', '1234@lid']) {
      expect(entradaDeMensagemBaileys(msg({ remoteJid: jid, id: 'id5' }, texto), JID_PROPRIO, new Set())).toBeNull();
    }
    expect(entradaDeMensagemBaileys(msg({ remoteJid: JID_OUTRO }, texto), JID_PROPRIO, new Set())).toBeNull();
  });

  it('fromMe: eco do proprio envio e saida normal ficam fora; resposta no self-chat entra', () => {
    const enviados = new Set(['enviada-1']);
    // eco do que o adaptador mandou
    expect(
      entradaDeMensagemBaileys(msg({ remoteJid: JID_OUTRO, id: 'enviada-1', fromMe: true }, texto), JID_PROPRIO, enviados),
    ).toBeNull();
    // mensagem que o dono mandou para outro numero
    expect(
      entradaDeMensagemBaileys(msg({ remoteJid: JID_OUTRO, id: 'id6', fromMe: true }, texto), JID_PROPRIO, enviados),
    ).toBeNull();
    // resposta da "transportadora" na conversa consigo mesmo
    const e = entradaDeMensagemBaileys(
      msg({ remoteJid: JID_PROPRIO, id: 'id7', fromMe: true }, texto),
      JID_PROPRIO,
      enviados,
    );
    expect(e?.de).toBe('5511999887766');
  });
});

describe('socket', () => {
  const socketFalso = (emit: EventEmitter) => {
    const enviados: Array<{ jid: string; texto: string }> = [];
    let n = 0;
    const s = {
      ev: emit as never,
      user: { id: '5511999887766:12@s.whatsapp.net' },
      sendMessage: async (jid: string, content: { text: string }) => {
        enviados.push({ jid, texto: content.text });
        n += 1;
        return { key: { id: `env-${n}`, remoteJid: jid } };
      },
      requestPairingCode: async () => 'ABCD-EFGH',
      end: vi.fn(),
    };
    return { s: s as unknown as WASocket, enviados };
  };

  const opcoes = (extra: Partial<OpcoesSocketBaileys> = {}): OpcoesSocketBaileys => ({
    config: { numeroPareamento: null },
    sessao: { ler: async () => null, gravar: async () => {} },
    log: () => {},
    ...extra,
  });

  it('abre, envia pelo JID e ignora o proprio eco; fecha no fechar', async () => {
    const emit = new EventEmitter();
    const { s, enviados } = socketFalso(emit);
    const recebidas: Array<{ de: string; texto: string }> = [];
    const sock = await iniciarSocketBaileys(
      opcoes({
        fazerSocket: (() => s) as never,
        aoMensagem: (m) => {
          recebidas.push({ de: m.de, texto: m.texto });
        },
      }),
    );

    emit.emit('connection.update', { connection: 'open' });
    expect(sock.pronto()).toBe(true);

    const { id } = await sock.mensageria.enviarTexto('5511900000000', 'oi teste');
    expect(id).toBe('env-1');
    expect(enviados).toEqual([{ jid: '5511900000000@s.whatsapp.net', texto: 'oi teste' }]);

    // o eco do proprio envio nao volta como entrada
    emit.emit('messages.upsert', {
      type: 'notify',
      messages: [{ key: { remoteJid: '5511900000000@s.whatsapp.net', id: 'env-1', fromMe: true }, message: { conversation: 'oi teste' } }],
    });
    // mensagem de verdade entra
    emit.emit('messages.upsert', {
      type: 'notify',
      messages: [{ key: { remoteJid: '5511900000000@s.whatsapp.net', id: 'out-9' }, message: { conversation: 'amanha de tarde' } }],
    });
    await vi.waitFor(() => expect(recebidas).toEqual([{ de: '5511900000000', texto: 'amanha de tarde' }]));

    sock.fechar();
    expect(s.end).toHaveBeenCalled();
  });

  it('desconectado lanca no envio (incerto); open tardio recupera', async () => {
    const emit = new EventEmitter();
    const { s } = socketFalso(emit);
    const sock = await iniciarSocketBaileys(opcoes({ fazerSocket: (() => s) as never }));
    expect(sock.pronto()).toBe(false);
    await expect(sock.mensageria.enviarTexto('5511900000000', 'x')).rejects.toThrow('desconectado');
    emit.emit('connection.update', { connection: 'open' });
    expect(sock.pronto()).toBe(true);
    sock.fechar();
  });

  it('qr com WA_BAILEYS_NUMERO pede codigo de pareamento e loga', async () => {
    const emit = new EventEmitter();
    const { s } = socketFalso(emit);
    const logs: string[] = [];
    await iniciarSocketBaileys(
      opcoes({
        config: { numeroPareamento: '5511999887766' },
        fazerSocket: (() => s) as never,
        log: (m) => logs.push(m),
      }),
    );
    emit.emit('connection.update', { qr: 'qr-data' });
    await vi.waitFor(() => expect(logs.some((l) => l.includes('ABCD-EFGH'))).toBe(true));
  });

  it('loggedOut limpa a sessao e religa; close comum retenta', async () => {
    vi.useFakeTimers();
    try {
      const gravados: unknown[] = [];
      // Cada religar cria um socket novo (emitter novo): eventos vao no
      // ultimo criado, como na vida real.
      const criados: EventEmitter[] = [];
      const criar = () => {
        const emit = new EventEmitter();
        criados.push(emit);
        return socketFalso(emit).s;
      };
      await iniciarSocketBaileys(
        opcoes({
          sessao: { ler: async () => null, gravar: async (v) => void gravados.push(v) },
          fazerSocket: criar as never,
        }),
      );
      criados.at(-1)!.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
      await vi.advanceTimersByTimeAsync(50);
      expect(gravados).toContain(null);
      // loggedOut religa apos o respiro, com creds novas, para o novo
      // pareamento
      await vi.advanceTimersByTimeAsync(2_100);
      expect(criados).toHaveLength(2);

      // close sem pareamento concluido (sem account) tambem recomeca do
      // zero: religar com creds.me pela metade daria login e 401
      gravados.length = 0;
      criados.at(-1)!.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } });
      await vi.advanceTimersByTimeAsync(2_100);
      expect(gravados).toContain(null);
      expect(criados).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('com sessao pareada, close comum so retenta, sem apagar a linha', async () => {
    vi.useFakeTimers();
    try {
      const gravados: unknown[] = [];
      const criados: EventEmitter[] = [];
      const criar = () => {
        const emit = new EventEmitter();
        criados.push(emit);
        return socketFalso(emit).s;
      };
      const doc = JSON.parse(
        JSON.stringify({ creds: { ...initAuthCreds(), me: { id: '5511999887766:1@s.whatsapp.net' }, account: {} } }, BufferJSON.replacer),
      );
      await iniciarSocketBaileys(
        opcoes({ sessao: { ler: async () => doc, gravar: async (v) => void gravados.push(v) }, fazerSocket: criar as never }),
      );
      criados.at(-1)!.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 515 } } } });
      await vi.advanceTimersByTimeAsync(2_100);
      expect(criados).toHaveLength(2);
      expect(gravados).not.toContain(null);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pareamento pela metade no banco (me sem account) recomeca no boot', async () => {
    const gravados: unknown[] = [];
    const doc = JSON.parse(JSON.stringify({ creds: { ...initAuthCreds(), me: { id: '5511999887766@s.whatsapp.net' } } }, BufferJSON.replacer));
    const emit = new EventEmitter();
    const logs: string[] = [];
    await iniciarSocketBaileys(
      opcoes({
        config: { numeroPareamento: '5511999887766' },
        sessao: {
          ler: async () => (gravados.length ? gravados.at(-1) : doc),
          gravar: async (v) => void gravados.push(v),
        },
        fazerSocket: (() => socketFalso(emit).s) as never,
        log: (m) => logs.push(m),
      }),
    );
    expect(gravados[0]).toBeNull();
    // creds virgens de novo: o codigo volta a ser pedido, uma vez so
    emit.emit('connection.update', { qr: 'qr-1' });
    emit.emit('connection.update', { qr: 'qr-2' });
    await vi.waitFor(() => expect(logs.filter((l) => l.includes('ABCD-EFGH'))).toHaveLength(1));
  });
});

describe('adaptador', () => {
  const enviada = () => ({ id: 'wa-falso-1' });
  const mensageria = () => ({ enviarTexto: async () => enviada() });

  it('aceito com idExterno; texto sai do roteiro aprovado', async () => {
    let chamada: { para: string; texto: string } | null = null;
    const c = adaptador(() => ({
      enviarTexto: async (para, texto) => {
        chamada = { para, texto };
        return enviada();
      },
    }));
    const r = await c.enviar(pedido());
    expect(r).toEqual({ status: 'aceito', idExterno: 'wa-falso-1' });
    expect(chamada!.para).toBe('5511900000000');
    expect(chamada!.texto).toBe(textoWhatsapp(roteiro()));
    expect(chamada!.texto).not.toContain(CHAVE_NF);
  });

  it('socket indisponivel lanca (incerto), nao recusa', async () => {
    const c = adaptador(() => null);
    await expect(c.enviar(pedido())).rejects.toThrow('desconectado');
  });

  it('recusas da fronteira nao tocam a mensageria', async () => {
    let tocou = 0;
    const m = () => ({
      enviarTexto: async () => {
        tocou += 1;
        return enviada();
      },
    });
    const c = adaptador(m);
    expect(await c.enviar(pedido({ canal: 'email' }))).toEqual({ status: 'recusado', motivo: 'canal_incompativel' });
    expect(await c.enviar(pedido({ destino: '+5511900000001' }))).toEqual({ status: 'recusado', motivo: 'destino_nao_permitido' });
    expect(await c.enviar(pedido({ hashRoteiro: undefined }))).toEqual({ status: 'recusado', motivo: 'sem_roteiro' });
    expect(await adaptador(m, async () => null).enviar(pedido())).toEqual({
      status: 'recusado',
      motivo: 'roteiro_indisponivel',
    });
    expect(await adaptador(m, async () => roteiro('ligacao')).enviar(pedido())).toEqual({
      status: 'recusado',
      motivo: 'roteiro_indisponivel',
    });
    expect(tocou).toBe(0);
  });

  it('consultar devolve desconhecido', async () => {
    expect(await adaptador(mensageria).consultar('x')).toEqual({ status: 'desconhecido' });
  });
});
