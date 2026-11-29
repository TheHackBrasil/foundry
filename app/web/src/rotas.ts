// Navegação por tarefas (spec 0020, RF18): resolve o hash em Visão geral,
// Casos, Pedidos, Parceiros, Assistente, Admin ou Laboratório (spec 0021),
// com os aliases de rotas antigas lidos aqui uma única vez. Função pura:
// o App só pergunta e marca aria-current; não há segunda interpretação de
// hash espalhada na tela.

import { ehHashCasos } from './operacao/dominio.ts';
import { ehHashLaboratorio } from './laboratorio/rotaLab.ts';

export type TarefaNav =
  | 'visao'
  | 'casos'
  | 'pedidos'
  | 'parceiros'
  | 'assistente'
  | 'mandatos'
  | 'admin'
  | 'laboratorio'
  // Rota de overlay solto (#/revisao) ou hash desconhecido: nenhum item da
  // navegação principal acende como página atual.
  | null;

// Ordem importa: prefixos mais específicos primeiro. #/pedido/<id> é tarefa
// de Pedidos; #/pedidos é a lista. O pedido individual continua na torre.
export function tarefaDoHash(hash: string): TarefaNav {
  if (hash.startsWith('#/admin')) return 'admin';
  if (ehHashCasos(hash)) return 'casos';
  if (ehHashLaboratorio(hash)) return 'laboratorio';
  if (hash.startsWith('#/mandatos')) return 'mandatos';
  if (hash.startsWith('#/parceiros')) return 'parceiros';
  if (hash.startsWith('#/pedidos')) return 'pedidos';
  if (/^#\/pedido\/[^/?#]+/.test(hash)) return 'pedidos';
  if (hash.startsWith('#/ia')) return 'assistente';
  if (hash === '' || hash === '#' || hash === '#/') return 'visao';
  return null;
}

// Qual página renderizar no palco. 'torre' cobre a entrada (Visão geral)
// e o pedido individual: #/pedido/<id> é tarefa de Pedidos na navegação,
// mas a superfície é o painel do pedido na torre.
export type PaginaNav = 'visao' | 'casos' | 'pedidos' | 'parceiros' | 'assistente' | 'mandatos' | 'admin' | 'laboratorio' | 'dossie' | 'torre';

const RE_ROTA_DOSSIE = /^#\/dossie-compartilhado\/([^/?#]+)/;

export function tokenDossieDoHash(hash: string): string | null {
  const bruto = RE_ROTA_DOSSIE.exec(hash)?.[1];
  if (!bruto) return null;
  try {
    return decodeURIComponent(bruto);
  } catch {
    return bruto;
  }
}

export function paginaDoHash(hash: string): PaginaNav {
  if (tokenDossieDoHash(hash) !== null) return 'dossie';
  if (/^#\/pedido\/[^/?#]+/.test(hash)) return 'torre';
  const tarefa = tarefaDoHash(hash);
  switch (tarefa) {
    case 'admin':
    case 'casos':
    case 'pedidos':
    case 'parceiros':
    case 'assistente':
    case 'mandatos':
    case 'laboratorio':
      return tarefa;
    case 'visao':
      return 'torre';
    default:
      // Overlay solto ou desconhecido cai na torre, como antes.
      return 'torre';
  }
}
