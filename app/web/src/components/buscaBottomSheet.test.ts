// Busca em bottom sheet no mobile vs modal desktop (spec 0037): contrato de
// CSS — a base mobile ancora embaixo com input junto ao polegar, e a partir
// de 60rem o modal clássico volta ao topo sem regressão.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../busca.css', import.meta.url), 'utf8');

function bloco(seletor: string, desde = 0): string {
  const i = css.indexOf(seletor, desde);
  if (i === -1) return '';
  const abre = css.indexOf('{', i);
  const fecha = css.indexOf('}', abre);
  return css.slice(abre, fecha + 1);
}

describe('paleta bottom sheet mobile (spec 0037)', () => {
  it('véu base ancora embaixo (flex-end) com trilha do teclado --vv-offset', () => {
    const b = bloco('.paleta-veu {');
    expect(b).toContain('align-items: flex-end');
    expect(css).toContain('--vv-offset');
  });

  it('input fica na base da folha (order 2) com fonte 16px anti-zoom iOS', () => {
    const entrada = bloco('.paleta-entrada {');
    expect(entrada).toContain('order: 2');
    const input = bloco('.paleta-input {');
    expect(input).toContain('font-size: 1rem');
  });

  it('lista de resultados cresce acima do input (order 1, flex)', () => {
    const corpo = bloco('.paleta-corpo {');
    expect(corpo).toContain('order: 1');
    expect(corpo).toContain('flex: 1 1 auto');
  });

  it('folha mobile tem cantos superiores arredondados e base reta', () => {
    const paleta = bloco('.paleta {');
    expect(paleta).toContain('border-radius: var(--r-lg) var(--r-lg) 0 0');
  });
});

describe('paleta modal desktop >= 60rem (sem regressão)', () => {
  it('mídia 60rem restaura modal no topo com input no topo da folha', () => {
    const i = css.indexOf('@media (min-width: 60rem) {', css.indexOf('/* ---------- responsivo'));
    expect(i).toBeGreaterThan(-1);
    const trecho = css.slice(i, css.indexOf('@media', i + 10));
    expect(trecho).toContain('align-items: flex-start');
    expect(trecho).toContain('.paleta-entrada {');
    expect(trecho).toContain('order: 0');
    expect(trecho).toContain('border-radius: var(--r-lg)');
  });
});

describe('fechar explícito da bottom sheet (D5)', () => {
  it('botão de 44px junto ao input, escondido no desktop', () => {
    expect(css).toContain('.paleta-fechar');
    const b = bloco('.paleta-fechar {');
    expect(b).toContain('width: 2.75rem');
    expect(b).toContain('height: 2.75rem');
    expect(css).toContain('.paleta-fechar { display: none; }');
    const src2 = readFileSync(new URL('./BuscaUniversal.tsx', import.meta.url), 'utf8');
    expect(src2).toContain('aria-label="Fechar busca"');
  });
});

describe('acompanhamento do teclado virtual', () => {
  it('BuscaUniversal escuta visualViewport e escreve --vv-offset no véu', () => {
    const src = readFileSync(new URL('./BuscaUniversal.tsx', import.meta.url), 'utf8');
    expect(src).toContain('visualViewport');
    expect(src).toContain('--vv-offset');
    expect(src).toContain("addEventListener('resize', aplicar)");
  });
});
