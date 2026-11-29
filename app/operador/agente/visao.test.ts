// T130: leitura de comprovante por visao (spec 0021, RF3) com porta falsa,
// sem chamada real. Bytes, nomes e hashes sao sinteticos (A7).
// Prova: parse defensivo devolve null em JSON quebrado, recusa, saida fora
// do schema e "nao e comprovante"; sem porta nem tenta; texto da saida
// passa por sanearTexto.

import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { MODELO_EXTRACAO_PADRAO, type PortaMensagensClaude, type RespostaClaude } from './claude.js';
import { blocoMidia, lerComprovante, validarLeitura } from './visao.js';

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

const PNG = Buffer.from('\x89PNG\r\n\x1a\nfake-pixels');

const SAIDA_OK = {
  ehComprovante: true,
  assinatura: true,
  dataEntrega: '2026-11-28',
  recebedor: 'Joao Recebedor',
  ressalva: '1 volume avariado',
};

// Porta falsa do Haiku: devolve o JSON pedido e registra os params que
// recebeu, para o teste provar que a midia foi junto.
function haiku(valor: unknown, falhar?: (params: Params) => Error): PortaMensagensClaude & { chamadas: Params[] } {
  const chamadas: Params[] = [];
  return {
    chamadas,
    async create(params: Params): Promise<RespostaClaude> {
      chamadas.push(params);
      const erro = falhar?.(params);
      if (erro) throw erro;
      return {
        model: MODELO_EXTRACAO_PADRAO,
        stop_reason: 'end_turn',
        stop_details: null,
        content: [{ type: 'text', text: typeof valor === 'string' ? valor : JSON.stringify(valor), citations: null }],
        usage: { input_tokens: 900, output_tokens: 40 },
      };
    },
  };
}

describe('T130: lerComprovante', () => {
  it('extracao feliz: imagem vira bloco image antes do texto, saida limpa', async () => {
    const porta = haiku(SAIDA_OK);
    const l = await lerComprovante(porta, { mimeType: 'image/png', bytes: PNG, nomeArquivo: 'canhoto-4821.png' });
    expect(l).toMatchObject({ assinatura: true, dataEntrega: '2026-11-28', recebedor: 'Joao Recebedor', ressalva: '1 volume avariado' });
    expect(l!.modelo).toBe(MODELO_EXTRACAO_PADRAO);
    expect(l!.uso!.custoEstimadoBrl).toBeGreaterThan(0);

    const params = porta.chamadas[0]!;
    const blocos = params.messages[0]!.content as Anthropic.Beta.Messages.BetaContentBlockParam[];
    expect(blocos[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/png' } });
    expect(blocos.slice(1).every((b) => b.type === 'text')).toBe(true);
    expect(params.model).toBe(MODELO_EXTRACAO_PADRAO);
    expect(JSON.stringify(params.system)).toContain('comprovante de entrega');
    // nome do arquivo so aparece como contexto, saneado
    expect(JSON.stringify(params.messages)).toContain('canhoto-4821.png');
  });

  it('pdf vira bloco document com media_type application/pdf', async () => {
    const porta = haiku({ ...SAIDA_OK, ressalva: null });
    const l = await lerComprovante(porta, { mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4 fake') });
    expect(l).toMatchObject({ ressalva: null });
    const blocos = porta.chamadas[0]!.messages[0]!.content as Anthropic.Beta.Messages.BetaContentBlockParam[];
    expect(blocos[0]).toMatchObject({ type: 'document', source: { type: 'base64', media_type: 'application/pdf' } });
  });

  it('modelo da opcao e base64 direto funcionam', async () => {
    const porta = haiku(SAIDA_OK);
    const l = await lerComprovante(porta, { mimeType: 'image/jpeg', base64: PNG.toString('base64') }, { modelo: 'claude-x-teste' });
    expect(l).not.toBeNull();
    expect(porta.chamadas[0]!.model).toBe('claude-x-teste');
  });

  it('sem porta nao tenta nada e devolve null', async () => {
    expect(await lerComprovante(null, { mimeType: 'image/png', bytes: PNG })).toBeNull();
    expect(await lerComprovante(undefined, { mimeType: 'image/png', bytes: PNG })).toBeNull();
  });

  it('JSON quebrado, stop_reason anomalo e conteudo nao-texto devolvem null', async () => {
    expect(await lerComprovante(haiku('nao e json {'), { mimeType: 'image/png', bytes: PNG })).toBeNull();
    const quebra: PortaMensagensClaude = {
      async create(): Promise<RespostaClaude> {
        return {
          model: MODELO_EXTRACAO_PADRAO,
          stop_reason: 'refusal',
          stop_details: null,
          content: [{ type: 'text', text: JSON.stringify(SAIDA_OK), citations: null }],
          usage: { input_tokens: 1, output_tokens: 1 },
        };
      },
    };
    expect(await lerComprovante(quebra, { mimeType: 'image/png', bytes: PNG })).toBeNull();
    const vazio: PortaMensagensClaude = {
      async create(): Promise<RespostaClaude> {
        return { model: MODELO_EXTRACAO_PADRAO, stop_reason: 'end_turn', stop_details: null, content: [], usage: { input_tokens: 1, output_tokens: 1 } };
      },
    };
    expect(await lerComprovante(vazio, { mimeType: 'image/png', bytes: PNG })).toBeNull();
  });

  it('mime fora da lista, sem conteudo e erro da porta devolvem null', async () => {
    const porta = haiku(SAIDA_OK);
    expect(await lerComprovante(porta, { mimeType: 'image/tiff', bytes: PNG })).toBeNull();
    expect(await lerComprovante(porta, { mimeType: 'text/plain', bytes: PNG })).toBeNull();
    expect(await lerComprovante(porta, { mimeType: 'image/png' })).toBeNull();
    expect(porta.chamadas).toHaveLength(0);
    const falha = haiku(SAIDA_OK, () => Object.assign(new Error('overloaded'), { status: 529 }));
    expect(await lerComprovante(falha, { mimeType: 'image/png', bytes: PNG })).toBeNull();
  });

  it('nao e comprovante (ehComprovante false) devolve null', async () => {
    const porta = haiku({ ehComprovante: false, assinatura: false, dataEntrega: null, recebedor: null, ressalva: null });
    expect(await lerComprovante(porta, { mimeType: 'application/pdf', bytes: Buffer.from('%PDF-x') })).toBeNull();
    expect(porta.chamadas).toHaveLength(1); // a chamada aconteceu; a decisao foi do schema
  });

  it('texto da saida e saneado: instrucao e excesso nao sobem', async () => {
    const porta = haiku({
      ...SAIDA_OK,
      recebedor: '  Ana\u0000 Silva  ',
      ressalva: `avaria ${'x'.repeat(500)}`,
    });
    const l = await lerComprovante(porta, { mimeType: 'image/png', bytes: PNG });
    expect(l!.recebedor).toBe('Ana Silva');
    expect(l!.ressalva!.length).toBeLessThanOrEqual(200);
  });
});

describe('T130: validarLeitura defensiva', () => {
  it('chaves exatas do schema; a mais ou a menos invalida', () => {
    expect(validarLeitura({ ...SAIDA_OK })).toMatchObject({ dataEntrega: '2026-11-28' });
    expect(validarLeitura({ ...SAIDA_OK, extra: 1 })).toBeNull();
    expect(validarLeitura({ ehComprovante: true, assinatura: true, dataEntrega: null, recebedor: null })).toBeNull();
  });

  it('tipos errados invalidam: data fora de ISO, assinatura nao booleana, texto nao-string', () => {
    expect(validarLeitura({ ...SAIDA_OK, dataEntrega: '28/11/2026' })).toBeNull();
    expect(validarLeitura({ ...SAIDA_OK, dataEntrega: '2026-13-01' })).toBeNull();
    expect(validarLeitura({ ...SAIDA_OK, assinatura: 'sim' })).toBeNull();
    expect(validarLeitura({ ...SAIDA_OK, recebedor: 42 })).toBeNull();
    expect(validarLeitura({ ...SAIDA_OK, ressalva: ['lista'] })).toBeNull();
  });

  it('nulos legitimos passam; string vazia vira null', () => {
    expect(validarLeitura({ ...SAIDA_OK, dataEntrega: null, recebedor: '   ', ressalva: null })).toEqual({
      assinatura: true,
      dataEntrega: null,
      recebedor: null,
      ressalva: null,
    });
  });
});

describe('T130: blocoMidia', () => {
  it('lista fechada de mimes e conteudo obrigatorio', () => {
    expect(blocoMidia({ mimeType: 'image/webp', bytes: PNG })).toMatchObject({ type: 'image', source: { media_type: 'image/webp' } });
    expect(blocoMidia({ mimeType: 'image/svg+xml', bytes: PNG })).toBeNull();
    expect(blocoMidia({ mimeType: 'application/octet-stream', bytes: PNG })).toBeNull();
    expect(blocoMidia({ mimeType: 'image/png' })).toBeNull();
    expect(blocoMidia({ mimeType: 'image/png', base64: '  ' })).toBeNull();
  });
});
