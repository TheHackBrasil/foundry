import { describe, expect, it } from 'vitest';
import { decidirAcaoPosEnvio } from './envioResultado.ts';

describe('decidirAcaoPosEnvio', () => {
  it('abre o pedido direto quando todos os arquivos foram aceitos', () => {
    // Preparação
    const resumo = {
      primeiroPedidoId: 'pedido-1',
      primeiraRevisao: null,
      houveRejeicao: false,
    };

    // Ação
    const acao = decidirAcaoPosEnvio(resumo);

    // Verificação
    expect(acao).toEqual({ tipo: 'abrir-pedido', pedidoId: 'pedido-1' });
  });

  it('retém o pedido aceito quando outro arquivo do mesmo envio foi rejeitado', () => {
    // Preparação
    const resumo = {
      primeiroPedidoId: 'pedido-1',
      primeiraRevisao: null,
      houveRejeicao: true,
    };

    // Ação
    const acao = decidirAcaoPosEnvio(resumo);

    // Verificação
    expect(acao).toEqual({ tipo: 'reter-feedback', pedidoId: 'pedido-1' });
  });

  it('abre a revisão quando não há pedido aceito nem rejeição', () => {
    // Preparação
    const resumo = {
      primeiroPedidoId: null,
      primeiraRevisao: { id: 42, nome: 'planilha.xlsx' },
      houveRejeicao: false,
    };

    // Ação
    const acao = decidirAcaoPosEnvio(resumo);

    // Verificação
    expect(acao).toEqual({ tipo: 'abrir-revisao', revisaoId: 42, nomeArquivo: 'planilha.xlsx' });
  });

  it('não descarta a revisão como navegação quando também houve rejeição', () => {
    // Preparação
    const resumo = {
      primeiroPedidoId: null,
      primeiraRevisao: { id: 42, nome: 'planilha.xlsx' },
      houveRejeicao: true,
    };

    // Ação
    const acao = decidirAcaoPosEnvio(resumo);

    // Verificação
    expect(acao).toEqual({ tipo: 'reter-feedback', pedidoId: null });
  });
});
