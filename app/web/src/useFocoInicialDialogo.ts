import { useEffect } from 'react';

type AlvoFoco = { focus: (options?: FocusOptions) => void };
type RefFoco = { readonly current: AlvoFoco | null };

// Dialogo montado por presença animada não existe no primeiro frame em que
// `aberto` vira true. Este hook espera a montagem real e só então foca.
export function useFocoInicialDialogo(ativo: boolean, painel: RefFoco, preferido: RefFoco): void {
  useEffect(() => {
    if (!ativo) return;
    const frame = window.requestAnimationFrame(() => {
      (preferido.current ?? painel.current)?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [ativo, painel, preferido]);
}
