import { lazy } from 'react';

// Chunk sob demanda: a fatia A2UI só entra quando um cartão de cobrança aparece.
export const CobrancaA2uiLazy = lazy(() =>
  import('./CobrancaA2ui.tsx').then((m) => ({ default: m.CobrancaA2ui })),
);
