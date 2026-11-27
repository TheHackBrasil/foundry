import { describe, expect, it } from 'vitest';
import { proporComposicaoVisivel, rotaDrilldownCanonico, rotuloOrigem } from './metricas.ts';
import type { MetricaAuditavel } from '../../../shared/metricas-operacionais.ts';

describe('drill-down auditável', () => {
  it('converte o alias histórico do servidor para rota canônica de caso', () => {
    expect(rotaDrilldownCanonico('#/operacao?pedido=P%201&caso=C%202')).toBe('#/casos/caso/C%202');
  });

  it('usa rota de pedido quando o componente não tem caso', () => {
    expect(rotaDrilldownCanonico('#/operacao?pedido=P%201')).toBe('#/pedido/P%201');
  });

  it('separa origens sem misturar real, seed e demonstração', () => {
    expect(rotuloOrigem('real')).toBe('real');
    expect(rotuloOrigem('seed')).toBe('exemplo público');
    expect(rotuloOrigem('demonstracao')).toBe('demonstração sintética');
  });

  it('limita a composição visual sem esconder o restante', () => {
    const base: MetricaAuditavel = {
      codigo: 'x',
      titulo: 'x',
      valor: 10,
      unidade: 'eventos',
      janela: { inicio: null, fim: '2026-11-27T00:00:00Z' },
      denominador: { descricao: 'pedidos', valor: 2 },
      workspace: { filtro: null, origens: { real: 10, seed: 0, demonstracao: 0 } },
      definicao: 'teste',
      composicao: Array.from({ length: 10 }, (_, i) => ({ id: String(i), pedidoId: 'P', casoId: null, workspaceId: 'w', ts: '2026-11-27T00:00:00Z', eventoSeq: i, rota: '#/casos' })),
      avisos: [],
    };
    const r = proporComposicaoVisivel(base, 8);
    expect(r.visiveis).toHaveLength(8);
    expect(r.restantes).toBe(2);
  });
});
