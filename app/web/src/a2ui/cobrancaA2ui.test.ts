import { describe, expect, it } from 'vitest';
import { mensagensCobrancaA2ui } from './CobrancaA2ui.tsx';

describe('adaptador ViewSpec/cobrança para A2UI', () => {
  it('emite surface estável, catálogo único e ação com versão dinâmica', () => {
    const mensagens = mensagensCobrancaA2ui({
      surfaceId: 'cobranca-teste-transportadora',
      parte: 'transportadora',
      campo: 'previsaoEntrega',
      mensagem: 'texto aprovado',
      versao: 12,
      operacaoId: 'operacao-teste-001',
    }) as Array<Record<string, unknown>>;
    expect(mensagens.map((m) => m['version'])).toEqual(['1.0', '1.0', '1.0']);
    const componentes = (mensagens[2]!['updateComponents'] as { components: Array<Record<string, unknown>> }).components;
    expect(componentes).toHaveLength(1);
    expect(componentes[0]!['component']).toBe('CobrancaOperacional');
    expect(JSON.stringify(componentes[0])).not.toContain('<script');
    const evento = (componentes[0]!['onConfirm'] as { event: { name: string; context: Record<string, unknown> } }).event;
    expect(evento.name).toBe('confirmarCobranca');
    expect(evento.context['operacaoId']).toBe('operacao-teste-001');
    expect(evento.context['versao']).toEqual({ '@path': '/versaoAtual' });
  });
});

describe('segurança do catálogo A2UI restrito', () => {
  it('processa a surface válida sem erro do renderer', async () => {
    const { MessageProcessor } = await import('@a2ui/web_core');
    const { catalogoCobrancaOperacional } = await import('./CobrancaA2ui.tsx');
    const processador = new MessageProcessor([catalogoCobrancaOperacional], undefined, { version: '1.0' });
    const erros = processador.processMessagesWithErrors(mensagensCobrancaA2ui({
      surfaceId: 'seg-valida',
      parte: 'transportadora',
      mensagem: 'texto',
      versao: 1,
      operacaoId: 'operacao-seg-001',
    }) as never);
    expect(erros).toEqual([]);
  });

  it('rejeita componente fora do catálogo e payload com HTML/URL de efeito', async () => {
    const { MessageProcessor } = await import('@a2ui/web_core');
    const { catalogoCobrancaOperacional } = await import('./CobrancaA2ui.tsx');
    const processador = new MessageProcessor([catalogoCobrancaOperacional], undefined, { version: '1.0' });
    processador.processMessagesWithErrors([
      { version: '1.0', createSurface: { surfaceId: 'seg-maliciosa', catalogId: catalogoCobrancaOperacional.id } },
    ] as never);
    const erros = processador.processMessagesWithErrors([
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'seg-maliciosa',
          components: [
            { id: 'evil-html', component: 'HtmlLivre', html: '<script>alert(1)</script>' },
            { id: 'evil-url', component: 'CobrancaOperacional', url: 'javascript:alert(1)', draft: 'x', recipient: 'x', status: 'x', receipt: '', onConfirm: { event: { name: 'confirmarCobranca' } } },
          ],
        },
      },
    ] as never);
    expect(erros.length).toBeGreaterThan(0);
    expect(processador.getSurfaces().get('seg-maliciosa')?.componentsModel.get('evil-html')).toBeUndefined();
  });

  it('ignora ação fora da lista e o adaptador não carrega HTML/JS/URL/ferramenta arbitrária', async () => {
    const { acaoCobrancaPermitida } = await import('./CobrancaA2ui.tsx');
    expect(acaoCobrancaPermitida({ name: 'confirmarCobranca' })).toBe(true);
    for (const nome of ['abrirUrl', 'executarFerramenta', 'eval', 'enviarSemRevisao']) {
      expect(acaoCobrancaPermitida({ name: nome })).toBe(false);
    }
    const mensagens = mensagensCobrancaA2ui({
      surfaceId: 'seg-contrato',
      parte: 'transportadora',
      mensagem: '<img src=x onerror=alert(1)>',
      versao: 1,
      operacaoId: 'operacao-seg-002',
    });
    const serializado = JSON.stringify(mensagens);
    expect(serializado).not.toContain('javascript:');
    expect(serializado).not.toContain('callAgentFunction');
    expect(serializado).not.toContain('executarFerramenta');
    // O texto é dado de formulário, nunca markup executável: o componente o
    // liga a textarea.value; não existe prop html/url no catálogo.
    const componente = (mensagens[2] as never as { updateComponents: { components: Array<Record<string, unknown>> } }).updateComponents.components[0]!;
    expect(componente['html']).toBeUndefined();
    expect(componente['url']).toBeUndefined();
    expect(componente['tool']).toBeUndefined();
  });
});
