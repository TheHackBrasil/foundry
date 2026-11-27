// Namespaces operacionais (spec 0020): a fronteira sintetica e explicita.
// O prefixo e parte do contrato do servidor, nao um rotulo visual: politica,
// cobranca, fila, sessao demo e metricas reconhecem a mesma funcao.

export const PREFIXO_WORKSPACE_DEMO = 'demo-';
export const PREFIXO_NAMESPACE_DEMO = PREFIXO_WORKSPACE_DEMO;
export const ROTULO_SINTETICO_DEMO = 'dado sintetico de demonstracao';

const RE_NAMESPACE_DEMO = /^demo-[a-z0-9][a-z0-9-]{0,34}-[a-z0-9]{1,10}-g([1-9]\d{0,3})$/;
const RE_GERACAO_FIM = /-g([1-9]\d{0,3})$/;

function hash36(texto: string): string {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function slug(seed: string): string {
  const s = seed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 28);
  return s || 'cenario';
}

// Primeira geracao deterministica da harness. A API de demo passa entropia
// propria para que dois visitantes com a mesma seed nao dividam namespace.
export function criarNamespaceDemo(seed: string, geracao = 1, entropia?: string): string {
  if (!Number.isInteger(geracao) || geracao < 1) {
    throw new RangeError('geracao de namespace demo deve ser inteira positiva');
  }
  const baseHash = entropia === undefined ? seed : `${seed}\n${entropia}`;
  return `${PREFIXO_WORKSPACE_DEMO}${slug(seed)}-${hash36(baseHash)}-g${geracao}`;
}

// Todo workspace com este prefixo e sintetico na fronteira de efeito, mesmo
// quando malformado. A sessao HTTP usa a validacao estrita abaixo.
export function ehWorkspaceDemonstracao(workspace: string | null | undefined): boolean {
  return typeof workspace === 'string' && workspace.startsWith(PREFIXO_WORKSPACE_DEMO);
}

export interface AnaliseNamespaceDemo {
  valido: boolean;
  motivos: string[];
  raiz: string | null;
  geracao: number | null;
}

export function analisarNamespaceDemo(namespace: string): AnaliseNamespaceDemo {
  const motivos: string[] = [];
  if (!ehWorkspaceDemonstracao(namespace)) motivos.push('prefixo_demo_ausente');
  const m = RE_NAMESPACE_DEMO.exec(namespace);
  if (!m) motivos.push('formato_esperado_demo-slug-hash-gN');
  const geracao = m?.[1] ? Number(m[1]) : null;
  const geracaoNoFim = RE_GERACAO_FIM.exec(namespace);
  return {
    valido: motivos.length === 0,
    motivos,
    raiz: geracaoNoFim ? namespace.slice(0, -geracaoNoFim[0].length) : null,
    geracao,
  };
}

function raizEGeracao(namespace: string): { raiz: string; geracao: number } {
  const a = analisarNamespaceDemo(namespace);
  if (!a.valido || a.raiz === null || a.geracao === null) {
    throw new RangeError(`namespace demo invalido: ${a.motivos.join(', ')}`);
  }
  return { raiz: a.raiz, geracao: a.geracao };
}

// Reset append-only: devolve a geracao seguinte, sem apagar a anterior.
export function namespaceResetado(namespace: string): string {
  const { raiz, geracao } = raizEGeracao(namespace);
  return `${raiz}-g${geracao + 1}`;
}

export interface QuotaNamespaceDemo {
  passos: number;
  documentos: number;
  eventos: number;
}

export const QUOTA_DEMO_PADRAO: QuotaNamespaceDemo = {
  passos: 30,
  documentos: 12,
  eventos: 500,
};

export type OrigemWorkspace = 'real' | 'seed' | 'demonstracao';

export function origemWorkspace(workspace: string, seedWorkspace = 'seed'): OrigemWorkspace {
  if (ehWorkspaceDemonstracao(workspace)) return 'demonstracao';
  return workspace === seedWorkspace ? 'seed' : 'real';
}
