import { describe, expect, it } from 'vitest';
import { MessageProcessor } from '@a2ui/web_core';
import {
  ACAO_A2UI_CONFIRMAR_COBRANCA,
  adaptarCartoesDespachoA2ui,
  mensagensCobrancaOperacional,
  validarMensagensA2uiOperacional,
} from '../../../shared/a2uiOperacional.ts';
import {
  acaoCobrancaPermitida,
  catalogoCobrancaOperacional,
  mensagensA2uiParaProcessar,
  operacaoNotificacaoA2ui,
  reconciliarRascunhoNaoEditado,
  revisaoVersaoPendente,
  tipoFalhaNotificacao,
} from './CobrancaA2ui.tsx';
import { ErroApi } from '../api.ts';
import { ErroNotificacaoNaoEntregue } from '../apiOps.ts';

const BASE = {
  surfaceId: 'cobranca-teste-transportadora',
  pedidoId: '35260123456789000123550010000000011000000019',
  parte: 'transportadora' as const,
  campo: 'previsaoEntrega' as const,
  mensagem: 'texto aprovado',
  recipient: 'Transportadora',
  versao: 12,
  operacaoId: 'operacao-teste-001',
};

describe('adaptador servidor/shared ViewSpec-cobrança para A2UI', () => {
  it('emite surface estável, fatos separados do formulário e ação com versão dinâmica', () => {
    const mensagens = mensagensCobrancaOperacional(BASE) as Array<Record<string, unknown>>;
    expect(mensagens.map((m) => m['version'])).toEqual(['1.0', '1.0', '1.0', '1.0', '1.0', '1.0', '1.0']);
    const fatos = (mensagens[1]!['updateDataModel'] as { path: string; value: Record<string, unknown> });
    expect(fatos.path).toBe('/facts');
    expect(fatos.value['suggestedDraft']).toBe('texto aprovado');
    expect(fatos.value['versaoAtual']).toBe(12);
    const form = mensagens[2]!['updateDataModel'] as { path: string; value: Record<string, unknown> };
    expect(form.path).toBe('/form');
    expect(form.value).toEqual({ editado: 'nao', revisaoObrigatoria: 'nao', versaoConfirmacao: 12 });
    expect((mensagens[3]!['updateDataModel'] as { path: string }).path).toBe('/draft');
    const componentes = (mensagens[6]!['updateComponents'] as { components: Array<Record<string, unknown>> }).components;
    expect(componentes).toHaveLength(1);
    expect(componentes[0]!['component']).toBe('CobrancaOperacional');
    expect(componentes[0]!['surfaceKey']).toEqual({ '@path': '/facts/surfaceId' });
    expect(JSON.stringify(componentes[0])).not.toContain('<script');
    const evento = (componentes[0]!['onConfirm'] as { event: { name: string; context: Record<string, unknown> } }).event;
    expect(evento.name).toBe(ACAO_A2UI_CONFIRMAR_COBRANCA);
    expect(evento.context['operacaoId']).toBe('operacao-teste-001');
    expect(evento.context['versao']).toEqual({ '@path': '/form/versaoConfirmacao' });
    expect(evento.context['versaoDecisao']).toBe(12);
    expect(validarMensagensA2uiOperacional(mensagens)).toEqual({ ok: true });
  });

  it('adapta o bloco cartoes_despacho com uma surface por parte e operacaoId determinístico', () => {
    const envelope = adaptarCartoesDespachoA2ui(
      {
        id: 'despacho',
        tipo: 'cartoes_despacho',
        titulo: 'Cartões de despacho',
        partes: ['transportadora', 'cd'],
        rascunhos: [
          { parte: 'transportadora', campo: 'previsaoEntrega', mensagemSugerida: 'Transportadora, confirme.', via: 'deterministico' },
          { parte: 'cd', campo: 'previsaoEntrega', mensagemSugerida: 'CD, confirme.', via: 'deterministico' },
        ],
      },
      { pedidoId: BASE.pedidoId, versao: 12, rotulosParte: { transportadora: 'Transportadora', cd: 'CD' } },
    );
    expect(envelope.superficies.map((s) => s.parte)).toEqual(['transportadora', 'cd']);
    expect(new Set(envelope.superficies.map((s) => s.surfaceId)).size).toBe(2);
    expect(new Set(envelope.superficies.map((s) => s.operacaoId)).size).toBe(2);
    expect(envelope.superficies.every((s) => validarMensagensA2uiOperacional(s.mensagens).ok)).toBe(true);
  });
});

describe('fronteira segura do renderer A2UI', () => {
  it('processa a surface válida sem erro do renderer', async () => {
    const processador = new MessageProcessor([catalogoCobrancaOperacional], undefined, { version: '1.0' });
    const erros = processador.processMessagesWithErrors(mensagensCobrancaOperacional(BASE) as never);
    expect(erros).toEqual([]);
    expect(processador.getSurfaces().get(BASE.surfaceId)?.dataModel.get('/draft')).toBe('texto aprovado');
  });

  it('atualização externa muda fatos, mas nunca reescreve o rascunho editado', async () => {
    const processador = new MessageProcessor([catalogoCobrancaOperacional], undefined, { version: '1.0' });
    const iniciais = mensagensCobrancaOperacional(BASE) as Array<Record<string, unknown>>;
    processador.processMessages(iniciais as never);
    const surface = processador.getSurfaces().get(BASE.surfaceId)!;
    surface.dataModel.set('/draft', 'edição humana que não pode sumir');

    const reemitidas = structuredClone(iniciais);
    for (const mensagem of reemitidas) {
      const dados = mensagem['updateDataModel'] as { path?: string; value?: unknown } | undefined;
      if (dados?.path === '/facts' && typeof dados.value === 'object' && dados.value !== null) {
        (dados.value as Record<string, unknown>)['suggestedDraft'] = 'novo fato sugerido';
      }
      if (dados?.path === '/draft') dados.value = 'novo fato sugerido';
    }
    const filtradas = mensagensA2uiParaProcessar(reemitidas, true);
    expect(filtradas.some((m) => (m['updateDataModel'] as { path?: string } | undefined)?.path === '/draft')).toBe(false);
    processador.processMessages(filtradas as never);
    expect(surface.dataModel.get('/draft')).toBe('edição humana que não pode sumir');
    expect((surface.dataModel.get('/facts') as Record<string, unknown>)['suggestedDraft']).toBe('novo fato sugerido');

    const semEdicao = new MessageProcessor([catalogoCobrancaOperacional], undefined, { version: '1.0' });
    semEdicao.processMessages(iniciais as never);
    const surfaceSemEdicao = semEdicao.getSurfaces().get(BASE.surfaceId)!;
    semEdicao.processMessages(filtradas as never);
    // Sem edição humana, o formulário reconcilia o rascunho com o fato novo.
    reconciliarRascunhoNaoEditado(surfaceSemEdicao);
    expect(surfaceSemEdicao.dataModel.get('/draft')).toBe('novo fato sugerido');
  });

  it('rejeita mensagem fora do catálogo, ação desconhecida e payload com HTML/URL/ferramenta', async () => {
    const base = mensagensCobrancaOperacional(BASE) as Array<Record<string, unknown>>;
    const maliciosa = structuredClone(base);
    const update = maliciosa.find((m) => m['updateComponents'])!['updateComponents'] as { components: Array<Record<string, unknown>> };
    update.components[0]!['component'] = 'HtmlLivre';
    update.components[0]!['html'] = '<script>alert(1)</script>';
    expect(validarMensagensA2uiOperacional(maliciosa).ok).toBe(false);

    const acaoErrada = structuredClone(base);
    const updateAcao = acaoErrada.find((m) => m['updateComponents'])!['updateComponents'] as { components: Array<Record<string, unknown>> };
    ((updateAcao.components[0]!['onConfirm'] as { event: { name: string } }).event).name = 'executarFerramenta';
    expect(validarMensagensA2uiOperacional(acaoErrada).ok).toBe(false);

    const urlErrada = structuredClone(base);
    const updateUrl = urlErrada.find((m) => m['updateComponents'])!['updateComponents'] as { components: Array<Record<string, unknown>> };
    updateUrl.components[0]!['url'] = 'javascript:alert(1)';
    expect(validarMensagensA2uiOperacional(urlErrada).ok).toBe(false);
  });

  it('ignora ação fora da lista e o adaptador não carrega HTML/JS/URL/ferramenta arbitrária', () => {
    expect(acaoCobrancaPermitida({ name: ACAO_A2UI_CONFIRMAR_COBRANCA })).toBe(true);
    for (const nome of ['abrirUrl', 'executarFerramenta', 'eval', 'enviarSemRevisao']) {
      expect(acaoCobrancaPermitida({ name: nome })).toBe(false);
    }
    const mensagens = mensagensCobrancaOperacional({ ...BASE, mensagem: '<img src=x onerror=alert(1)>' });
    const serializado = JSON.stringify(mensagens);
    expect(serializado).not.toContain('javascript:');
    expect(serializado).not.toContain('callAgentFunction');
    expect(serializado).not.toContain('executarFerramenta');
    const componente = (mensagens[6] as never as { updateComponents: { components: Array<Record<string, unknown>> } }).updateComponents.components[0]!;
    expect(componente['html']).toBeUndefined();
    expect(componente['url']).toBeUndefined();
    expect(componente['tool']).toBeUndefined();
  });
});

describe('classificação de falha para nova operação explícita', () => {
  it('conflito e revogação preparam nova operação; falha_envio conservadora não', () => {
    expect(tipoFalhaNotificacao(new ErroApi('conflito', 409, 'operacao_conflitante'))).toBe('conflito');
    expect(tipoFalhaNotificacao(new ErroApi('revogada', 409, 'aprovacao_revogada'))).toBe('conflito');
    expect(tipoFalhaNotificacao(new ErroNotificacaoNaoEntregue('x', 'sem_contato'))).toBe('sem_efeito');
    expect(tipoFalhaNotificacao(new ErroNotificacaoNaoEntregue('x', 'falha_envio'))).toBe('outra');
    expect(tipoFalhaNotificacao(new ErroApi('versao', 409, 'versao_obsoleta', 13))).toBe('conflito');
    expect(tipoFalhaNotificacao(new ErroApi('rede', 0))).toBe('outra');
    expect(tipoFalhaNotificacao(new Error('outro'))).toBe('outra');
  });

  it('cunha operação nova só na confirmação de decisão revista ou retry recuperável', () => {
    const base = { versao: 12, versaoDecisao: 12, operacaoId: 'operacao-teste-001' };
    expect(operacaoNotificacaoA2ui(base, 0)).toBe('operacao-teste-001');
    expect(operacaoNotificacaoA2ui({ ...base, versao: 13 }, 0)).toBe('operacao-teste-001:r1');
    expect(operacaoNotificacaoA2ui(base, 1)).toBe('operacao-teste-001:r1');
    expect(operacaoNotificacaoA2ui({ ...base, versao: 14 }, 2)).toBe('operacao-teste-001:r2');
  });

  it('revisão obrigatória não se esconde por coincidência numérica da versão', () => {
    expect(revisaoVersaoPendente('sim', 13, 13)).toBe(true);
    expect(revisaoVersaoPendente('sim', null, 13)).toBe(true);
    expect(revisaoVersaoPendente('nao', 13, 13)).toBe(false);
    expect(revisaoVersaoPendente('nao', 12, 13)).toBe(true);
  });
});
