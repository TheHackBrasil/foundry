// Dossie compartilhado (spec 0020, RF23-RF28): o objeto inteiro e auditado
// com valores sentinela — e-mail, telefone, segredo, token e transcricao em
// payload, detalhe de pendencia, texto do parceiro, resolucao, motivo/autor
// de decisao e de acao. A fronteira publica redige texto livre e omite
// payload sensivel; o dossie interno mantem fidelidade.

import { describe, expect, it } from 'vitest';
import { montarDossie, payloadCompartilhavel, problemaDoCaso, redigirTextoPublico } from './dossie.js';
import { documentoComprovaEntrega, documentosProbatorios, resolverEvidencia } from './evidencia.js';
import type { AcaoSetor, DecisaoOperacional } from './decisao.js';
import type { Caso, Evento } from './model.js';

const EMAIL = 'contato-sigilo@parceiro.dev';
const FONE = '+55 11 91234-5678';
const TOKEN = 'tok-sentinela-parceiro';
const SEGREDO = 'segredo-interno-001';
const TRANSCRICAO = 'transcricao sigilosa da ligacao';
const PEDIDO = '35260123456789000123550010000000011000000099';

let seq = 0;
function ev(tipo: Evento['tipo'], payload: Record<string, unknown>, hash?: string): Evento {
  seq += 1;
  return {
    pedidoId: PEDIDO,
    seq,
    tipo,
    payload,
    ts: new Date(Date.parse('2026-01-20T10:00:00Z') + seq * 1000).toISOString(),
    prevHash: seq === 1 ? '0'.repeat(64) : 'f'.repeat(64),
    hash: hash ?? String(seq).padStart(64, '0'),
  };
}

function eventosSentinela(): Evento[] {
  seq = 0;
  return [
    ev('nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: { emitente: { nome: 'Fornecedor' } } }),
    ev('pendencia_aberta', { motivo: 'entrega_sem_confirmacao', detalhe: `cobrar em ${EMAIL} ou ${FONE}`, token: TOKEN }),
    ev('status_declarado', {
      fonte: 'email_transportadora',
      campos: { status: 'entregue' },
      dados: { remetente: EMAIL, telefone: FONE, segredo_msgid: SEGREDO, transcricao: TRANSCRICAO },
    }),
    ev('caso_resposta_parceiro', { casoId: `${PEDIDO}:2`, acao: 'contestar', texto: `me chama em ${EMAIL} ou ${FONE}` }),
  ];
}

function casoSentinela(): Caso {
  return {
    id: `${PEDIDO}:2`,
    pedidoId: PEDIDO,
    origem: 'pendencia',
    origemSeq: 2,
    status: 'contestado',
    pendencia: { motivo: 'entrega_sem_confirmacao', detalhe: `cobrar em ${EMAIL} ou ${FONE}` },
    abertoEm: '2026-01-20T10:00:02Z',
    ciclos: 0,
    ultimaRespostaParceiro: { acao: 'contestar', texto: `me chama em ${EMAIL} ou ${FONE}`, em: '2026-01-20T10:00:04Z' },
    resolucao: `resolvido falando com ${EMAIL}`,
    workspaceId: 'ws-sentinela-interna',
  };
}

function decisaoSentinela(): DecisaoOperacional {
  return {
    id: 'dec-1',
    workspaceId: 'ws',
    pedidoId: PEDIDO,
    casoId: `${PEDIDO}:2`,
    tipo: 'solicitacao_comprovante',
    motivo: `cobrar comprovante em ${EMAIL} ou ${FONE}`,
    autor: `Ana ${FONE}`,
    setor: 'transportadora',
    prazo: null,
    estado: 'registrada',
    evidencias: [],
    criadoEm: '2026-01-20T11:00:00Z',
    atualizadoEm: '2026-01-20T11:00:00Z',
  };
}

function acaoSentinela(): AcaoSetor {
  return {
    id: 'ac-1',
    decisaoId: 'dec-1',
    workspaceId: 'ws',
    pedidoId: PEDIDO,
    casoId: `${PEDIDO}:2`,
    setor: 'transportadora',
    autor: `Ana ${EMAIL}`,
    motivo: `ligar para ${FONE} ou escrever para ${EMAIL}`,
    prazo: null,
    estado: 'pendente',
    evidenciaHash: null,
    cienteEm: null,
    cientePor: null,
    concluidaEm: null,
    concluidoPor: null,
    criadoEm: '2026-01-20T11:00:00Z',
    atualizadoEm: '2026-01-20T11:00:00Z',
  };
}

describe('redacao de texto livre na fronteira publica', () => {
  it('redige e-mail e telefone preservando o resto da frase', () => {
    expect(redigirTextoPublico(`fale com ${EMAIL}`)).toBe('fale com [e-mail redigido]');
    expect(redigirTextoPublico(`ligue ${FONE}`)).toBe('ligue [telefone redigido]');
    expect(redigirTextoPublico('texto sem contato')).toBe('texto sem contato');
    // Chave de NF-e (44 digitos) e CNPJ nao sao confundidos com telefone.
    expect(redigirTextoPublico(PEDIDO)).toBe(PEDIDO);
    expect(redigirTextoPublico('cnpj 98765432000198')).toBe('cnpj 98765432000198');
  });
});

describe('dossie compartilhado nao vaza sentinela em nenhum campo', () => {
  it('objeto inteiro auditado: payload, pendencia, parceiro, resolucao, decisao, acao, narrativa', () => {
    const dossie = montarDossie({
      caso: casoSentinela(),
      eventos: eventosSentinela(),
      decisoes: [decisaoSentinela()],
      acoes: [acaoSentinela()],
      compartilhado: true,
    });
    const json = JSON.stringify(dossie);
    for (const sentinela of [EMAIL, '91234-5678', TOKEN, SEGREDO, TRANSCRICAO]) {
      expect(json).not.toContain(sentinela);
    }
    // O texto livre sobrevive redigido, nao some nem vaza.
    expect(dossie.decisoes[0]!.motivo).toContain('[e-mail redigido]');
    expect(dossie.decisoes[0]!.motivo).toContain('[telefone redigido]');
    expect(dossie.acoes[0]!.motivo).toContain('[telefone redigido]');
    expect(dossie.acoes[0]!.autor).toContain('[e-mail redigido]');
    expect(dossie.caso.ultimaRespostaParceiro?.texto).toContain('[e-mail redigido]');
    expect(dossie.caso.pendencia?.detalhe).toContain('[telefone redigido]');
    expect(dossie.caso.resolucao).toContain('[e-mail redigido]');
    // Payloads com contato/segredo/transcricao/token sao omitidos inteiros.
    expect(dossie.trilha.find((e) => e.tipo === 'pendencia_aberta')?.payloadOmitido).toBe(true);
    expect(dossie.trilha.find((e) => e.tipo === 'status_declarado')?.payloadOmitido).toBe(true);
    // Documento fiscal sem contato no payload segue visivel para a narrativa.
    expect(dossie.trilha.find((e) => e.tipo === 'nfe')?.payloadOmitido).toBeUndefined();
    // Mesmo um evento malformado com contato dentro de `campos` nao atravessa
    // as declaracoes publicas: so os campos vigiados entram, redigidos.
    const malformado = ev('planilha', { fonte: 'planilha', campos: { status: `pendente ${EMAIL}`, extra: EMAIL }, dados: {} });
    const publicoMalformado = montarDossie({ caso: casoSentinela(), eventos: [malformado], decisoes: [], acoes: [], compartilhado: true });
    expect(JSON.stringify(publicoMalformado.declaracoes)).not.toContain(EMAIL);
    expect(publicoMalformado.declaracoes[0]!.campos.status).toContain('[e-mail redigido]');
    expect(JSON.stringify(publicoMalformado.declaracoes[0]!.campos)).not.toContain('extra');
    // workspaceId das decisoes/acoes internas nao atravessa o DTO.
    expect(json).not.toContain('"workspaceId"');
    expect(json).not.toContain('ws-sentinela-interna');
  });

  it('dossie interno mantem fidelidade do texto livre', () => {
    const dossie = montarDossie({
      caso: casoSentinela(),
      eventos: eventosSentinela(),
      decisoes: [decisaoSentinela()],
      acoes: [acaoSentinela()],
    });
    expect(dossie.decisoes[0]!.motivo).toContain(EMAIL);
    expect(dossie.caso.ultimaRespostaParceiro?.texto).toContain(FONE);
  });

  it('estrutura legivel: problema, declaracoes, documentos, pendencias e entrega separada', () => {
    const dossie = montarDossie({
      caso: casoSentinela(),
      eventos: eventosSentinela(),
      decisoes: [decisaoSentinela()],
      acoes: [acaoSentinela()],
      compartilhado: true,
    });
    expect(dossie.problema).toContain('entrega declarada sem comprovante');
    expect(dossie.documentos.map((d) => d.tipo)).toEqual(['nfe', 'status_declarado']);
    expect(dossie.declaracoes.some((d) => d.campos.status === 'entregue')).toBe(true);
    expect(dossie.entrega.declarada).toBe(true);
    expect(dossie.entrega.comprovada).toBe(false);
    expect(dossie.pendencias.length).toBeGreaterThan(0);
    expect(dossie.pendencias.join(' ')).not.toContain(FONE);
  });

  it('nao trata documento probatorio do pedido como ausente quando ele ainda nao foi vinculado ao caso', () => {
    // Preparação
    const eventos = eventosSentinela();
    eventos.push(ev('pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} }));

    // Ação
    const dossie = montarDossie({
      caso: casoSentinela(),
      eventos,
      decisoes: [],
      acoes: [],
      compartilhado: true,
    });

    // Verificação
    expect(dossie.entrega.documentoProbatorioPedido).toBe(true);
    expect(dossie.entrega.documentoProbatorioPendenteVinculo).toBe(true);
    expect(dossie.pendencias.join(' ')).toContain('existe documento no pedido, ainda não vinculado/validado neste caso');
    expect(dossie.pendencias.join(' ')).not.toContain('ainda não há documento recebido');
  });
});

describe('resolucao probatoria de evidencia', () => {
  it('distingue hash invalido, inexistente, evento interno e tipo inadequado', () => {
    const eventos = eventosSentinela();
    expect(resolverEvidencia(eventos, 'xyz', false)).toEqual({ ok: false, erro: 'hash_invalido' });
    expect(resolverEvidencia(eventos, 'a'.repeat(64), false)).toEqual({ ok: false, erro: 'nao_encontrada' });
    const pendencia = eventos.find((e) => e.tipo === 'pendencia_aberta')!;
    expect(resolverEvidencia(eventos, pendencia.hash, false)).toEqual({ ok: false, erro: 'nao_e_documento' });
    // NF-e e documento, mas nao prova entrega — nem mesmo quando o campo
    // fiscal/status declarado diz 'entregue'.
    const nfe = eventos.find((e) => e.tipo === 'nfe')!;
    expect(resolverEvidencia(eventos, nfe.hash, false).ok).toBe(true);
    expect(resolverEvidencia(eventos, nfe.hash, true)).toEqual({ ok: false, erro: 'tipo_inadequado' });
    const nfeEntregue = { ...nfe, payload: { ...nfe.payload, campos: { status: 'entregue' } } };
    expect(documentoComprovaEntrega(nfeEntregue)).toBe(false);
    // A declaracao de status com entregue e documento, mas nunca prova de si mesma.
    const declaracao = eventos.find((e) => e.tipo === 'status_declarado')!;
    expect(documentoComprovaEntrega(declaracao)).toBe(false);
    expect(resolverEvidencia(eventos, declaracao.hash, true)).toEqual({ ok: false, erro: 'tipo_inadequado' });
  });

  it('pdf com entrega declarada serve como comprovante', () => {
    seq = 10;
    const canhoto = ev('pdf', { fonte: 'pdf', campos: { status: 'entregue' }, dados: {} });
    expect(documentoComprovaEntrega(canhoto)).toBe(true);
    const r = resolverEvidencia([canhoto], canhoto.hash, true);
    expect(r.ok).toBe(true);
  });

  it('documentos probatorios listam so documentos com referencia e adequacao', () => {
    const docs = documentosProbatorios(eventosSentinela());
    expect(docs.every((d) => d.hash.length === 64)).toBe(true);
    expect(docs.find((d) => d.tipo === 'nfe')?.serveComprovanteEntrega).toBe(false);
    expect(docs.find((d) => d.tipo === 'status_declarado')?.serveComprovanteEntrega).toBe(false);
  });
});

describe('problema do caso em linguagem de operacao', () => {
  it('traduz motivo canonico e nao inventa rotulo para codigo desconhecido', () => {
    expect(problemaDoCaso(casoSentinela())).toBe('Pendência: entrega declarada sem comprovante');
    const divergente: Caso = { ...casoSentinela(), origem: 'divergencia', divergencia: { campo: 'pesoTotal', fonteA: 'nfe', fonteB: 'cte', valorA: 1, valorB: 2 } };
    expect(problemaDoCaso(divergente)).toBe('Divergência em pesoTotal');
  });
});

describe('payloadCompartilhavel', () => {
  it('omite payload com chave de segredo mesmo sem contato', () => {
    expect(payloadCompartilhavel({ tipo: 'nfe', payload: { dados: { segredo_interno: 'x' } } })).toBeNull();
    expect(payloadCompartilhavel({ tipo: 'nfe', payload: { fonte: 'nfe', campos: {} } })).not.toBeNull();
  });
});
