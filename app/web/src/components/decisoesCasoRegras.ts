import type { StatusCaso } from '../../../shared/model.ts';

// Comprovante é ação de pendência viva. Depois da prova vinculada ou do caso
// resolvido, repetir o bloco como pendente contradiz o estado projetado.
export function exibirVinculoComprovante(status: StatusCaso, vinculadoNestaInteracao = false, entregaComprovada = false): boolean {
  return status !== 'resolvido' && !vinculadoNestaInteracao && !entregaComprovada;
}
