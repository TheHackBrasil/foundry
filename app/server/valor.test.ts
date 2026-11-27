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
    const dec = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/decisoes`, payload: {
      tipo: 'solicitacao_comprovante', motivo: 'entrega declarada sem POD', autor: 'Ana', setor: 'transportadora',
      prazo: '2026-01-21T12:00:00Z', evidencias: [HASH], acoes: [{ setor: 'transportadora' }],
    }});
    expect(dec.statusCode).toBe(200);
    const corpo = dec.json() as { decisao: { id: string; autor: string }; acoes: Array<{ id: string }> };
    expect(corpo.decisao.autor).toBe('Ana');
    const acaoId = corpo.acoes[0]!.id;
    const semProva = await app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/concluir`, payload: { autor: 'Ana' } });
    expect(semProva.statusCode).toBe(422);
    const ciencia = await app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/ciencia`, payload: { autor: 'Ana' } });
    expect(ciencia.statusCode).toBe(200);
    let casos = projetarCasos(await store.eventosDoPedido(PEDIDO));
    expect(casos.find((c) => c.id === casoId)!.status).not.toBe('resolvido');
    const fim = await app.inject({ method: 'POST', url: `/api/acoes/${acaoId}/concluir`, payload: { autor: 'Ana', evidenciaHash: HASH } });
    expect(fim.statusCode).toBe(200);
    const eventos = await store.eventosDoPedido(PEDIDO);
    expect(eventos.some((e) => e.tipo === 'comprovante_vinculado')).toBe(true);
  });

  it('compartilha dossie somente leitura, filtra segredo e contato e nao atravessa workspace', async () => {
    const casoId = `${PEDIDO}:2`;
    await store.append(PEDIDO, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { status: 'em_transito' },
      dados: {
        remetente: 'ops-sigilo@transp.dev',
        telefone: '+55 11 91234-5678',
        segredo_msgid: 'segredo-interno-001',
      },
    });
    const share = await app.inject({ method: 'POST', url: `/api/casos/${encodeURIComponent(casoId)}/compartilhamentos`, payload: { criadoPor: 'Ana' } });
    expect(share.statusCode).toBe(200);
    const compartilhamento = share.json() as { token: string; url: string };
    expect(compartilhamento.url).toMatch(/^#\/dossie-compartilhado\//);
    const { token } = compartilhamento;
    const pub = await app.inject({ method: 'GET', url: `/api/dossie-compartilhado/${token}` });
    expect(pub.statusCode).toBe(200);
    const corpo = pub.json() as { escopo: string; dossie: { trilha: Array<{ tipo: string; payloadOmitido?: boolean }> } };
    const texto = JSON.stringify(corpo);
    expect(texto).not.toContain('tok-secreto');
    expect(texto).not.toContain('segredo-interno-001');
    expect(texto).not.toContain('ops-sigilo@transp.dev');
    expect(texto).not.toContain('91234-5678');
    expect(corpo.dossie.trilha.find((e) => e.tipo === 'pendencia_aberta')?.payloadOmitido).toBe(true);
    expect(corpo.dossie.trilha.find((e) => e.tipo === 'status_declarado')?.payloadOmitido).toBe(true);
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
    const corpo = primeira.json() as { totalCargas: number; criadas: number; reutilizadas: number; cobrancas: Array<{ pedidoId: string; cobrancaId: number; destinatario: string | null }> };
    expect(corpo.totalCargas).toBe(2);
    expect(corpo.criadas).toBe(2);
    expect(new Set(corpo.cobrancas.map((c) => c.pedidoId))).toEqual(new Set([PEDIDO, PEDIDO2]));
    expect(new Set(corpo.cobrancas.map((c) => c.cobrancaId)).size).toBe(2);
    expect(corpo.cobrancas.every((c) => c.destinatario === 'ops@transp.dev')).toBe(true);
    const repetida = await app.inject({ method: 'POST', url: `/api/viagens/${viagemId}/solicitar-posicao` });
    const rep = repetida.json() as { criadas: number; reutilizadas: number; cobrancas: Array<{ cobrancaId: number }> };
    expect(rep.criadas).toBe(0);
    expect(rep.reutilizadas).toBe(2);
    expect(rep.cobrancas.map((c) => c.cobrancaId)).toEqual(corpo.cobrancas.map((c) => c.cobrancaId));
    const ev1 = await store.eventosDoPedido(PEDIDO);
    const ev2 = await store.eventosDoPedido(PEDIDO2);
    expect(ev1.filter((e) => e.tipo === 'posicao_viagem_solicitada')).toHaveLength(1);
    expect(ev2.filter((e) => e.tipo === 'posicao_viagem_solicitada')).toHaveLength(1);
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
    expect(corpo.avisosConfiguracao).toEqual(expect.arrayContaining([expect.objectContaining({ codigo: 'smtp_ausente', ocorrencias: 1 })]));
    expect(corpo.avisosConfiguracao[0]!.destinoCorrecao).toContain('SMTP_HOST');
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
