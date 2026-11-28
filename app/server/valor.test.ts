// Valor operacional (spec 0020): prioridade, ciclo de decisao, entrega
// comprovada, transportadoras, dossie read-only, metricas e namespace demo.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fechamentosDoMotor, projetarCasos } from '../shared/casos.js';
import { calcularMetricasOperacionais } from '../shared/metricas-operacionais.js';
import { ehWorkspaceDemonstracao } from '../shared/namespaces.js';
import { montarFilaOperacional } from '../shared/prioridade.js';
import { cnpjValido, decidirIdentidadeTransportadora, normalizarCnpj } from '../shared/transportadoras.js';
import { workspaceNaLista, TODOS_WORKSPACES } from '../operador/politica.js';
import { createLiteDb } from './db.js';
import { buildServer } from './index.js';
import type { LedgerStore } from './store.js';

const WS = '00000000-0000-4000-8000-00000000dd01';
const OUTRO = '00000000-0000-4000-8000-00000000dd02';
const PEDIDO = '35260123456789000123550010000000011000000099';
const PEDIDO2 = '35260123456789000123550010000000011000000098';
const HASH = 'a'.repeat(64);

async function base() {
  const db = await createLiteDb();
  const r = await buildServer(db, { workspacePadrao: WS });
  const store = r.store.paraWorkspace(WS);
  await store.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: { emitente: { nome: 'Fornecedor' }, destinatario: { nome: 'Cliente' } } });
  await store.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'teste', token: 'tok-secreto' });
  return { ...r, store, db };
}

function docEntrega(status = 'entregue') {
  return { tipo: 'status_declarado' as const, payload: { fonte: 'email_transportadora', campos: { status }, dados: {} } };
}

describe('prioridade operacional', () => {
  it('e deterministica, combina prazo/janela/decisao e nao inventa urgencia ausente', () => {
    const agora = Date.parse('2026-01-20T12:00:00Z');
    const baseItem = {
      id: 'b', casoId: 'b', pedidoId: 'p', identificador: 'p', empresa: null, destino: null,
      problema: 'x', prazo: null, responsavel: null, ultimaAcao: null, decisaoHumanaPendente: null,
      janelaOperacional: null, cta: 'acompanhar_caso', fontesIncompletas: [],
    };
    const fila = montarFilaOperacional([
      baseItem,
      { ...baseItem, id: 'a', casoId: 'a', prazo: '2026-01-19T12:00:00Z', decisaoHumanaPendente: true, janelaOperacional: { inicio: null, fim: '2026-01-20T11:00:00Z' } },
      { ...baseItem, id: 'c', casoId: 'c', prazo: '2026-01-20T20:00:00Z' },
    ], agora);
    expect(fila.map((i) => i.id)).toEqual(['a', 'c', 'b']);
    expect(fila[0]!.motivoPrioridade.join(' ')).toContain('decisão humana pendente');
    expect(fila[2]!.prioridade.pontuacao).toBe(0);
    expect(fila[2]!.motivoPrioridade.join(' ')).toContain('desconhecido');
    expect(montarFilaOperacional([baseItem], agora)).toEqual(fila.filter((i) => i.id === 'b'));
  });
  it('tolerancia em minutos estende janela e prazo com motivo explicito', () => {
    const agora = Date.parse('2026-01-20T12:00:00Z');
    const baseItem = {
      id: 'tol', casoId: 'tol', pedidoId: 'p', identificador: 'p', empresa: null, destino: null,
      problema: 'x', prazo: null, responsavel: null, ultimaAcao: null, decisaoHumanaPendente: null,
      janelaOperacional: { inicio: '2026-01-20T08:00:00Z', fim: '2026-01-20T11:30:00Z' }, cta: 'acompanhar_caso', fontesIncompletas: [],
    };
    const filaSem = montarFilaOperacional([{ ...baseItem, id: 'sem' }], agora);
    const filaDentro = montarFilaOperacional([{ ...baseItem, id: 'dentro', toleranciaMinutos: 45 }], agora);
    const filaAlem = montarFilaOperacional([{ ...baseItem, id: 'alem', toleranciaMinutos: 15 }], agora);
    expect(filaSem[0]!.prioridade.janelaEstado).toBe('vencida');
    expect(filaDentro[0]!.prioridade.janelaEstado).toBe('proxima');
    expect(filaDentro[0]!.motivoPrioridade.join(' ')).toContain('dentro da tolerância de 45 minutos');
    expect(filaAlem[0]!.prioridade.janelaEstado).toBe('vencida');
    expect(filaAlem[0]!.motivoPrioridade.join(' ')).toContain('além da tolerância de 15 minutos');

    const prazoTolerado = montarFilaOperacional([{ ...baseItem, janelaOperacional: null, prazo: '2026-01-20T11:50:00Z', toleranciaMinutos: 20 }], agora);
    expect(prazoTolerado[0]!.prioridade.prazoEstado).toBe('proximo');
    expect(prazoTolerado[0]!.motivoPrioridade.join(' ')).toContain('tolerância de 20 minutos');
  });
});

describe('entrega declarada, ciencia e comprovada', () => {
  it('confirmar ou declarar entregue nao sana falta de comprovante; comprovante valido permite fechamento', async () => {
    const evBase = { pedidoId: PEDIDO, ts: '2026-01-20T00:00:00Z', prevHash: '', hash: '' };
    const abertura = { ...evBase, seq: 1, tipo: 'pendencia_aberta' as const, payload: { motivo: 'entrega_sem_confirmacao' } };
    const casoId = `${PEDIDO}:1`;
    const declaracao = { ...evBase, seq: 2, ...docEntrega() };
    const confirmacao = { ...evBase, seq: 3, tipo: 'caso_resposta_parceiro' as const, payload: { casoId, acao: 'confirmar' } };
    expect(projetarCasos([abertura, declaracao, confirmacao])[0]!.status).not.toBe('resolvido');
    expect(fechamentosDoMotor([abertura, declaracao, confirmacao])).toEqual([]);
    const prova = { ...evBase, seq: 4, tipo: 'comprovante_vinculado' as const, payload: { casoId, evidenciaHash: HASH, valido: true } };
    expect(fechamentosDoMotor([abertura, declaracao, confirmacao, prova])).toEqual([{ casoId, regra: 'entrega_confirmada', seqDocumento: 4 }]);
  });
});

describe('api de decisoes, dossie, transportadoras e fila', () => {
  let app: Awaited<ReturnType<typeof buildServer>>['app'];
  let store: LedgerStore;
  let close: () => Promise<void> = async () => undefined;

  beforeAll(async () => {
    const r = await base();
    app = r.app;
    store = r.store;
    close = async () => {
      await app.close();
    };
  });
  afterAll(close);

  it('registra decisao com autoria, acao, ciencia e conclusao probatoria', async () => {
    const casoId = `${PEDIDO}:2`;
    // A evidencia precisa existir de verdade: um PDF de canhoto que declara
    // a entrega entra na cadeia do proprio pedido antes da decisao.
    const canhoto = await store.append(PEDIDO, 'pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} });
    const dec = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'solicitacao_comprovante', motivo: 'entrega declarada sem POD', autor: 'Ana', setor: 'transportadora',
      prazo: '2026-01-21T12:00:00Z', evidencias: [canhoto.hash], acoes: [{ setor: 'transportadora' }],
    }});
    expect(dec.statusCode).toBe(200);
    const corpo = dec.json() as { decisao: { id: string; autor: string }; acoes: Array<{ id: string; estado: string }> };
    expect(corpo.decisao.autor).toBe('Ana');
    const acaoId = corpo.acoes[0]!.id;
    const semProva = await app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/concluir`, payload: { autor: 'Ana' } });
    expect(semProva.statusCode).toBe(422);
    const ciencia = await app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/ciencia`, payload: { autor: 'Ana' } });
    expect(ciencia.statusCode).toBe(200);
    // Ciencia nunca conclui: a acao segue sem conclusao e a entrega sem prova.
    const acaoCiente = (ciencia.json() as { acao: { estado: string } }).acao;
    expect(acaoCiente.estado).toBe('ciente');
    const durante = await app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes` });
    const decisaoAbertaId = (durante.json() as { decisoes: Array<{ id: string; estado: string }> }).decisoes[0]!.id;
    expect((durante.json() as { decisoes: Array<{ estado: string }> }).decisoes[0]!.estado).toBe('em_andamento');
    const concluirComAcaoAberta = await app.inject({ method: 'POST', url: `/api/decisoes/${decisaoAbertaId}/concluir`, payload: { autor: 'Ana' } });
    expect(concluirComAcaoAberta.statusCode).toBe(409);
    const cancelarComAcao = await app.inject({ method: 'POST', url: `/api/decisoes/${decisaoAbertaId}/cancelar`, payload: { autor: 'Ana' } });
    expect(cancelarComAcao.statusCode).toBe(409);
    let casos = projetarCasos(await store.eventosDoPedido(PEDIDO));
    expect(casos.find((c) => c.id === casoId)!.status).not.toBe('resolvido');
    const fim = await app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/concluir`, payload: { autor: 'Ana', evidenciaHash: canhoto.hash } });
    expect(fim.statusCode).toBe(200);
    const eventos = await store.eventosDoPedido(PEDIDO);
    expect(eventos.some((e) => e.tipo === 'comprovante_vinculado')).toBe(true);
    expect(eventos.some((e) => e.tipo === 'decisao_concluida')).toBe(true);
    const depois = await app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes` });
    expect((depois.json() as { decisoes: Array<{ estado: string }> }).decisoes[0]!.estado).toBe('concluida');
    // A entrega estava declarada (o proprio canhoto declara) e o comprovante
    // valido foi vinculado: a regra deterministica fecha o caso.
    casos = projetarCasos(eventos);
    expect(casos.find((c) => c.id === casoId)!.status).toBe('resolvido');
    expect(eventos.some((e) => e.tipo === 'caso_resolvido' && (e.payload as { resolvidoPor?: unknown }).resolvidoPor === 'motor')).toBe(true);
  });

  it('decisao sem acao tem conclusao e cancelamento humanos explicitos sem fechar pendencia fisica', async () => {
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    const s = r.store.paraWorkspace(WS);
    await s.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await s.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'x' });
    const casoId = `${PEDIDO}:2`;
    const criar = () => r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'encaminhamento_responsavel', motivo: 'alinhar responsavel', autor: 'Ana', setor: 'cd',
    }});
    const primeira = await criar();
    expect(primeira.statusCode).toBe(200);
    const decisaoId = (primeira.json() as { decisao: { id: string; estado: string } }).decisao.id;
    expect((primeira.json() as { decisao: { estado: string } }).decisao.estado).toBe('registrada');

    const filaAntes = await r.app.inject({ method: 'GET', url: '/api/fila-operacional' });
    expect((filaAntes.json() as { itens: Array<{ decisaoHumanaPendente: boolean | null }> }).itens[0]!.decisaoHumanaPendente).toBe(true);
    const fim = await r.app.inject({ method: 'POST', url: `/api/decisoes/${decisaoId}/concluir`, payload: { autor: 'Ana' } });
    expect(fim.statusCode).toBe(200);
    expect((fim.json() as { decisao: { estado: string } }).decisao.estado).toBe('concluida');
    const filaDepois = await r.app.inject({ method: 'GET', url: '/api/fila-operacional' });
    expect((filaDepois.json() as { itens: Array<{ decisaoHumanaPendente: boolean | null }> }).itens[0]!.decisaoHumanaPendente).toBe(false);
    const dossie = await r.app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoId)}/dossie` });
    const corpoDossie = dossie.json() as { dossie: { decisoes: Array<{ estado: string }>; pendencias: string[] } };
    expect(corpoDossie.dossie.decisoes[0]!.estado).toBe('concluida');
    expect(corpoDossie.dossie.pendencias.join(' ')).not.toContain('decisão humana pendente');
    expect(projetarCasos(await s.eventosDoPedido(PEDIDO)).find((c) => c.id === casoId)!.status).not.toBe('resolvido');

    const segunda = await criar();
    const cancelarId = (segunda.json() as { decisao: { id: string } }).decisao.id;
    const cancelada = await r.app.inject({ method: 'POST', url: `/api/decisoes/${cancelarId}/cancelar`, payload: { autor: 'Ana', motivo: 'desnecessaria' } });
    expect(cancelada.statusCode).toBe(200);
    expect((cancelada.json() as { decisao: { estado: string } }).decisao.estado).toBe('cancelada');
    const eventos = await s.eventosDoPedido(PEDIDO);
    expect(eventos.some((e) => e.tipo === 'decisao_concluida')).toBe(true);
    expect(eventos.some((e) => e.tipo === 'decisao_cancelada')).toBe(true);
    await r.app.close();
  });

  it('recusa hash arbitrario, documento de outro pedido, evento interno e tipo inadequado', async () => {
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    const s = r.store.paraWorkspace(WS);
    await s.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await s.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'x' });
    const casoId = `${PEDIDO}:2`;
    const dec = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'solicitacao_comprovante', motivo: 'm', autor: 'Ana', setor: 'transportadora', acoes: [{ setor: 'transportadora' }],
    }});
    const acaoId = (dec.json() as { acoes: Array<{ id: string }> }).acoes[0]!.id;
    const concluir = (evidenciaHash: unknown) =>
      r.app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/concluir`, payload: { autor: 'Ana', evidenciaHash } });

    // Hash bem formado mas inexistente na cadeia do pedido.
    expect((await concluir(HASH)).statusCode).toBe(422);
    // Documento de outro pedido do mesmo workspace.
    const outroDoc = await s.append(PEDIDO2, 'pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} });
    expect((await concluir(outroDoc.hash)).statusCode).toBe(422);
    // Evento interno (a propria pendencia) nao e documento recebido.
    const eventos = await s.eventosDoPedido(PEDIDO);
    const pendencia = eventos.find((e) => e.tipo === 'pendencia_aberta')!;
    expect((await concluir(pendencia.hash)).statusCode).toBe(422);
    // Documento fiscal que nao declara entrega (NF-e) e inadequado como POD.
    const nfe = eventos.find((e) => e.tipo === 'nfe')!;
    const nfeResp = await concluir(nfe.hash);
    expect(nfeResp.statusCode).toBe(422);
    expect(JSON.stringify(nfeResp.json())).toContain('inadequado');
    // A mesma regra vale para o vinculo direto de comprovante.
    const vinculoNfe = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/comprovante`, payload: { autor: 'Ana', evidenciaHash: nfe.hash, valido: true } });
    expect(vinculoNfe.statusCode).toBe(422);
    const vinculoArbitrario = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/comprovante`, payload: { autor: 'Ana', evidenciaHash: HASH, valido: true } });
    expect(vinculoArbitrario.statusCode).toBe(422);
    // Nada disso marcou a acao como concluida nem criou comprovante.
    expect((await s.eventosDoPedido(PEDIDO)).some((e) => e.tipo === 'comprovante_vinculado')).toBe(false);
    expect(projetarCasos(await s.eventosDoPedido(PEDIDO)).find((c) => c.id === casoId)!.status).not.toBe('resolvido');
    await r.app.close();
  });

  it('concluir acao generica com evidencia nunca vira POD automaticamente', async () => {
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    const s = r.store.paraWorkspace(WS);
    await s.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await s.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'x' });
    const canhoto = await s.append(PEDIDO, 'pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} });
    const casoId = `${PEDIDO}:2`;
    // Decisao generica (confirmacao de campo): a evidencia e citacao, nao POD.
    const dec = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'confirmacao_campo', motivo: 'janela confirmada pelo CD', autor: 'Ana', setor: 'cd',
      campoConfirmado: 'janelaRecebimento',
      valorConfirmado: { inicio: '2026-01-20T08:00:00Z', fim: '2026-01-20T18:00:00Z' },
      acoes: [{ setor: 'cd' }],
    }});
    expect(dec.statusCode).toBe(200);
    const acaoId = (dec.json() as { acoes: Array<{ id: string }> }).acoes[0]!.id;
    // Mesmo com documento que prova entrega, acao generica nao vira comprovante.
    const fim = await r.app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/concluir`, payload: { autor: 'Ana', evidenciaHash: canhoto.hash } });
    expect(fim.statusCode).toBe(200);
    const eventos = await s.eventosDoPedido(PEDIDO);
    expect(eventos.some((e) => e.tipo === 'acao_concluida' && (e.payload as { evidenciaHash?: unknown }).evidenciaHash === canhoto.hash)).toBe(true);
    expect(eventos.some((e) => e.tipo === 'comprovante_vinculado')).toBe(false);
    expect(projetarCasos(eventos).find((c) => c.id === casoId)!.status).not.toBe('resolvido');
    await r.app.close();
  });

  it('recusa evidencia inexistente citada na decisao', async () => {
    const casoId = `${PEDIDO}:2`;
    const r = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'solicitacao_comprovante', motivo: 'm', autor: 'Ana', setor: 'transportadora', evidencias: [HASH],
    }});
    expect(r.statusCode).toBe(422);
  });

  it('lista documentos probatorios com tipo, fonte e data para selecao sem hash', async () => {
    const r = await app.inject({ method: 'GET', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/documentos` });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { documentos: Array<{ hash: string; tipo: string; fonte: string | null; ts: string; serveComprovanteEntrega: boolean }> };
    expect(corpo.documentos.length).toBeGreaterThan(0);
    for (const doc of corpo.documentos) {
      expect(doc.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(doc.ts).toBeTruthy();
    }
    // Eventos internos (pendencia, decisao, ciencia) nao aparecem como documento.
    expect(corpo.documentos.every((d) => ['nfe', 'cte', 'cce', 'cancelamento', 'planilha', 'pdf', 'status_declarado'].includes(d.tipo))).toBe(true);
    const canhoto = corpo.documentos.find((d) => d.tipo === 'pdf');
    expect(canhoto?.serveComprovanteEntrega).toBe(true);
    expect(corpo.documentos.find((d) => d.tipo === 'nfe')?.serveComprovanteEntrega).toBe(false);
  });

  it('documento probatório do pedido não fecha outro caso nem é apresentado como ausente nele', async () => {
    // Preparação
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    const s = r.store.paraWorkspace(WS);
    await s.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await s.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'primeiro caso' });
    await s.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'segundo caso' });
    const casoA = `${PEDIDO}:2`;
    const casoB = `${PEDIDO}:3`;
    const canhoto = await s.append(PEDIDO, 'pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} });

    // Ação
    const antes = await r.app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoB)}/decisoes` });
    const vinculo = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoA)}/comprovante`, payload: { autor: 'Ana', evidenciaHash: canhoto.hash, valido: true } });
    const depois = await r.app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoB)}/decisoes` });
    const dossieB = await r.app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoB)}/dossie` });
    const eventos = await s.eventosDoPedido(PEDIDO);
    const casos = projetarCasos(eventos);

    // Verificação
    type RespostaDecisoes = { entrega: { comprovada: boolean; documentoProbatorioPedido: boolean; documentoProbatorioPendenteVinculo: boolean } };
    expect(antes.statusCode).toBe(200);
    expect((antes.json() as RespostaDecisoes).entrega).toMatchObject({
      comprovada: false,
      documentoProbatorioPedido: true,
      documentoProbatorioPendenteVinculo: true,
    });
    expect(vinculo.statusCode).toBe(200);
    expect(casos.find((c) => c.id === casoA)?.status).toBe('resolvido');
    expect(casos.find((c) => c.id === casoB)?.status).not.toBe('resolvido');
    expect(eventos.filter((e) => e.tipo === 'comprovante_vinculado')).toHaveLength(1);
    expect((depois.json() as RespostaDecisoes).entrega).toMatchObject({
      comprovada: false,
      documentoProbatorioPedido: true,
      documentoProbatorioPendenteVinculo: true,
    });
    const corpoDossie = dossieB.json() as { dossie: { pendencias: string[] } };
    expect(corpoDossie.dossie.pendencias.join(' ')).toContain('existe documento no pedido, ainda não vinculado/validado neste caso');
    expect(corpoDossie.dossie.pendencias.join(' ')).not.toContain('ainda não há documento recebido');
    await r.app.close();
  });

  it('compartilha dossie somente leitura, filtra segredo e contato e nao atravessa workspace', async () => {
    const casoId = `${PEDIDO}:2`;
    // Sentinelas em todos os lugares auditados: payload de documento,
    // detalhe da pendencia, texto do parceiro, resolucao, motivo/autor de
    // decisao e de acao. Nada disso pode atravessar a fronteira publica.
    const EMAIL = 'ops-sigilo@transp.dev';
    const FONE = '+55 11 91234-5678';
    const SEGREDO = 'segredo-interno-001';
    const TRANSCRICAO = 'transcricao sigilosa da ligacao';
    await store.append(PEDIDO, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { status: 'em_transito' },
      dados: {
        remetente: EMAIL,
        telefone: FONE,
        segredo_msgid: SEGREDO,
        transcricao: TRANSCRICAO,
      },
    });
    await store.append(PEDIDO, 'caso_resposta_parceiro', { casoId, acao: 'contestar', texto: `fale comigo em ${EMAIL} ou ${FONE}` });
    await store.append(PEDIDO, 'caso_reaberto', { casoId });
    const decContato = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'encaminhamento_responsavel', motivo: `cobrar retorno em ${EMAIL} ou ${FONE}`, autor: `Ana ${FONE}`, setor: 'transportadora',
      acoes: [{ setor: 'transportadora', motivo: `ligar para ${FONE} ou escrever para ${EMAIL}` }],
    }});
    expect(decContato.statusCode).toBe(200);
    const share = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/compartilhamentos`, payload: { criadoPor: 'Ana' } });
    expect(share.statusCode).toBe(200);
    const compartilhamento = share.json() as { token: string; url: string };
    expect(compartilhamento.url).toMatch(/^\/#\/dossie-compartilhado\//);
    const { token } = compartilhamento;
    const pub = await app.inject({ method: 'GET', url: `/api/dossie-compartilhado/${token}` });
    expect(pub.statusCode).toBe(200);
    const corpo = pub.json() as {
      escopo: string;
      dossie: {
        trilha: Array<{ tipo: string; payloadOmitido?: boolean }>;
        decisoes: Array<{ motivo: string; autor: string }>;
        acoes: Array<{ motivo: string }>;
        pendencias: string[];
        problema: string;
        documentos: unknown[];
      };
    };
    const texto = JSON.stringify(corpo);
    expect(texto).not.toContain('tok-secreto');
    expect(texto).not.toContain(SEGREDO);
    expect(texto).not.toContain(TRANSCRICAO);
    expect(texto).not.toContain(EMAIL);
    expect(texto).not.toContain('91234-5678');
    expect(texto).not.toContain(token);
    // Os campos redigidos sobrevivem com marcador, sem o contato original.
    expect(corpo.dossie.decisoes.some((d) => d.motivo.includes('[e-mail redigido]') || d.motivo.includes('[telefone redigido]'))).toBe(true);
    expect(corpo.dossie.acoes.some((a) => a.motivo.includes('[telefone redigido]'))).toBe(true);
    expect(corpo.dossie.trilha.find((e) => e.tipo === 'pendencia_aberta')?.payloadOmitido).toBe(true);
    expect(corpo.dossie.trilha.find((e) => e.tipo === 'status_declarado')?.payloadOmitido).toBe(true);
    // Estrutura legivel presente no objeto compartilhado.
    expect(corpo.dossie.problema).toContain('entrega');
    expect(Array.isArray(corpo.dossie.documentos)).toBe(true);
    expect(Array.isArray(corpo.dossie.pendencias)).toBe(true);
    expect(corpo.escopo).toBe('dossie_leitura');
    const escrita = await app.inject({ method: 'POST', url: `/api/dossie-compartilhado/${token}`, payload: { acao: 'contestar' } });
    expect(escrita.statusCode).toBe(403);
    const respostaComTokenDossie = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/resposta`, payload: { token, acao: 'confirmar' } });
    expect(respostaComTokenDossie.statusCode).toBe(403);
  });

  it('mantem contatos independentes entre duas transportadoras e isola workspace', async () => {
    const cnpjA = '98765432000198';
    const a = await app.inject({ method: 'POST', url: '/api/transportadoras', payload: { nome: 'Transp A', cnpj: cnpjA } });
    const b = await app.inject({ method: 'POST', url: '/api/transportadoras', payload: { nome: 'Transp B' } });
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    const ida = (a.json() as { transportadora: { id: string } }).transportadora.id;
    const idb = (b.json() as { transportadora: { id: string } }).transportadora.id;
    await app.inject({ method: 'POST', url: `/api/transportadoras/${ida}/contatos`, payload: { nome: 'Ops A', canal: 'email', destino: 'a@transp.dev' } });
    await app.inject({ method: 'POST', url: `/api/transportadoras/${idb}/contatos`, payload: { nome: 'Ops B', canal: 'email', destino: 'b@transp.dev' } });
    const lista = await app.inject({ method: 'GET', url: '/api/transportadoras' });
    const ts = (lista.json() as { transportadoras: Array<{ id: string; contatos: Array<{ destino: string }> }> }).transportadoras;
    expect(ts.find((t) => t.id === ida)!.contatos[0]!.destino).toBe('a@transp.dev');
    expect(ts.find((t) => t.id === idb)!.contatos[0]!.destino).toBe('b@transp.dev');
    const storeOutro = store.paraWorkspace(OUTRO);
    expect(await storeOutro.pedidoExiste(PEDIDO)).toBe(false);
  });

  it('solicita posição agrupada por viagem sem duplicar cobrança nem misturar cargas', async () => {
    await store.append(PEDIDO2, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const transp = await app.inject({ method: 'POST', url: '/api/transportadoras', payload: { nome: 'Transp Viagem' } });
    const transportadoraId = (transp.json() as { transportadora: { id: string } }).transportadora.id;
    await app.inject({ method: 'POST', url: `/api/transportadoras/${transportadoraId}/contatos`, payload: { nome: 'Ops', canal: 'email', destino: 'ops@transp.dev' } });
    for (const pedidoId of [PEDIDO, PEDIDO2]) {
      await store.append(pedidoId, 'transportadora_vinculada', { transportadoraId, cnpj: null, motivo: 'teste', chaveCte: null });
    }
    const viagemResp = await app.inject({ method: 'POST', url: '/api/viagens', payload: { transportadoraId, codigo: 'VJ-T1', tipo: 'viagem' } });
    expect(viagemResp.statusCode).toBe(200);
    const viagemId = (viagemResp.json() as { viagem: { id: string } }).viagem.id;
    for (const pedidoId of [PEDIDO, PEDIDO2]) {
      const assoc = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/cargas`, payload: { pedidoId } });
      expect(assoc.statusCode).toBe(200);
    }
    const primeira = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/solicitar-posicao` });
    expect(primeira.statusCode).toBe(200);
    const corpo = primeira.json() as {
      ok: boolean;
      motivo?: string;
      solicitacao: { id: number; status: string };
      cobrancas: Array<{ id: number; pedidoId: string; status: string }>;
    };
    // Sem SMTP no ambiente de teste a mensagem logica nao sai; ainda assim
    // cada carga recebe a propria cobranca aberta e a mesma solicitacao.
    expect(corpo.ok).toBe(false);
    expect(corpo.motivo).toContain('SMTP');
    expect(corpo.solicitacao.status).toBe('pendente_envio');
    expect(corpo.cobrancas).toHaveLength(2);
    expect(new Set(corpo.cobrancas.map((c) => c.pedidoId))).toEqual(new Set([PEDIDO, PEDIDO2]));
    expect(new Set(corpo.cobrancas.map((c) => c.id)).size).toBe(2);
    expect(corpo.cobrancas.every((c) => ['pendente', 'pendente_envio'].includes(c.status))).toBe(true);
    const repetida = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/solicitar-posicao` });
    const rep = repetida.json() as { solicitacao: { id: number }; cobrancas: Array<{ id: number }> };
    expect(rep.solicitacao.id).toBe(corpo.solicitacao.id);
    expect(rep.cobrancas.map((c) => c.id).sort()).toEqual(corpo.cobrancas.map((c) => c.id).sort());
    expect((await store.cobrancaAbertaDoPedido(PEDIDO))!.id).toBe(corpo.cobrancas.find((c) => c.pedidoId === PEDIDO)!.id);
    expect((await store.cobrancaAbertaDoPedido(PEDIDO2))!.id).toBe(corpo.cobrancas.find((c) => c.pedidoId === PEDIDO2)!.id);
    const ligada = corpo.cobrancas.find((c) => c.pedidoId === PEDIDO)!;
    expect((await store.cobrancaPorId(ligada.id))!.destinatario).toBe('ops@transp.dev');
    const individual = await app.inject({ method: 'POST', url: `/api/cobrancas/${ligada.id}/enviar` });
    expect(individual.statusCode).toBe(409);
    expect(individual.body).toContain('solicitação agrupada');
    expect((individual.json() as { codigo?: string }).codigo).toBe('cobranca_em_viagem');
  });

  it('associação de carga recusa chaveNfe inválida e não deixa pseudo-chave persistir', async () => {
    const transp = await app.inject({ method: 'POST', url: '/api/transportadoras', payload: { nome: 'Transp Chave' } });
    const transportadoraId = (transp.json() as { transportadora: { id: string } }).transportadora.id;
    const viagemResp = await app.inject({ method: 'POST', url: '/api/viagens', payload: { transportadoraId, codigo: 'VJ-CHAVE', tipo: 'viagem' } });
    const viagemId = (viagemResp.json() as { viagem: { id: string } }).viagem.id;

    const invalida = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/cargas`, payload: { pedidoId: PEDIDO, chaveNfe: 'abc' } });
    expect(invalida.statusCode).toBe(422);
    const curta = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/cargas`, payload: { pedidoId: PEDIDO, chaveNfe: '3526' } });
    expect(curta.statusCode).toBe(422);
    // A recusa acontece antes de qualquer persistencia: nada foi associado.
    const estado = await app.inject({ method: 'GET', url: `/api/viagens/${viagemId}/solicitacoes` });
    expect((estado.json() as { cargas: unknown[] }).cargas).toHaveLength(0);

    const valida = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/cargas`, payload: { pedidoId: PEDIDO, chaveNfe: PEDIDO2 } });
    expect(valida.statusCode).toBe(200);
    const depois = await app.inject({ method: 'GET', url: `/api/viagens/${viagemId}/solicitacoes` });
    const cargas = (depois.json() as { cargas: Array<{ pedidoId: string; chaveNfe: string | null }> }).cargas;
    expect(cargas).toHaveLength(1);
    expect(cargas[0]!.chaveNfe).toBe(PEDIDO2);
  });

  it('fila expõe motivo, CTA e aviso de configuração consolidado', async () => {
    await store.append(PEDIDO, 'pendencia_aberta', { motivo: 'sem_atualizacao', detalhe: 'fila' });
    await store.criarCobrancaPendente(PEDIDO, null, null, new Date(Date.now() + 3600_000), `${PEDIDO}:2`);
    const cobranca = await store.cobrancaAbertaDoPedido(PEDIDO);
    await store.atualizarCobranca(cobranca!.id, { status: 'pendente_envio', motivo: 'SMTP nao configurado' });
    const r = await app.inject({ method: 'GET', url: '/api/fila-operacional' });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { itens: Array<{ motivoPrioridade: string[]; cta: string; fontesIncompletas: string[] }>; avisosConfiguracao: Array<{ codigo: string; destinoCorrecao: string; ocorrencias: number }> };
    expect(corpo.itens.length).toBeGreaterThan(0);
    expect(corpo.itens[0]!.motivoPrioridade.length).toBeGreaterThan(0);
    expect(corpo.itens[0]!.cta).toBeTruthy();
    const avisosSmtp = corpo.avisosConfiguracao.filter((a) => a.codigo === 'smtp_ausente');
    expect(avisosSmtp).toHaveLength(1);
    expect(avisosSmtp[0]!.ocorrencias).toBeGreaterThanOrEqual(1);
    expect(avisosSmtp[0]!.destinoCorrecao).toContain('SMTP_HOST');
  });

  it('fila operacional usa so a sessao quando a mesma chave existe na seed e na sessao', async () => {
    // Preparação
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    const seed = r.store.paraWorkspace('seed');
    const sessao = r.store.paraWorkspace(WS);
    const abrirPendencia = async (alvo: LedgerStore, pedidoId: string, nome: string, detalhe: string) => {
      await alvo.append(pedidoId, 'nfe', {
        fonte: 'nfe',
        campos: { status: 'emitida' },
        dados: { emitente: { nome: 'Fornecedor' }, destinatario: { nome } },
      });
      await alvo.append(pedidoId, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe });
    };
    await abrirPendencia(seed, PEDIDO, 'Cliente seed', 'caso da seed');
    await abrirPendencia(sessao, PEDIDO, 'Cliente sessao', 'caso da sessao');
    await abrirPendencia(seed, PEDIDO2, 'Cliente seed isolado', 'caso somente da seed');
    // Se a seed recebe evento depois da sessão, a ordenação cronológica do
    // ledger não pode fazer a cópia somente leitura vencer a cópia operacional.
    await seed.append(PEDIDO, 'status_declarado', { fonte: 'email_transportadora', campos: { status: 'em_transito' }, dados: {} });

    try {
      // Ação
      const resposta = await r.app.inject({ method: 'GET', url: '/api/fila-operacional' });

      // Verificação
      expect(resposta.statusCode).toBe(200);
      const corpo = resposta.json() as { itens: Array<{ casoId: string; pedidoId: string; destino: string | null }> };
      const repetidos = corpo.itens.filter((item) => item.pedidoId === PEDIDO);
      expect(repetidos).toHaveLength(1);
      expect(repetidos[0]!.casoId).toBe(`${PEDIDO}:2`);
      expect(repetidos[0]!.destino).toBe('Cliente sessao');
      expect(corpo.itens.some((item) => item.pedidoId === PEDIDO2)).toBe(false);

      // A demonstracao continua visivel na pagina de casos, fora da fila de trabalho.
      const listaCasos = await r.app.inject({ method: 'GET', url: '/api/casos' });
      const casos = (listaCasos.json() as { casos: Array<{ id: string; pedidoId: string; daSessao: boolean }> }).casos;
      expect(casos.filter((caso) => caso.id === `${PEDIDO}:2`)).toHaveLength(2);
      expect(casos.some((caso) => caso.pedidoId === PEDIDO2 && !caso.daSessao)).toBe(true);

      // O href da fila e deterministico pelo casoId; o detalhe precisa abrir
      // a copia da sessao, nunca a copia somente leitura com o mesmo id.
      const detalhe = await r.app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(`${PEDIDO}:2`)}` });
      expect(detalhe.statusCode).toBe(200);
      const casoDetalhe = (detalhe.json() as { caso: { daSessao: boolean; pendencia?: { detalhe?: string } } }).caso;
      expect(casoDetalhe.daSessao).toBe(true);
      expect(casoDetalhe.pendencia?.detalhe).toBe('caso da sessao');

      const decisao = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(`${PEDIDO}:2`)}/decisoes`, payload: {
        tipo: 'encaminhamento_responsavel', motivo: 'confirmar copia da sessao', autor: 'Ana', setor: 'cd',
      }});
      expect(decisao.statusCode).toBe(200);
    } finally {
      await r.app.close();
    }
  });

  it('janela operacional confirmada persiste normalizada e move a fila; texto arbitrario e recusado', async () => {
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    const s = r.store.paraWorkspace(WS);
    await s.append(PEDIDO, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: { destinatario: { nome: 'CD cliente' } } });
    await s.append(PEDIDO, 'pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: 'x' });
    const casoId = `${PEDIDO}:2`;
    // Texto arbitrario no lugar da janela nao passa nem pela decisao nem pelo PUT.
    const textoLivre = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'confirmacao_campo', motivo: 'm', autor: 'Ana', setor: 'cd',
      campoConfirmado: 'janelaRecebimento', valorConfirmado: 'de manha ate o almoco',
    }});
    expect(textoLivre.statusCode).toBe(400);
    const putTexto = await r.app.inject({ method: 'PUT', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais/janelaRecebimento`, payload: { valor: 'qualquer texto' } });
    expect(putTexto.statusCode).toBe(400);
    // Janela com fim vencido confirmada por decisao humana, com inicio/fim estruturados.
    const fimVencido = new Date(Date.now() - 3600_000).toISOString();
    const inicio = new Date(Date.now() - 5 * 3600_000).toISOString();
    const dec = await r.app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'confirmacao_campo', motivo: 'janela confirmada com o CD', autor: 'Ana', setor: 'cd',
      campoConfirmado: 'janelaRecebimento', valorConfirmado: { inicio, fim: fimVencido },
    }});
    expect(dec.statusCode).toBe(200);
    // Persistencia: relendo os dados operacionais, o valor normalizado esta la.
    const dados = await r.app.inject({ method: 'GET', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais` });
    const lista = (dados.json() as { dados: Array<{ campo: string; valor: unknown; fonte: string }> }).dados;
    const janela = lista.find((d) => d.campo === 'janelaRecebimento');
    expect(janela).toBeDefined();
    expect(janela!.fonte).toBe('confirmacao_humana');
    expect(janela!.valor).toEqual({ inicio: new Date(inicio).toISOString(), fim: fimVencido });
    // A fila le a janela e explica a urgencia: vencida entra no motivo.
    const fila = await r.app.inject({ method: 'GET', url: '/api/fila-operacional' });
    const itens = (fila.json() as { itens: Array<{ casoId: string; motivoPrioridade: string[]; prioridade: { janelaEstado: string; pontuacao: number } }> }).itens;
    const item = itens.find((i) => i.casoId === casoId);
    expect(item).toBeDefined();
    expect(item!.prioridade.janelaEstado).toBe('vencida');
    expect(item!.motivoPrioridade.join(' ')).toContain('janela operacional está vencida');
    expect(item!.prioridade.pontuacao).toBeGreaterThanOrEqual(40);
    // Janela invertida (fim antes do inicio) e recusada.
    const invertida = await r.app.inject({ method: 'PUT', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais/janelaRecebimento`, payload: { valor: { inicio: fimVencido, fim: inicio } } });
    expect(invertida.statusCode).toBe(400);
    // Tolerancia pede unidade clara e normaliza para minutos.
    const tolOk = await r.app.inject({ method: 'PUT', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais/tolerancia`, payload: { valor: { quantidade: 2, unidade: 'horas' } } });
    expect(tolOk.statusCode).toBe(200);
    expect((tolOk.json() as { dado: { valor: unknown } }).dado.valor).toEqual({ minutos: 120 });
    const filaTolerada = await r.app.inject({ method: 'GET', url: '/api/fila-operacional' });
    const itemTolerado = (filaTolerada.json() as { itens: Array<{ casoId: string; motivoPrioridade: string[]; prioridade: { janelaEstado: string } }> }).itens.find((i) => i.casoId === casoId);
    expect(itemTolerado!.prioridade.janelaEstado).toBe('proxima');
    expect(itemTolerado!.motivoPrioridade.join(' ')).toContain('dentro da tolerância de 120 minutos');
    const tolRuim = await r.app.inject({ method: 'PUT', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais/tolerancia`, payload: { valor: '30' } });
    expect(tolRuim.statusCode).toBe(400);
    // Prazo de resposta operacional e data/hora, nao frase solta.
    const prazoOk = await r.app.inject({ method: 'PUT', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais/prazoResposta`, payload: { valor: '2026-02-01T12:00:00Z' } });
    expect(prazoOk.statusCode).toBe(200);
    const prazoRuim = await r.app.inject({ method: 'PUT', url: `/api/pedidos/${encodeURIComponent(PEDIDO)}/dados-operacionais/prazoResposta`, payload: { valor: 'o quanto antes' } });
    expect(prazoRuim.statusCode).toBe(400);
    await r.app.close();
  });
});

describe('metricas, identidade e demonstracao', () => {
  it('metricas tem composicao, drill-down, denominador e separam seed/real/demo; retentativa nao duplica trabalho', async () => {
    const db = await createLiteDb();
    const r = await buildServer(db, { workspacePadrao: WS });
    for (const ws of ['real-ws', 'seed', 'demo-demo1-ab12cd-g1']) {
      const s = r.store.paraWorkspace(ws);
      await s.appendVarios(PEDIDO, [
        { tipo: 'nfe', payload: { fonte: 'nfe', campos: {}, dados: {} } },
        { tipo: 'cobranca_enviada', payload: { cobrancaId: 10, casoId: 'c1', tentativa: 1 } },
        { tipo: 'cobranca_enviada', payload: { cobrancaId: 10, casoId: 'c1', tentativa: 2 } },
      ]);
    }
    const evs = [];
    for (const ws of ['real-ws', 'seed', 'demo-demo1-ab12cd-g1']) for (const evento of await r.store.paraWorkspace(ws).eventosDoPedido(PEDIDO)) evs.push({ workspaceId: ws, evento });
    const out = calcularMetricasOperacionais({ eventos: evs, totalPedidos: 3, totalCasos: 1, agoraMs: Date.now(), seedWorkspace: 'seed' });
    const trabalho = out.metricas.find((m) => m.codigo === 'trabalho_automatico')!;
    expect(trabalho.valor).toBe(2); // real + seed; demo fora do recorte default e retries deduped
    expect(trabalho.composicao[0]!.rota).toContain('#/operacao');
    expect(trabalho.workspace.origens.demonstracao).toBe(0);
    expect(trabalho.denominador.valor).toBe(3);
    expect(out.custo.incluidoComoImpactoReal).toBe(false);
    const comDemo = calcularMetricasOperacionais({ eventos: evs, totalPedidos: 3, totalCasos: 1, agoraMs: Date.now(), seedWorkspace: 'seed', incluirDemonstracao: true });
    const trabalhoComDemo = comDemo.metricas.find((m) => m.codigo === 'trabalho_automatico')!;
    expect(trabalhoComDemo.valor).toBe(3);
    expect(trabalhoComDemo.workspace.origens).toEqual({ real: 1, seed: 1, demonstracao: 1 });
    const soDemo = calcularMetricasOperacionais({ eventos: evs, totalPedidos: 3, totalCasos: 1, agoraMs: Date.now(), seedWorkspace: 'seed', incluirDemonstracao: true, workspaceFiltro: 'demo-demo1-ab12cd-g1' });
    const trabalhoDemo = soDemo.metricas.find((m) => m.codigo === 'trabalho_automatico')!;
    expect(trabalhoDemo.valor).toBe(1);
    expect(trabalhoDemo.workspace.origens).toEqual({ real: 0, seed: 0, demonstracao: 1 });
    await r.app.close();
  });

  it('valida CNPJ e nao infere transportadora por nome', () => {
    expect(normalizarCnpj('98.765.432/0001-98')).toBe('98765432000198');
    expect(cnpjValido('98765432000198')).toBe(true);
    expect(cnpjValido('12345678000123')).toBe(false);
    expect(decidirIdentidadeTransportadora({ cnpj: '12345678000123', existentesPorCnpj: [] })).toEqual({ destino: 'revisao', motivo: 'cnpj_invalido' });
    expect(decidirIdentidadeTransportadora({ cnpj: null, existentesPorCnpj: [] })).toEqual({ destino: 'revisao', motivo: 'identificador_ausente' });
  });

  it('namespace demo nunca entra na politica nem com curinga', () => {
    expect(ehWorkspaceDemonstracao('demo-cliente-ab12cd-g1')).toBe(true);
    expect(workspaceNaLista([TODOS_WORKSPACES], 'demo-cliente-ab12cd-g1')).toBe(false);
    expect(workspaceNaLista([TODOS_WORKSPACES], 'real-ws')).toBe(true);
  });
});
