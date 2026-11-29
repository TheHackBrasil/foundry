// Spec 0021 (Frente C, T131-T133) + regras da 0032: comprovante de entrega
// no pipeline. Imagem ou PDF que parece canhoto passa pela visao (porta
// falsa, sem rede) atras da permissao executavel por workspace; sucesso
// grava documento_lido + entrega_conferida e o arquivo fica em evidencias
// por hash. Divergencia abre revisao 'documento_diverge'. Comprovante
// identificado sem leitura possivel (visao desligada, sem permissao, sem
// pedido com marca, nao lido) vira revisao comprovante_* com a evidencia
// guardada — nunca cai no caminho textual. So segue o caminho atual o que
// nao era comprovante identificado (sem marca nem contexto: imagem -> 422,
// PDF -> parse/revisao como antes). PGlite em memoria; tudo sintetico (A7).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { linhaDoTempoCaso, projetarCasos } from '../shared/casos.js';
import { MODELO_EXTRACAO_PADRAO, type PortaMensagensClaude, type RespostaClaude } from '../operador/agente/claude.js';
import { sha256Hex } from '../operador/evidencia.js';
import { createLiteDb } from './db.js';
import { ErroParser } from './ingest/nfe.js';
import { conferirEntrega, ingerir, marcaComprovante, mimeDeArquivo, pedidoDoNomeArquivo, visaoDoEnv } from './pipeline.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import type { Evento } from '../shared/model.js';

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const CHAVE = '35260123456789000123550010000000011000000019';
const WS = '00000000-0000-4000-8000-00000000c002';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('canhoto-sintetico')]);
// PDF minimo valido: pdf-parse le sem erro, sem texto util.
const PDF_MIN = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF',
);
const AGORA = Date.UTC(2026, 11, 2, 12, 0);

const SAIDA = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  ehComprovante: true,
  assinatura: true,
  dataEntrega: '2026-11-28',
  recebedor: 'Joao do Recebimento',
  ressalva: null,
  ...extra,
});

// Porta falsa do Haiku: devolve o JSON e registra as chamadas (prova de
// idempotencia e de "nem chamou").
function haiku(valor: unknown): PortaMensagensClaude & { chamadas: Params[] } {
  const chamadas: Params[] = [];
  return {
    chamadas,
    async create(params: Params): Promise<RespostaClaude> {
      chamadas.push(params);
      return {
        model: MODELO_EXTRACAO_PADRAO,
        stop_reason: 'end_turn',
        stop_details: null,
        content: [{ type: 'text', text: JSON.stringify(valor), citations: null }],
        usage: { input_tokens: 1_100, output_tokens: 60 },
      };
    },
  };
}

async function novo() {
  const db = await createLiteDb();
  const store = new LedgerStore(db, WS, 'seed');
  await store.init();
  return { db, store, canal: new CanalSSE('seed') };
}

// Pedido com caso de entrega aberto e entrega declarada pela transportadora:
// nfe -> pendencia_aberta -> status_declarado no escopo do caso.
async function pedidoComEntregaDeclarada(
  store: LedgerStore,
  canal: CanalSSE,
  declaracao: { previsaoEntrega?: string; dados?: Record<string, unknown> } = {},
): Promise<{ casoId: string; seqDeclaracao: number }> {
  await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
  const pend = await store.append(CHAVE, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao' });
  const casoId = `${CHAVE}:${pend.seq}`;
  const decl = await store.append(CHAVE, 'status_declarado', {
    fonte: 'email_transportadora',
    campos: { status: 'entregue', ...(declaracao.previsaoEntrega ? { previsaoEntrega: declaracao.previsaoEntrega } : {}) },
    dados: declaracao.dados ?? {},
    confianca: 0.9,
  });
  return { casoId, seqDeclaracao: decl.seq ?? 0 };
}

// A permissao por workspace e uma politica executavel das deps: o helper
// concede sempre; a negativa (default do workspace) tem caso proprio.
const visao = (porta: PortaMensagensClaude | null) => ({ visao: { porta, agora: () => AGORA, permitir: async () => true } });

describe('T131/T132: comprovante lido pela visao no pipeline', () => {
  it('data igual: documento_lido + entrega_conferida conferida, arquivo em evidencias', async () => {
    const { db, store, canal } = await novo();
    const { casoId, seqDeclaracao } = await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA());

    const r = await ingerir(store, canal, `comprovante-entrega-${CHAVE}.png`, PNG, visao(porta));
    expect(porta.chamadas).toHaveLength(1);
    expect(r.eventos.map((e) => e.tipo)).toEqual(['documento_lido', 'entrega_conferida']);
    expect(r.revisaoId).toBeNull();

    const docId = sha256Hex(PNG);
    const lido = r.eventos[0]!.payload as Record<string, unknown>;
    expect(lido).toMatchObject({
      docId,
      pedidoId: CHAVE,
      casoId,
      mimeType: 'image/png',
      arquivo: `comprovante-entrega-${CHAVE}.png`,
      assinatura: true,
      dataEntrega: '2026-11-28',
      recebedor: 'Joao do Recebimento',
      ressalva: null,
      modelo: MODELO_EXTRACAO_PADRAO,
    });
    expect(r.eventos[1]!.payload).toMatchObject({
      docId,
      pedidoId: CHAVE,
      casoId,
      seqDeclaracao,
      resultado: 'conferida',
      divergencias: [],
    });

    // T131: o arquivo esta em evidencias por hash, com retencao de 90 dias.
    expect(await store.evidencia(docId)).toEqual(PNG);
    const rows = await db.query<{ tipo: string; apagar_em: string }>(
      `SELECT tipo, apagar_em::text AS apagar_em FROM evidencias WHERE workspace_id = $1 AND hash = $2`,
      [WS, docId],
    );
    expect(rows[0]!.tipo).toBe('documento');
    expect(new Date(rows[0]!.apagar_em).getTime()).toBe(AGORA + 90 * 86_400_000);

    // Nada no caminho atual: sem doc pdf, sem revisao.
    expect((await store.eventosDoPedido(CHAVE)).some((e) => e.tipo === 'pdf')).toBe(false);
    expect(await store.listarRevisao()).toHaveLength(0);
    await db.close();
  });

  it('diverge: data distante e ressalva nao declarada abrem revisao documento_diverge', async () => {
    const { db, store, canal } = await novo();
    const { casoId, seqDeclaracao } = await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA({ dataEntrega: '2026-11-30', ressalva: '2 volumes avariados' }));

    const r = await ingerir(store, canal, `canhoto-${CHAVE}.png`, PNG, visao(porta));
    expect(r.eventos.map((e) => e.tipo)).toEqual(['documento_lido', 'entrega_conferida']);
    expect(r.eventos[1]!.payload).toMatchObject({ resultado: 'diverge', divergencias: ['data_entrega', 'ressalva'], casoId, seqDeclaracao });

    // A divergencia nunca fica so no evento: revisao + motivo legivel.
    expect(r.revisaoId).not.toBeNull();
    const [item] = await store.listarRevisao();
    expect(item).toMatchObject({ origem: 'comprovante', motivo: 'documento_diverge' });
    expect(item!.payload).toMatchObject({
      pedidoId: CHAVE,
      casoId,
      divergencias: ['data_entrega', 'ressalva'],
      leitura: { dataEntrega: '2026-11-30', ressalva: '2 volumes avariados' },
      declaracao: { seq: seqDeclaracao, fonte: 'email_transportadora' },
    });
    await db.close();
  });

  it('ressalva declarada pela transportadora nao diverge', async () => {
    const { db, store, canal } = await novo();
    await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28', dados: { observacao: 'entrega com 2 volumes avariados' } });
    const porta = haiku(SAIDA({ ressalva: '2 volumes avariados' }));
    const r = await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, visao(porta));
    expect(r.eventos[1]!.payload).toMatchObject({ resultado: 'conferida', divergencias: [] });
    expect(await store.listarRevisao()).toHaveLength(0);
    await db.close();
  });

  it('sem declaracao no caso: so documento_lido (contexto da pendencia de entrega)', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    const pend = await store.append(CHAVE, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao' });
    const porta = haiku(SAIDA({ ressalva: null }));

    // Nome sem marca mas com a chave: o contexto do caso (pendencia de
    // entrega) basta para a visao entrar.
    const r = await ingerir(store, canal, `foto-${CHAVE}.png`, PNG, visao(porta));
    expect(r.eventos.map((e) => e.tipo)).toEqual(['documento_lido']);
    expect(r.eventos[0]!.payload).toMatchObject({ casoId: `${CHAVE}:${pend.seq}` });
    await db.close();
  });

  it('sem caso aberto e sem declaracao: marca no nome grava so documento_lido', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    const porta = haiku(SAIDA());
    const r = await ingerir(store, canal, `comprovante-${CHAVE}.jpg`, PNG, visao(porta));
    expect(r.eventos.map((e) => e.tipo)).toEqual(['documento_lido']);
    expect((r.eventos[0]!.payload as Record<string, unknown>)['casoId']).toBeUndefined();
    await db.close();
  });

  it('pedido pelo numero da nota no nome do arquivo', async () => {
    const { db, store, canal } = await novo();
    const { casoId } = await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA());
    const r = await ingerir(store, canal, 'canhoto-nota-1.png', PNG, visao(porta)); // nNF=1 no fixture
    expect(r.pedidoId).toBe(CHAVE);
    expect(r.eventos[0]!.payload).toMatchObject({ casoId });
    await db.close();
  });

  it('idempotente: o mesmo arquivo nao le o modelo nem duplica evento', async () => {
    const { db, store, canal } = await novo();
    await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA());
    await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, visao(porta));
    const r2 = await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, visao(porta));
    expect(porta.chamadas).toHaveLength(1);
    expect(r2.eventos).toHaveLength(0);
    expect((await store.eventosDoPedido(CHAVE)).filter((e) => e.tipo === 'documento_lido')).toHaveLength(1);
    await db.close();
  });

  it('declaracao chegou depois: reenvio do mesmo canhoto escreve so a conferida', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    const pend = await store.append(CHAVE, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao' });
    const casoId = `${CHAVE}:${pend.seq}`;
    const porta = haiku(SAIDA());
    await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, visao(porta)); // sem declaracao: so lido
    await store.append(CHAVE, 'status_declarado', {
      fonte: 'whatsapp_transportadora',
      campos: { status: 'entregue', previsaoEntrega: '2026-11-28' },
      dados: {},
      confianca: 0.8,
    });
    const r = await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, visao(porta));
    expect(porta.chamadas).toHaveLength(2); // a conferida nova precisou da leitura
    expect(r.eventos.map((e) => e.tipo)).toEqual(['entrega_conferida']);
    expect(r.eventos[0]!.payload).toMatchObject({ resultado: 'conferida', casoId });
    expect((await store.eventosDoPedido(CHAVE)).filter((e) => e.tipo === 'documento_lido')).toHaveLength(1);
    await db.close();
  });

  it('PDF com cara de canhoto vai a visao e nao vira doc pdf', async () => {
    const { db, store, canal } = await novo();
    const { casoId } = await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA());
    const r = await ingerir(store, canal, `comprovante-entrega-${CHAVE}.pdf`, PDF_MIN, visao(porta));
    expect(r.eventos.map((e) => e.tipo)).toEqual(['documento_lido', 'entrega_conferida']);
    expect((r.eventos[0]!.payload as Record<string, unknown>)['mimeType']).toBe('application/pdf');
    expect((await store.eventosDoPedido(CHAVE)).some((e) => e.tipo === 'pdf')).toBe(false);
    expect(await store.listarRevisao()).toHaveLength(0);
    expect(projetarCasos(await store.eventosDoPedido(CHAVE)).find((c) => c.id === casoId)).toBeDefined();
    await db.close();
  });
});

describe('T131: degradacao — comprovante identificado sem leitura vira revisao', () => {
  it('sem porta (null, undefined ou deps null): comprovante vira revisao visao_desligada', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    const nome = `comprovante-${CHAVE}.png`;
    // A identificacao e deterministica e roda sem porta: marca no nome mais
    // pedido resolvido tornam o arquivo um comprovante sujeito a politica,
    // entao a falta de visao e revisao identificada, nao 422.
    for (const deps of [{ visao: null }, { visao: { porta: null } }, visao(null)]) {
      const r = await ingerir(store, canal, nome, PNG, deps);
      expect(r.eventos).toHaveLength(0);
      expect(r.revisaoId).not.toBeNull();
    }
    const itens = await store.listarRevisao();
    expect(itens).toHaveLength(3);
    for (const i of itens) expect(i).toMatchObject({ origem: 'comprovante', motivo: 'comprovante_visao_desligada' });
    expect((await store.eventosDoPedido(CHAVE)).some((e) => e.tipo === 'documento_lido')).toBe(false);
    await db.close();
  });

  it('sem permissao do workspace: comprovante vira revisao sem chamar a visao', async () => {
    const { db, store, canal } = await novo();
    await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA());
    // Sem `permitir` na opcao cai na permissao gravada do workspace — o
    // default e negada e a midia nao sai para a inferencia.
    const r = await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, { visao: { porta } });
    expect(porta.chamadas).toHaveLength(0);
    expect(r.eventos).toHaveLength(0);
    expect(r.revisaoId).not.toBeNull();
    expect((await store.listarRevisao())[0]).toMatchObject({ origem: 'comprovante', motivo: 'comprovante_sem_permissao' });
    // A permissao gravada (a mesma chave da rota PUT) libera a leitura.
    await store.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    const r2 = await ingerir(store, canal, `comprovante-${CHAVE}-2.png`, PNG, { visao: { porta } });
    expect(r2.eventos.map((e) => e.tipo)).toContain('documento_lido');
    await db.close();
  });

  it('sem pedido pelo nome: imagem com marca vira revisao sem_pedido e nem chama a visao', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    const porta = haiku(SAIDA());
    const r = await ingerir(store, canal, 'comprovante-999.png', PNG, visao(porta));
    expect(r.eventos).toHaveLength(0);
    expect(r.revisaoId).not.toBeNull();
    expect((await store.listarRevisao())[0]).toMatchObject({ origem: 'comprovante', motivo: 'comprovante_sem_pedido' });
    expect(porta.chamadas).toHaveLength(0);
    await db.close();
  });

  it('imagem sem marca e sem contexto segue no 422', async () => {
    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    const porta = haiku(SAIDA());
    await expect(ingerir(store, canal, `foto-${CHAVE}.png`, PNG, visao(porta))).rejects.toThrow(ErroParser);
    expect(porta.chamadas).toHaveLength(0);
    await db.close();
  });

  it('o modelo diz que nao e canhoto: comprovante identificado vira revisao nao_lido', async () => {
    const { db, store, canal } = await novo();
    await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku({ ehComprovante: false, assinatura: false, dataEntrega: null, recebedor: null, ressalva: null });
    const r = await ingerir(store, canal, `comprovante-${CHAVE}.pdf`, PDF_MIN, visao(porta));
    // Identificado pelo nome, a saida "nao e canhoto" desclassifica a
    // leitura: revisao identificada com a evidencia, nunca o parse do PDF.
    expect(porta.chamadas).toHaveLength(1);
    expect(r.eventos).toHaveLength(0);
    expect(r.revisaoId).not.toBeNull();
    expect((await store.listarRevisao())[0]).toMatchObject({ origem: 'comprovante', motivo: 'comprovante_nao_lido' });
    expect((await store.eventosDoPedido(CHAVE)).some((e) => e.tipo === 'pdf')).toBe(false);
    await db.close();
  });
});

describe('T133: projecao na linha do tempo do caso', () => {
  it('documento_lido aparece como evidencia e a declaracao ganha o selo', async () => {
    const { db, store, canal } = await novo();
    const { casoId, seqDeclaracao } = await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA());
    await ingerir(store, canal, `comprovante-entrega-${CHAVE}.png`, PNG, visao(porta));

    const linha = linhaDoTempoCaso(await store.eventosDoPedido(CHAVE), casoId);
    expect(linha.map((i) => [i.tipo, i.categoria])).toEqual([
      ['pendencia_aberta', 'caso'],
      ['status_declarado', 'declaracao'],
      ['documento_lido', 'evidencia'],
      ['entrega_conferida', 'evidencia'],
    ]);
    const docId = sha256Hex(PNG);
    const lido = linha.find((i) => i.tipo === 'documento_lido')!;
    expect(lido).toMatchObject({
      docId,
      assinatura: true,
      dataEntrega: '2026-11-28',
      recebedor: 'Joao do Recebimento',
      hashes: [docId], // o hash abre a evidencia na UI
    });
    const conf = linha.find((i) => i.tipo === 'entrega_conferida')!;
    expect(conf).toMatchObject({ resultado: 'conferida', docId });
    const decl = linha.find((i) => i.categoria === 'declaracao')!;
    expect(decl).toMatchObject({ seq: seqDeclaracao, conferida: 'conferida' });
    expect(decl.divergencias).toBeUndefined();
    await db.close();
  });

  it('diverge expoe o selo e os eixos na declaracao', async () => {
    const { db, store, canal } = await novo();
    const { casoId } = await pedidoComEntregaDeclarada(store, canal, { previsaoEntrega: '2026-11-28' });
    const porta = haiku(SAIDA({ dataEntrega: '2026-11-30', ressalva: 'falta 1 volume' }));
    await ingerir(store, canal, `comprovante-${CHAVE}.png`, PNG, visao(porta));

    const linha = linhaDoTempoCaso(await store.eventosDoPedido(CHAVE), casoId);
    const decl = linha.find((i) => i.categoria === 'declaracao')!;
    expect(decl).toMatchObject({ conferida: 'diverge', divergencias: ['data_entrega', 'ressalva'] });
    expect(linha.find((i) => i.tipo === 'entrega_conferida')).toMatchObject({ resultado: 'diverge', divergencias: ['data_entrega', 'ressalva'] });
    await db.close();
  });
});

describe('T132: pecas deterministicas', () => {
  const ev = (seq: number, campos: Record<string, unknown>, dados: Record<string, unknown> = {}): Evento =>
    ({ seq, pedidoId: CHAVE, tipo: 'status_declarado', payload: { fonte: 'email_transportadora', campos, dados }, ts: '', prevHash: '', hash: '' }) as Evento;

  it('conferirEntrega: so diverge acima de um dia de diferenca', () => {
    const decl = ev(3, { previsaoEntrega: '2026-11-28' });
    expect(conferirEntrega({ dataEntrega: '2026-11-28', ressalva: null }, decl)).toEqual({ resultado: 'conferida', divergencias: [] });
    expect(conferirEntrega({ dataEntrega: '2026-11-29', ressalva: null }, decl).resultado).toBe('conferida');
    expect(conferirEntrega({ dataEntrega: '2026-11-30', ressalva: null }, decl)).toEqual({ resultado: 'diverge', divergencias: ['data_entrega'] });
    // Leitura sem data nem ressalva nao prova nada: inconclusiva, nao
    // conferida. Sem data declarada mas com data lida: eixo nao comparado.
    expect(conferirEntrega({ dataEntrega: null, ressalva: null }, decl).resultado).toBe('inconclusiva');
    expect(conferirEntrega({ dataEntrega: '2026-12-10', ressalva: null }, ev(3, {})).resultado).toBe('conferida');
  });

  it('mimeDeArquivo: extensao e magic bytes', () => {
    expect(mimeDeArquivo('canhoto.png', Buffer.from('x'))).toBe('image/png');
    expect(mimeDeArquivo('sem-ext', PNG)).toBe('image/png');
    expect(mimeDeArquivo('sem-ext', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpg')]))).toBe('image/jpeg');
    expect(mimeDeArquivo('sem-ext', Buffer.from('GIF89a'))).toBe('image/gif');
    expect(mimeDeArquivo('sem-ext', Buffer.concat([Buffer.from('RIFF\x04\x00\x00\x00'), Buffer.from('WEBPVP8 ')]))).toBe('image/webp');
    expect(mimeDeArquivo('x.pdf', Buffer.from('x'))).toBe('application/pdf');
    expect(mimeDeArquivo('sem-ext', Buffer.from('%PDF-1.7'))).toBe('application/pdf');
    expect(mimeDeArquivo('doc.xml', Buffer.from('<x/>'))).toBeNull();
    expect(mimeDeArquivo('sem-ext', Buffer.from('texto solto'))).toBeNull();
  });

  it('marcaComprovante e pedidoDoNomeArquivo', async () => {
    expect(marcaComprovante('Comprovante-Entrega_4821.PNG')).toBe(true);
    expect(marcaComprovante('canhoto.pdf')).toBe(true);
    expect(marcaComprovante('POD-77.png')).toBe(true);
    expect(marcaComprovante('danfe-4821.pdf')).toBe(false);
    expect(marcaComprovante('foto.png')).toBe(false);

    const { db, store, canal } = await novo();
    await ingerir(store, canal, 'nfe-ok.xml', readFileSync(join(FIX, 'nfe-ok.xml')));
    expect(await pedidoDoNomeArquivo(store, `x-${CHAVE}-y.png`)).toBe(CHAVE);
    expect(await pedidoDoNomeArquivo(store, 'canhoto-1.png')).toBe(CHAVE); // numero da nota
    expect(await pedidoDoNomeArquivo(store, 'canhoto-77.png')).toBeNull();
    expect(await pedidoDoNomeArquivo(store, 'foto.png')).toBeNull();
    await db.close();
  });

  it('visaoDoEnv sem chave fica desligada', () => {
    expect(visaoDoEnv({})).toMatchObject({ porta: null, modelo: MODELO_EXTRACAO_PADRAO });
    expect(visaoDoEnv({ ANTHROPIC_API_KEY: '  ' }).porta).toBeNull();
  });
});
