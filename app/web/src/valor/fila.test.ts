import { describe, expect, it } from 'vitest';
import type { ItemFilaOperacional } from '../../../shared/prioridade.ts';
import { adaptarAvisoServidor, adaptarItemFilaServidor } from './fila.ts';

const item = (extra: Partial<ItemFilaOperacional> = {}): ItemFilaOperacional => ({
  id: 'caso-1',
  casoId: 'caso-1',
  pedidoId: 'pedido-longo-1234567890',
  identificador: 'NF 123',
  empresa: 'Empresa',
  destino: 'CD cliente',
  problema: 'Entrega declarada sem comprovante',
  prazo: '2026-11-27T12:00:00Z',
  responsavel: 'transportadora',
  ultimaAcao: 'pendencia_aberta',
  decisaoHumanaPendente: true,
  janelaOperacional: null,
  cta: 'vincular_comprovante',
  fontesIncompletas: ['cte_ausente', 'janela_operacional_desconhecida'],
  motivoPrioridade: ['há uma decisão humana pendente', 'o prazo está vencido'],
  prioridade: {
    pontuacao: 180,
    motivoPrioridade: ['há uma decisão humana pendente', 'o prazo está vencido'],
    fatores: [
      { codigo: 'decisao_humana_pendente', descricao: 'há uma decisão humana pendente' },
      { codigo: 'prazo_vencido', descricao: 'o prazo está vencido' },
    ],
    prazoEstado: 'vencido',
    janelaEstado: 'desconhecida',
  },
  ...extra,
});

describe('adaptação da fila server-side', () => {
  it('preserva motivo e CTA calculados no servidor sem reordenar nem reimplementar prioridade', () => {
    const v = adaptarItemFilaServidor(item());
    expect(v.motivoPrioridade).toBe('há uma decisão humana pendente; o prazo está vencido');
    expect(v.cta.rotulo).toBe('Vincular comprovante');
    expect(v.cta.href).toBe('#/casos/caso/caso-1');
    expect(v.nivel).toBe('decisao_vencida');
    expect(v.prazo?.vencido).toBe(true);
    expect(v.ultimaAcao).toBe('Última atualização: pendência aberta');
  });


  it('caso de demonstração não vira trabalho acionável mesmo quando pertence à sessão', () => {
    const v = adaptarItemFilaServidor(item({ cta: 'assumir_caso', daSessao: true, proveniencia: 'demonstracao' }));
    expect(v.cta.rotulo).toBe('Ver caso');
    expect(v.cta.rotulo).not.toContain('Assumir');
    expect(v.exemplo).toBe(true);
    expect(v.proveniencia).toBe('demonstracao');
  });

  it('caso real da sessão preserva a ação operacional calculada pelo servidor', () => {
    const v = adaptarItemFilaServidor(item({ cta: 'assumir_caso', daSessao: true, proveniencia: 'real' }));
    expect(v.cta.rotulo).toBe('Assumir o caso');
    expect(v.exemplo).toBe(false);
  });

  it('marca fontes incompletas como detalhe explícito', () => {
    const v = adaptarItemFilaServidor(item());
    expect(v.detalhe).toContain('Fontes ainda incompletas: CT-e ainda não recebido; janela de recebimento ainda não informada');
    expect(v.detalhe).not.toContain('cte_ausente');
    expect(v.detalhe).not.toContain('janela_operacional_desconhecida');
  });

  it('mantém aviso de configuração consolidado com destino de correção', () => {
    const v = adaptarAvisoServidor({
      codigo: 'smtp_ausente',
      titulo: 'SMTP ausente',
      detalhe: 'Cobranças não saem sem SMTP.',
      destinoCorrecao: '#/parceiros',
      pedidosAfetados: ['P1', 'P2'],
      ocorrencias: 4,
    });
    expect(v.quantas).toBe(4);
    expect(v.cta.href).toBe('#/parceiros');
    expect(v.detalhe).toContain('Cadastre ou revise o contato da transportadora em Parceiros');
    expect(v.detalhe).not.toContain('#/parceiros');
    expect(v.detalhe).toContain('2 pedidos afetados');
  });
});
