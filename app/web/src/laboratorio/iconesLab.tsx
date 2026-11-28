// Ícones do laboratório no mesmo traço da casa (16x16, stroke 1.6, round).
// components/icones.tsx é território de outra frente; o ícone novo da
// navegação fica dentro do escopo desta frente.

const base = { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false } as const;
const traco = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

// Frasco de laboratório: geometria simples, sem decoração.
export function IconeLaboratorio() {
  return (
    <svg {...base}>
      <path {...traco} d="M6.25 2.5h3.5M7.25 2.5v3.75l-3.1 5.4a1.55 1.55 0 0 0 1.35 2.35h5a1.55 1.55 0 0 0 1.35-2.35l-3.1-5.4V2.5M5.6 10.75h4.8" />
    </svg>
  );
}

// Seta de volta usada na navegação de trilha do laboratório.
export function IconeVoltar() {
  return (
    <svg {...base}>
      <path {...traco} d="M13.5 8H2.5M6.75 4.25 3 8l3.75 3.75" />
    </svg>
  );
}

// Passo de replay: losango gravado, lê-se como marcador de sequência.
export function IconePasso() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 3.25 12.75 8 8 12.75 3.25 8z" />
    </svg>
  );
}
