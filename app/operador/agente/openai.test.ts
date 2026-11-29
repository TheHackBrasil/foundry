import { describe, expect, it } from 'vitest';
import { montarRequisicao, portaComFallback, type PortaMensagensClaude, type RespostaClaude } from './claude.js';
import {
  corpoChatCompletions,
  ErroOpenAI,
  OPENAI_MODELO_AGENTE_PADRAO,
  OPENAI_MODELO_EXTRACAO_PADRAO,
  portaOpenAI,
  respostaClaudeDoChat,
} from './openai.js';
import { clienteLLMDoEnv, entradasLLMDoEnv, ordemProvedores, portaLLMDoEnv } from './provedores.js';

type Params = Parameters<PortaMensagensClaude['create']>[0];

const PEDIDO = {
  sistema: 'regra fixa',
  tarefa: 'resuma o caso',
  contexto: { chave: '1234' },
  schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
  esforco: 'high' as const,
};

describe('corpoChatCompletions', () => {
  it('traduz system, texto, schema, esforco e max_tokens', () => {
    const params = montarRequisicao('claude-opus-5-5', { ...PEDIDO, maxTokens: 500 });
    const corpo = corpoChatCompletions('gpt-6.2-sol', params);
    expect(corpo.model).toBe('gpt-6.2-sol');
    expect(corpo.max_completion_tokens).toBe(500);
    expect(corpo.reasoning_effort).toBe('high');
    expect(corpo.response_format?.json_schema.strict).toBe(true);
    expect(corpo.messages[0]?.role).toBe('developer');
    expect(String(corpo.messages[0]?.content)).toContain('regra fixa');
    const user = corpo.messages[1];
    expect(user?.role).toBe('user');
    const partes = user?.content as { type: string }[];
    expect(partes.every((p) => p.type === 'text')).toBe(true);
    expect(JSON.stringify(partes)).toContain('resuma o caso');
  });

  it('converte bloco image base64 em image_url data:', () => {
    const params = montarRequisicao('m', PEDIDO) as Params;
    const msg = params.messages[0]!;
    msg.content = [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } },
      ...(msg.content as unknown[]),
    ] as typeof msg.content;
    const corpo = corpoChatCompletions('m', params);
    const partes = corpo.messages[1]!.content as { type: string; image_url?: { url: string } }[];
    expect(partes[0]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } });
  });

  it('bloco document lanca sem_suporte (fallback cobre)', () => {
    const params = montarRequisicao('m', PEDIDO) as Params;
    const msg = params.messages[0]!;
    msg.content = [
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'QUJD' } },
    ] as typeof msg.content;
    expect(() => corpoChatCompletions('m', params)).toThrowError(ErroOpenAI);
  });
});

describe('respostaClaudeDoChat', () => {
  it('mapeia finish_reason e usage para RespostaClaude', () => {
    const r = respostaClaudeDoChat({
      model: 'gpt-6-luna',
      choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
    expect(r.model).toBe('gpt-6-luna');
    expect(r.stop_reason).toBe('stop');
    expect(r.content[0]).toMatchObject({ type: 'text', text: '{"ok":true}' });
    expect(r.usage?.input_tokens).toBe(10);
    expect(r.usage?.output_tokens).toBe(5);
  });

  it('length vira max_tokens e content_filter vira refusal', () => {
    const length = respostaClaudeDoChat({ choices: [{ message: { content: '{}' }, finish_reason: 'length' }] });
    expect(length.stop_reason).toBe('max_tokens');
    const filtro = respostaClaudeDoChat({ choices: [{ message: { content: '' }, finish_reason: 'content_filter' }] });
    expect(filtro.stop_reason).toBe('refusal');
  });
});

describe('portaOpenAI', () => {
  it('POSTa o corpo traduzido com bearer na baseURL', async () => {
    const chamadas: { url: string; auth: string; corpo: Record<string, unknown> }[] = [];
    const servidor: PortaMensagensClaude = portaOpenAI('sk-teste', { baseURL: 'http://localhost:9/v1' });
    // fetch substituido: o create da porta usa o fetch global.
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      chamadas.push({
        url: String(url),
        auth: String((init?.headers as Record<string, string>)['authorization']),
        corpo: JSON.parse(String(init?.body)),
      });
      return new Response(JSON.stringify({ model: 'gpt-6.2-sol', choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200 });
    };
    try {
      const r = await servidor.create(montarRequisicao('claude-opus-5-5', PEDIDO) as Params);
      expect(chamadas[0]?.url).toBe('http://localhost:9/v1/chat/completions');
      expect(chamadas[0]?.auth).toBe('Bearer sk-teste');
      expect(chamadas[0]?.corpo['model']).toBe('claude-opus-5-5'); // params.model rege ate a composicao trocar
      expect(r.stop_reason).toBe('stop');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('HTTP de erro lanca ErroOpenAI com status', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => new Response('limite', { status: 429 });
    try {
      await expect(portaOpenAI('k').create(montarRequisicao('m', PEDIDO) as Params)).rejects.toMatchObject({
        name: 'ErroOpenAI',
        status: 429,
      });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('portaComFallback', () => {
  const ok = (modelo: string): PortaMensagensClaude => ({
    create: async (p) => ({ model: modelo, stop_reason: 'stop', content: [], usage: null }) as RespostaClaude,
  });
  const falha = (motivo: string): PortaMensagensClaude => ({
    create: async () => {
      throw new Error(motivo);
    },
  });

  it('primeiro que responde encerra a cadeia', async () => {
    const composta = portaComFallback([
      { porta: ok('a'), modelo: 'a' },
      { porta: falha('nunca'), modelo: 'b' },
    ]);
    const r = await composta.create(montarRequisicao('x', PEDIDO) as Params);
    expect(r.model).toBe('a');
  });

  it('erro lancado cai na proxima e devolve a resposta dela', async () => {
    const visto: string[] = [];
    const espiador = (modelo: string): PortaMensagensClaude => ({
      create: async (p) => {
        visto.push(p.model);
        return { model: p.model, stop_reason: 'stop', content: [], usage: null } as RespostaClaude;
      },
    });
    const composta = portaComFallback([
      { porta: falha('anthropic_for'), modelo: 'claude-opus-5-5' },
      { porta: espiador('gpt-6.2-sol'), modelo: 'gpt-6.2-sol' },
    ]);
    const r = await composta.create(montarRequisicao('x', PEDIDO) as Params);
    expect(r.model).toBe('gpt-6.2-sol');
    expect(visto).toEqual(['gpt-6.2-sol']); // modelo reescrito por entrada
  });

  it('todas falhando, relanca a ultima', async () => {
    const composta = portaComFallback([
      { porta: falha('um'), modelo: 'a' },
      { porta: falha('dois'), modelo: 'b' },
    ]);
    await expect(composta.create(montarRequisicao('x', PEDIDO) as Params)).rejects.toThrow('dois');
  });
});

describe('provedores do env', () => {
  it('ordem padrao anthropic,openai e OPERADOR_LLM_ORDEM inverte', () => {
    expect(ordemProvedores({})).toEqual(['anthropic', 'openai']);
    expect(ordemProvedores({ OPERADOR_LLM_ORDEM: 'openai,anthropic' })).toEqual(['openai', 'anthropic']);
    expect(ordemProvedores({ OPERADOR_LLM_ORDEM: 'openai' })).toEqual(['openai']);
    expect(ordemProvedores({ OPERADOR_LLM_ORDEM: 'gemini,openai' })).toEqual(['openai']);
  });

  it('so entra provedor com chave; modelos por papel', () => {
    const env = { ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o' };
    const agente = entradasLLMDoEnv(env, 'agente');
    expect(agente).toHaveLength(2);
    expect(agente[0]?.modelo).toBe('claude-opus-5-5');
    expect(agente[1]?.modelo).toBe('gpt-6.2-sol');
    const extracao = entradasLLMDoEnv({ OPENAI_API_KEY: 'o' }, 'extracao');
    expect(extracao).toHaveLength(1);
    expect(extracao[0]?.modelo).toBe('gpt-6-luna');
    expect(entradasLLMDoEnv({}, 'agente')).toHaveLength(0);
  });

  it('clienteLLMDoEnv nasce degradado sem nenhuma chave', () => {
    expect(clienteLLMDoEnv({}, 'agente').disponibilidade).toEqual({ disponivel: false, motivo: 'sem_chave' });
    expect(clienteLLMDoEnv({ OPENAI_API_KEY: 'o' }, 'agente').disponibilidade).toEqual({
      disponivel: true,
      modelo: 'gpt-6.2-sol',
    });
  });

  it('portaLLMDoEnv devolve null sem chave e composta com', () => {
    expect(portaLLMDoEnv({}, 'extracao')).toBeNull();
    expect(portaLLMDoEnv({ OPENAI_API_KEY: 'o' }, 'extracao')).not.toBeNull();
  });
});
