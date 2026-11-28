// Hash estavel do contexto conversacional: escopos, fingerprints e
// referencias precisam sobreviver a reexecucao do processo sem depender de
// ordem de Map nem de aleatoriedade local.

import { createHash } from 'node:crypto';

export function hashSha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

export function hashCurto(texto: string, tamanho = 12): string {
  return hashSha256(texto).slice(0, tamanho);
}
