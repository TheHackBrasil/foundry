// Teste de integracao do core (spec 0004): parsers, ledger append-only,
// divergencia->tarefa, audit tamper, rotas, simulate, anchor offline.
// Banco: PGlite em memoria (Postgres real, trigger funciona de verdade).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GENESIS_HASH, hashEvento } from '../shared/chain.js';
import { raizMerkle } from '../shared/merkle.js';
import { buildServer } from './index.js';
import { ErroMandato, executarMandato } from './mandatos.js';
import { createLiteDb } from './db.js';
import { parseNFe } from './ingest/nfe.js';
import { parseCTe } from './ingest/cte.js';
import { parseEventoNFe } from './ingest/eventos.js';
import { parseCsv } from './ingest/csv.js';
import type { LedgerStore } from './store.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const ler = (f: string): string => readFileSync(join(FIX, f), 'utf8');
const CHAVE = '35260123456789000123550010000000011000000019';
const TEXTO_CCE = 'O endereco de entrega consta Rua das Acacias 100; o correto e Rua das Acacias 1000';
// Texto que o parser antigo transformava em atraso: tem data e a palavra "atraso".
const TEXTO_CCE_COM_DATA = 'Nova previsao de entrega: 25/01/2026 em razao de atraso na expedicao';

// A CC-e do corpus tem texto sem data; este helper troca o texto da correcao.
const cceComTexto = (texto: string): string =>
  ler('cce-correcao.xml').replace(/<xCorrecao>.*<\/xCorrecao>/, `<xCorrecao>${texto}</xCorrecao>`);

// Evento de insucesso na entrega do CT-e (110190), sintetico, ligado a NF-e
// do corpus. R-006: e tentativa de entrega que falhou, nao atraso.
const INSUCESSO_CTE = `<?xml version="1.0" encoding="UTF-8"?>
<procEventoCTe xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00">
  <eventoCTe versao="4.00">
    <infEvento Id="ID11019035260155566677000188570010000000021000000025001">
      <cOrgao>35</cOrgao><tpAmb>2</tpAmb><CNPJ>55566677000188</CNPJ>
      <chCTe>35260155566677000188570010000000021000000025</chCTe>
      <dhEvento>2026-01-22T15:00:00-03:00</dhEvento>
      <tpEvento>110190</tpEvento><nSeqEvento>1</nSeqEvento>
      <detEvento versaoEvento="4.00"><evIECTe>
        <descEvento>Insucesso na Entrega do CT-e</descEvento>
        <dhTentativaEntrega>2026-01-22T14:30:00-03:00</dhTentativaEntrega>
        <tpMotivo>1</tpMotivo>
        <infEntrega><chNFe>${CHAVE}</chNFe></infEntrega>
      </evIECTe></detEvento>
    </infEvento>
  </eventoCTe>
</procEventoCTe>`;

interface Projecao {
  pedido: { campos: Record<string, unknown> };
  versoes: Array<{ fonte: string }>;
  divergencias: Array<{ campo: string; fonteA: string; fonteB: string; valorA: unknown; valorB: unknown }>;
  tarefas: Array<{ parte: string; titulo: string; detalhe: string; divergencia: { campo: string } }>;
}

describe('parsers', () => {
  it('NF-e -> chave 44, emitente, destinatario, itens, peso, data', () => {
    const d = parseNFe(ler('nfe-ok.xml'));
    expect(d.pedidoId).toBe(CHAVE);
    expect(d.dados['emitente']).toEqual({ cnpj: '12345678000123', nome: 'Fornecedor Ficticio Ltda' });
    expect((d.dados['itens'] as unknown[]).length).toBe(2);
    expect(d.campos.pesoTotal).toBe(510);
    expect(d.campos.volumes).toBe(10);
    // NF-e nao carrega promessa de entrega: a emissao fica em dados, nao em campos.
    expect(d.campos.previsaoEntrega).toBeUndefined();
    expect(d.dados['dataEmissao']).toBe('2026-01-20T10:00:00-03:00');
  });

  it('CT-e vincula ao pedido pela chave NF-e', () => {
    const d = parseCTe(ler('cte-ok.xml'));
    expect(d.pedidoId).toBe(CHAVE);
    expect(d.campos.pesoTotal).toBe(520);
    expect(d.campos.volumes).toBe(12);
  });

  it('CC-e vira evento de correcao, sem declarar campo de atraso', () => {
    const d = parseEventoNFe(ler('cce-correcao.xml'));
    expect(d.docTipo).toBe('cce');
    expect(d.pedidoId).toBe(CHAVE);
    expect(d.campos.previsaoEntrega).toBeUndefined();
    expect(d.campos.status).toBeUndefined();
    expect(d.dados['correcao']).toContain('Acacias');
  });

  it.each([
    ['data DD/MM/AAAA e palavra atraso', TEXTO_CCE_COM_DATA],
    ['data ISO', 'Previsao de entrega corrigida para 2026-01-25'],
    ['adiamento', 'Entrega adiada por reagendamento da doca'],
    ['postergacao', 'Coleta postergada a pedido do cliente'],
  ])('CC-e com texto de %s nao produz previsaoEntrega nem status (R-006)', (_nome, texto) => {
    const d = parseEventoNFe(cceComTexto(texto));
    expect(d.campos).toEqual({});
    expect(d.dados['correcao']).toBe(texto);
    expect(d.dados).not.toHaveProperty('novaData');
  });

  it('cancelamento vira status cancelada', () => {
    const d = parseEventoNFe(ler('cancelamento.xml'));
    expect(d.docTipo).toBe('cancelamento');
    expect(d.campos.status).toBe('cancelada');
  });

  it('CSV: uma linha vira doc planilha', () => {
    const docs = parseCsv(ler('planilha.csv'));
    expect(docs).toHaveLength(1);
    expect(docs[0]!.pedidoId).toBe(CHAVE);
    expect(docs[0]!.campos.previsaoEntrega).toBe('2026-01-25');
  });

  it('XML malformado e XML fora de schema viram ErroParser', () => {
    expect(() => parseNFe('<quebrado')).toThrowError(/NF-e/);
    expect(() => parseNFe(ler('invalido.xml'))).toThrowError(/infNFe/);
  });
});

// A seed e somente leitura pela API (P-010): os envios dos testes caem numa
// sessao fixa, e o que precisa estar na seed entra pelo store dela.
const WS = '00000000-0000-4000-8000-00000000a001';

describe('ledger + api (PGlite)', () => {
  let app: Awaited<ReturnType<typeof buildServer>>['app'];
  let store: LedgerStore;
  let seed: LedgerStore;

  beforeAll(async () => {
    const r = await buildServer(await createLiteDb(), { workspacePadrao: WS });
    app = r.app;
    seed = r.store;
    store = r.store.paraWorkspace(WS);
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it('POST /api/ingest NF-e cria pedido e cadeia com genesis', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'nfe-ok.xml', conteudo: ler('nfe-ok.xml') },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { pedidoId: string; eventos: number };
    expect(body.pedidoId).toBe(CHAVE);
    const evs = await store.eventosDoPedido(CHAVE);
    expect(evs[0]!.prevHash).toBe(GENESIS_HASH);
    expect(evs[0]!.seq).toBe(1);
  });

  it('CT-e gera divergencia de peso/volumes e tarefas propagadas', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'cte-ok.xml', conteudo: ler('cte-ok.xml') },
    });
    expect(res.statusCode).toBe(200);
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as {
      divergencias: Array<{ campo: string }>;
      tarefas: Array<{ parte: string }>;
    };
    // CT-e autorizado nao prova movimento: diverge so no fisico conferido na coleta.
    expect(proj.divergencias.map((d) => d.campo).sort()).toEqual(['pesoTotal', 'volumes'].sort());
    expect(proj.tarefas.length).toBeGreaterThan(0);
    expect(new Set(proj.tarefas.map((t) => t.parte))).toContain('transportadora');
  });

  it('CC-e entra no ledger como evento informativo, sem divergencia nem tarefa (R-006)', async () => {
    const antes = await store.eventosDoPedido(CHAVE);
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'cce-correcao.xml', conteudo: ler('cce-correcao.xml') },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { eventos: number }).eventos).toBe(1);

    const depois = await store.eventosDoPedido(CHAVE);
    expect(depois).toHaveLength(antes.length + 1);
    const ev = depois.at(-1)!;
    expect(ev.tipo).toBe('cce');
    expect(ev.payload['campos']).toEqual({});
    expect((ev.payload['dados'] as { correcao: string }).correcao).toBe(TEXTO_CCE);

    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as Projecao;
    expect(proj.versoes.map((v) => v.fonte)).toEqual(['nfe', 'cte', 'cce']);
    expect(proj.divergencias.filter((d) => d.campo === 'previsaoEntrega')).toEqual([]);
    expect(proj.tarefas.filter((t) => t.divergencia.campo === 'previsaoEntrega')).toEqual([]);
    // NF-e e CT-e nao carregam promessa de entrega nem prova de movimento:
    // sem planilha ou declaracao, o pedido nao tem previsao nenhuma.
    expect(proj.pedido.campos['previsaoEntrega']).toBeUndefined();
    expect(proj.pedido.campos['status']).toBe('emitida');
  });

  it('evento 110190 do CT-e (insucesso na entrega) nao vira atraso: 422 e nada gravado (R-006)', async () => {
    const antes = await store.eventosDoPedido(CHAVE);
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'insucesso-entrega.xml', conteudo: INSUCESSO_CTE },
    });
    expect(res.statusCode).toBe(422);
    expect((res.json() as { tipo: string }).tipo).toBe('parser');
    expect(await store.eventosDoPedido(CHAVE)).toHaveLength(antes.length);
  });

  it('planilha com data nova gera a divergencia de data e as 5 tarefas, uma por parte', async () => {
    // A promessa original honesta: a transportadora confirmou 20/01 por
    // e-mail. A divergencia de data nasce quando a planilha diz outra coisa —
    // nunca da data de emissao da NF-e, que nao e promessa de entrega.
    await store.append(CHAVE, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { previsaoEntrega: '2026-01-20' },
      dados: { origem: 'confirmacao_inicial' },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'planilha.csv', conteudo: ler('planilha.csv') },
    });
    expect(res.statusCode).toBe(200);

    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as Projecao;
    // A planilha tambem diverge em peso, volumes e status: filtra pelo campo de data.
    expect(proj.divergencias.filter((d) => d.campo === 'previsaoEntrega')).toEqual([
      { campo: 'previsaoEntrega', fonteA: 'email_transportadora', fonteB: 'planilha', valorA: '2026-01-20', valorB: '2026-01-25' },
    ]);
    const deData = proj.tarefas.filter((t) => t.divergencia.campo === 'previsaoEntrega');
    expect(deData.map((t) => t.parte)).toEqual(['transportadora', 'cd', 'fiscal', 'financeiro', 'fornecedor']);
    expect(proj.versoes.map((v) => v.fonte)).toEqual(['nfe', 'cte', 'cce', 'email_transportadora', 'planilha']);

    const fiscal = deData.find((t) => t.parte === 'fiscal')!;
    expect(fiscal.titulo).toBe('Conferir se o atraso exige ação fiscal');
    expect(fiscal.detalhe).toBe(
      'A previsão passou de 20/01/2026 para 25/01/2026. O cancelamento da NF-e só cabe em até 24 h e sem circulação da mercadoria, e a CC-e não corrige data de saída.',
    );
  });

  it('detalhes das tarefas saem com data brasileira, status legivel e acentos', async () => {
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as Projecao;
    const detalhes = proj.tarefas.map((t) => t.detalhe);
    expect(detalhes).toContain('Previsão divergente: resposta da transportadora diz 20/01/2026, planilha diz 25/01/2026.');
    expect(detalhes).toContain('Status divergente: NF-e diz Emitida, planilha diz Atrasada.');
    for (const t of proj.tarefas) {
      expect(t.detalhe).not.toMatch(/\d{4}-\d{2}-\d{2}|\w_\w|\b(nfe|cte|cce)\b/);
    }
  });

  it('.eml desembrulha anexo XML e joga no mesmo pipeline', async () => {
    const eml = readFileSync(join(FIX, 'email-nfe.eml'));
    const r = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'email-nfe.eml', conteudoBase64: eml.toString('base64') },
    });
    const body = r.json() as { ok: boolean; pedidoId: string | null; docs: number };
    expect(body.ok).toBe(true);
    expect(body.pedidoId).toBe(CHAVE);
    expect(body.docs).toBe(1); // o anexo vira doc; idempotente, sem evento novo
  });

  it('reingestao identica e no-op (idempotente)', async () => {
    const antes = (await store.eventosDoPedido(CHAVE)).length;
    await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'nfe-ok.xml', conteudo: ler('nfe-ok.xml') },
    });
    expect((await store.eventosDoPedido(CHAVE)).length).toBe(antes);
  });


  it('POST /api/notificar grava o texto editado exato e deduplica operacaoId', async () => {
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as {
      totalEventos: number;
    };
    const mensagem = 'Texto editado pelo analista: confirmar coleta com o CD hoje às 16h.';
    const operacaoId = 'op-teste-texto-editado-01';
    const payload = {
      pedidoId: CHAVE,
      parte: 'transportadora',
      campo: 'previsaoEntrega',
      mensagem,
      versao: proj.totalEventos,
      operacaoId,
    };
    const res = await app.inject({ method: 'POST', url: '/api/notificar', payload });
    expect(res.statusCode).toBe(200);
    const corpo = res.json() as { repetida: boolean; mensagem?: string; versao?: number };
    expect(corpo.repetida).toBe(false);
    expect(corpo.mensagem).toBe(mensagem);
    expect(corpo.versao).toBe(proj.totalEventos);

    const eventos = await store.eventosDoPedido(CHAVE);
    const gravadas = eventos.filter((ev) => ev.tipo === 'notificacao' && (ev.payload as { operacaoId?: string }).operacaoId === operacaoId);
    expect(gravadas).toHaveLength(1);
    expect((gravadas[0]!.payload as { mensagem?: string }).mensagem).toBe(mensagem);
    const intencoes = eventos.filter((ev) => ev.tipo === 'notificacao_intencao' && ev.payload['operacaoId'] === operacaoId);
    expect(intencoes).toHaveLength(1);
    expect(intencoes[0]!.payload['mensagem']).toBe(mensagem);
    expect(intencoes[0]!.payload['estado']).toBe('pendente');

    const repetida = await app.inject({ method: 'POST', url: '/api/notificar', payload });
    expect(repetida.statusCode).toBe(200);
    expect((repetida.json() as { repetida: boolean }).repetida).toBe(true);
    const depois = await store.eventosDoPedido(CHAVE);
    expect(
      depois.filter((ev) => ev.tipo === 'notificacao' && (ev.payload as { operacaoId?: string }).operacaoId === operacaoId),
    ).toHaveLength(1);

    const projAtual = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as {
      totalEventos: number;
    };
    const novoAto = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...payload, versao: projAtual.totalEventos, operacaoId: 'op-teste-texto-editado-02' },
    });
    expect(novoAto.statusCode).toBe(200);
    expect((novoAto.json() as { repetida: boolean }).repetida).toBe(false);
  });

  it('operacaoId reutilizado com carga divergente responde 409 operacao_conflitante (A/B)', async () => {
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as {
      totalEventos: number;
    };
    const operacaoId = 'op-teste-conflito-ab-001';
    const base = {
      pedidoId: CHAVE,
      parte: 'transportadora',
      campo: 'previsaoEntrega',
      mensagem: 'carga original da decisão humana',
      versao: proj.totalEventos,
      operacaoId,
    };
    const primeiro = await app.inject({ method: 'POST', url: '/api/notificar', payload: base });
    expect(primeiro.statusCode).toBe(200);

    // A: retry da MESMA carga continua idempotente mesmo depois da versão andar.
    const repetida = await app.inject({ method: 'POST', url: '/api/notificar', payload: base });
    expect(repetida.statusCode).toBe(200);
    expect((repetida.json() as { repetida: boolean }).repetida).toBe(true);

    // B: mesmo operacaoId com texto divergente e conflito, nunca sucesso.
    const textoDivergente = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...base, mensagem: 'texto divergente do aprovado' },
    });
    expect(textoDivergente.statusCode).toBe(409);
    expect((textoDivergente.json() as { codigo: string }).codigo).toBe('operacao_conflitante');

    const parteDivergente = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...base, parte: 'cd' },
    });
    expect(parteDivergente.statusCode).toBe(409);
    expect((parteDivergente.json() as { codigo: string }).codigo).toBe('operacao_conflitante');

    const versaoDivergente = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...base, versao: proj.totalEventos + 99 },
    });
    expect(versaoDivergente.statusCode).toBe(409);
    expect((versaoDivergente.json() as { codigo: string }).codigo).toBe('operacao_conflitante');

    // Nenhum efeito extra: continua existindo uma unica notificacao da operacao.
    const eventos = await store.eventosDoPedido(CHAVE);
    expect(
      eventos.filter((ev) => ev.tipo === 'notificacao' && (ev.payload as { operacaoId?: string }).operacaoId === operacaoId),
    ).toHaveLength(1);
  });

  it('revogação de intenção pendente impede retomada da mesma operação', async () => {
    const operacaoId = 'op-teste-revogada-0001';
    await store.append(CHAVE, 'notificacao_intencao', {
      operacaoId,
      parte: 'transportadora',
      campo: 'previsaoEntrega',
      mensagem: 'texto pendente de execução',
      versaoObservada: 1,
      estado: 'pendente',
    });
    const rev = await app.inject({
      method: 'POST',
      url: '/api/notificar/revogar',
      payload: { pedidoId: CHAVE, operacaoId, motivo: 'analista desistiu antes do efeito' },
    });
    expect(rev.statusCode).toBe(200);
    const repetirRevogacao = await app.inject({
      method: 'POST',
      url: '/api/notificar/revogar',
      payload: { pedidoId: CHAVE, operacaoId },
    });
    expect(repetirRevogacao.statusCode).toBe(200);
    expect((repetirRevogacao.json() as { repetida?: boolean }).repetida).toBe(true);
    const retomar = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { pedidoId: CHAVE, parte: 'transportadora', mensagem: 'texto pendente de execução', operacaoId },
    });
    expect(retomar.statusCode).toBe(409);
    expect((retomar.json() as { codigo?: string }).codigo).toBe('aprovacao_revogada');
  });

  it('mandato clássico notificar recusa efeito direto com erro estruturado e não grava intenção', async () => {
    const antes = await store.eventosDoPedido(CHAVE);
    const erro = await executarMandato(
      store,
      'avise a transportadora',
      { acao: 'notificar', filtros: { parte: 'transportadora' } },
      { maxAlvos: 5, pedidoIdPadrao: CHAVE },
    ).then(
      () => null,
      (err: unknown) => err,
    );
    expect(erro).toBeInstanceOf(ErroMandato);
    expect((erro as ErroMandato).motivo).toBe('efeito_direto_descontinuado');
    expect((erro as ErroMandato).message).toContain('revisão humana');
    const depois = await store.eventosDoPedido(CHAVE);
    const novos = depois.slice(antes.length);
    expect(novos.filter((ev) => ev.tipo === 'notificacao' || ev.tipo === 'notificacao_intencao')).toHaveLength(0);
  });

  it('POST /api/notificar exige operacaoId no fluxo editável e nova decisão usa nova operação', async () => {
    const semOperacao = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { pedidoId: CHAVE, parte: 'transportadora', mensagem: 'texto editado com operação ausente' },
    });
    expect(semOperacao.statusCode).toBe(400);
    expect((semOperacao.json() as { codigo?: string }).codigo).toBe('operacao_obrigatoria');

    const operacaoId = 'op-teste-retry-sem-efeito';
    const payload = { pedidoId: CHAVE, parte: 'cd', mensagem: 'texto editado para retry seguro', operacaoId };
    const primeira = await app.inject({ method: 'POST', url: '/api/notificar', payload });
    expect(primeira.statusCode).toBe(200);
    expect((primeira.json() as { status?: string; motivo?: string }).status).toBe('nao_entregue');
    expect((primeira.json() as { motivo?: string }).motivo).toBe('desligado');

    const retry = await app.inject({ method: 'POST', url: '/api/notificar', payload });
    expect(retry.statusCode).toBe(200);
    expect((retry.json() as { repetida?: boolean }).repetida).toBe(true);
    const recibos = (await store.eventosDoPedido(CHAVE)).filter(
      (ev) => ev.tipo === 'notificacao' && (ev.payload as { operacaoId?: string }).operacaoId === operacaoId,
    );
    expect(recibos).toHaveLength(1);

    const novaDecisao = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: { ...payload, operacaoId: 'op-teste-retry-sem-efeito-nova' },
    });
    expect(novaDecisao.statusCode).toBe(200);
    expect((novaDecisao.json() as { repetida?: boolean }).repetida).toBe(false);
  });

  it('POST /api/notificar rejeita texto inválido e versão obsoleta', async () => {
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as {
      totalEventos: number;
    };
    for (const mensagem of ['', 'x'.repeat(301), 'com\u0001controle']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/notificar',
        payload: { pedidoId: CHAVE, parte: 'transportadora', mensagem, operacaoId: 'op-teste-texto-invalido' },
      });
      expect(res.statusCode).toBe(422);
    }
    const obsoleta = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: {
        pedidoId: CHAVE,
        parte: 'transportadora',
        mensagem: 'texto válido',
        versao: Math.max(0, proj.totalEventos - 1),
        operacaoId: 'op-teste-versao-invalida',
      },
    });
    expect(obsoleta.statusCode).toBe(409);
    expect((obsoleta.json() as { codigo?: string }).codigo).toBe('versao_obsoleta');
  });

  it('versao_obsoleta não grava intenção; revisão explícita confirma em operação :r1 com texto exato', async () => {
    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as {
      totalEventos: number;
    };
    const mensagem = 'Revisão humana após autofork: conferir coleta às 16h com atenção.\nSegunda linha exata.';
    const operacaoBase = 'op-teste-autofork-revisao';
    const operacaoRevisada = `${operacaoBase}:r1`;
    const obsoleta = await app.inject({
      method: 'POST',
      url: '/api/notificar',
      payload: {
        pedidoId: CHAVE,
        parte: 'transportadora',
        campo: 'previsaoEntrega',
        mensagem,
        versao: Math.max(0, proj.totalEventos - 1),
        operacaoId: operacaoBase,
      },
    });
    expect(obsoleta.statusCode).toBe(409);
    expect((obsoleta.json() as { codigo?: string; versaoAtual?: number }).codigo).toBe('versao_obsoleta');
    expect((obsoleta.json() as { versaoAtual?: number }).versaoAtual).toBe(proj.totalEventos);
    expect(
      (await store.eventosDoPedido(CHAVE)).filter(
        (ev) => ev.tipo === 'notificacao_intencao' && ev.payload['operacaoId'] === operacaoBase,
      ),
    ).toHaveLength(0);

    const payloadRevisado = {
      pedidoId: CHAVE,
      parte: 'transportadora',
      campo: 'previsaoEntrega',
      mensagem,
      versao: proj.totalEventos,
      operacaoId: operacaoRevisada,
    };
    const confirmada = await app.inject({ method: 'POST', url: '/api/notificar', payload: payloadRevisado });
    expect(confirmada.statusCode).toBe(200);
    expect((confirmada.json() as { repetida?: boolean; mensagem?: string }).repetida).toBe(false);
    expect((confirmada.json() as { mensagem?: string }).mensagem).toBe(mensagem);

    const repetida = await app.inject({ method: 'POST', url: '/api/notificar', payload: payloadRevisado });
    expect(repetida.statusCode).toBe(200);
    expect((repetida.json() as { repetida?: boolean }).repetida).toBe(true);

    // Carga divergente com o mesmo operacaoId já tem prova A/B no teste de
    // conflito acima; aqui o foco é a recuperação de versão sem gastar cota
    // real do rate limit do endpoint.
    const eventos = await store.eventosDoPedido(CHAVE);
    const intencoes = eventos.filter((ev) => ev.tipo === 'notificacao_intencao' && ev.payload['operacaoId'] === operacaoRevisada);
    const recibos = eventos.filter((ev) => ev.tipo === 'notificacao' && ev.payload['operacaoId'] === operacaoRevisada);
    expect(intencoes).toHaveLength(1);
    expect(recibos).toHaveLength(1);
    expect(intencoes[0]!.payload['mensagem']).toBe(mensagem);
    expect(recibos[0]!.payload['mensagem']).toBe(mensagem);
  });

  it('CT-e sem pedido vai para fila de revisao, nao 500', async () => {
    const cteOrfao = ler('cte-ok.xml').replaceAll(CHAVE, '35260100000000000100550010000099991000099991');
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'orfao.xml', conteudo: cteOrfao },
    });
    expect(res.statusCode).toBe(200);
    const revisao = (await app.inject({ method: 'GET', url: '/api/revisao' })).json() as {
      itens: Array<{ motivo: string }>;
    };
    expect(revisao.itens.some((i) => i.motivo === 'pedido_desconhecido')).toBe(true);
  });

  it('XML invalido responde 422 explicito', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'invalido.xml', conteudo: ler('invalido.xml') },
    });
    expect(res.statusCode).toBe(422);
    expect((res.json() as { erro: string }).erro).toContain('XML');
  });

  it('XLSX e XLS respondem 422 pedindo CSV, sem ler o arquivo (D-028)', async () => {
    for (const nome of ['planilha.xlsx', 'planilha.XLS']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/ingest',
        payload: { nome, conteudoBase64: Buffer.from('PK\u0003\u0004 conteudo qualquer').toString('base64') },
      });
      expect(res.statusCode).toBe(422);
      const body = res.json() as { erro: string; tipo: string };
      expect(body.tipo).toBe('parser');
      expect(body.erro).toContain('exporte a planilha como CSV');
      expect(body.erro).toMatch(/nao suportad/);
    }
  });

  it('trigger do banco rejeita UPDATE e DELETE em events', async () => {
    const db = (store as unknown as { db: { query: (s: string) => Promise<unknown> } }).db;
    await expect(db.query(`UPDATE events SET tipo='x' WHERE pedido_id='${CHAVE}'`)).rejects.toThrow();
    await expect(db.query(`DELETE FROM events WHERE pedido_id='${CHAVE}'`)).rejects.toThrow();
  });

  it('trigger do banco rejeita TRUNCATE em events (T224)', async () => {
    const db = (store as unknown as { db: { query: (s: string) => Promise<unknown> } }).db;
    await expect(db.query('TRUNCATE events')).rejects.toThrow(/append-only/);
    expect((await store.eventosDoPedido(CHAVE)).length).toBeGreaterThan(0);
  });

  it('bypass da trigger e pego pelo audit nomeando o evento', async () => {
    const db = (store as unknown as { db: { query: (s: string, p?: unknown[]) => Promise<unknown> } }).db;
    await db.query('ALTER TABLE events DISABLE TRIGGER ALL');
    await db.query(`UPDATE events SET payload = '{"fonte":"nfe","adulterado":true}' WHERE pedido_id='${CHAVE}' AND seq=1`);
    await db.query('ALTER TABLE events ENABLE TRIGGER ALL');
    const res = await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}/audit` });
    const audit = res.json() as { valida: boolean; indiceFalha: number | null; eventoFalha: { seq: number } | null };
    expect(audit.valida).toBe(false);
    expect(audit.eventoFalha?.seq).toBe(1);
    // Restaura o evento correto para os proximos testes
    await db.query('ALTER TABLE events DISABLE TRIGGER ALL');
    await db.query(
      `DELETE FROM events WHERE pedido_id='${CHAVE}'`,
    );
    await db.query('ALTER TABLE events ENABLE TRIGGER ALL');
    await app.inject({ method: 'POST', url: '/api/ingest', payload: { nome: 'nfe-ok.xml', conteudo: ler('nfe-ok.xml') } });
  });

  it('audit de cadeia integra retorna valida', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}/audit` });
    expect((res.json() as { valida: boolean }).valida).toBe(true);
  });

  it('eventos novos pos-ancoragem nao invalidam rootConfere', async () => {
    const pedido = 'pedido-ancora-cresce';
    await store.append(pedido, 'nfe', { fonte: 'nfe' });
    await store.append(pedido, 'cte', { fonte: 'cte' });
    const pre = await store.eventosDoPedido(pedido);
    await store.append(pedido, 'ancora', { root: raizMerkle(pre.map((e) => e.hash)) });
    await store.append(pedido, 'planilha', { fonte: 'planilha' });
    const res = await app.inject({ method: 'GET', url: `/api/pedidos/${pedido}/audit` });
    const audit = res.json() as {
      rootConfere: boolean | null;
      eventosAncorados: number | null;
      rootHistorico: string | null;
      ancora: { root: string } | null;
    };
    expect(audit.rootConfere).toBe(true);
    expect(audit.eventosAncorados).toBe(2);
    expect(audit.rootHistorico).toBe(audit.ancora?.root);
  });

  it('rescrever cadeia inteira engana o hash mas nao a ancora', async () => {
    // O ataque que a ancora existe pra pegar: dono do banco adultera o
    // payload E recomputa hash/prev_hash, deixando a cadeia autoconsis-
    // tente (valida=true). rootHistorico diverge do root ancorado.
    const pedido = 'pedido-ancora-tamper';
    await store.append(pedido, 'nfe', { fonte: 'nfe' });
    const pre = await store.eventosDoPedido(pedido);
    await store.append(pedido, 'ancora', { root: raizMerkle(pre.map((e) => e.hash)) });
    const evs = await store.eventosDoPedido(pedido);
    const h1 = hashEvento(
      { pedidoId: pedido, tipo: 'nfe', payload: { adulterado: true }, ts: evs[0]!.ts },
      evs[0]!.prevHash,
    );
    const h2 = hashEvento(
      { pedidoId: pedido, tipo: 'ancora', payload: evs[1]!.payload, ts: evs[1]!.ts },
      h1,
    );
    const db = (store as unknown as { db: { query: (s: string) => Promise<unknown> } }).db;
    await db.query('ALTER TABLE events DISABLE TRIGGER ALL');
    await db.query(
      `UPDATE events SET payload='{"adulterado":true}', hash='${h1}' WHERE pedido_id='${pedido}' AND seq=1`,
    );
    await db.query(
      `UPDATE events SET prev_hash='${h1}', hash='${h2}' WHERE pedido_id='${pedido}' AND seq=2`,
    );
    await db.query('ALTER TABLE events ENABLE TRIGGER ALL');
    const audit = (await app.inject({ method: 'GET', url: `/api/pedidos/${pedido}/audit` })).json() as {
      valida: boolean;
      rootConfere: boolean | null;
    };
    expect(audit.valida).toBe(true);
    expect(audit.rootConfere).toBe(false);
  });

  it('POST /api/simulate devolve tarefas sem gravar', async () => {
    // A simulacao diverge da previsao declarada por alguma fonte. A cadeia
    // aqui so tem a NF-e (recomecada no teste de adulteracao) e ela nao
    // carrega promessa de data: sem uma declaracao, nao ha com o que divergir.
    await store.append(CHAVE, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { previsaoEntrega: '2026-01-20' },
      dados: { origem: 'confirmacao_inicial' },
    });
    const antes = (await store.eventosDoPedido(CHAVE)).length;
    const res = await app.inject({
      method: 'POST',
      url: '/api/simulate',
      payload: { pedidoId: CHAVE, campos: { previsaoEntrega: '2026-02-01' } },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      simulacao: boolean;
      tarefas: unknown[];
      divergencias: Array<{ campo: string; valorA: unknown; valorB: unknown; fonteB: string }>;
    };
    expect(body.simulacao).toBe(true);
    expect(body.divergencias[0]).toMatchObject({
      campo: 'previsaoEntrega',
      valorA: '2026-01-20',
      valorB: '2026-02-01',
      fonteB: 'manual',
    });
    expect(body.tarefas.length).toBe(5);
    expect((await store.eventosDoPedido(CHAVE)).length).toBe(antes);
  });

  it('POST /api/anchor sem config devolve 503 com motivo declarado', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/anchor',
      payload: { pedidoId: CHAVE },
    });
    expect(res.statusCode).toBe(503);
    const body = res.json() as { ok: boolean; motivo: string; root: string };
    expect(body.ok).toBe(false);
    expect(body.motivo).toContain('nao configurada');
    expect(body.root).toMatch(/^[0-9a-f]{64}$/);
  });

  it('GET /api/pedidos lista o pedido', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/pedidos' });
    const body = res.json() as { pedidos: Array<{ pedidoId: string }> };
    expect(body.pedidos.map((p) => p.pedidoId)).toContain(CHAVE);
  });

  it('GET /api/versoes devolve linha do tempo', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}/versoes` });
    expect((res.json() as { versoes: unknown[] }).versoes.length).toBeGreaterThanOrEqual(1);
  });

  it('isola pedidos por cookie de sessao e compartilha a seed', async () => {
    const wsA = '11111111-1111-4111-8111-111111111111';
    const wsB = '22222222-2222-4222-8222-222222222222';
    const pedidoSessao = 'pedido-so-da-sessao-a';
    const pedidoSeed = 'pedido-da-seed';
    await store.paraWorkspace(wsA).append(pedidoSessao, 'nfe', { fonte: 'nfe' });
    await seed.append(pedidoSeed, 'nfe', { fonte: 'nfe' });

    const cookieA = { cookie: `foundry_ws=${wsA}` };
    const cookieB = { cookie: `foundry_ws=${wsB}` };

    // A ve o proprio pedido e o pedido da seed; B nao ve o da sessao A.
    const listaA = (await app.inject({ method: 'GET', url: '/api/pedidos', headers: cookieA }))
      .json() as { pedidos: Array<{ pedidoId: string; workspaceId: string }> };
    const listaB = (await app.inject({ method: 'GET', url: '/api/pedidos', headers: cookieB }))
      .json() as { pedidos: Array<{ pedidoId: string; workspaceId: string }> };

    expect(listaA.pedidos.map((p) => p.pedidoId)).toContain(pedidoSessao);
    expect(listaA.pedidos.map((p) => p.pedidoId)).toContain(pedidoSeed); // seed compartilhado
    expect(listaB.pedidos.map((p) => p.pedidoId)).toContain(pedidoSeed); // seed compartilhado
    expect(listaB.pedidos.map((p) => p.pedidoId)).not.toContain(pedidoSessao);

    const getB = await app.inject({ method: 'GET', url: `/api/pedidos/${pedidoSessao}`, headers: cookieB });
    expect(getB.statusCode).toBe(404);
    const getA = await app.inject({ method: 'GET', url: `/api/pedidos/${pedidoSessao}`, headers: cookieA });
    expect(getA.statusCode).toBe(200);
  });

  it('emite cookie foundry_ws quando ausente e respeita um valido', async () => {
    const sem = await app.inject({ method: 'GET', url: '/api/pedidos' });
    expect(String(sem.headers['set-cookie'])).toContain('foundry_ws=');
    expect(String(sem.headers['set-cookie'])).toContain('HttpOnly');

    const ws = '33333333-3333-4333-8333-333333333333';
    const com = await app.inject({
      method: 'GET',
      url: '/api/pedidos',
      headers: { cookie: `foundry_ws=${ws}` },
    });
    expect(com.headers['set-cookie']).toBeUndefined();
  });
});

describe('CC-e com texto de data nao vira atraso (R-006, D-020)', () => {
  let app: Awaited<ReturnType<typeof buildServer>>['app'];

  beforeAll(async () => {
    app = (await buildServer(await createLiteDb(), { workspacePadrao: '00000000-0000-4000-8000-00000000a002' })).app;
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it('data e palavra atraso no texto: so o evento informativo, sem divergencia, tarefa nem status atrasada', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'nfe-ok.xml', conteudo: ler('nfe-ok.xml') },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: { nome: 'cce-com-data.xml', conteudo: cceComTexto(TEXTO_CCE_COM_DATA) },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { eventos: number }).eventos).toBe(1);

    const proj = (await app.inject({ method: 'GET', url: `/api/pedidos/${CHAVE}` })).json() as Projecao;
    expect(proj.versoes.map((v) => v.fonte)).toEqual(['nfe', 'cce']);
    expect(proj.divergencias).toEqual([]);
    expect(proj.tarefas).toEqual([]);
    expect(proj.pedido.campos).toEqual({
      pesoTotal: 510,
      volumes: 10,
      status: 'emitida',
    });
  });
});

// Spec 0019, T016 (RF13/RF14): as contagens consolidadas e o agrupamento
// do caso principal saem da mesma projecao — excecoes* contam identidades
// canonicas, casos* contam ocorrencias.
describe('spec 0019: contagens consolidadas e agrupamento do caso', () => {
  let app: Awaited<ReturnType<typeof buildServer>>['app'];
  const WS = '00000000-0000-4000-8000-00000000b016';
  beforeAll(async () => {
    app = (await buildServer(await createLiteDb(), { workspacePadrao: WS })).app;
    await app.inject({ method: 'POST', url: '/api/ingest', payload: { nome: 'nfe-ok.xml', conteudo: ler('nfe-ok.xml') } });
    await app.inject({ method: 'POST', url: '/api/ingest', payload: { nome: 'cte-ok.xml', conteudo: ler('cte-ok.xml') } });
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /api/metricas distingue ocorrencias (casos*) de identidades (excecoes*)', async () => {
    const m = (await app.inject({ method: 'GET', url: '/api/metricas' })).json() as {
      metricas: { casosAbertos: number; excecoesTotal?: number; excecoesAbertas?: number };
    };
    // nfe + cte divergem em pesoTotal e volumes: 2 casos, 2 excecoes.
    expect(m.metricas.casosAbertos).toBe(2);
    expect(m.metricas.excecoesTotal).toBe(2);
    expect(m.metricas.excecoesAbertas).toBe(2);
  });

  it('GET /api/casos expoe o agrupamento da excecao em cada caso', async () => {
    const body = (await app.inject({ method: 'GET', url: '/api/casos' })).json() as {
      casos: Array<{ id: string; excecao?: { identidade: string; principalId: string; ocorrencias: number; recorrencias: number; exigeAcao: boolean } }>;
    };
    expect(body.casos.length).toBe(2);
    for (const c of body.casos) {
      expect(c.excecao).toBeDefined();
      expect(c.excecao!.principalId).toBe(c.id); // caso unico na excecao: e o principal
      expect(c.excecao!.ocorrencias).toBe(1);
      expect(c.excecao!.exigeAcao).toBe(true);
      expect(c.excecao!.identidade).toMatch(/^(contradicao|mudanca|pendencia):/);
    }
  });

  it('caso_recorrencia consolidado: duas ocorrencias uma so excecao', async () => {
    // Reingestao alterada do CT-e: mesmo caso canonico, sem duplicata.
    const cteAlt = ler('cte-ok.xml').replace('<qCarga>520.000</qCarga>', '<qCarga>530.000</qCarga>');
    await app.inject({ method: 'POST', url: '/api/ingest', payload: { nome: 'cte-alt.xml', conteudo: cteAlt } });

    const m = (await app.inject({ method: 'GET', url: '/api/metricas' })).json() as {
      metricas: { casosAbertos: number; excecoesTotal?: number; excecoesAbertas?: number };
    };
    // As duas contradicoes recorreram (agregadas) e a mudanca da fonte e a
    // unica excecao nova: 3 casos, 3 excecoes.
    expect(m.metricas.casosAbertos).toBe(3);
    expect(m.metricas.excecoesTotal).toBe(3);

    const body = (await app.inject({ method: 'GET', url: '/api/casos' })).json() as {
      casos: Array<{ id: string; divergencia?: { campo: string }; excecao?: { identidade: string; principalId: string; recorrencias: number } }>;
    };
    const peso = body.casos.find((c) => c.divergencia?.campo === 'pesoTotal' && c.excecao!.identidade.startsWith('contradicao'));
    expect(peso!.excecao!.recorrencias).toBe(1);
    expect(peso!.excecao!.principalId).toBe(peso!.id);
  });

  it('GET /api/casos/:id traz o mesmo agrupamento no detalhe', async () => {
    const lista = (await app.inject({ method: 'GET', url: '/api/casos' })).json() as {
      casos: Array<{ id: string }>;
    };
    const det = (await app.inject({ method: 'GET', url: `/api/casos/${lista.casos[0]!.id}` })).json() as {
      caso: { id: string; excecao?: { identidade: string; principalId: string } };
    };
    expect(det.caso.excecao).toBeDefined();
    expect(det.caso.excecao!.principalId).toBe(det.caso.id);
  });
});
