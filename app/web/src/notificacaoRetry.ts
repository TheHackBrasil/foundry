import { ErroApi } from './api.ts';
import { ErroNotificacaoNaoEntregue, motivoNaoEntregaSemEfeito } from './apiOps.ts';

// Classificação única dos dois editores de despacho. Conflitos exigem revisão
// humana e operação nova; falha conservadora mantém a operação porque o efeito
// externo pode ter ocorrido; sem_efeito pode virar :rN sem revisão adicional.
export function tipoFalhaNotificacao(erro: unknown): 'sem_efeito' | 'conflito' | 'outra' {
  if (erro instanceof ErroNotificacaoNaoEntregue && motivoNaoEntregaSemEfeito(erro.motivo)) return 'sem_efeito';
  if (
    erro instanceof ErroApi &&
    (erro.codigo === 'operacao_conflitante' || erro.codigo === 'aprovacao_revogada' || erro.codigo === 'versao_obsoleta')
  ) {
    return 'conflito';
  }
  return 'outra';
}

export function operacaoNotificacaoComRetry(operacaoBase: string, tentativa: number): string {
  return tentativa > 0 ? `${operacaoBase}:r${tentativa}`.slice(0, 80) : operacaoBase;
}

export interface EstadoNotificacaoNativa {
  tentativas: number;
  revisaoPendente: boolean;
  exigePromocao: boolean;
  versaoAtual?: number;
  versaoRevisada?: number;
}

// Redutor puro do fallback nativo. Um conflito sempre invalida a versão
// revisada anterior: se o 409 não trouxer versaoAtual, só uma nova observação
// explícita pode produzir a versão numérica da próxima confirmação.
export function estadoNativoAposFalha(estado: EstadoNotificacaoNativa | undefined, erro: unknown): EstadoNotificacaoNativa | undefined {
  const tipo = tipoFalhaNotificacao(erro);
  if (tipo === 'outra') return estado;
  const tentativas = (estado?.tentativas ?? 0) + 1;
  if (tipo === 'sem_efeito') {
    return {
      ...(estado ?? { revisaoPendente: false, exigePromocao: false }),
      tentativas,
    };
  }
  const versaoAtual = erro instanceof ErroApi ? erro.versaoAtual : undefined;
  return {
    tentativas,
    revisaoPendente: true,
    exigePromocao: true,
    ...(typeof versaoAtual === 'number' ? { versaoAtual } : {}),
  };
}

export function estadoNativoDivergenciaExterna(): EstadoNotificacaoNativa {
  // Divergência vista antes do primeiro clique não tem 409, mas espelha o
  // A2UI: a primeira confirmação promovida já nasce como decisão :r1.
  return { tentativas: 1, revisaoPendente: true, exigePromocao: true };
}

export function observarRevisaoNativa(estado: EstadoNotificacaoNativa, versaoObservada: number): EstadoNotificacaoNativa {
  return { ...estado, revisaoPendente: false, versaoRevisada: versaoObservada };
}

// Decisão enviada no clique. Nunca preenche retry de conflito com uma versão
// presumida: sem versaoRevisada numérica a confirmação fica indisponível.
export function decisaoEnvioNativa(
  operacaoBase: string,
  versaoProjecao: number,
  estado: EstadoNotificacaoNativa | undefined,
): { versao: number; operacaoId: string } | null {
  if (!estado) return { versao: versaoProjecao, operacaoId: operacaoBase };
  if (estado.revisaoPendente) return null;
  if (estado.exigePromocao && typeof estado.versaoRevisada !== 'number') return null;
  return {
    versao: estado.exigePromocao ? estado.versaoRevisada! : versaoProjecao,
    operacaoId: operacaoNotificacaoComRetry(operacaoBase, estado.tentativas),
  };
}
