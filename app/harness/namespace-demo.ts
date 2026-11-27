// Namespace de demonstracao (spec 0020, T022): convencao canonica compartilhada
// com o servidor. Reset nunca apaga o passado append-only: ele cria uma
// geracao nova do namespace.

import {
  analisarNamespaceDemo,
  criarNamespaceDemo,
  ehWorkspaceDemonstracao,
  namespaceResetado,
  PREFIXO_NAMESPACE_DEMO,
  QUOTA_DEMO_PADRAO,
  ROTULO_SINTETICO_DEMO,
  type AnaliseNamespaceDemo,
  type QuotaNamespaceDemo,
} from '../shared/namespaces.js';
import { workspaceNaLista } from '../operador/politica.js';

export {
  analisarNamespaceDemo,
  criarNamespaceDemo,
  namespaceResetado,
  PREFIXO_NAMESPACE_DEMO,
  QUOTA_DEMO_PADRAO,
  ROTULO_SINTETICO_DEMO,
};
export type { AnaliseNamespaceDemo, QuotaNamespaceDemo };

/** Interface que o servidor aplica em T022. */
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

/** Alias historico da harness para a mesma fronteira canonica. */
export function ehNamespaceDemo(workspace: string): boolean {
  return ehWorkspaceDemonstracao(workspace);
}

/**
 * Convencao aplicada antes de qualquer adaptador real: wildcard habilita
 * workspaces reais, nunca namespaces demo.
 */
export function workspacePermiteAdaptadorReal(
  workspacesHabilitados: readonly string[],
  workspace: string,
): boolean {
  if (ehNamespaceDemo(workspace)) return false;
  return workspaceNaLista(workspacesHabilitados, workspace);
}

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
      const novo = namespaceResetado(namespace);
      const analise = analisarNamespaceDemo(novo);
      if (analise.geracao === null) throw new RangeError('namespace resetado sem geracao');
      const seguinte = registrar(novo, analise.geracao);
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
