// Telemetria de uso de tokens do cliente LLM (spec 0021, T003): o bloco
// usage do provedor vira UsoTokensLlm no callback da chamada e nos ouvintes
// de modulo, tanto no envelope JSON quanto no frame terminal do SSE. Sem
// usage no provedor nenhum numero e inventado; ouvinte que lanca nao
// derruba a chamada; nenhum segredo aparece no objeto de uso.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chatComTools,
  chatJson,
  chatTextoStream,
  extrairUsoTokens,
  registrarOuvinteUso,
  type UsoTokensLlm,
} from './llm.js';

const ENV_KEYS = ['LLM_API_URL', 'LLM_API_KEY', 'LLM_MODEL', 'LLM_TIMEOUT_MS'] as const;

const CHAVE_TESTE = 'chave-teste-usage';

const envLlm = (): void => {
  process.env['LLM_API_URL'] = 'http://llm.test/chat';
  process.env['LLM_API_KEY'] = CHAVE_TESTE;
};

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) delete process.env[k];
});

const filaLlm = (...resps: Response[]): ReturnType<typeof vi.fn> => {
  const q = [...resps];
  const f = vi.fn(async () => {
    const r = q.shift();
    if (!r) throw new Error('fila de respostas da LLM esgotada');
    return r;
  });
  vi.stubGlobal('fetch', f);
  return f;
};

const respTextoComUso = (texto: string, usage: unknown): Response =>
  Response.json({ choices: [{ message: { content: texto }, finish_reason: 'stop' }], usage });

const respJsonComUso = (conteudo: unknown, usage: unknown): Response =>
  Response.json({
    choices: [{ message: { content: JSON.stringify(conteudo) }, finish_reason: 'stop' }],
    usage,
  });

const USO_OPENAI = { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 };

describe('extrairUsoTokens (parser puro)', () => {
  it('le o envelope OpenAI com os tres contadores', () => {
    expect(extrairUsoTokens({ usage: USO_OPENAI })).toEqual({
      entradaTokens: 120,
      saidaTokens: 30,
      totalTokens: 150,
    });
  });

  it('le a forma input_tokens/output_tokens e soma o total ausente', () => {
    expect(extrairUsoTokens({ usage: { input_tokens: 10, output_tokens: 4 } })).toEqual({
      entradaTokens: 10,
      saidaTokens: 4,
      totalTokens: 14,
    });
  });

  it('devolve null sem usage ou sem contador numerico', () => {
    expect(extrairUsoTokens({})).toBeNull();
    expect(extrairUsoTokens({ usage: {} })).toBeNull();
    expect(extrairUsoTokens({ usage: { prompt_tokens: '120' } })).toBeNull();
    expect(extrairUsoTokens(null)).toBeNull();
    expect(extrairUsoTokens({ usage: { prompt_tokens: -3 } })).toBeNull();
  });

  it('aceita total parcial sem inventar o que falta', () => {
    expect(extrairUsoTokens({ usage: { total_tokens: 77 } })).toEqual({
      entradaTokens: null,
      saidaTokens: null,
      totalTokens: 77,
    });
  });
});

describe('telemetria de uso nas chamadas (spec 0021)', () => {
  it('chatJson emite o uso do envelope no onUsage da chamada', async () => {
    envLlm();
    filaLlm(respJsonComUso({ ok: true }, USO_OPENAI));
    const usos: UsoTokensLlm[] = [];
    await chatJson([{ role: 'user', content: 'x' }], { onUsage: (u) => usos.push(u) });
    expect(usos).toHaveLength(1);
    expect(usos[0]).toMatchObject({
      funcao: 'chatJson',
      entradaTokens: 120,
      saidaTokens: 30,
      totalTokens: 150,
      origem: 'provedor',
    });
    expect(typeof usos[0]?.modelo).toBe('string');
  });

  it('chatComTools no caminho JSON emite uso e nao vaza a chave no objeto', async () => {
    envLlm();
    filaLlm(respTextoComUso('resposta', USO_OPENAI));
    const usos: UsoTokensLlm[] = [];
    await chatComTools([{ role: 'user', content: 'oi' }], [], { onUsage: (u) => usos.push(u) });
    expect(usos).toHaveLength(1);
    expect(usos[0]?.funcao).toBe('chatComTools');
    // A telemetria carrega contadores e modelo, nunca credencial (A5).
    expect(JSON.stringify(usos[0])).not.toContain(CHAVE_TESTE);
  });

  it('chatComTools em SSE emite o uso do frame terminal uma unica vez', async () => {
    envLlm();
    const sse =
      'data: {"choices":[{"delta":{"content":"Oi"}}]}\n\n' +
      'data: {"choices":[],"usage":{"prompt_tokens":50,"completion_tokens":8,"total_tokens":58}}\n\n' +
      'data: [DONE]\n\n';
    filaLlm(new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));
    const usos: UsoTokensLlm[] = [];
    const r = await chatComTools(
      [{ role: 'user', content: 'oi' }],
      [{ nome: 'consultar_pedido', descricao: 'Consulta', parametros: { type: 'object' } }],
      { onDelta: () => undefined, onUsage: (u) => usos.push(u) },
    );
    expect(r.texto).toBe('Oi');
    expect(usos).toHaveLength(1);
    expect(usos[0]).toMatchObject({ funcao: 'chatComTools', totalTokens: 58, origem: 'provedor' });
  });

  it('com incluirUso o corpo do stream pede stream_options.include_usage', async () => {
    envLlm();
    const sse = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    const f = filaLlm(new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));
    await chatComTools([{ role: 'user', content: 'oi' }], [], {
      onDelta: () => undefined,
      incluirUso: true,
    });
    const corpo = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body) as {
      stream_options?: { include_usage?: boolean };
    };
    expect(corpo.stream_options).toEqual({ include_usage: true });
  });

  it('sem incluirUso o corpo nao carrega stream_options', async () => {
    envLlm();
    const sse = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    const f = filaLlm(new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));
    await chatComTools([{ role: 'user', content: 'oi' }], [], { onDelta: () => undefined });
    const corpo = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body) as Record<string, unknown>;
    expect('stream_options' in corpo).toBe(false);
  });

  it('chatTextoStream em SSE emite o uso do frame terminal no [DONE]', async () => {
    envLlm();
    const sse =
      'data: {"choices":[{"delta":{"content":"abc"}}]}\n\n' +
      'data: {"choices":[],"usage":{"input_tokens":21,"output_tokens":3}}\n\n' +
      'data: [DONE]\n\n';
    filaLlm(new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));
    const usos: UsoTokensLlm[] = [];
    const texto = await chatTextoStream([{ role: 'user', content: 'oi' }], () => undefined, {
      onUsage: (u) => usos.push(u),
    });
    expect(texto).toBe('abc');
    expect(usos).toHaveLength(1);
    expect(usos[0]).toMatchObject({ funcao: 'chatTextoStream', entradaTokens: 21, saidaTokens: 3, totalTokens: 24 });
  });

  it('chatTextoStream no fallback JSON emite o uso do envelope', async () => {
    envLlm();
    filaLlm(respTextoComUso('resposta unica', USO_OPENAI));
    const usos: UsoTokensLlm[] = [];
    await chatTextoStream([{ role: 'user', content: 'oi' }], () => undefined, { onUsage: (u) => usos.push(u) });
    expect(usos).toHaveLength(1);
    expect(usos[0]?.funcao).toBe('chatTextoStream');
  });

  it('sem usage no provedor nenhum uso e emitido', async () => {
    envLlm();
    filaLlm(Response.json({ choices: [{ message: { content: 'sem uso' }, finish_reason: 'stop' }] }));
    const usos: UsoTokensLlm[] = [];
    await chatComTools([{ role: 'user', content: 'oi' }], [], { onUsage: (u) => usos.push(u) });
    expect(usos).toHaveLength(0);
  });

  it('ouvinte de modulo recebe o uso e o desregistro para de receber', async () => {
    envLlm();
    const usos: UsoTokensLlm[] = [];
    const desregistrar = registrarOuvinteUso((u) => usos.push(u));
    filaLlm(respTextoComUso('um', USO_OPENAI), respTextoComUso('dois', USO_OPENAI));
    await chatComTools([{ role: 'user', content: 'oi' }], []);
    expect(usos).toHaveLength(1);
    desregistrar();
    await chatComTools([{ role: 'user', content: 'oi' }], []);
    expect(usos).toHaveLength(1);
  });

  it('ouvinte que lanca nao derruba a chamada da LLM', async () => {
    envLlm();
    filaLlm(respTextoComUso('resposta', USO_OPENAI));
    const desregistrar = registrarOuvinteUso(() => {
      throw new Error('ouvinte quebrado');
    });
    try {
      const r = await chatComTools([{ role: 'user', content: 'oi' }], []);
      expect(r.texto).toBe('resposta');
    } finally {
      desregistrar();
    }
  });

  it('callback da chamada que lanca nao derruba a chamada da LLM', async () => {
    envLlm();
    filaLlm(respTextoComUso('resposta', USO_OPENAI));
    const r = await chatComTools([{ role: 'user', content: 'oi' }], [], {
      onUsage: () => {
        throw new Error('callback quebrado');
      },
    });
    expect(r.texto).toBe('resposta');
  });
});
