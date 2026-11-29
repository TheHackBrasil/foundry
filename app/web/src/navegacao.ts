// Navegação principal (spec 0033, RF1): quatro destinos primários (Visão
// geral, Casos, Mandatos, Pedidos) e um grupo auxiliar recolhível com o
// restante. O mapa hash → tarefa mora em rotas.ts; aqui ficam só o
// agrupamento e a regra de abertura automática, em funções puras.

import type { TarefaNav } from './rotas.ts';

// Destinos fora do percurso central (fila, caso, mandato, evidência): seguem
// nas mesmas URLs, recolhidos atrás do grupo "Ferramentas" do rail.
export const TAREFAS_AUXILIARES: readonly TarefaNav[] = [
  'parceiros',
  'assistente',
  'laboratorio',
];

export function tarefaAuxiliar(tarefa: TarefaNav): boolean {
  return TAREFAS_AUXILIARES.includes(tarefa);
}

// O grupo abre sozinho quando a rota ativa está dentro dele; fora disso vale
// a última escolha manual da pessoa (null = ainda não tocou no toggle).
export function auxiliarAberto(tarefa: TarefaNav, escolhaManual: boolean | null): boolean {
  return escolhaManual ?? tarefaAuxiliar(tarefa);
}
