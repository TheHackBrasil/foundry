import { describe, expect, it } from 'vitest';
import { ErroApi } from './api.ts';
import { ErroNotificacaoNaoEntregue } from './apiOps.ts';
import {
  decisaoEnvioNativa,
  estadoNativoAposFalha,
  estadoNativoDivergenciaExterna,
  observarRevisaoNativa,
  operacaoNotificacaoComRetry,
  type EstadoNotificacaoNativa,
} from './notificacaoRetry.ts';
import { operacaoNotificacaoA2ui } from './a2ui/CobrancaA2ui.tsx';

const BASE = 'operacao-nativa-001';

describe('máquina compartilhada de retry do fallback nativo', () => {
  it('versao_obsoleta exige revisão separada e promove versão numérica antes de :r1', () => {
    let estado: EstadoNotificacaoNativa | undefined;
    expect(decisaoEnvioNativa(BASE, 12, estado)).toEqual({ versao: 12, operacaoId: BASE });

    estado = estadoNativoAposFalha(estado, new ErroApi('versão', 409, 'versao_obsoleta', 13));
    expect(estado).toMatchObject({ tentativas: 1, revisaoPendente: true, exigePromocao: true, versaoAtual: 13 });
    expect(decisaoEnvioNativa(BASE, 13, estado)).toBeNull();

    estado = observarRevisaoNativa(estado!, 13);
    expect(decisaoEnvioNativa(BASE, 13, estado)).toEqual({ versao: 13, operacaoId: `${BASE}:r1` });
  });

  it('fato externo antes do primeiro clique não substitui a versão congelada silenciosamente', () => {
    const versaoCongelada = 12;
    const versaoViva = 13;
    expect(decisaoEnvioNativa(BASE, versaoCongelada, undefined)).toEqual({ versao: versaoCongelada, operacaoId: BASE });

    let estado = estadoNativoDivergenciaExterna();
    expect(estado).toMatchObject({ tentativas: 1, revisaoPendente: true, exigePromocao: true });
    expect(decisaoEnvioNativa(BASE, versaoCongelada, estado)).toBeNull();

    estado = observarRevisaoNativa(estado, versaoViva);
    expect(decisaoEnvioNativa(BASE, versaoCongelada, estado)).toEqual({ versao: versaoViva, operacaoId: `${BASE}:r1` });
  });

  it('409 sem versaoAtual invalida a revisão anterior e não assume versão no retry', () => {
    let estado = estadoNativoAposFalha(undefined, new ErroApi('versão', 409, 'versao_obsoleta', 13));
    estado = observarRevisaoNativa(estado!, 13);
    expect(decisaoEnvioNativa(BASE, 13, estado)).toEqual({ versao: 13, operacaoId: `${BASE}:r1` });

    estado = estadoNativoAposFalha(estado, new ErroApi('conflito sem versão', 409, 'versao_obsoleta'));
    expect(estado).toMatchObject({ tentativas: 2, revisaoPendente: true, exigePromocao: true });
    expect(estado!.versaoAtual).toBeUndefined();
    expect(estado!.versaoRevisada).toBeUndefined();
    expect(decisaoEnvioNativa(BASE, 14, estado)).toBeNull();

    // Somente a observação explícita do clique de revisão fornece o número.
    estado = observarRevisaoNativa(estado!, 14);
    expect(decisaoEnvioNativa(BASE, 14, estado)).toEqual({ versao: 14, operacaoId: `${BASE}:r2` });
  });

  it('operacao_conflitante e aprovacao_revogada seguem a mesma revisão obrigatória', () => {
    for (const codigo of ['operacao_conflitante', 'aprovacao_revogada'] as const) {
      let estado = estadoNativoAposFalha(undefined, new ErroApi('conflito', 409, codigo));
      expect(estado).toMatchObject({ tentativas: 1, revisaoPendente: true, exigePromocao: true });
      expect(decisaoEnvioNativa(BASE, 12, estado)).toBeNull();
      estado = observarRevisaoNativa(estado!, 12);
      expect(decisaoEnvioNativa(BASE, 12, estado)).toEqual({ versao: 12, operacaoId: `${BASE}:r1` });
    }
  });

  it('sem efeito vira :rN sem revisão; falha_envio conservadora não retenta nem cunha operação', () => {
    const semEfeito = estadoNativoAposFalha(undefined, new ErroNotificacaoNaoEntregue('sem contato', 'sem_contato'));
    expect(semEfeito).toMatchObject({ tentativas: 1, revisaoPendente: false, exigePromocao: false });
    expect(decisaoEnvioNativa(BASE, 12, semEfeito)).toEqual({ versao: 12, operacaoId: `${BASE}:r1` });

    const conservadora = estadoNativoAposFalha(undefined, new ErroNotificacaoNaoEntregue('falha', 'falha_envio'));
    expect(conservadora).toBeUndefined();
    expect(decisaoEnvioNativa(BASE, 12, conservadora)).toEqual({ versao: 12, operacaoId: BASE });
  });

  it('sufixo compartilhado preserva paridade com a operação derivada pelo A2UI', () => {
    expect(operacaoNotificacaoComRetry(BASE, 2)).toBe(`${BASE}:r2`);
    expect(operacaoNotificacaoA2ui({ versao: 14, versaoDecisao: 12, operacaoId: BASE }, 2)).toBe(`${BASE}:r2`);
    expect(operacaoNotificacaoA2ui({ versao: 13, versaoDecisao: 12, operacaoId: BASE }, 0)).toBe(`${BASE}:r1`);
  });
});
