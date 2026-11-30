import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MENSAGEM_DEMO_LOTADA, MENSAGEM_ESCRITA_DESABILITADA } from '../api.ts';
import { AvisoEstadoDemo } from './AvisoEstadoDemo.tsx';

describe('AvisoEstadoDemo', () => {
  it('não renderiza nada quando escrita está ativa e não houve limite 429', () => {
    const html = renderToStaticMarkup(
      createElement(AvisoEstadoDemo, {
        escritaDesabilitada: false,
        avisoLimite429: null,
      }),
    );
    expect(html).toBe('');
  });

  it('mostra aviso discreto com role=status quando kill-switch está ativo', () => {
    const html = renderToStaticMarkup(
      createElement(AvisoEstadoDemo, {
        escritaDesabilitada: true,
        avisoLimite429: null,
      }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('Modo somente leitura');
    expect(html).toContain(MENSAGEM_ESCRITA_DESABILITADA);
  });

  it('mostra alerta com role=alert e botão de fechar acessível em HTTP 429', () => {
    const html = renderToStaticMarkup(
      createElement(AvisoEstadoDemo, {
        escritaDesabilitada: false,
        avisoLimite429: MENSAGEM_DEMO_LOTADA,
        aoFecharLimite429: () => {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Limite temporário atingido');
    expect(html).toContain(MENSAGEM_DEMO_LOTADA);
    expect(html).toContain('aria-label="Fechar aviso de limite da demonstração"');
  });

  it('consolida em uma única faixa priorizando o alerta 429 quando os dois estados coexistem', () => {
    const html = renderToStaticMarkup(
      createElement(AvisoEstadoDemo, {
        escritaDesabilitada: true,
        avisoLimite429: 'Muitas sessões criadas agora.',
        aoFecharLimite429: () => {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Muitas sessões criadas agora.');
    expect(html).not.toContain('role="status"');
  });
});
