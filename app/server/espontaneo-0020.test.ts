// Spec 0020, RF3: e-mail espontâneo da transportadora, sem cobrança casada,
// que cita a chave ou o número da nota. Banco PGlite em memória; endereços
// e chaves sintéticos (A7).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLiteDb } from './db.js';
import { responderImap } from './pipeline.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';

const CHAVE = '35260123456789000123550010000048211000004821'; // série 1, nota 4821
const EMAIL = 'ops@transp.dev';
const CRLF = '\r\n';
const ENVS = ['SMTP_HOST', 'SMTP_FROM', 'OPERADOR_ATIVO', 'OPERADOR_WORKSPACES'];
const antes: Record<string, string | undefined> = {};

beforeAll(() => {
  for (const k of ENVS) {
    antes[k] = process.env[k];
    delete process.env[k];
  }
});
afterAll(() => {
  for (const k of ENVS) if (antes[k] !== undefined) process.env[k] = antes[k];
});

const resolverDkim = async (): Promise<unknown> => {
  const e = new Error('ENOTFOUND') as NodeJS.ErrnoException;
  e.code = 'ENOTFOUND';
  throw e;
};
const extrator = async () => ({ campos: { status: 'em_transito' as const }, confianca: 0.9 });

const eml = (corpo: string, de = EMAIL): Buffer =>
  Buffer.from([`From: Ops <${de}>`, 'To: sistema@foundry.dev', 'Subject: Atualizacao', 'Message-ID: <esp@transp.dev>', '', corpo].join(CRLF));

async function sessao(nome: string, seed?: LedgerStore): Promise<{ seed: LedgerStore; ws: LedgerStore }> {
  const s = seed ?? new LedgerStore(await createLiteDb(), 'seed');
  if (!seed) await s.init();
  const ws = s.paraWorkspace(nome);
  await ws.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
  await ws.upsertContato({ parte: 'transportadora', nome: 'Ops', canal: 'email', destino: EMAIL, fonte: 'manual' });
  return { seed: s, ws };
}

describe('spec 0020 RF3: e-mail espontâneo', () => {
  it('cita o número da nota, remetente da agenda: lido, classificado e vai à revisão', async () => {
    const { seed, ws } = await sessao('ws-esp-1');
    const ok = await responderImap(seed, new CanalSSE(), eml('Bom dia, a NF 4821 saiu para entrega hoje.'), { resolverDkim, extrator });
    expect(ok).toBe(true);
    const lida = (await ws.eventosDoPedido(CHAVE)).find((e) => e.tipo === 'resposta_classificada');
    expect(lida?.payload).toMatchObject({ espontaneo: true, canal: 'email' });
    expect(lida?.payload['sinais']).toContain('remetente');
    expect(lida?.payload['sinais']).not.toContain('conversa');
    expect(await ws.listarRevisao()).toHaveLength(1);
    expect(await seed.listarRevisao()).toHaveLength(0);
  });

  it('remetente fora da agenda, nota que não existe ou sem citação: não casa', async () => {
    const { seed } = await sessao('ws-esp-2');
    const canal = new CanalSSE();
    expect(await responderImap(seed, canal, eml('A NF 4821 saiu.', 'estranho@x.dev'), { resolverDkim, extrator })).toBe(false);
    expect(await responderImap(seed, canal, eml('A NF 9999 saiu.'), { resolverDkim, extrator })).toBe(false);
    expect(await responderImap(seed, canal, eml('Tudo certo por aqui.'), { resolverDkim, extrator })).toBe(false);
  });

  it('dois workspaces com o mesmo remetente e a mesma nota: ambíguo, não casa', async () => {
    const { seed } = await sessao('ws-esp-3a');
    await sessao('ws-esp-3b', seed);
    expect(await responderImap(seed, new CanalSSE(), eml(`Chave ${CHAVE} em transito.`), { resolverDkim, extrator })).toBe(false);
  });

  it('resposta que cita outra nota vai à revisão com o motivo próprio', async () => {
    const { seed, ws } = await sessao('ws-esp-4');
    const raw = eml(`Sobre a chave ${CHAVE}: a NF 4838 esta em transito, entrega amanha.`);
    expect(await responderImap(seed, new CanalSSE(), raw, { resolverDkim, extrator })).toBe(true);
    const fila = await ws.listarRevisao();
    expect(fila).toHaveLength(1);
    expect(fila[0]!['motivo']).toBe('cita_outra_nota');
  });
});
