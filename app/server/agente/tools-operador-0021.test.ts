// Spec 0021 (RF8): ferramentas do Assistente sobre o operador — acionar com
// canal e orientação, e-mail imediato pelo caminho de efeito, tarefa no
// pedido, retorno agendado e a narração determinística. Banco PGlite em
// memória; chaves sintéticas (A7).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executarTool, type ContextoTools } from './ferramentas.js';
import type { PedidoAcionamento, PedidoEfeitoImediato, PedidoRetorno } from './tipos.js';
import { createLiteDb } from '../db.js';
import { programarRetornoOperador } from '../portas-operador.js';
import { calcularResumo } from '../resumo.js';
import { LedgerStore } from '../store.js';
import type { SnapshotPolitica } from '../../operador/fluxo/caso.js';
import type { Evento } from '../../shared/model.js';

const CHAVE = '35260123456789000123550010000000011000000019';
const CHAVE_SEM_OPERADOR = '35260123456789000123550010000000022000000020';
const CHAVE_SEED = '35260199999999000123550010000000099000000099';
const WS = '00000000-0000-4000-8000-000000002021';

const POLITICA: SnapshotPolitica = {
  workspaceHabilitado: true,
  workspacesHash: 'hash-ws',
  destinosHash: 'hash-destinos',
  janela: { inicioHora: 8, fimHora: 18, todosOsDias: true },
  tentativasPorDestinoDia: 4,
  tetoCasoBrl: 20,
  tetoDiaBrl: 100,
  prazoEmailH: 24,
  prazoWhatsappH: 4,
  aprovacaoValidadeMin: 60,
};

const ev = (seq: number, tipo: string, payload: Record<string, unknown>): Evento =>
  ({ seq, pedidoId: 'p', tipo, payload, ts: `2026-11-29T1${seq % 10}:00:00.000Z` }) as Evento;

describe('spec 0021 RF8: Assistente comanda e narra o operador', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  let store: LedgerStore;
  let sessao: LedgerStore;
  let casoId: string;
  const acionados: Array<{ casoId: string; pedido?: PedidoAcionamento }> = [];
  const emails: PedidoEfeitoImediato[] = [];
  const retornos: PedidoRetorno[] = [];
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
    await sessao.append(CHAVE, 'operador_assumiu', { casoId, fluxoId: 'f1', parte: 'transportadora', politica: POLITICA });
    await sessao.append(CHAVE, 'operador_decidiu', { casoId, acao: 'cobrar', canal: 'email', racional: 'Caso recém-aberto, e-mail primeiro.' });
    await sessao.append(CHAVE, 'operador_decidiu', { casoId, acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta' });
    await sessao.append(CHAVE, 'operador_decidiu', { casoId, acao: 'aguardar', racional: 'Prometeu retornar hoje' });
    // Caso sem operador: só a divergência aberta.
    await sessao.append(CHAVE_SEM_OPERADOR, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await sessao.append(CHAVE_SEM_OPERADOR, 'divergencia', {
      campo: 'status',
      fonteA: 'nfe',
      fonteB: 'planilha',
      valorA: 'emitida',
      valorB: 'atrasada',
    });
    await store.append(CHAVE_SEED, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    ctx = {
      sessao,
      store,
      seedWs: 'seed',
      acionarOperador: async (id, pedido) => {
        acionados.push({ casoId: id, pedido });
        return { ok: true, fluxoId: 'f1', parte: 'transportadora' };
      },
      enviarEmailOperador: async (p) => {
        emails.push(p);
        return { tipo: 'aceito', chave: 'chave-e', idExterno: 'cobranca:7', instanteMs: 1, consultado: false };
      },
      agendarRetornoOperador: async (p) => {
        retornos.push(p);
        return { ok: true };
      },
    };
  });
  afterAll(async () => {
    await db.close();
  });

  it('acionar_operador passa canal e mensagem; canal fora da lista, compromisso e pedido inexistente recusam', async () => {
    const r = await executarTool(ctx, 'acionar_operador', {
      pedido: CHAVE,
      canal: 'ligacao',
      mensagem: 'Liga agora para a JSL',
    });
    expect(r.ok).toBe(true);
    expect(acionados.at(-1)).toEqual({ casoId, pedido: { canal: 'ligacao', mensagem: 'Liga agora para a JSL' } });
    expect(r.dados['canalPedido']).toBe('ligacao');

    const canalRuim = await executarTool(ctx, 'acionar_operador', { pedido: CHAVE, canal: 'fax' });
    expect(canalRuim).toMatchObject({ ok: false, dados: { erro: 'argumentos_invalidos' } });
    const compromisso = await executarTool(ctx, 'acionar_operador', {
      pedido: CHAVE,
      mensagem: 'prometo pagamento do frete amanhã',
    });
    expect(compromisso.dados['erro']).toBe('argumentos_invalidos');
    const pedidoRuim = await executarTool(ctx, 'acionar_operador', { pedido: 'nao-existe-pedido-algum', canal: 'email' });
    expect(pedidoRuim.dados['erro']).toBe('pedido_nao_encontrado');
    const casoRuim = await executarTool(ctx, 'acionar_operador', { pedido: CHAVE, caso: `${CHAVE}:9999` });
    expect(casoRuim.dados['erro']).toBe('caso_nao_encontrado');
  });

  it('enviar_email_operador sai pelo efeito com a foto do assumiu e grava o mandato', async () => {
    const r = await executarTool(ctx, 'enviar_email_operador', { pedido: CHAVE });
    expect(r.ok).toBe(true);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      workspace: WS,
      pedidoId: CHAVE,
      casoId,
      parte: 'transportadora',
      fluxoId: 'f1',
      tentativa: 1,
      politica: POLITICA,
    });
    expect(r.dados['idExterno']).toBe('cobranca:7');
    const evs = await sessao.eventosDoPedido(CHAVE);
    const mandato = evs.at(-1)!;
    expect(mandato.tipo).toBe('mandato');
    expect((mandato.payload as { acao?: string }).acao).toBe('email_operador');
  });

  it('enviar_email_operador sem assumiu, bloqueado na política e sem porta', async () => {
    const semAssumiu = await executarTool(ctx, 'enviar_email_operador', { pedido: CHAVE_SEM_OPERADOR });
    expect(semAssumiu.dados['erro']).toBe('operador_nao_acionado');
    const bloqueado = await executarTool(
      { ...ctx, enviarEmailOperador: async () => ({ tipo: 'bloqueado' as const, motivos: ['teto_dia'] }) },
      'enviar_email_operador',
      { pedido: CHAVE },
    );
    expect(bloqueado).toMatchObject({ ok: false, dados: { erro: 'politica', motivos: ['teto_dia'] } });
    const { enviarEmailOperador: _sem, ...semPorta } = ctx;
    expect((await executarTool(semPorta, 'enviar_email_operador', { pedido: CHAVE })).dados['erro']).toBe('operador_indisponivel');
    const seed = await executarTool(ctx, 'enviar_email_operador', { pedido: CHAVE_SEED });
    expect(seed.dados['erro']).toBe('seed_somente_leitura');
  });

  it('criar_tarefa_operador grava tarefa ligada à divergência e não repete', async () => {
    const r = await executarTool(ctx, 'criar_tarefa_operador', {
      pedido: CHAVE,
      caso: casoId,
      titulo: 'Cobrar comprovante da NF',
    });
    expect(r.ok).toBe(true);
    expect(r.dados['criada']).toBe(true);
    const evs = await sessao.eventosDoPedido(CHAVE);
    const tarefa = evs.find((e) => e.tipo === 'tarefa' && (e.payload as { titulo?: string }).titulo === 'Cobrar comprovante da NF');
    expect(tarefa).toBeDefined();
    expect((tarefa!.payload as { divergencia?: { campo?: string } }).divergencia?.campo).toBe('previsaoEntrega');
    expect((evs.at(-1)!.payload as { acao?: string }).acao).toBe('criar_tarefa');
    const r2 = await executarTool(ctx, 'criar_tarefa_operador', { pedido: CHAVE, caso: casoId, titulo: 'Cobrar comprovante da NF' });
    expect(r2.dados['criada']).toBe(false);
    const semTitulo = await executarTool(ctx, 'criar_tarefa_operador', { pedido: CHAVE });
    expect(semTitulo.dados['erro']).toBe('argumentos_invalidos');
  });

  it('agendar_retorno_operador aceita "em" ou "daqui_a" e grava o mandato', async () => {
    const antes = Date.now();
    const r = await executarTool(ctx, 'agendar_retorno_operador', { pedido: CHAVE, caso: casoId, daqui_a: '30m' });
    expect(r.ok).toBe(true);
    expect(retornos).toHaveLength(1);
    expect(retornos[0]!.workspace).toBe(WS);
    expect(retornos[0]!.casoId).toBe(casoId);
    expect(retornos[0]!.emMs).toBeGreaterThanOrEqual(antes + 29 * 60_000);
    expect(retornos[0]!.emMs).toBeLessThan(antes + 31 * 60_000);
    const r2 = await executarTool(ctx, 'agendar_retorno_operador', { pedido: CHAVE, em: '2027-01-01T10:00:00.000Z' });
    expect(r2.ok).toBe(true);
    expect(retornos[1]!.emMs).toBe(Date.parse('2027-01-01T10:00:00.000Z'));
    const semOsDois = await executarTool(ctx, 'agendar_retorno_operador', { pedido: CHAVE });
    expect(semOsDois.dados['erro']).toBe('argumentos_invalidos');
    const casoRuim = await executarTool(ctx, 'agendar_retorno_operador', { pedido: CHAVE, caso: `${CHAVE}:9999`, daqui_a: '1h' });
    expect(casoRuim.dados['erro']).toBe('caso_nao_encontrado');
  });

  it('programarRetornoOperador chama o acordar no atraso pedido', () => {
    let disparado: { ms: number } | null = null;
    const acordados: string[] = [];
    const r = programarRetornoOperador(
      async (ws, p) => {
        acordados.push(`${ws}:${p}`);
        return 1;
      },
      { workspace: 'w1', pedidoId: 'p1', emMs: 5_000 },
      1_000,
      (_fn, ms) => {
        disparado = { ms };
      },
    );
    expect(r).toEqual({ ok: true });
    expect(disparado!.ms).toBe(4_000);
    expect(programarRetornoOperador(async () => 0, { workspace: 'w', pedidoId: 'p', emMs: Number.NaN }, 0, () => {})).toEqual({
      ok: false,
      erro: 'instante_invalido',
    });
  });

  it('narrar_operador conta as decisões com o motivo composto, sem LLM', async () => {
    const r = await executarTool(ctx, 'narrar_operador', { pedido: CHAVE });
    expect(r.ok).toBe(true);
    expect(r.dados['casoId']).toBe(casoId);
    const narracao = String(r.dados['narracao']);
    expect(narracao).toContain('assumi o caso');
    expect(narracao).toContain('mandei e-mail porque caso recém-aberto, e-mail primeiro.');
    expect(narracao).toContain('liguei porque 2 e-mails sem resposta');
    expect(narracao).toContain('esperei porque prometeu retornar hoje');
    expect((r.dados['passos'] as string[]).length).toBe(4);
    const semOperador = await executarTool(ctx, 'narrar_operador', { pedido: CHAVE_SEM_OPERADOR });
    expect(semOperador.dados['erro']).toBe('sem_operador');
  });

  it('resumo conta resoluções e o custo por resolução com dois casos', () => {
    const eventos = [
      ev(1, 'operador_decidiu', { casoId: 'p:1', acao: 'cobrar', canal: 'email', custoEstimadoBrl: 1 }),
      ev(2, 'contato_iniciado', { canal: 'ligacao', custoEstimadoBrl: 3 }),
      ev(3, 'operador_encerrou', { casoId: 'p:1', motivo: 'coleta_concluida' }),
      ev(4, 'operador_encerrou', { casoId: 'p:2', motivo: 'caso_fechado' }),
      ev(5, 'operador_encerrou', { casoId: 'p:3', motivo: 'escada_esgotada' }),
    ];
    const r = calcularResumo(eventos, '2026-11-29T03:00:00.000Z');
    expect(r.resolucoes).toBe(2);
    expect(r.custoEstimadoBrl).toBe(4);
    expect(r.custoPorResolucaoBrl).toBe(2);
    expect(r.escaladas).toHaveLength(1);
    expect(r.coletasConcluidas).toBe(1);
    // Sem resolução: null declarado, não zero disfarçado.
    const vazio = calcularResumo([ev(1, 'operador_decidiu', { casoId: 'p:1', acao: 'aguardar' })], '2026-11-29T03:00:00.000Z');
    expect(vazio.resolucoes).toBe(0);
    expect(vazio.custoPorResolucaoBrl).toBeNull();
  });

  it('seed é somente leitura nas ferramentas novas', async () => {
    for (const [nome, args] of [
      ['enviar_email_operador', { pedido: CHAVE_SEED }],
      ['criar_tarefa_operador', { pedido: CHAVE_SEED, titulo: 'x' }],
      ['agendar_retorno_operador', { pedido: CHAVE_SEED, daqui_a: '1h' }],
    ] as const) {
      const r = await executarTool(ctx, nome, args);
      expect(r.dados['erro']).toBe('seed_somente_leitura');
    }
    expect(emails).toHaveLength(1); // nenhum efeito novo saiu nos testes de recusa
  });
});
