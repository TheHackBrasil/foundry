import { describe, expect, it, vi } from 'vitest';
import {
  classificarDestinoComando,
  despacharComandoAssistente,
  ehIntencaoProporMandato,
} from './intencaoMandato.ts';

describe('detecção de intenção de proposta de mandato', () => {
  it('encaminha perguntas explicativas sobre mandato autônomo para o fluxo normal do assistente', async () => {
    const perguntas = [
      'O que é mandato autônomo?',
      'O que é um mandato autônomo no Forseti?',
      'Como funciona o mandato autônomo?',
      'Explique mandato autônomo',
      'Explique como propor um mandato autônomo',
      'Pode me explicar como criar um mandato autônomo?',
      'Como criar um mandato autônomo?',
      'Para que serve ativar um mandato autônomo?',
      'Qual a diferença entre mandato autônomo e revisão manual?',
      'Mandato autônomo',
      'Quais mandatos estão ativos?',
    ];

    for (const pergunta of perguntas) {
      expect(ehIntencaoProporMandato(pergunta), pergunta).toBe(false);
      expect(classificarDestinoComando(pergunta), pergunta).toBe('assistente');

      const proporMandato = vi.fn();
      const enviarAssistente = vi.fn();
      const destino = await despacharComandoAssistente(pergunta, {
        proporMandato,
        enviarAssistente,
      });

      expect(destino, pergunta).toBe('assistente');
      expect(enviarAssistente).toHaveBeenCalledOnce();
      expect(proporMandato).not.toHaveBeenCalled();
    }
  });

  it('aciona o bloco Gen UI para comandos explícitos de propor, criar ou configurar mandato', async () => {
    const comandos = [
      'Propor mandato autônomo para acompanhar este pedido',
      'Criar mandato para este pedido',
      'Gerar um mandato autônomo de cobrança',
      'Montar mandato para acompanhar divergência',
      'Abrir um mandato para o pedido 004821',
      'Configurar mandato autônomo',
      'Ativar mandato para Krona Eletrônicos',
      'Pode propor um mandato autônomo para este caso?',
    ];

    for (const comando of comandos) {
      expect(ehIntencaoProporMandato(comando), comando).toBe(true);
      expect(classificarDestinoComando(comando), comando).toBe('proposta_mandato');

      const proporMandato = vi.fn();
      const enviarAssistente = vi.fn();
      const destino = await despacharComandoAssistente(comando, {
        proporMandato,
        enviarAssistente,
      });

      expect(destino, comando).toBe('proposta_mandato');
      expect(proporMandato).toHaveBeenCalledOnce();
      expect(enviarAssistente).not.toHaveBeenCalled();
    }
  });
});
