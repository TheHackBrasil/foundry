// B2: a pill inferior precisa voltar quando o usuário toca numa área neutra
// da rota #/ia — o bug media o elemento PERDENDO foco (sempre dentro do
// composer) e o recolhimento virava prisão sem saída no mobile.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

describe('retorno da pill ao tocar área neutra (B2)', () => {
  it('focusin e focusout medem document.activeElement, nunca e.target', () => {
    expect(app).toContain('document.activeElement as HTMLElement | null');
    // Nenhum handler de foco usa mais o target do evento para decidir
    const trecho = app.slice(app.indexOf('const medirFocoReal'), app.indexOf('const aoVoz'));
    expect(trecho).not.toContain('e.target');
  });

  it('focusout mede com defer — o evento dispara antes do foco assentar', () => {
    expect(app).toContain('window.setTimeout(medirFocoReal, 0)');
    expect(app).toContain("document.addEventListener('focusout', aoDesfocar)");
  });

  it('activeElement fora do composer (toque neutro cai no body) zera o estado', () => {
    // Contrato da medida: body/html não têm ancestral .ia-composer-shell,
    // então closest() é null e iaComposerFocado vira false — a pill volta.
    const trecho = app.slice(app.indexOf('const medirFocoReal'), app.indexOf('};', app.indexOf('const medirFocoReal')) + 2);
    expect(trecho).toContain("closest?.('.ia-composer-shell, .ia-composer-dock')");
    expect(trecho).toContain('setIaComposerFocado(Boolean(');
  });
});
