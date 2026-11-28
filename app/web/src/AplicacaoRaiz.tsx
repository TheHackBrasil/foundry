import { useEffect, useMemo, useState } from 'react';
import { App } from './App.tsx';
import { PaginaDossieCompartilhado } from './components/PaginaDossieCompartilhado.tsx';
import { tokenDossieDoHash } from './rotas.ts';

// A rota compartilhada nunca monta o App operacional: useTorre, navegação,
// drawers e chamadas de workspace ficam fora da superfície pública.
export function AplicacaoRaiz() {
  const [hashAtual, setHashAtual] = useState(() => window.location.hash);

  useEffect(() => {
    const aoMudar = () => setHashAtual(window.location.hash);
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  const tokenDossie = useMemo(() => tokenDossieDoHash(hashAtual), [hashAtual]);
  if (tokenDossie !== null) return <PaginaDossieCompartilhado token={tokenDossie} />;
  return <App />;
}
