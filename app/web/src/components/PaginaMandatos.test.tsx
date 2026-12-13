// Acompanhamento do mandato renderizado estaticamente: nomes legiveis das
// APIs, link canonico do caso, rotulos honestos de estado e nenhum botao de
// confirmacao por efeito (a decisao e so do mandato, no servidor).

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { montarResolucaoNomes, type MandatoDetalhe } from '../mandatoAutonomia.ts';
import type { CasoLista } from '../operacao/dominio.ts';
import { DetalheMandato, PaginaMandatos, PainelAcompanhamentoVazio } from './PaginaMandatos.tsx';

const detalheBase = (estado: string): MandatoDetalhe =>
  ({
    mandato: {
      mandatoId: 'mnd-0123456789abcdef',
      versao: 2,
      estado,
      hash: 'sha256:abcdef',
      criadoEm: '2026-11-29T10:00:00Z',
      atualizadoEm: '2026-11-29T11:00:00Z',
      definicao: {
        objetivo: 'Acompanhar status de dois casos sintéticos do mesmo pedido',
        escopo: {
          pedidos: ['PED-1'],
          casos: ['PED-1:c1', 'PED-1:c2'],
          destinatarios: ['marina@loopback.test', 'caio@loopback.test'],
          alvos: [
            { pedidoId: 'PED-1', casoId: 'PED-1:c1', destinatario: 'marina@loopback.test' },
            { pedidoId: 'PED-1', casoId: 'PED-1:c2', destinatario: 'caio@loopback.test' },
          ],
        },
        acoes: ['solicitar_status'],
        canais: ['email_loopback'],
        vigencia: { iniciaEm: '2026-11-29T10:00:00Z', expiraEm: '2026-11-29T14:00:00Z' },
        limites: { maxEfeitos: 2, maxTentativasPorEfeito: 1, tetoCustoBrl: 1 },
      },
    },
    uso: { efeitosReservadosOuIniciados: 2, custoReservadoBrl: 0.002 },
    intencoes: [
      {
        operacaoId: 'op-1',
        efeitoKey: 'efeito:1',
        acao: 'solicitar_status',
        canal: 'email_loopback',
        pedidoId: 'PED-1',
        casoId: 'PED-1:c1',
        destinatario: 'marina@loopback.test',
        conteudo: { assunto: 'Status do pedido PED-1' },
        payloadHash: 'sha256:1',
        custoEstimadoBrl: 0.001,
        tentativa: 1,
        estado: 'aceito',
        motivo: null,
        retomarEm: null,
        idExterno: 'loopback-1',
        recibo: { adaptador: 'loopback' },
        criadoEm: '2026-11-29T10:05:00Z',
        atualizadoEm: '2026-11-29T10:06:00Z',
        despachadoEm: '2026-11-29T10:05:30Z',
        finalizadoEm: '2026-11-29T10:06:00Z',
      },
      {
        operacaoId: 'op-2',
        efeitoKey: 'efeito:2',
        acao: 'solicitar_status',
        canal: 'email_loopback',
        pedidoId: 'PED-1',
        casoId: 'PED-1:c2',
        destinatario: 'caio@loopback.test',
        conteudo: {},
        payloadHash: 'sha256:2',
        custoEstimadoBrl: 0.001,
        tentativa: 0,
        estado: 'aguardando',
        motivo: 'fora_da_janela',
        retomarEm: '2026-11-29T12:00:00Z',
        idExterno: null,
        recibo: null,
        criadoEm: '2026-11-29T10:05:00Z',
        atualizadoEm: '2026-11-29T10:05:00Z',
        despachadoEm: null,
        finalizadoEm: null,
      },
    ],
    decisoes: [
      { id: 1, tipo: 'permitir', motivos: ['escopo_coberto'], operacaoId: 'op-1', criadoEm: '2026-11-29T10:05:00Z' },
      { id: 2, tipo: 'aguardar', motivos: ['fora_da_janela'], operacaoId: 'op-2', criadoEm: '2026-11-29T10:05:01Z' },
    ],
    transicoes: [
      { id: 1, transicao: 'criar', estadoAnterior: 'proposto', estadoNovo: 'proposto', ator: 'solicitante_workspace', motivo: null, criadoEm: '2026-11-29T10:00:00Z' },
      { id: 2, transicao: 'aprovar', estadoAnterior: 'proposto', estadoNovo: 'ativo', ator: 'aprovador', motivo: null, criadoEm: '2026-11-29T10:02:00Z' },
    ],
    efeitos: [
      {
        efeitoKey: 'efeito:1',
        operacaoId: 'op-1',
        destinatario: 'marina@loopback.test',
        assunto: 'Status do pedido PED-1',
        corpo: 'Qual o status atual?',
        payload: { casoId: 'PED-1:c1' },
        capturadoEm: '2026-11-29T10:05:30Z',
      },
    ],
    vinculos: [
      {
        operacaoId: 'op-3',
        efeitoKey: 'efeito:3',
        operacaoOrigem: 'op-0',
        mandatoOrigem: 'mnd-origem',
        estadoOrigem: 'aceito',
        criadoEm: '2026-11-29T10:07:00Z',
      },
    ],
    modoExecucao: 'local_degradado',
    intervencoesHumanas: 1,
    intervencoesPosAprovacao: 0,
  }) as MandatoDetalhe;

const nomes = montarResolucaoNomes(
  [{ pedidoId: 'PED-1', totalEventos: 5, criadoEm: '2026-11-29T09:00:00Z', ultimoEm: '2026-11-29T10:00:00Z', emitente: 'Krona Eletrônicos' }],
  [
    {
      id: 'PED-1:c1',
      pedidoId: 'PED-1',
      origem: 'pendencia',
      origemSeq: 1,
      status: 'aberto',
      pendencia: { motivo: 'sem_atualizacao' },
      abertoEm: '2026-11-29T09:30:00Z',
      ciclos: 0,
    } as CasoLista,
    {
      id: 'PED-1:c2',
      pedidoId: 'PED-1',
      origem: 'divergencia',
      origemSeq: 2,
      status: 'aberto',
      divergencia: {
        campo: 'previsaoEntrega',
        fonteA: 'nfe',
        fonteB: 'cte',
        valorA: '2026-12-01',
        valorB: '2026-12-03',
        tipo: 'contradicao',
      },
      abertoEm: '2026-11-29T09:31:00Z',
      ciclos: 0,
    } as CasoLista,
  ],
  [
    { parte: 'transportadora', nome: 'Marina Express', canal: 'email', destino: 'marina@loopback.test', fonte: 'manual' },
  ],
);

const renderDetalhe = (estado: string, enviando: Parameters<typeof DetalheMandato>[0]['enviando'] = null) =>
  renderToStaticMarkup(
    createElement(DetalheMandato, {
      detalhe: detalheBase(estado),
      nomes,
      enviando,
      aviso: null,
      aoAgir: () => {},
    }),
  );

describe('DetalheMandato', () => {
  it('resolve nomes legíveis e linka o caso pelo hash canônico', () => {
    const html = renderDetalhe('ativo');
    expect(html).toContain('Krona Eletrônicos');
    expect(html).toContain('Marina Express');
    expect(html).toContain('marina@loopback.test');
    expect(html).toContain('Pedido sem atualização além do limite');
    expect(html).toContain('href="#/casos/caso/PED-1%3Ac1"');
    expect(html).not.toContain('>PED-1<');
  });

  it('distingue espera e aceite simulado sem chamar de entrega real', () => {
    const html = renderDetalhe('ativo');
    expect(html).toContain('Aceito no transporte simulado');
    expect(html).toContain('Em espera');
    expect(html).toContain('Captura local');
    expect(html).not.toMatch(/>\s*Entregue\s*</);
    expect(html).toContain('fora da janela autorizada');
  });

  it('mostra consumo contra o teto e vínculo de deduplicação', () => {
    const html = renderDetalhe('ativo');
    expect(html).toContain('2 de 2 efeitos');
    expect(html).toContain('Efeito coberto por deduplicação');
    expect(html).toContain('Capturas no transporte simulado');
  });

  it('habilita só as decisões válidas do estado e nenhuma confirma por efeito', () => {
    const ativo = renderDetalhe('ativo');
    expect(ativo).toContain('Pausar');
    expect(ativo).toContain('Revogar');
    expect(ativo).toContain('Aprovar mandato');
    // No estado ativo, aprovar/retomar ficam desabilitados pelo servidor.
    expect(ativo).toMatch(/disabled=""[^>]*>Aprovar mandato/);
    expect(ativo).not.toContain('Confirmar envio');
    expect(ativo).not.toContain('Autorizar efeito');

    const revogado = renderDetalhe('revogado');
    expect(revogado).toMatch(/disabled=""[^>]*>Pausar/);
    expect(revogado).toMatch(/disabled=""[^>]*>Revogar/);
  });

  it('anuncia estado para leitor de tela e guarda dados técnicos em detalhes', () => {
    const html = renderDetalhe('ativo');
    expect(html).toContain('so-leitor');
    expect(html).toContain('estado Ativo');
    expect(html).toContain('<details');
    expect(html).toContain('hash do payload');
    expect(html).toContain('Identificadores e histórico do mandato');
  });

  it('reflete envio no controle com aria-busy', () => {
    const html = renderDetalhe('ativo', 'pausar');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Pausando…');
  });
});

describe('PaginaMandatos orientada a acompanhamento', () => {
  it('estado vazio direciona para o Assistente IA sem formulário manual aberto', () => {
    const html = renderToStaticMarkup(createElement(PainelAcompanhamentoVazio));
    expect(html).toContain('Nenhum mandato em acompanhamento');
    expect(html).toContain('Propor mandato com a IA');
    expect(html).toContain('href="#/ia"');
    expect(html).toContain('Propostas e aprovações acontecem no Assistente IA.');
    expect(html).not.toContain('mand-trilha');
    expect(html).not.toContain('IA monta a proposta');
    expect(html).not.toContain('<form');
  });

  it('mantém proposta manual recolhida por padrão e mostra skeleton na carga inicial', () => {
    const html = renderToStaticMarkup(createElement(PaginaMandatos));
    expect(html).toContain('Carregando mandatos…');
    expect(html).toContain('Proposta manual (modo avançado)');
    expect(html).toMatch(/<details class="mand-cartao mand-recolhivel mand-avancado">(?!\s*open)/);
    expect(html).not.toMatch(/<details[^>]*mand-avancado[^>]*open/);
  });
});
