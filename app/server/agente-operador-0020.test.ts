// Spec 0020 (RF6): ferramentas do Assistente IA que consultam e acionam o
// operador. Banco PGlite em memória; chaves sintéticas (A7).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executarTool, type ContextoTools } from './agente/ferramentas.js';
import { createLiteDb } from './db.js';
import { LedgerStore } from './store.js';

const CHAVE = '35260123456789000123550010000000011000000019';
const CHAVE_SEED = '35260199999999000123550010000000099000000099';
const WS = '00000000-0000-4000-8000-000000002006';

describe('spec 0020 RF6: operador pelo Assistente IA', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  let store: LedgerStore;
  let sessao: LedgerStore;
  let casoId: string;
  const acionados: string[] = [];
  let ctx: ContextoTools;

  beforeAll(async () => {
    db = await createLiteDb();
    store = new LedgerStore(db, 'seed', 'seed');
    await store.init();
    sessao = store.paraWorkspace(WS);
    await sessao.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida', previsaoEntrega: '2026-12-01' }, dados: {} });
    const div = await sessao.append(CHAVE, 'divergencia', {
      campo: 'previsaoEntrega',
      fonteA: 'nfe',
      fonteB: 'planilha',
      valorA: '2026-12-01',
      valorB: '2026-12-05',
    });
    casoId = `${CHAVE}:${div.seq}`;
    await sessao.append(CHAVE, 'operador_assumiu', { casoId });
    await sessao.append(CHAVE, 'operador_decidiu', { casoId, acao: 'cobrar', canal: 'email', racional: 'Caso recém-aberto, e-mail primeiro.' });
    await store.append(CHAVE_SEED, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    ctx = {
      sessao,
      store,
      seedWs: 'seed',
      acionarOperador: async (id) => {
        acionados.push(id);
        return { ok: true, fluxoId: 'f1', parte: 'transportadora' };
      },
    };
  });
  afterAll(async () => {
    await db.close();
  });

  it('consultar_operador conta a decisão com o motivo', async () => {
    const r = await executarTool(ctx, 'consultar_operador', { pedido: CHAVE });
    expect(r.ok).toBe(true);
    const casos = r.dados['casos'] as Array<{ casoId: string; passos: Array<Record<string, unknown>> }>;
    expect(casos).toHaveLength(1);
    expect(casos[0]!.casoId).toBe(casoId);
    expect(casos[0]!.passos).toContainEqual(expect.objectContaining({ acao: 'cobrar', canal: 'email', motivo: 'Caso recém-aberto, e-mail primeiro.' }));
  });

  it('acionar_operador usa a única divergência aberta e passa pela mesma porta da rota', async () => {
    const r = await executarTool(ctx, 'acionar_operador', { pedido: CHAVE });
    expect(r.ok).toBe(true);
    expect(acionados).toEqual([casoId]);
  });

  it('recusa da política volta como erro estruturado; seed é só leitura; sem porta, indisponível', async () => {
    const recusa = await executarTool(
      { ...ctx, acionarOperador: async () => ({ ok: false, status: 409, erro: 'O operador já foi acionado nesta divergência.', motivo: 'ja_acionado' }) },
      'acionar_operador',
      { pedido: CHAVE },
    );
    expect(recusa).toMatchObject({ ok: false, dados: { erro: 'ja_acionado' } });
    const seed = await executarTool(ctx, 'acionar_operador', { pedido: CHAVE_SEED });
    expect(seed.dados['erro']).toBe('seed_somente_leitura');
    const { acionarOperador: _sem, ...semPorta } = ctx;
    expect((await executarTool(semPorta, 'acionar_operador', { pedido: CHAVE })).dados['erro']).toBe('operador_indisponivel');
  });
});
