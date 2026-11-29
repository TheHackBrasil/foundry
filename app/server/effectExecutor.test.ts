import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiteDb, type Db } from './db.js';
import { MandateStore } from './mandateStore.js';
import { LedgerStore } from './store.js';
import { AdaptadorLoopbackPersistido, EffectExecutorMandato } from './effectExecutor.js';
import { definicaoMandatoTeste } from '../shared/mandatePolicy.test.js';
import type { OrdemEfeitoMandato } from '../shared/mandatePolicy.js';

const WS = '11111111-1111-4111-8111-111111111111';

function ordem(n = 1): OrdemEfeitoMandato {
  return {
    acao: 'solicitar_status',
    canal: 'email_loopback',
    pedidoId: `pedido-local-${n}`,
    casoId: `caso-local-${n}`,
    destinatario: `parceiro${n}@loopback.test`,
    custoEstimadoBrl: 0.01,
    tentativa: 1,
  };
}

describe('executor durável de mandatos', () => {
  let db: Db;
  let store: MandateStore;

  beforeEach(async () => {
    db = await createLiteDb();
    store = new MandateStore(db, WS);
    await store.init();
    await new LedgerStore(db, WS).init();
  });

  afterEach(async () => {
    await db.close();
  });

  async function mandatoAtivo() {
    const mandato = await store.criarProposta(definicaoMandatoTeste(), 'solicitante_workspace');
    const t = await store.transicionar(mandato.mandatoId, 'aprovar', 'aprovador', 1);
    if (t.tipo !== 'ok') throw new Error('aprovação falhou');
    return mandato.mandatoId;
  }

  it('executa dois passos cobertos em rodadas sem confirmação intermediária', async () => {
    const id = await mandatoAtivo();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    await executor.executarMandato(id);
    await executor.executarMandato(id);
    const intencoes = await store.listarIntencoes(id);
    const efeitos = await store.listarEfeitos(id);
    expect(intencoes.map((i) => i.estado)).toEqual(['aceito', 'aceito']);
    expect(efeitos).toHaveLength(2);
    expect(new Set(efeitos.map((e) => e.destinatario)).size).toBe(2);
  });

  it('ordem fora do mandato é bloqueada com motivo e zero efeito externo', async () => {
    const id = await mandatoAtivo();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const r = await executor.processarOrdem(id, { ...ordem(), destinatario: 'nao-autorizado@loopback.test' });
    expect(r.tipo).toBe('ampliacao_proposta');
    expect(await store.listarEfeitos(id)).toHaveLength(0);
    const decisoes = await store.decisoes(id);
    expect(decisoes.at(-1)?.tipo).toBe('propor_ampliacao');
    expect(decisoes.at(-1)?.motivos).toContain('destinatario_fora_da_regra');
  });

  it('revogação antes do próximo despacho impede o efeito seguinte', async () => {
    const id = await mandatoAtivo();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    await executor.executarMandato(id);
    expect((await store.listarEfeitos(id)).length).toBe(1);
    const mandato = await store.obter(id);
    const rev = await store.transicionar(id, 'revogar', 'aprovador', mandato!.versao, 'teste');
    expect(rev.tipo).toBe('ok');
    await executor.executarMandato(id);
    const efeitos = await store.listarEfeitos(id);
    const intencoes = await store.listarIntencoes(id);
    expect(efeitos).toHaveLength(1);
    expect(intencoes).toHaveLength(1);
    expect(intencoes[0]?.estado).toBe('aceito');
  });

  it('repetição da mesma operação recupera recibo sem duplicar captura', async () => {
    const id = await mandatoAtivo();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const a = await executor.processarOrdem(id, ordem());
    const b = await executor.processarOrdem(id, ordem());
    expect(a.tipo).toBe('executada');
    expect(b.tipo).toBe('repetida');
    expect(await store.listarEfeitos(id)).toHaveLength(1);
  });

  it('concorrência na reserva produz uma única intenção e um único efeito', async () => {
    const id = await mandatoAtivo();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const rs = await Promise.all([executor.processarOrdem(id, ordem()), executor.processarOrdem(id, ordem())]);
    expect(rs.map((r) => r.efeitoKey)).toHaveLength(2);
    const intencoes = await store.listarIntencoes(id);
    expect(intencoes).toHaveLength(1);
    expect(await store.listarEfeitos(id)).toHaveLength(1);
  });

  it('mesmo efeito concreto sob outro mandato recupera a intenção única', async () => {
    const primeiro = await mandatoAtivo();
    const segundo = await mandatoAtivo();
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false });
    const a = await executor.processarOrdem(primeiro, ordem());
    const b = await executor.processarOrdem(segundo, ordem());
    expect(a.tipo).toBe('executada');
    expect(b.tipo).toBe('deduplicada');
    expect(b.operacaoId).toBe(a.operacaoId);
    expect(await store.listarEfeitos(primeiro)).toHaveLength(1);
    expect((await store.listarIntencoes(segundo)).filter((i) => i.estado !== 'cancelado')).toHaveLength(0);
  });

  it('falha após captura vira incerto e reconcilia consultando sem reenvio', async () => {
    const id = await mandatoAtivo();
    const adaptador = new AdaptadorLoopbackPersistido(store, () => true);
    const executor = new EffectExecutorMandato(store, { email_loopback: adaptador }, { registrarNoLedger: false });
    const r = await executor.processarOrdem(id, ordem());
    expect(r.tipo).toBe('incerta');
    expect(await store.listarEfeitos(id)).toHaveLength(1);
    const re = await executor.reconciliar(r.operacaoId);
    expect(re.tipo).toBe('executada');
    expect(re.intencao?.estado).toBe('aceito');
    expect(re.intencao?.recibo?.['reconciliado']).toBe(true);
    expect(await store.listarEfeitos(id)).toHaveLength(1);
  });

  it('espera de vigência não dispara antes da hora e retoma limpando a espera', async () => {
    let agora = Date.now();
    const inicio = new Date(agora + 60_000).toISOString();
    const proposta = await store.criarProposta(definicaoMandatoTeste(inicio), 'solicitante_workspace');
    await store.transicionar(proposta.mandatoId, 'aprovar', 'aprovador', 1);
    const executor = new EffectExecutorMandato(store, {}, { registrarNoLedger: false, agora: () => agora });
    const r = await executor.processarOrdem(proposta.mandatoId, ordem());
    expect(r.tipo).toBe('aguardando');
    expect(await store.listarEfeitos(proposta.mandatoId)).toHaveLength(0);
    const i = await store.intencaoPorOperacao(r.operacaoId);
    expect(i?.estado).toBe('aguardando');
    expect(i?.retomarEm).not.toBeNull();
    agora += 61_000;
    await executor.recuperarPendentes();
    const final = await store.intencaoPorOperacao(r.operacaoId);
    expect(final?.estado).toBe('aceito');
    expect(final?.retomarEm).toBeNull();
    expect(final?.motivo).toBeNull();
    expect(await store.listarEfeitos(proposta.mandatoId)).toHaveLength(1);
  });
});
