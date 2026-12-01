// Helpers do tour (spec 0034): posicao dentro da viewport e salto de
// alvos invisiveis nos dois sentidos.
import { describe, expect, it } from 'vitest';
import { abrirDetalhesDoAlvo, alvoAnterior, PASSOS_TOUR, posicionarTooltip, proximoAlvo, type PassoTour, type Retangulo } from './TourGuiado.tsx';

const VIEW = { w: 1280, h: 800 };
const TOOL = { w: 320, h: 210 };

describe('posicionarTooltip', () => {
  it('cabe abaixo do alvo quando ha espaco; acima quando nao ha', () => {
    const alto = posicionarTooltip({ x: 100, y: 100, w: 50, h: 40 }, VIEW, TOOL);
    expect(alto).toEqual({ left: 100, top: 152 });
    const baixo = posicionarTooltip({ x: 100, y: 700, w: 50, h: 40 }, VIEW, TOOL);
    expect(baixo.top).toBe(700 - TOOL.h - 12);
  });

  it('respeita a margem nas bordas da viewport', () => {
    const esq = posicionarTooltip({ x: -50, y: 10, w: 50, h: 40 }, VIEW, TOOL);
    expect(esq.left).toBe(12);
    const dir = posicionarTooltip({ x: 1200, y: 10, w: 50, h: 40 }, VIEW, TOOL);
    expect(dir.left).toBe(VIEW.w - TOOL.w - 12);
  });
});

const PASSOS: readonly PassoTour[] = [
  { seletor: '#a', titulo: 'a', texto: '' },
  { seletor: '#b', titulo: 'b', texto: '' },
  { seletor: '#c', titulo: 'c', texto: '' },
];
const R: Retangulo = { x: 0, y: 0, w: 10, h: 10 };

describe('salto de alvos invisiveis', () => {
  const visiveis = (...sels: string[]) => (sel: string) => (sels.includes(sel) ? R : null);

  it('proximoAlvo pula alvos sem retangulo', () => {
    expect(proximoAlvo(0, PASSOS, visiveis('#a', '#c'))).toBe(0);
    expect(proximoAlvo(1, PASSOS, visiveis('#a', '#c'))).toBe(2);
    expect(proximoAlvo(0, PASSOS, visiveis())).toBeNull();
  });

  it('alvoAnterior pula alvos sem retangulo para tras', () => {
    expect(alvoAnterior(1, PASSOS, visiveis('#a', '#c'))).toBe(0);
    expect(alvoAnterior(2, PASSOS, visiveis('#c'))).toBe(2);
    expect(alvoAnterior(1, PASSOS, visiveis('#c'))).toBeNull();
  });
});

describe('PASSOS_TOUR', () => {
  it('aponta para seletores data-tour com titulo e texto', () => {
    for (const p of PASSOS_TOUR) {
      expect(p.seletor).toMatch(/^\[data-tour="[a-z-]+"\]$/);
      expect(p.titulo.length).toBeGreaterThan(2);
      expect(p.texto.length).toBeGreaterThan(10);
    }
  });
});

describe('abrirDetalhesDoAlvo', () => {
  it('abre o details fechado que contem o alvo', () => {
    const detalhes = { open: false };
    const alvo = { closest: (seletor: string) => (seletor === 'details' ? detalhes : null) };
    expect(abrirDetalhesDoAlvo(alvo)).toBe(true);
    expect(detalhes.open).toBe(true);
    expect(abrirDetalhesDoAlvo(alvo)).toBe(false);
    expect(abrirDetalhesDoAlvo(null)).toBe(false);
  });
});
