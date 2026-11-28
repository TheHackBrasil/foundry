import { describe, expect, it } from 'vitest';
import { planosBuscaParaConsulta, type ResultadoBusca } from './BuscaUniversal.tsx';

const inventario: ResultadoBusca[] = [
  { chave: 'pedido:1', secao: 'pedidos', titulo: 'Pedido 3526…0019', resumo: 'PackSul · previsão divergente', codigo: '0019', href: '#/pedido/1', icone: 'pedido' },
  { chave: 'contato:1', secao: 'parceiros', titulo: 'Maria Silva', resumo: 'Transportadora PackSul', href: '#/parceiros', icone: 'transportadora' },
  { chave: 'contato:2', secao: 'parceiros', titulo: 'João Souza', resumo: 'CD interno', href: '#/parceiros', icone: 'transportadora' },
];

describe('planos da busca universal', () => {
  it('filtra pela consulta digitada agora, sem herdar seleção do debounce', () => {
    const planos = planosBuscaParaConsulta(inventario, 'PackSul');
    expect(planos[0]?.titulo).toBe('Pedido 3526…0019');
    expect(planos.some((p) => p.chave === 'contato:2')).toBe(false);
  });

  it('o comando de IA carrega exatamente o texto que seria enviado no Enter', () => {
    const comando = planosBuscaParaConsulta(inventario, 'PackSul').at(-1);
    expect(comando?.acaoIA).toBe(true);
    expect(comando?.titulo).toContain('PackSul');
  });
});
