import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { comporPrimeiroUso } from './primeiroUso.ts';
import { PrimeiroUso } from '../components/PrimeiroUso.tsx';

describe('primeiro uso real', () => {
  it('não conta demonstração como operação real e aponta o primeiro caso', () => {
    const passos = comporPrimeiroUso({
      temPedidoReal: false,
      primeiroPedidoId: null,
      temTransportadoraComContato: false,
      revisoesPendentes: 0,
      primeiroCasoId: 'caso-real',
    });
    expect(passos.find((p) => p.id === 'documento')?.feito).toBe(false);
    expect(passos.find((p) => p.id === 'caso')?.href).toBe('#/casos/caso/caso-real');
  });

  it('renderiza checklist curto sem wizard nem bloqueio', () => {
    const html = renderToStaticMarkup(createElement(PrimeiroUso, {
      pedidos: [],
      casos: [],
      revisao: [],
      aoEnviarDocumento: () => undefined,
    }));
    expect(html).toContain('Primeiro uso real');
    expect(html).toContain('Enviar documento');
    expect(html).toContain('A demonstração não conta como operação real');
  });
});
