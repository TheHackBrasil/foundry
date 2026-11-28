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
