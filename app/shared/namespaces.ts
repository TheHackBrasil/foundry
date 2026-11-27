// Namespaces operacionais (spec 0020): a fronteira sintetica e explicita.
// O prefixo e parte do contrato do servidor, nao um rotulo visual: politica,
// fila e metricas reconhecem a mesma funcao.

export const PREFIXO_WORKSPACE_DEMO = 'demo:';

export function ehWorkspaceDemonstracao(workspace: string | null | undefined): boolean {
  return typeof workspace === 'string' && workspace.startsWith(PREFIXO_WORKSPACE_DEMO);
}

export type OrigemWorkspace = 'real' | 'seed' | 'demonstracao';

export function origemWorkspace(workspace: string, seedWorkspace = 'seed'): OrigemWorkspace {
  if (ehWorkspaceDemonstracao(workspace)) return 'demonstracao';
  return workspace === seedWorkspace ? 'seed' : 'real';
}
