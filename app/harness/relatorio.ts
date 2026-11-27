// Relatorio exportavel da execucao da harness (T023). Uma execucao gera um
// documento serializavel (JSONL: uma linha por verificacao + linha de
// resumo) com runId, cenario, seed, commit, esperado, observado e as
// evidencias. Toda execucao e rotulada como dado sintetico (A7): nenhuma
// linha do relatorio pode ser lida como fato de producao.

import { execSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export const FORMATO_RELATORIO = 'forseti-harness-relatorio@1';

export interface EvidenciaRef {
  tipo: 'evento' | 'mensagem' | 'livro' | 'ligacao' | 'revisao' | 'outro';
  /** Referencia legivel: id do evento, message-id, hash da evidencia. */
  ref: string;
  detalhe?: string;
}

export interface Verificacao {
  nome: string;
  esperado: string;
}

export interface ResultadoVerificacao extends Verificacao {
  ok: boolean;
  observado: string;
  evidencias: EvidenciaRef[];
}

export interface Relatorio {
  formato: typeof FORMATO_RELATORIO;
  /** Rotulo explicito de dado sintetico; sempre true. */
  sintetico: true;
  runId: string;
  cenario: string;
  seed: string;
  namespace: string;
  commit: string;
  inicioIso: string;
  fimIso: string | null;
  esperado: Verificacao[];
  resultados: ResultadoVerificacao[];
  /** Trilha livre da execucao (decisoes, envios, webhooks). */
  eventos: { emIso: string; descricao: string }[];
}

export interface ConstrutorRelatorio {
  readonly relatorio: Relatorio;
  /** Registra um passo livre da execucao. */
  marcar(descricao: string): void;
  /** Registra uma verificacao com seu observado e evidencias. */
  verificar(r: ResultadoVerificacao): void;
  /** Fecha o relatorio e devolve as linhas JSONL. */
  fechar(fimIso?: string): string[];
  /** Fecha e acrescenta as linhas num arquivo .jsonl. */
  exportar(caminho: string, fimIso?: string): void;
}

/** Commit do repo no momento da execucao; 'desconhecido' fora de um repo. */
export function commitAtual(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'desconhecido';
  }
}

export function iniciarRelatorio(o: {
  runId: string;
  cenario: string;
  seed: string;
  namespace: string;
  commit?: string;
  esperado: Verificacao[];
  inicioIso?: string;
}): ConstrutorRelatorio {
  const relatorio: Relatorio = {
    formato: FORMATO_RELATORIO,
    sintetico: true,
    runId: o.runId,
    cenario: o.cenario,
    seed: o.seed,
    namespace: o.namespace,
    commit: o.commit ?? commitAtual(),
    inicioIso: o.inicioIso ?? new Date().toISOString(),
    fimIso: null,
    esperado: [...o.esperado],
    resultados: [],
    eventos: [],
  };
  const fechar = (fimIso?: string): string[] => {
    relatorio.fimIso = fimIso ?? new Date().toISOString();
    const linhas = relatorio.resultados.map((r) =>
      JSON.stringify({
        formato: FORMATO_RELATORIO,
        sintetico: true,
        tipo: 'verificacao',
        runId: relatorio.runId,
        cenario: relatorio.cenario,
        seed: relatorio.seed,
        commit: relatorio.commit,
        ...r,
      }),
    );
    linhas.push(
      JSON.stringify({
        formato: FORMATO_RELATORIO,
        sintetico: true,
        tipo: 'resumo',
        runId: relatorio.runId,
        cenario: relatorio.cenario,
        seed: relatorio.seed,
        namespace: relatorio.namespace,
        commit: relatorio.commit,
        inicioIso: relatorio.inicioIso,
        fimIso: relatorio.fimIso,
        esperados: relatorio.esperado.length,
        total: relatorio.resultados.length,
        aprovadas: relatorio.resultados.filter((r) => r.ok).length,
        eventos: relatorio.eventos,
      }),
    );
    return linhas;
  };
  return {
    relatorio,
    marcar(descricao: string) {
      relatorio.eventos.push({ emIso: new Date().toISOString(), descricao });
    },
    verificar(r: ResultadoVerificacao) {
      relatorio.resultados.push(r);
    },
    fechar,
    exportar(caminho: string, fimIso?: string) {
      appendFileSync(caminho, `${fechar(fimIso).join('\n')}\n`, 'utf8');
    },
  };
}
