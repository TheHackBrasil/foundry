// Ícones da tela #/operacao no mesmo traço dos de components/icones.tsx.

const base = { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false } as const;
const traco = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

// Fila de exceções: três linhas com um marcador.
export function IconeOperacao() {
  return (
    <svg {...base}>
      <path {...traco} d="M3 4.5h10M3 8h10M3 11.5h6" />
      <circle {...traco} cx="12" cy="11.5" r="2.2" />
      <path {...traco} d="m11.1 11.5.6.6 1.2-1.2" />
    </svg>
  );
}

// Comprovante verificável: documento com selo de cadeia.
export function IconeComprovante() {
  return (
    <svg {...base}>
      <path {...traco} d="M4 2.5h8v11H4zM6 5.5h4M6 8h4" />
      <path {...traco} d="M6 11h1.5M9.5 11H11" />
    </svg>
  );
}

// Cobrança de status: envelope saindo.
export function IconeEnvelope() {
  return (
    <svg {...base}>
      <rect {...traco} x="2" y="4" width="12" height="8.5" rx="1" />
      <path {...traco} d="m2.5 4.8 5.5 3.4 5.5-3.4" />
    </svg>
  );
}

// Canal WhatsApp: balão de conversa com pontos.
export function IconeChat() {
  return (
    <svg {...base}>
      <path {...traco} d="M13.5 8a5.5 5.5 0 0 1-8.4 4.7L2.5 13.5l.9-2.5A5.5 5.5 0 1 1 13.5 8Z" />
      <path {...traco} d="M5.8 8h.01M8 8h.01M10.2 8h.01" />
    </svg>
  );
}

// Canal ligação: fone de telefone.
export function IconeTelefone() {
  return (
    <svg {...base}>
      <path {...traco} d="M4 2.5c1 0 1.8 1 2 2l.4 1.6-1.4 1.2a8.5 8.5 0 0 0 3.7 3.7l1.2-1.4 1.6.4c1 .2 2 1 2 2v1.5c0 .6-.4 1-1 1A11 11 0 0 1 3 3.5c0-.6.4-1 1-1Z" />
    </svg>
  );
}

// Canal portal: janela de navegador com globo.
export function IconePortal() {
  return (
    <svg {...base}>
      <circle {...traco} cx="8" cy="8" r="5.5" />
      <path {...traco} d="M2.5 8h11M8 2.5c-3.6 3.4-3.6 7.6 0 11M8 2.5c3.6 3.4 3.6 7.6 0 11" />
    </svg>
  );
}
