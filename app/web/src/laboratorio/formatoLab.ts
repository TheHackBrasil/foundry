// Rótulos pt-BR do laboratório (spec 0021): texto curto, sem inflador, com a
// incerteza nomeada quando existe. Custo sem fonte é "desconhecido", nunca
// zero; token estimado é distinto de usage do provedor (contratos.md, 5).

import { numeroPtBR } from '../format.ts';
import type { ClassificacaoEvidencia, StatusTentativa } from './modelo.ts';

const ROTULO_STATUS = new Map<StatusTentativa, string>([
  ['concluida', 'Concluída'],
  ['erro', 'Erro'],
  ['abortada_limite', 'Abortada no limite'],
  ['timeout', 'Timeout'],
  ['falha_cenario', 'Falha de cenário'],
]);

const ROTULO_RUN = new Map<string, string>([
  ['benchmark_real', 'benchmark com LLM real'],
  ['estrutural_mock', 'smoke estrutural com LLM simulada'],
  ['indisponibilidade', 'indisponibilidade registrada'],
]);

export const rotuloClassificacaoRun = (c: string | null): string | null =>
  c === null ? null : (ROTULO_RUN.get(c) ?? c);

export const rotuloStatus = (s: StatusTentativa): string => ROTULO_STATUS.get(s) ?? s;

const ROTULO_CLASSE = new Map<ClassificacaoEvidencia, string>([
  ['fato_fisico', 'Fato físico simulado'],
  ['conhecimento_contraparte', 'Conhecimento da contraparte'],
  ['declaracao', 'Declaração observada'],
]);

export const rotuloClassificacao = (c: ClassificacaoEvidencia): string =>
  ROTULO_CLASSE.get(c) ?? c;

// Quem sabia daquele passo durante a execução. A distinção é o RF13: o que o
// agente observou separado do que só o simulador conhecia.
export function rotuloVisibilidade(classe: ClassificacaoEvidencia, visivel: boolean): string {
  if (visivel) return 'visível ao agente';
  if (classe === 'declaracao') return 'fora da vista do agente';
  return 'só o simulador conhecia';
}

export function formatarTokens(n: number): string {
  return numeroPtBR(n);
}

export function formatarLatencia(ms: number): string {
  if (ms < 1000) return `${numeroPtBR(Math.round(ms))} ms`;
  return `${numeroPtBR(Math.round((ms / 1000) * 10) / 10)} s`;
}

// Custos chegam em dólar dos provedores. Sem tabela com fonte e data o
// relatório marca custoDesconhecido e a tela diz isso em vez de chutar.
export function formatarCusto(valor: number | null, desconhecido: boolean): string {
  if (desconhecido || valor === null) return 'custo desconhecido';
  return `US$ ${numeroPtBR(Math.round(valor * 10000) / 10000)}`;
}

export function rotuloTokensFonte(fonte: 'provedor' | 'estimado' | null): string | null {
  if (fonte === 'provedor') return 'usage reportado pelo provedor';
  if (fonte === 'estimado') return 'tokens estimados localmente';
  return null;
}

export function pluralTentativa(n: number): string {
  return n === 1 ? 'tentativa' : 'tentativas';
}
