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
  it('renderiza proposta inicial completa, com resumo editorial e ajuste recolhido por padrão', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, { proposta: PROPOSTA_BASE }),
    );

    expect(html).toContain('Proposta de mandato autônomo');
    expect(html).toContain('Krona Eletrônicos');
    expect(html).toContain('004821');
    expect(html).toContain('Pronto para revisão');
    expect(html).toContain(PROPOSTA_BASE.objetivo);
    expect(html).toContain('Previsão de entrega divergente entre NF-e e Planilha');
    expect(html).toContain('marina@loopback.test');
    expect(html).toContain('caio@loopback.test');
    expect(html).toContain('Solicitar status');
    expect(html).toContain('e-mail simulado (loopback)');
    expect(html).toContain('4 horas');
    expect(html).toContain('até 2 efeitos · teto R$ 1,00');

    expect(html).toContain('<details class="ia-mandato-ajuste">');
    expect(html).toContain('Ajustar vigência, teto ou alvos');
    expect(html).not.toContain('<details class="ia-mandato-ajuste" open');

    expect(html).toContain('Registrar proposta');
    expect(html).not.toContain('Aprovar mandato');
    expect(html).toContain('Recusar proposta');
    expect(html).toContain('Credencial de aprovador');
  });

  it('mostra "Aprovar mandato" apenas quando há credencial de aprovador informada', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, {
        proposta: PROPOSTA_BASE,
        credencialInicial: 'token-aprovador-teste',
      }),
    );

    expect(html).toContain('Aprovar mandato');
    expect(html).not.toContain('Registrar proposta');
  });

  it('expõe aviso fiel ao comportamento do servidor quando o pedido é exemplo da demonstração', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, {
        proposta: { ...PROPOSTA_BASE, somenteLeitura: true },
      }),
    );

    expect(html).toContain('role="note"');
    expect(html).toContain('Pedido de exemplo da demonstração');
    expect(html).toContain('somente leitura');
    expect(html).not.toContain('o servidor recusará');
  });

  it('no estado criado_pendente_aprovacao pede credencial inline e oferece link para Mandatos', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, {
        proposta: PROPOSTA_BASE,
        estadoInicial: 'criado_pendente_aprovacao',
        detalheInicial: DETALHE_APROVADO,
      }),
    );

    expect(html).toContain('Proposta registrada · aguarda aprovação');
    expect(html).toContain('type="password"');
    expect(html).toContain('Aprovar agora');
    expect(html).toContain('href="#/mandatos"');
    expect(html).toContain('Acompanhar em Mandatos');
  });

  it('no estado aprovado confirma ativação no servidor e aponta para #/mandatos', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, {
        proposta: PROPOSTA_BASE,
        estadoInicial: 'aprovado',
        detalheInicial: DETALHE_APROVADO,
      }),
    );

    expect(html).toContain('Mandato aprovado');
    expect(html).toContain('mnd-9988776655');
    expect(html).toContain('v2');
    expect(html).toContain('href="#/mandatos"');
    expect(html).not.toContain('Recusar proposta');
  });

  it('no estado recusado deixa claro que nada foi gravado e permite reabrir', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, {
        proposta: PROPOSTA_BASE,
        estadoInicial: 'recusado',
      }),
    );

    expect(html).toContain('Proposta recusada');
    expect(html).toContain('Nenhum mandato foi gravado ou enviado');
    expect(html).toContain('Reabrir proposta');
    expect(html).not.toContain('Aprovar mandato');
    expect(html).not.toContain('Registrar proposta');
  });

  it('liga região semântica ao título e associa labels aos campos de formulário', () => {
    const html = renderToStaticMarkup(
      createElement(BlocoPropostaMandato, { proposta: PROPOSTA_BASE }),
    );

    const matchSection = /aria-labelledby="([^"]+)"/.exec(html);
    expect(matchSection?.[1]).toBeTruthy();
    expect(html).toContain(`<h3 id="${matchSection?.[1]}">Proposta de mandato autônomo</h3>`);

    const matchLabel = /<label[^>]*for="([^"]+)"/.exec(html);
    expect(matchLabel?.[1]).toBeTruthy();
    expect(html).toContain(`id="${matchLabel?.[1]}"`);
  });
});
