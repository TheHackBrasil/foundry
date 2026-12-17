// Ícones geométricos leves e consistentes: o significado sempre vem junto em texto.
const base = { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false } as const;
const micro = { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, focusable: false } as const;
const traco = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;
const tracoMicro = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

export function IconeDiverge() {
  return (
    <svg {...base}>
      <path {...traco} d="M3 6h10M3 10h10M10 3 6 13" />
    </svg>
  );
}

export function IconeConfere() {
  return (
    <svg {...base}>
      <path {...traco} d="m3 8.5 3.2 3L13 4.5" />
    </svg>
  );
}

export function IconeOk() {
  return (
    <svg {...base}>
      <circle {...traco} cx="8" cy="8" r="6" />
      <path {...traco} d="m5.25 8.25 2 2L11 6.25" />
    </svg>
  );
}

export function IconeErro() {
  return (
    <svg {...base}>
      <circle {...traco} cx="8" cy="8" r="6" />
      <path {...traco} d="m5.75 5.75 4.5 4.5m0-4.5-4.5 4.5" />
    </svg>
  );
}

export function IconeEnvio() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 10.75V3.25m0 0L4.75 6.5M8 3.25l3.25 3.25M3 12.75h10" />
    </svg>
  );
}

export function IconeSeta() {
  return (
    <svg {...base}>
      <path {...traco} d="M2.5 8h10.5M9.25 4.25 13 8l-3.75 3.75" />
    </svg>
  );
}

export function IconePausa() {
  return (
    <svg {...base}>
      <path {...traco} d="M5.5 3.5v9M10.5 3.5v9" />
    </svg>
  );
}

export function IconeRetomar() {
  return (
    <svg {...base}>
      <path {...traco} d="M5.25 3.5 12.5 8l-7.25 4.5z" />
    </svg>
  );
}

export function IconeSemComparacao() {
  return (
    <svg {...base}>
      <circle {...traco} cx="8" cy="8" r="5.25" strokeDasharray="2 2.6" />
    </svg>
  );
}

export function IconeComando() {
  return (
    <svg {...base}>
      <path {...traco} d="m4.5 4.5 3.75 3.5-3.75 3.5M9.25 11.5h3.25" />
    </svg>
  );
}

export function IconeMic() {
  return (
    <svg {...base}>
      <rect {...traco} x="5.75" y="2.25" width="4.5" height="6.75" rx="2.25" />
      <path {...traco} d="M3.5 7.75v.75a4.5 4.5 0 0 0 9 0v-.75M8 13v1.5M5.75 14.5h4.5" />
    </svg>
  );
}

export function IconeParar() {
  return (
    <svg {...base}>
      <rect x="4.25" y="4.25" width="7.5" height="7.5" rx="1.5" fill="currentColor" />
    </svg>
  );
}

export function IconeFechar() {
  return (
    <svg {...base}>
      <path {...traco} d="m4.25 4.25 7.5 7.5m0-7.5-7.5 7.5" />
    </svg>
  );
}

export function IconeLente() {
  return (
    <svg {...base}>
      <rect {...traco} x="2.25" y="3.25" width="7.25" height="9.5" rx="1.5" />
      <path {...traco} d="M9.5 5.5h2.75a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1-1.5 1.5H9.5" />
    </svg>
  );
}

export function IconeSinal() {
  return (
    <svg {...base}>
      <path {...traco} d="M2.75 10.75V8.25m3.5 2.5V5.25m3.5 5.5V3.75m3.5 7V6.75" />
    </svg>
  );
}

export function IconeAviso() {
  return (
    <svg {...base}>
      <rect {...traco} x="2.25" y="3.5" width="11.5" height="9" rx="1.5" />
      <path {...traco} d="m2.75 4.5 5.25 4 5.25-4" />
    </svg>
  );
}

export function IconeRetorno() {
  return (
    <svg {...base}>
      <path {...traco} d="M12.75 4.5v3a2 2 0 0 1-2 2H3.5m0 0 2.75-2.75M3.5 9.5l2.75 2.75" />
    </svg>
  );
}

export function IconeCopiar() {
  return (
    <svg {...base}>
      <rect {...traco} x="5.75" y="5.75" width="7.5" height="7.5" rx="1.5" />
      <path {...traco} d="M4.25 10.25a1.5 1.5 0 0 1-1.5-1.5v-4.5a1.5 1.5 0 0 1 1.5-1.5h4.5a1.5 1.5 0 0 1 1.5 1.5" />
    </svg>
  );
}

export function IconeTorre() {
  return (
    <svg {...base}>
      <path {...traco} d="M3 13V4.5M8 13V2.75M13 13V6.25M2 13h12" />
    </svg>
  );
}

export function IconeMesa() {
  return (
    <svg {...base}>
      <rect {...traco} x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect {...traco} x="9" y="2.5" width="4.5" height="6.5" rx="1" />
      <rect {...traco} x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect {...traco} x="9" y="11" width="4.5" height="2.5" rx="0.75" />
    </svg>
  );
}

export function IconeMandato() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 2.25 12.75 4v4.2c0 2.65-1.95 4.65-4.75 5.55-2.8-.9-4.75-2.9-4.75-5.55V4Z" />
      <path {...traco} d="m5.8 8.1 1.5 1.5 3-3.1" />
    </svg>
  );
}

export function IconePedidos() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 2.25 13.25 5v6L8 13.75 2.75 11V5l5.25-2.75ZM2.75 5 8 7.75 13.25 5M8 7.75v6" />
    </svg>
  );
}

export function IconeAssistente() {
  return (
    <svg {...base}>
      <path
        {...tracoMicro}
        d="M3.25 4.75V3.25h1.5M11.25 3.25h1.5v1.5M12.75 11.25v1.5h-1.5M4.75 12.75h-1.5v-1.5M5.5 10.75V7.25M8 10.75V5.25M10.5 10.75V8.25"
      />
    </svg>
  );
}

// Prisma Mineral (proposta v2, prancha 02, variante 1): octaedro simetrico
// com faceta de refracao interna — a cara da IA na pill inferior, neutra.
export function IconePrismaIA() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 2.25 12.5 8 8 13.75 3.5 8Z" />
      <path {...traco} d="M3.5 8h9M8 2.25 9.9 8 8 13.75" />
    </svg>
  );
}

export function IconeSol() {
  return (
    <svg {...micro}>
      <circle {...tracoMicro} cx="8" cy="8" r="2.75" />
      <path
        {...tracoMicro}
        d="M8 2.25v1.25M8 12.5v1.25M2.25 8H3.5M12.5 8h1.25M3.95 3.95l.9.9M11.15 11.15l.9.9M12.05 3.95l-.9.9M4.85 11.15l-.9.9"
      />
    </svg>
  );
}

export function IconeLua() {
  return (
    <svg {...micro}>
      <path
        {...tracoMicro}
        d="M12.75 9.85A5.25 5.25 0 0 1 6.15 3.25a5.25 5.25 0 1 0 6.6 6.6Z"
      />
    </svg>
  );
}

export function IconeRevisao() {
  return (
    <svg {...base}>
      <rect {...traco} x="2.75" y="3" width="10.5" height="10" rx="1.25" />
      <path {...traco} d="M2.75 9.25h3.1l1.15 1.5h2l1.15-1.5h3.1" />
    </svg>
  );
}

export function IconeAgenda() {
  return (
    <svg {...base}>
      <circle {...traco} cx="8" cy="5.75" r="2.25" />
      <path {...traco} d="M3.5 13a4.5 4.5 0 0 1 9 0" />
    </svg>
  );
}

export function IconeEscudo() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 2.25 12.75 4v4.2c0 2.65-1.95 4.65-4.75 5.55-2.8-.9-4.75-2.9-4.75-5.55V4Z" />
      <path {...traco} d="m5.8 8.1 1.5 1.5 3-3.1" />
    </svg>
  );
}

export function IconeExterno() {
  return (
    <svg {...base}>
      <path {...traco} d="M9.5 3.25h3.25V6.5M12.5 3.5l-5.75 5.75M6.75 4.25H4a1 1 0 0 0-1 1v6.75a1 1 0 0 0 1 1h6.75a1 1 0 0 0 1-1V9.25" />
    </svg>
  );
}

export function IconeMenu() {
  return (
    <svg {...base}>
      <path {...traco} d="M2.75 4.5h10.5M2.75 8h10.5M2.75 11.5h10.5" />
    </svg>
  );
}

export function IconeMais() {
  return (
    <svg {...base}>
      <path {...traco} d="M8 3.25v9.5M3.25 8h9.5" />
    </svg>
  );
}

export function IconePainelLateral() {
  return (
    <svg {...base}>
      <rect {...traco} x="2.5" y="3" width="11" height="10" rx="1.25" />
      <path {...traco} d="M9.5 3v10" />
    </svg>
  );
}

export function IconeFabrica() {
  return (
    <svg {...micro}>
      <path {...tracoMicro} d="M2.5 13.25V7.5l3.5-2v2l3.5-2v7.75M2 13.25h12M11.5 5.5V3h2v10.25" />
    </svg>
  );
}

export function IconeCaminhao() {
  return (
    <svg {...micro}>
      <path {...tracoMicro} d="M2 4.5h7.25v6.25H2zM9.25 6.5h2.6l2.15 2v2.25h-4.75" />
      <circle {...tracoMicro} cx="4.75" cy="11.75" r="1.35" />
      <circle {...tracoMicro} cx="11.5" cy="11.75" r="1.35" />
    </svg>
  );
}

export function IconeGalpao() {
  return (
    <svg {...micro}>
      <path {...tracoMicro} d="M2.25 6.5 8 3l5.75 3.5V13h-11.5V6.5ZM5.5 13V9h5v4" />
    </svg>
  );
}

export function IconeFiscal() {
  return (
    <svg {...micro}>
      <path {...tracoMicro} d="M4 2.5h5.5l2.75 2.75V13.5H4V2.5ZM9.25 2.5v3h3M6 8.25h4M6 10.75h2.75" />
    </svg>
  );
}

export function IconeFinanceiro() {
  return (
    <svg {...micro}>
      <rect {...tracoMicro} x="2.25" y="4" width="11.5" height="8" rx="1.5" />
      <circle {...tracoMicro} cx="8" cy="8" r="1.75" />
      <path {...tracoMicro} d="M4.5 6.25v3.5M11.5 6.25v3.5" />
    </svg>
  );
}

export function IconePlanilha() {
  return (
    <svg {...micro}>
      <rect {...tracoMicro} x="2.5" y="3" width="11" height="10" rx="1.5" />
      <path {...tracoMicro} d="M2.5 6.5h11M6.5 6.5V13M10 6.5V13" />
    </svg>
  );
}

export function IconeCalendario() {
  return (
    <svg {...micro}>
      <rect {...tracoMicro} x="2.5" y="3.5" width="11" height="9.75" rx="1.5" />
      <path {...tracoMicro} d="M5.5 2.25v2.5M10.5 2.25v2.5M2.5 6.75h11" />
    </svg>
  );
}

export function IconePeso() {
  return (
    <svg {...micro}>
      <path {...tracoMicro} d="M4.25 6h7.5l1.25 7H3l1.25-7ZM6 6a2 2 0 1 1 4 0" />
    </svg>
  );
}

export function IconeCaixa() {
  return (
    <svg {...micro}>
      <path {...tracoMicro} d="M8 2.25 13 5v6l-5 2.75L3 11V5l5-2.75ZM3 5l5 2.75L13 5M8 7.75v6" />
    </svg>
  );
}

export function IconeRota() {
  return (
    <svg {...micro}>
      <circle {...tracoMicro} cx="3.75" cy="11.75" r="1.5" />
      <circle {...tracoMicro} cx="12.25" cy="4.25" r="1.5" />
      <path {...tracoMicro} d="M5.25 11.75H9a2 2 0 0 0 0-4H7a2 2 0 0 1 0-4h3.75" />
    </svg>
  );
}

export function IconeLupa() {
  return (
    <svg {...base}>
      <circle {...traco} cx="7" cy="7" r="4.25" />
      <path {...traco} d="m10.25 10.25 3 3" />
    </svg>
  );
}

export function IconeChevron() {
  return (
    <svg {...base}>
      <path {...traco} d="m6 3.75 4.5 4.25L6 12.25" />
    </svg>
  );
}

// Phosphor Icons vendorizados (MIT, @phosphor-icons/core 2.1.1, grade 256):
// peso regular na aba inativa, fill na ativa — estado por peso, sem texto
// na pill (nav v3 positiva). O Prisma Mineral da IA segue em IconePrismaIA.
function IconePhosphorNav({ ativo, regular, fill }: { ativo?: boolean; regular: string; fill?: string }) {
  return (
    <svg viewBox="0 0 256 256" width={24} height={24} fill="currentColor" aria-hidden="true" focusable={false}>
      <path d={ativo && fill ? fill : regular} />
    </svg>
  );
}

export function IconeNavInicio({ ativo = false }: { ativo?: boolean }) {
  return <IconePhosphorNav ativo={ativo} regular="M104,40H56A16,16,0,0,0,40,56v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,104,40Zm0,64H56V56h48v48Zm96-64H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm0,64H152V56h48v48Zm-96,32H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136Zm0,64H56V152h48v48Zm96-64H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,200,136Zm0,64H152V152h48v48Z" fill="M120,56v48a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V56A16,16,0,0,1,56,40h48A16,16,0,0,1,120,56Zm80-16H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm-96,96H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136Zm96,0H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,200,136Z" />;
}

export function IconeNavPedidos({ ativo = false }: { ativo?: boolean }) {
  return <IconePhosphorNav ativo={ativo} regular="M223.68,66.15,135.68,18a15.88,15.88,0,0,0-15.36,0l-88,48.17a16,16,0,0,0-8.32,14v95.64a16,16,0,0,0,8.32,14l88,48.17a15.88,15.88,0,0,0,15.36,0l88-48.17a16,16,0,0,0,8.32-14V80.18A16,16,0,0,0,223.68,66.15ZM128,32l80.34,44-29.77,16.3-80.35-44ZM128,120,47.66,76l33.9-18.56,80.34,44ZM40,90l80,43.78v85.79L40,175.82Zm176,85.78h0l-80,43.79V133.82l32-17.51V152a8,8,0,0,0,16,0V107.55L216,90v85.77Z" fill="M223.68,66.15,135.68,18a15.88,15.88,0,0,0-15.36,0l-88,48.17a16,16,0,0,0-8.32,14v95.64a16,16,0,0,0,8.32,14l88,48.17a15.88,15.88,0,0,0,15.36,0l88-48.17a16,16,0,0,0,8.32-14V80.18A16,16,0,0,0,223.68,66.15ZM128,32l80.35,44L178.57,92.29l-80.35-44Zm0,88L47.65,76,81.56,57.43l80.35,44Zm88,55.85h0l-80,43.79V133.83l32-17.51V152a8,8,0,0,0,16,0V107.56l32-17.51v85.76Z" />;
}

export function IconeNavMandatos({ ativo = false }: { ativo?: boolean }) {
  return <IconePhosphorNav ativo={ativo} regular="M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.26,47,25.53a8,8,0,0,0,4.2,0c1-.27,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm0,72c0,37.07-13.66,67.16-40.6,89.42A129.3,129.3,0,0,1,128,223.62a128.25,128.25,0,0,1-38.92-21.81C61.82,179.51,48,149.3,48,112l0-56,160,0ZM82.34,141.66a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32l-56,56a8,8,0,0,1-11.32,0Z" fill="M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.26,47,25.53a8,8,0,0,0,4.2,0c1-.27,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm-34.32,69.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z" />;
}

export function IconeNavCasos({ ativo = false }: { ativo?: boolean }) {
  return <IconePhosphorNav ativo={ativo} regular="M224,128a8,8,0,0,1-8,8H128a8,8,0,0,1,0-16h88A8,8,0,0,1,224,128ZM128,72h88a8,8,0,0,0,0-16H128a8,8,0,0,0,0,16Zm88,112H128a8,8,0,0,0,0,16h88a8,8,0,0,0,0-16ZM82.34,42.34,56,68.69,45.66,58.34A8,8,0,0,0,34.34,69.66l16,16a8,8,0,0,0,11.32,0l32-32A8,8,0,0,0,82.34,42.34Zm0,64L56,132.69,45.66,122.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32Zm0,64L56,196.69,45.66,186.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32Z" fill="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM117.66,149.66l-32,32a8,8,0,0,1-11.32,0l-16-16a8,8,0,0,1,11.32-11.32L80,164.69l26.34-26.35a8,8,0,0,1,11.32,11.32Zm0-64-32,32a8,8,0,0,1-11.32,0l-16-16A8,8,0,0,1,69.66,90.34L80,100.69l26.34-26.35a8,8,0,0,1,11.32,11.32ZM192,168H144a8,8,0,0,1,0-16h48a8,8,0,0,1,0,16Zm0-64H144a8,8,0,0,1,0-16h48a8,8,0,0,1,0,16Z" />;
}

export function IconeNavMenu() {
  return <IconePhosphorNav regular="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z" />;
}
