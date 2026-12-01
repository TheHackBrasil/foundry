import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MandatoDetalhe } from '../../mandatoAutonomia.ts';
import {
  BlocoPropostaMandato,
  type PropostaMandatoDados,
} from './BlocoPropostaMandato.tsx';

const PROPOSTA_BASE: PropostaMandatoDados = {
  pedidoId: '35260211222333000181550010000048211000004821',
  nomePedido: 'Krona Eletrônicos',
  objetivo: 'Acompanhar status de Krona Eletrônicos (004821) dentro dos limites aprovados',
  alvos: [
    {
      pedidoId: '35260211222333000181550010000048211000004821',
      casoId: 'PED-1:c1',
      tituloCaso: 'Previsão de entrega divergente entre NF-e e Planilha',
      destinatario: 'marina@loopback.test',
    },
    {
      pedidoId: '35260211222333000181550010000048211000004821',
      casoId: 'PED-1:c2',
      tituloCaso: 'Volume divergente no CT-e',
      destinatario: 'caio@loopback.test',
    },
  ],
  horasValidade: 4,
  maxEfeitos: 2,
  tetoCustoBrl: 1,
  somenteLeitura: false,
  notaEscopo: null,
};

const DETALHE_APROVADO: MandatoDetalhe = {
  mandato: {
    mandatoId: 'mnd-9988776655',
    versao: 2,
    estado: 'ativo',
    hash: 'sha256:1234',
    criadoEm: '2026-11-30T10:00:00Z',
    atualizadoEm: '2026-11-30T10:01:00Z',
    definicao: {
      objetivo: PROPOSTA_BASE.objetivo,
      escopo: {
        pedidos: [PROPOSTA_BASE.pedidoId],
        casos: ['PED-1:c1', 'PED-1:c2'],
        destinatarios: ['marina@loopback.test', 'caio@loopback.test'],
        alvos: PROPOSTA_BASE.alvos.map(({ pedidoId, casoId, destinatario }) => ({
          pedidoId,
          casoId,
          destinatario,
        })),
      },
      acoes: ['solicitar_status'],
      canais: ['email_loopback'],
      vigencia: {
        iniciaEm: '2026-11-30T10:00:00Z',
        expiraEm: '2026-11-30T14:00:00Z',
      },
      limites: { maxEfeitos: 2, maxTentativasPorEfeito: 1, tetoCustoBrl: 1 },
    },
  },
  uso: { efeitosReservadosOuIniciados: 0, custoReservadoBrl: 0 },
  intencoes: [],
  decisoes: [],
  transicoes: [],
  efeitos: [],
  intervencoesHumanas: 1,
  intervencoesPosAprovacao: 0,
};

describe('BlocoPropostaMandato', () => {
  it('abre no wizard limpo: etapa 1 com escopo, destinatário editável e ID de caso fora de input', () => {
    const html = renderToStaticMarkup(createElement(BlocoPropostaMandato, { proposta: PROPOSTA_BASE }));
    expect(html).toContain('Etapa 1 de 3');
    expect(html).toContain('Escopo e alvo');
    expect(html).toContain('Previsão de entrega divergente entre NF-e e Planilha');
    expect(html).toContain('value="marina@loopback.test"');
    expect(html).not.toContain('value="PED-1:c1"');
    expect(html).toContain('Continuar');
    expect(html).toContain('Recusar');
    expect(html).not.toContain('Ajustar vigência, teto ou alvos');
  });

  it('cobre a máquina do fluxo 1 → 2 → prévia 3 e volta sem perder a etapa anterior', async () => {
    const mod = await import('./BlocoPropostaMandato.tsx');
    expect(mod.proximaEtapaWizard(1)).toBe(2);
    expect(mod.proximaEtapaWizard(2)).toBe(3);
    expect(mod.etapaAnteriorWizard(3)).toBe(2);
    expect(mod.etapaAnteriorWizard(2)).toBe(1);
  });

  it('mostra aviso discreto e fiel quando o pedido é somente leitura', () => {
    const html = renderToStaticMarkup(createElement(BlocoPropostaMandato, { proposta: { ...PROPOSTA_BASE, somenteLeitura: true } }));
    expect(html).toContain('role="note"');
    expect(html).toContain('workspace somente leitura');
    expect(html).not.toContain('banner');
  });

  it('no estado pendente mostra prévia consolidada, credencial inline e link para Mandatos', () => {
    const html = renderToStaticMarkup(createElement(BlocoPropostaMandato, { proposta: PROPOSTA_BASE, estadoInicial: 'criado_pendente_aprovacao', detalheInicial: DETALHE_APROVADO }));
    expect(html).toContain('Aguarda aprovação');
    expect(html).toContain('Objetivo');
    expect(html).toContain('Vigência');
    expect(html).toContain('type="password"');
    expect(html).toContain('Aprovar agora');
    expect(html).toContain('href="#/mandatos"');
  });

  it('no estado aprovado confirma ativação e aponta para Mandatos', () => {
    const html = renderToStaticMarkup(createElement(BlocoPropostaMandato, { proposta: PROPOSTA_BASE, estadoInicial: 'aprovado', detalheInicial: DETALHE_APROVADO }));
    expect(html).toContain('Mandato aprovado');
    expect(html).toContain('mnd-9988776655');
    expect(html).toContain('href="#/mandatos"');
  });

  it('no estado recusado deixa claro que nada foi gravado e permite reabrir', () => {
    const html = renderToStaticMarkup(createElement(BlocoPropostaMandato, { proposta: PROPOSTA_BASE, estadoInicial: 'recusado' }));
    expect(html).toContain('Proposta recusada');
    expect(html).toContain('Nenhum mandato foi gravado ou enviado');
    expect(html).toContain('Reabrir proposta');
  });
});
