// Composicao dos provedores de LLM (spec 0022, RF3): junta Anthropic e
// OpenAI na ordem de OPERADOR_LLM_ORDEM, cada um com sua chave e modelo,
// numa unica PortaMensagensClaude com fallback. Sem chave de um provedor,
// ele sai da lista; sem nenhuma, o cliente nasce degradado declarado, como
// antes.
//
// Os quatro consumidores (decisor do fluxo, extracao do webhook da Retell,
// extracao de e-mail e visao) recebem daqui: clienteLLMDoEnv devolve o
// ClienteClaude composto e portaLLMDoEnv a porta crua da visao.

import {
  criarClienteClaude,
  portaAnthropic,
  portaComFallback,
  MODELO_AGENTE_PADRAO,
  MODELO_EXTRACAO_PADRAO,
  type ClienteClaude,
  type EntradaPorta,
  type PortaMensagensClaude,
} from './claude.js';
import {
  OPENAI_MODELO_AGENTE_PADRAO,
  OPENAI_MODELO_EXTRACAO_PADRAO,
  portaOpenAI,
} from './openai.js';

export type ProvedorLLM = 'anthropic' | 'openai';
export type PapelModelo = 'agente' | 'extracao';

// OPERADOR_LLM_ORDEM, ex.: 'openai,anthropic' para a OpenAI tentar antes.
// Nome desconhecido sai da lista; vazio usa a ordem padrao.
export function ordemProvedores(env: Record<string, string | undefined>): ProvedorLLM[] {
  const bruto = env['OPERADOR_LLM_ORDEM']?.trim();
  const pedidos = (bruto && bruto !== '*' ? bruto.split(',') : ['anthropic', 'openai'])
    .map((s) => s.trim())
    .filter((s): s is ProvedorLLM => s === 'anthropic' || s === 'openai');
  return [...new Set(pedidos)];
}

interface ChavesProvedor {
  chave: string;
  modelo: string;
}

function chavesDoEnv(
  provedor: ProvedorLLM,
  papel: PapelModelo,
  env: Record<string, string | undefined>,
): ChavesProvedor | null {
  if (provedor === 'anthropic') {
    const chave = env['ANTHROPIC_API_KEY']?.trim();
    if (!chave) return null;
    const modelo =
      env[papel === 'agente' ? 'OPERADOR_MODELO_AGENTE' : 'OPERADOR_MODELO_EXTRACAO']?.trim() ||
      (papel === 'agente' ? MODELO_AGENTE_PADRAO : MODELO_EXTRACAO_PADRAO);
    return { chave, modelo };
  }
  const chave = env['OPENAI_API_KEY']?.trim();
  if (!chave) return null;
  const modelo =
    env[papel === 'agente' ? 'OPENAI_MODELO_AGENTE' : 'OPENAI_MODELO_EXTRACAO']?.trim() ||
    (papel === 'agente' ? OPENAI_MODELO_AGENTE_PADRAO : OPENAI_MODELO_EXTRACAO_PADRAO);
  return { chave, modelo };
}

// Entradas na ordem configurada, so com provedores que tem chave.
export function entradasLLMDoEnv(
  env: Record<string, string | undefined>,
  papel: PapelModelo,
  opcoes: { baseURLOpenAI?: string } = {},
): EntradaPorta[] {
  const entradas: EntradaPorta[] = [];
  for (const provedor of ordemProvedores(env)) {
    const cfg = chavesDoEnv(provedor, papel, env);
    if (!cfg) continue;
    const porta =
      provedor === 'anthropic'
        ? portaAnthropic(cfg.chave)
        : portaOpenAI(cfg.chave, { ...(opcoes.baseURLOpenAI ? { baseURL: opcoes.baseURLOpenAI } : {}) });
    entradas.push({ porta, modelo: cfg.modelo });
  }
  return entradas;
}

// Porta crua composta (visao do pipeline); null quando nenhum provedor tem
// chave, igual ao comportamento de visaoDoEnv sem ANTHROPIC_API_KEY.
export function portaLLMDoEnv(
  env: Record<string, string | undefined>,
  papel: PapelModelo,
  opcoes: { baseURLOpenAI?: string } = {},
): PortaMensagensClaude | null {
  const entradas = entradasLLMDoEnv(env, papel, opcoes);
  if (entradas.length === 0) return null;
  return portaComFallback(entradas);
}

// Cliente composto para os tres call-sites que usam gerarEstruturado. A
// chave passada a criarClienteClaude so alimenta a disponibilidade
// declarada; as chaves reais ficam nas portas da composicao.
export function clienteLLMDoEnv(
  env: Record<string, string | undefined>,
  papel: PapelModelo,
  opcoes: { baseURLOpenAI?: string } = {},
): ClienteClaude {
  const entradas = entradasLLMDoEnv(env, papel, opcoes);
  const primeiro = entradas[0];
  return criarClienteClaude({
    apiKey: primeiro ? 'composicao' : undefined,
    modelo: primeiro?.modelo,
    porta: primeiro ? portaComFallback(entradas) : undefined,
  });
}
