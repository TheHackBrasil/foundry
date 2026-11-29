// Porta OpenAI do operador (spec 0022, RF1): mesma fronteira da claude.ts
// (PortaMensagensClaude), traduzindo o ParamsMensagem para
// /v1/chat/completions e a resposta de volta para RespostaClaude. Erro HTTP
// ou de rede lanca, como o SDK da Anthropic faz: quem compoe (o fallback)
// decide o proximo provedor. Bloco 'document' (PDF) nao tem equivalente no
// chat completions: lanca antes de sair, e o fallback cobre.
//
// Sem dependencia nova: fetch nativo. Timeout junta o AbortSignal do pedido
// com o teto da porta; retry fica de fora de proposito (o SDK da Anthropic
// repete por conta, aqui quem repete e o provedor seguinte).

import type { PortaMensagensClaude, RespostaClaude } from './claude.js';

type ParamsMensagem = Parameters<PortaMensagensClaude['create']>[0];

export const OPENAI_MODELO_AGENTE_PADRAO = 'gpt-6.2-sol';
export const OPENAI_MODELO_EXTRACAO_PADRAO = 'gpt-6-luna';
const URL_PADRAO = 'https://api.openai.com/v1/chat/completions';
const TIPO_UTEIS = new Set(['text', 'image', 'document']);

// Erro lançado com o que o erroDaChamada consegue classificar sem instanceof:
// status numérico e uma categoria de rede/timeout quando nao houve resposta.
export class ErroOpenAI extends Error {
  constructor(
    motivo: string,
    readonly status?: number,
    readonly categoria?: 'rede' | 'timeout' | 'sem_suporte',
  ) {
    super(motivo);
    this.name = 'ErroOpenAI';
  }
}

type ParteOpenAI = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

function parteDeBloco(b: unknown): ParteOpenAI {
  const bloco = (b ?? {}) as { type?: string; text?: string; source?: { type?: string; media_type?: string; data?: string } };
  if (bloco.type === 'text' && typeof bloco.text === 'string') {
    return { type: 'text', text: bloco.text };
  }
  if (bloco.type === 'image' && bloco.source?.type === 'base64' && bloco.source.media_type && bloco.source.data) {
    return { type: 'image_url', image_url: { url: `data:${bloco.source.media_type};base64,${bloco.source.data}` } };
  }
  if (bloco.type === 'document') {
    throw new ErroOpenAI('document_unsupported', undefined, 'sem_suporte');
  }
  throw new ErroOpenAI(`bloco_sem_suporte:${String(bloco.type)}`, undefined, 'sem_suporte');
}

interface CorpoChat {
  model: string;
  max_completion_tokens: number;
  reasoning_effort?: string;
  response_format?: { type: 'json_schema'; json_schema: { name: string; schema: unknown; strict: boolean } };
  messages: { role: string; content: string | ParteOpenAI[] }[];
}

// ParamsMensagem -> corpo do chat.completions. O model vem de params.model:
// quem compoe (portaComFallback) ja trocou pelo modelo deste provedor.
export function corpoChatCompletions(modelo: string, params: ParamsMensagem): CorpoChat {
  const esforco = (params.output_config as { effort?: string } | undefined)?.effort;
  const formato = (params.output_config as { format?: { type?: string; schema?: unknown } } | undefined)?.format;
  const mensagens: CorpoChat['messages'] = [];
  if (typeof params.system === 'string' && params.system) {
    mensagens.push({ role: 'developer', content: params.system });
  }
  for (const msg of params.messages ?? []) {
    const partes = (Array.isArray(msg.content) ? msg.content : [])
      .filter((b) => TIPO_UTEIS.has((b as { type?: string }).type ?? ''))
      .map(parteDeBloco);
    mensagens.push({ role: msg.role === 'assistant' ? 'assistant' : 'user', content: partes });
  }
  return {
    model: modelo,
    max_completion_tokens: params.max_tokens,
    ...(esforco && ['low', 'medium', 'high'].includes(esforco) ? { reasoning_effort: esforco } : {}),
    ...(formato?.type === 'json_schema' && formato.schema
      ? { response_format: { type: 'json_schema', json_schema: { name: 'saida', schema: formato.schema, strict: true } } }
      : {}),
    messages: mensagens,
  };
}

interface RespostaChat {
  model?: string;
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

// Resposta do chat.completions -> RespostaClaude. finish_reason cobre os
// motivos que a leitura da fronteira conhece.
export function respostaClaudeDoChat(r: RespostaChat): RespostaClaude {
  const escolha = r.choices?.[0];
  const texto = escolha?.message?.content ?? '';
  const fim = escolha?.finish_reason;
  const stop =
    fim === 'length' ? 'max_tokens' : fim === 'content_filter' ? 'refusal' : 'stop';
  return {
    model: r.model ?? '',
    stop_reason: stop,
    content: [{ type: 'text', text: texto } as RespostaClaude['content'][number]],
    usage: {
      input_tokens: r.usage?.prompt_tokens ?? 0,
      output_tokens: r.usage?.completion_tokens ?? 0,
    },
  } as RespostaClaude;
}

export interface OpcoesPortaOpenAI {
  baseURL?: string; // default api.openai.com; injetavel nos testes
  timeoutMs?: number;
}

export function portaOpenAI(apiKey: string, opcoes: OpcoesPortaOpenAI = {}): PortaMensagensClaude {
  const url = (opcoes.baseURL ?? 'https://api.openai.com/v1').replace(/\/+$/, '') + '/chat/completions';
  const timeoutMs = opcoes.timeoutMs ?? 60_000;
  return {
    async create(params, o) {
      const corpo = corpoChatCompletions(params.model, params);
      const sinal =
        typeof AbortSignal !== 'undefined' && 'any' in AbortSignal
          ? AbortSignal.any([...(o?.signal ? [o.signal] : []), AbortSignal.timeout(timeoutMs)])
          : (o?.signal ?? null);
      let resp: Response;
      try {
        resp = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(corpo),
          ...(sinal ? { signal: sinal } : {}),
        });
      } catch (e) {
        const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
        throw new ErroOpenAI(timeout ? 'timeout' : 'rede', undefined, timeout ? 'timeout' : 'rede');
      }
      if (!resp.ok) {
        const texto = await resp.text().catch(() => '');
        throw new ErroOpenAI(`http_${resp.status}:${texto.slice(0, 200)}`, resp.status);
      }
      return respostaClaudeDoChat((await resp.json()) as RespostaChat);
    },
  };
}

export { URL_PADRAO };
