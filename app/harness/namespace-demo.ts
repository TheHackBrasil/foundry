// Namespace de demonstracao (spec 0020, T022): convencao pura e testavel
// para separar cenario sintetico de operacao real. Reset nunca apaga o
// passado append-only: ele cria uma geracao nova do namespace. A guarda de
// adaptador real e a fronteira local da harness; o servidor ainda precisa
// aplicar a mesma exclusao na politica/roteamento (ver brief-demo).

import { workspaceNaLista } from '../operador/politica.js';

export const PREFIXO_NAMESPACE_DEMO = 'demo-';
export const ROTULO_SINTETICO_DEMO = 'dado sintetico de demonstracao';

/** Interface que a frente do servidor precisa oferecer para T022. */
export const CONTRATO_SERVIDOR_NAMESPACE_DEMO = {
  workspace: 'demo-<slug>-<hash>-g<N>',
  regras: [
    'workspace demo e aceito apenas em modo de demonstracao explicito, nunca como sessao operacional comum',
    'OPERADOR_WORKSPACES=* habilita workspaces reais, mas nunca habilita adaptadores reais para demo-*',
    'metricas e listas operacionais separam real, seed_publica e demonstracao com drill-down por workspace',
    'reset cria geracao g<N+1> e preserva o ledger append-only da geracao anterior',
    'nenhum efeito externo real usa contato, telefone, SMTP ou webhook descoberto a partir de workspace demo',
  ],
} as const;

const RE_NAMESPACE_DEMO = /^demo-[a-z0-9][a-z0-9-]{0,34}-[a-z0-9]{1,10}-g([1-9]\d{0,3})$/;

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

/** Primeira geracao deterministica do namespace de demo para uma seed. */
export function criarNamespaceDemo(seed: string, geracao = 1): string {
  if (!Number.isInteger(geracao) || geracao < 1) {
    throw new RangeError('geracao de namespace demo deve ser inteira positiva');
  }
  return `${PREFIXO_NAMESPACE_DEMO}${slug(seed)}-${hash36(seed)}-g${geracao}`;
}

/** Todo workspace com este prefixo e sintetico para a fronteira de efeito. */
export function ehNamespaceDemo(workspace: string): boolean {
  return workspace.startsWith(PREFIXO_NAMESPACE_DEMO);
}

export interface AnaliseNamespaceDemo {
  valido: boolean;
  motivos: string[];
  raiz: string | null;
  geracao: number | null;
}

/** Valida a forma completa usada pelo controlador de reset. */
export function analisarNamespaceDemo(namespace: string): AnaliseNamespaceDemo {
  const motivos: string[] = [];
  if (!ehNamespaceDemo(namespace)) motivos.push('prefixo_demo_ausente');
  const m = RE_NAMESPACE_DEMO.exec(namespace);
  if (!m) motivos.push('formato_esperado_demo-slug-hash-gN');
  const geracao = m?.[1] ? Number(m[1]) : null;
  const geracaoNoFim = /-g[1-9]\d{0,3}$/.exec(namespace);
  return {
    valido: motivos.length === 0,
    motivos,
    raiz: geracaoNoFim ? namespace.slice(0, -geracaoNoFim[0].length) : null,
    geracao,
  };
}

function raizEGeracao(namespace: string): { raiz: string; geracao: number } {
  const a = analisarNamespaceDemo(namespace);
  if (!a.valido) {
    throw new RangeError(`namespace demo invalido: ${a.motivos.join(', ')}`);
  }
  const geracaoNoFim = /-g([1-9]\d{0,3})$/.exec(namespace);
  if (!geracaoNoFim) throw new RangeError('namespace demo sem geracao');
  return {
    raiz: namespace.slice(0, -geracaoNoFim[0].length),
    geracao: Number(geracaoNoFim[1]),
  };
}

/** Reset append-only: devolve a geracao seguinte, sem apagar a anterior. */
export function namespaceResetado(namespace: string): string {
  const { raiz, geracao } = raizEGeracao(namespace);
  return `${raiz}-g${geracao + 1}`;
}

/**
 * Convencao que a politica do servidor precisa aplicar antes de qualquer
 * adaptador real: wildcard habilita workspaces reais, nunca namespaces demo.
 * A funcao e harness-local porque esta frente nao edita app/operador.
 */
export function workspacePermiteAdaptadorReal(
  workspacesHabilitados: readonly string[],
  workspace: string,
): boolean {
  if (ehNamespaceDemo(workspace)) return false;
  return workspaceNaLista(workspacesHabilitados, workspace);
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

export interface EstadoNamespaceDemo {
  namespace: string;
  geracao: number;
  sintetico: true;
  rotulo: typeof ROTULO_SINTETICO_DEMO;
  quota: QuotaNamespaceDemo;
  consumo: QuotaNamespaceDemo;
  substituidoPor: string | null;
}

export interface ControladorNamespacesDemo {
  criar(seed: string): EstadoNamespaceDemo;
  adotar(namespace: string): EstadoNamespaceDemo;
  resetar(namespace: string): EstadoNamespaceDemo;
  consumir(namespace: string, recurso: keyof QuotaNamespaceDemo, quantidade?: number): EstadoNamespaceDemo;
  estado(namespace: string): EstadoNamespaceDemo | null;
  todos(): EstadoNamespaceDemo[];
}

function cloneQuota(q: QuotaNamespaceDemo): QuotaNamespaceDemo {
  return { passos: q.passos, documentos: q.documentos, eventos: q.eventos };
}

/** Controlador em memoria da harness. Nao apaga linhas nem reusa geracao. */
export function criarControladorNamespacesDemo(
  quotaPadrao: QuotaNamespaceDemo = QUOTA_DEMO_PADRAO,
): ControladorNamespacesDemo {
  const estados = new Map<string, EstadoNamespaceDemo>();
  const registrar = (namespace: string, geracao: number): EstadoNamespaceDemo => {
    if (estados.has(namespace)) throw new RangeError(`namespace demo ja existe: ${namespace}`);
    const estado: EstadoNamespaceDemo = {
      namespace,
      geracao,
      sintetico: true,
      rotulo: ROTULO_SINTETICO_DEMO,
      quota: cloneQuota(quotaPadrao),
      consumo: { passos: 0, documentos: 0, eventos: 0 },
      substituidoPor: null,
    };
    estados.set(namespace, estado);
    return estado;
  };
  const exigir = (namespace: string): EstadoNamespaceDemo => {
    const estado = estados.get(namespace);
    if (!estado) throw new RangeError(`namespace demo desconhecido: ${namespace}`);
    return estado;
  };
  const adotar = (namespace: string): EstadoNamespaceDemo => {
    const analise = analisarNamespaceDemo(namespace);
    if (!analise.valido || analise.geracao === null) {
      throw new RangeError(`namespace demo invalido: ${analise.motivos.join(', ')}`);
    }
    return registrar(namespace, analise.geracao);
  };
  return {
    criar(seed: string) {
      return adotar(criarNamespaceDemo(seed));
    },
    adotar,
    resetar(namespace: string) {
      const atual = exigir(namespace);
      if (atual.substituidoPor) throw new RangeError('namespace demo ja foi resetado');
      const { raiz, geracao } = raizEGeracao(namespace);
      const novo = `${raiz}-g${geracao + 1}`;
      const seguinte = registrar(novo, geracao + 1);
      atual.substituidoPor = novo;
      return seguinte;
    },
    consumir(namespace: string, recurso: keyof QuotaNamespaceDemo, quantidade = 1) {
      if (!Number.isInteger(quantidade) || quantidade < 1) {
        throw new RangeError('consumo de quota deve ser inteiro positivo');
      }
      const estado = exigir(namespace);
      if (estado.substituidoPor) throw new RangeError('namespace demo resetado: use a geracao nova');
      const depois = estado.consumo[recurso] + quantidade;
      if (depois > estado.quota[recurso]) {
        throw new RangeError(`quota demo excedida em ${recurso}: ${depois}/${estado.quota[recurso]}`);
      }
      estado.consumo[recurso] = depois;
      return estado;
    },
    estado(namespace: string) {
      return estados.get(namespace) ?? null;
    },
    todos() {
      return [...estados.values()];
    },
  };
}
