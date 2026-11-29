// Integracao seletiva Gui (spec 0032): corroboracao por campo, nota
// divergente, memoria/sugestao por workspace, permissao de visao,
// conferencia de comprovante e resumo com custo ausente/parcial.
// Banco PGlite em memoria; nenhum dado real nem inferencia externa.

import { beforeAll, describe, expect, it } from 'vitest';
import { createLiteDb } from './db.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import { conferirComprovante, permissaoVisaoNoWorkspace } from './pipeline.js';
import { corroborarCampos, citaOutraNota, lerRespostaTransportadora } from '../operador/agente/parser-resposta.js';
import { memoriasPorTransportadora, chaveTransportadoraDoPedido, CHAVE_SEM_VINCULO } from '../operador/memoria.js';
import { gerarSugestoes, sugerirPoliticas } from '../operador/sugestao.js';
import { calcularResumo } from '../operador/resumo.js';
import { validarDecisao, proporProximaAcao, type ContextoDecisao } from '../operador/agente/decisor.js';
import { lerComprovante, validarLeitura, parteMidia } from '../operador/agente/visao-comprovante.js';
import type { ClienteClaude } from '../operador/agente/claude.js';
import type { Evento } from '../shared/model.js';

const CHAVE = '35260123456789000123550010000000011000000019';
const OUTRA_CHAVE = '35260199999999000123550010000000011000000099';
const WS = 'sessao-gui';
const HOJE = '2026-02-01';

const ev = (pedidoId: string, seq: number, tipo: Evento['tipo'], payload: Record<string, unknown>, ts = '2026-02-01T10:00:00.000Z'): Evento =>
  ({ pedidoId, seq, tipo, payload, ts, prevHash: '', hash: 'x'.repeat(64) }) as Evento;

describe('parser-resposta: corroboracao por campo', () => {
  it('promove so o campo corroborado; divergente e nao lido ficam fora', () => {
    const r = corroborarCampos(
      { status: 'entregue', previsaoEntrega: '2026-01-30' },
      { status: 'entregue', previsaoEntrega: '2026-01-29', pesoTotal: 120 },
    );
    expect(r.porCampo.status).toBe('corroborado');
    expect(r.porCampo.previsaoEntrega).toBe('divergente');
    expect(r.porCampo.pesoTotal).toBe('nao_corroborado');
    expect(r.houveDivergencia).toBe(true);
    expect(r.corroborados).toBe(1);
    // O fix do concordam: so o campo que a regra leu igual promove.
    expect(r.promovidos).toEqual({ status: 'entregue' });
  });

  it('sem campo em comum nao ha corroboracao nem divergencia', () => {
    const r = corroborarCampos({ status: 'entregue' }, { pesoTotal: 100 });
    expect(r.corroborados).toBe(0);
    expect(r.houveDivergencia).toBe(false);
    expect(r.promovidos).toEqual({});
  });

  it('parser le status, data relativa e texto citado fica de fora', () => {
    const l = lerRespostaTransportadora('entregue amanha\n> 25/02 foi prometido antes', HOJE);
    expect(l.campos.status).toBe('entregue');
    expect(l.campos.previsaoEntrega).toBe('2026-02-02');
  });

  it('citaOutraNota marca chave diferente e numero de nota diverso', () => {
    expect(citaOutraNota(`segue o canhoto da nota ${OUTRA_CHAVE}`, CHAVE)).toBe(true);
    expect(citaOutraNota('a NF 4821 saiu para entrega', CHAVE)).toBe(true);
    expect(citaOutraNota(`nota ${CHAVE} entregue`, CHAVE)).toBe(false);
    const nfe = Number(CHAVE.slice(25, 34));
    expect(citaOutraNota(`a NF ${nfe} foi entregue`, CHAVE)).toBe(false);
  });
});

describe('memoria por transportadora', () => {
  it('agrupa pela chave estavel e nao mistura transportadoras', () => {
    const eventos = [
      ev('p1', 1, 'transportadora_vinculada', { transportadoraId: 't-1' }),
      ev('p1', 2, 'contato_aceito', { canal: 'whatsapp', chave: 'c1' }),
      ev('p1', 3, 'resposta_cobranca', { canal: 'email', classe: 'status_informado', chave: 'c2' }),
      ev('p2', 1, 'transportadora_vinculada', { transportadoraId: 't-2' }),
      ev('p2', 2, 'contato_aceito', { canal: 'whatsapp', chave: 'x' }),
      ev('p2', 3, 'contato_aceito', { canal: 'whatsapp', chave: 'y' }),
    ];
    expect(chaveTransportadoraDoPedido(eventos, 'p1')).toBe('transp:t-1');
    const mapa = memoriasPorTransportadora(eventos);
    const t1 = mapa.get('transp:t-1')!;
    expect(t1.historico.whatsapp?.tentativas).toBe(1);
    expect(t1.historico.email?.respostas).toBe(1);
    const t2 = mapa.get('transp:t-2')!;
    expect(t2.historico.whatsapp?.tentativas).toBe(2);
    expect(t2.historico.whatsapp?.respostas ?? 0).toBe(0);
  });

  it('automatica e nao_relacionada nao contam como resposta', () => {
    const eventos = [
      ev('p1', 1, 'contato_aceito', { canal: 'email', chave: 'a' }),
      ev('p1', 2, 'resposta_cobranca', { canal: 'email', classe: 'automatica' }),
      ev('p1', 3, 'resposta_cobranca', { canal: 'email', classe: 'nao_relacionada' }),
    ];
    const m = memoriasPorTransportadora(eventos).get(CHAVE_SEM_VINCULO)!;
    expect(m.historico.email?.tentativas).toBe(1);
    expect(m.historico.email?.respostas).toBe(0);
  });
});

describe('sugestao de politica', () => {
  const memoriaMuda = {
    historico: {
      whatsapp: { tentativas: 3, respostas: 0, minutosMedioResposta: null },
      email: { tentativas: 3, respostas: 2, minutosMedioResposta: 60 },
    },
    notas: { canalMelhor: 'email' as const, faixasPorCanal: { email: { tarde: 2 } }, ultimoContatoQueRespondeu: null },
  };

  it('canal mudo com outro respondendo gera canalInicial; decidida nao volta', () => {
    const mapa = new Map([['transp:t-1', memoriaMuda]]);
    const geradas = gerarSugestoes(mapa, '2026-02-01T12:00:00Z');
    expect(geradas.map((s) => s.tipo)).toContain('canalInicial');
    const canal = geradas.find((s) => s.tipo === 'canalInicial')!;
    expect(canal.ajuste.canalInicial).toBe('email');
    expect(canal.transportadora).toBe('transp:t-1');
    const pendentes = sugerirPoliticas(mapa, { [canal.id]: { status: 'aprovada', decididaEm: 'x' } }, '2026-02-01T12:00:00Z');
    expect(pendentes.find((s) => s.id === canal.id)).toBeUndefined();
  });
});

describe('resumo do operador', () => {
  it('custo ausente e null, misto e parcial, zero resolucao vira null', () => {
    const eventos = [
      ev('p1', 1, 'operador_assumiu', { casoId: 'p1:1' }),
      ev('p1', 2, 'contato_iniciado', { canal: 'ligacao', custoEstimadoBrl: 0.5 }),
      ev('p1', 3, 'operador_decidiu', { casoId: 'p1:1', acao: 'aguardar', motivo: 'espera_religar' }),
      ev('p1', 4, 'operador_encerrou', { casoId: 'p1:1', motivo: 'escada_esgotada' }),
    ];
    const r = calcularResumo(eventos, '2026-02-01T00:00:00Z');
    expect(r.casosAssumidos).toBe(1);
    expect(r.decisoes).toBe(1);
    expect(r.custoEstimadoBrl).toBe(0.5);
    expect(r.custoParcial).toBe(true); // operador_decidiu sem custo
    expect(r.custoPorResolucaoBrl).toBeNull();
    expect(r.escaladas).toHaveLength(1);
  });

  it('sem nenhum evento de custo o total e null, nao zero', () => {
    const r = calcularResumo([ev('p1', 1, 'operador_assumiu', { casoId: 'p1:1' })], '2026-02-01T00:00:00Z');
    expect(r.custoEstimadoBrl).toBeNull();
    expect(r.custoParcial).toBe(false);
  });
});

describe('decisor como proposta', () => {
  const ctx: ContextoDecisao = {
    momento: 'prazo_vencido',
    campo: 'previsaoEntrega',
    canaisDisponiveis: ['email', 'whatsapp'],
    canaisAprovacao: ['whatsapp'],
    tentativas: { email: 2 },
    ultimosResultados: ['email:sem_resposta'],
    horasDesdeAbertura: 30,
    decisoesAnteriores: 1,
  };

  it('proposta fora do schema, canal nao oferecido e compromisso nao valem', () => {
    expect(validarDecisao({ acao: 'cobrar', canal: 'ligacao', minutos: null, motivo: 'testar' }, ctx).ok).toBe(false);
    expect(validarDecisao({ acao: 'consultar_portal', canal: 'portal', minutos: null, motivo: 'portal' }, ctx).ok).toBe(false);
    expect(validarDecisao({ acao: 'aguardar', canal: null, minutos: 2, motivo: 'cedo' }, ctx).ok).toBe(false);
    expect(validarDecisao({ acao: 'cobrar', canal: 'whatsapp', minutos: null, motivo: 'garantimos retorno' }, ctx).ok).toBe(false);
    const ok = validarDecisao({ acao: 'cobrar', canal: 'whatsapp', minutos: null, motivo: 'whatsapp responde melhor' }, ctx);
    expect(ok.ok).toBe(true);
  });

  it('cliente indisponivel devolve motivo, nunca efeito', async () => {
    const cliente: ClienteClaude = {
      disponibilidade: { disponivel: false, motivo: 'sem_chave' },
      gerarEstruturado: async () => ({ ok: false, erro: { tipo: 'indisponivel', motivo: 'sem_chave' } }),
    };
    const r = await proporProximaAcao(cliente, ctx);
    expect(r.ok).toBe(false);
  });

  it('cliente fake devolve proposta tipada com modelo e uso', async () => {
    const cliente: ClienteClaude = {
      disponibilidade: { disponivel: true, modelo: 'teste' },
      gerarEstruturado: async () => ({
        ok: true,
        valor: { acao: 'cobrar', canal: 'whatsapp', minutos: null, motivo: 'email falhou duas vezes' },
        modelo: 'teste',
        uso: { modelo: 'teste', tokensEntrada: 1, tokensSaida: 2, tokensEscritaCache: 0, tokensLeituraCache: 0, custoEstimadoBrl: null, metodo: 'estimativa' },
      }),
    };
    const r = await proporProximaAcao(cliente, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.decisao).toEqual({ acao: 'cobrar', canal: 'whatsapp', motivo: 'email falhou duas vezes' });
  });
});

describe('visao do comprovante', () => {
  const resposta = (valor: unknown) => ({
    model: 'teste-visao',
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(valor) } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });

  it('a midia entra como image_url/file antes do texto', () => {
    const img = parteMidia({ mimeType: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) });
    expect(img).toMatchObject({ type: 'image_url' });
    const pdf = parteMidia({ mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4') });
    expect(pdf).toMatchObject({ type: 'file' });
    expect(parteMidia({ mimeType: 'text/plain', bytes: Buffer.from('oi') })).toBeNull();
  });

  it('saida estrita: nao-comprovante e chave a mais viram null', () => {
    expect(validarLeitura({ ehComprovante: false, assinatura: false, dataEntrega: null, recebedor: null, ressalva: null })).toBeNull();
    expect(
      validarLeitura({ ehComprovante: true, assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana', ressalva: null, extra: 1 }),
    ).toBeNull();
    const ok = validarLeitura({ ehComprovante: true, assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana Souza', ressalva: 'avaria na caixa 3' });
    expect(ok).toEqual({ assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana Souza', ressalva: 'avaria na caixa 3' });
  });

  it('lerComprovante nunca lanca: envelope quebrado vira null', async () => {
    const porta = { create: async () => ({ model: 'x', choices: [{ message: { content: 'nao e json' } }] }) };
    expect(await lerComprovante(porta, { mimeType: 'image/png', bytes: new Uint8Array([1]) }, { modelo: 'x' })).toBeNull();
  });

  it('leitura valida devolve campos saneados, modelo e uso', async () => {
    const porta = {
      create: async (params: { messages: Array<{ role: string; content: unknown }> }) => {
        const user = params.messages.find((m) => m.role === 'user')!;
        const partes = user.content as Array<{ type?: string }>;
        expect(partes[0]).toMatchObject({ type: 'image_url' });
        return resposta({ ehComprovante: true, assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana', ressalva: null });
      },
    };
    const l = await lerComprovante(porta, { mimeType: 'image/png', bytes: new Uint8Array([1, 2, 3]) }, { modelo: 'teste-visao' });
    expect(l?.assinatura).toBe(true);
    expect(l?.modelo).toBe('teste-visao');
  });
});

describe('conferencia de comprovante no pipeline (PGlite)', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  beforeAll(async () => {
    db = await createLiteDb();
  });

  const leituraOk = { ehComprovante: true, assinatura: true, dataEntrega: '2026-02-05', recebedor: 'Ana', ressalva: null };
  const portaFake = {
    chamadas: 0,
    create: async function (this: { chamadas: number }) {
      this.chamadas += 1;
      return { model: 'visao-fake', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(leituraOk) } }] };
    },
  };

  async function storeComCaso(workspace: string) {
    const store = new LedgerStore(db, workspace, 'seed');
    await store.init();
    await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await store.append(CHAVE, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha', a: '2026-01-30', b: '2026-01-31' });
    await store.append(CHAVE, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { previsaoEntrega: '2026-02-01' },
      dados: {},
    });
    return store;
  }

  it('sem permissao a midia nao sai para a inferencia', async () => {
    const store = await storeComCaso(`${WS}-nperm`);
    const canal = new CanalSSE();
    const r = await conferirComprovante(store, canal, { porta: { create: portaFake.create }, modelo: 'x' }, { nome: 'canhoto.png', buf: Buffer.from('img'), mimeType: 'image/png' });
    expect(r.desfecho).toBe('sem_permissao');
  });

  it('com permissao lida, grava eventos e divergencia abre revisao', async () => {
    const store = await storeComCaso(`${WS}-perm`);
    await store.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    expect(await permissaoVisaoNoWorkspace(store)).toBe(true);
    const canal = new CanalSSE();
    const deps = { porta: { create: portaFake.create }, modelo: 'visao-fake', permitir: async () => permissaoVisaoNoWorkspace(store) };
    // Leitura diverge da declaracao (2026-02-01 declarado vs 2026-02-05 lido).
    const r = await conferirComprovante(store, canal, deps, { nome: `comprovante-${CHAVE}.png`, buf: Buffer.from('img-unica'), mimeType: 'image/png' });
    expect(r.desfecho).toBe('escrito');
    const eventos = await store.eventosDoPedido(CHAVE);
    const lido = eventos.find((e) => e.tipo === 'documento_lido');
    const conf = eventos.find((e) => e.tipo === 'entrega_conferida');
    expect(lido).toBeTruthy();
    expect(conf?.payload['resultado']).toBe('diverge');
    expect(conf?.payload['divergencias']).toContain('data_entrega');
    expect(r.revisaoId).not.toBeNull();
    // Idempotente: o mesmo arquivo para o mesmo pedido nao repete.
    const r2 = await conferirComprovante(store, canal, deps, { nome: `comprovante-${CHAVE}.png`, buf: Buffer.from('img-unica'), mimeType: 'image/png' });
    expect(r2.desfecho).toBe('escrito');
    expect((await store.eventosDoPedido(CHAVE)).filter((e) => e.tipo === 'documento_lido')).toHaveLength(1);
  });

  it('config por workspace nao vaza para a vizinha', async () => {
    const a = new LedgerStore(db, `${WS}-a`, 'seed');
    const b = new LedgerStore(db, `${WS}-b`, 'seed');
    await a.init();
    await b.init();
    await a.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    await a.gravarConfigWorkspace('sugestoes_decididas', { 'transp:x:canalInicial': { status: 'aprovada', decididaEm: 't' } });
    expect(await permissaoVisaoNoWorkspace(a)).toBe(true);
    expect(await permissaoVisaoNoWorkspace(b)).toBe(false);
    expect(await b.lerConfigWorkspace('sugestoes_decididas')).toBeNull();
  });
});
