// Entrega Nvoip (spec 0007, RF8): desligada por padrao; sem credencial nada
// sai para a rede. O texto e da LLM com template deterministico de fallback;
// o resultado vira evento 'notificacao' por pedido com o que saiu de verdade
// ou o motivo da falha (A7). Nunca lanca: falha registrada, fluxo intacto.

import { CANAIS_CONTATO, type CanalContato, type Contato, type Evento, type Notificacao, type Parte, type Tarefa } from '../shared/model.js';
import { ehWorkspaceDemonstracao } from '../shared/namespaces.js';
import { enviarWebhook, payloadWebhook } from './webhook.js';
import { llmConfigDoEnv, chatJson } from './llm.js';
import type { LedgerStore } from './store.js';

// Canais que a Nvoip entrega; 'email' fica de fora e responde canal_incompativel.
export const CANAIS_NVOIP: readonly CanalContato[] = ['whatsapp', 'sms', 'ligacao'];

export interface NvoipConfig {
  url: string;
  chave: string;
  canalPadrao: CanalContato;
  timeoutMs: number;
}

type Ambiente = Record<string, string | undefined>;

function inteiroOuPadrao(env: string | undefined, padrao: number): number {
  const n = Number(env);
  return Number.isSafeInteger(n) && n > 0 ? n : padrao;
}

export function canalPadraoDoEnv(env: Ambiente = process.env): CanalContato {
  const canal = env['NVOIP_CANAL_PADRAO']?.trim().toLowerCase();
  return (CANAIS_NVOIP as readonly string[]).includes(canal ?? '') ? (canal as CanalContato) : 'whatsapp';
}

// Sem URL e chave a provedora esta fora: nada sai para a rede e quem chama
// registra 'desligado' (mandato) ou omite o evento (propagacao).
export function nvoipConfigDoEnv(env: Ambiente = process.env): NvoipConfig | null {
  const url = env['NVOIP_API_URL']?.trim();
  const chave = env['NVOIP_API_KEY']?.trim();
  if (!url || !chave) return null;
  return {
    url,
    chave,
    canalPadrao: canalPadraoDoEnv(env),
    timeoutMs: inteiroOuPadrao(env['NVOIP_TIMEOUT_MS'], 10_000),
  };
}

export function canalCompativel(canal: CanalContato): boolean {
  return (CANAIS_NVOIP as readonly string[]).includes(canal);
}

// Canal com rota de entrega real: os que a Nvoip cobre ou o POST
// direto do webhook (spec 0012), que independe de provedora.
export function canalEntrega(canal: CanalContato): boolean {
  return canal === 'webhook' || canalCompativel(canal);
}

// Disparo automatico na propagacao de tarefa: so com NVOIP_NOTIFY_ON_TASK
// ligado a criacao de tarefa tenta avisar a parte. O mandato 'notificar'
// nao depende desta chave: e o operador pedindo na hora.
export function notificarEmTarefaDoEnv(env: Ambiente = process.env): boolean {
  const v = env['NVOIP_NOTIFY_ON_TASK']?.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'sim';
}

const MAX_MENSAGEM = 300;

// Texto por LLM (emprego "escrever para humanos"); sem ela ou com saida
// invalida, o template deterministico com campo, valores e parte cobre.
export async function textoParaTarefa(tarefa: Tarefa, pedidoId: string): Promise<string> {
  if (llmConfigDoEnv()) {
    try {
      const r = (await chatJson(
        [
          {
            role: 'user',
            content:
              'Escreva uma mensagem curta (ate 240 caracteres) em portugues para a parte ' +
              `"${tarefa.parte}" sobre esta tarefa de pedido logistico, sem saudacao nem assinatura.\n` +
              `Pedido: ${pedidoId}\nTarefa: ${tarefa.titulo}\nDetalhe: ${tarefa.detalhe}\n` +
              'Responda APENAS JSON: {"mensagem": string}',
          },
        ],
        { maxTokens: 200 },
      )) as { mensagem?: unknown };
      if (typeof r.mensagem === 'string' && r.mensagem.trim()) {
        return r.mensagem.trim().slice(0, MAX_MENSAGEM);
      }
    } catch {
      // fallback deterministico cobre indisponivel e invalido
    }
  }
  return `Pedido ${pedidoId}: ${tarefa.titulo}. ${tarefa.detalhe}`.slice(0, MAX_MENSAGEM);
}

// POST no endpoint configurado. Corpo minimo {canal, destino, mensagem}: o
// ajuste fino do contrato acontece quando a credencial de teste chegar.
async function enviar(cfg: NvoipConfig, canal: CanalContato, destino: string, mensagem: string): Promise<boolean> {
  try {
    const resp = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.chave}` },
      signal: AbortSignal.timeout(cfg.timeoutMs),
      body: JSON.stringify({ canal, destino, mensagem }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

function eventoNotificacao(n: Notificacao): Record<string, unknown> {
  return { ...n };
}

export interface OpcoesNotificacao {
  // Mandato registra ate 'desligado'; a propagacao normal so registra quando
  // a Nvoip esta ligada (spec: desligada nao gera evento de notificacao).
  registrarSempre?: boolean;
  // Exigida quando tarefa e null (mandato sem tarefa na parte).
  parte?: Parte;
  // Texto final aprovado pelo humano no card editavel. Quando presente,
  // substitui o rascunho deterministico da tarefa no transporte e no ledger.
  mensagem?: string;
  // Identificador do ato humano no cliente. O endpoint varre o ledger dentro
  // da trava do pedido e trata repeticao como a mesma operacao.
  operacaoId?: string;
}

// Envia a notificacao da tarefa para a parte e grava o evento 'notificacao'
// no pedido pelo store recebido (dentro da tx do chamador). Devolve o evento
// gravado, ou null quando a Nvoip esta fora e registrarSempre e falso.
// Contrato para a propagacao (T141): nunca lanca; sem parte determinavel
// vira 'nao_entregue' com motivo 'sem_parte' quando ha o que registrar.
export async function notificarTarefa(
  store: LedgerStore,
  pedidoId: string,
  tarefa: Tarefa | null,
  opcoes: OpcoesNotificacao = {},
): Promise<Evento | null> {
  if (ehWorkspaceDemonstracao(store.workspace)) return null;
  const parte = tarefa?.parte ?? opcoes.parte ?? null;
  const tentativa = opcoes.mensagem ?? '';
  const registrar = (n: Notificacao) =>
    store.append(pedidoId, 'notificacao', {
      ...eventoNotificacao(n),
      ...(opcoes.operacaoId ? { operacaoId: opcoes.operacaoId } : {}),
    });

  if (!parte) {
    if (!opcoes.registrarSempre) return null;
    return registrar({ parte: null, canal: null, destino: null, mensagem: tentativa, status: 'nao_entregue', motivo: 'sem_parte' });
  }

  // Qualquer canal da agenda: vale o contato salvo por ultimo, o mesmo que a
  // agenda de um contato por parte usava antes da chave por canal (T705).
  const contato: Contato | null = await store.contatoDaParte(parte, CANAIS_CONTATO);
  // Webhook sai por POST direto na URL do contato e independe da Nvoip
  // (spec 0012): quem cadastrou a URL escolheu receber a tarefa ali.
  if (contato?.canal === 'webhook') {
    if (!tarefa) {
      return registrar({ parte, canal: 'webhook', destino: contato.destino, mensagem: tentativa, status: 'nao_entregue', motivo: 'sem_tarefa' });
    }
    const payload = payloadWebhook(pedidoId, tarefa, opcoes.mensagem);
    const ok = await enviarWebhook(contato.destino, payload);
    return registrar({
      parte,
      canal: 'webhook',
      destino: contato.destino,
      // No fluxo editável o ledger audita o texto aprovado byte a byte, não
      // uma serialização derivada. Sem texto humano, preserva o envelope antigo.
      mensagem: opcoes.mensagem ?? JSON.stringify(payload).slice(0, 2_000),
      status: ok ? 'entregue' : 'nao_entregue',
      ...(ok ? {} : { motivo: 'falha_envio' }),
    });
  }
  const cfg = nvoipConfigDoEnv();
  if (!cfg) {
    if (!opcoes.registrarSempre) return null;
    return registrar({ parte, canal: null, destino: null, mensagem: tentativa, status: 'nao_entregue', motivo: 'desligado' });
  }
  if (!tarefa) {
    return registrar({ parte, canal: null, destino: null, mensagem: tentativa, status: 'nao_entregue', motivo: 'sem_tarefa' });
  }
  if (!contato) {
    return registrar({ parte, canal: null, destino: null, mensagem: tentativa, status: 'nao_entregue', motivo: 'sem_contato' });
  }
  if (!canalCompativel(contato.canal)) {
    return registrar({
      parte,
      canal: contato.canal,
      destino: contato.destino,
      mensagem: tentativa,
      status: 'nao_entregue',
      motivo: 'canal_incompativel',
    });
  }
  const mensagem = opcoes.mensagem ?? (await textoParaTarefa(tarefa, pedidoId));
  const ok = await enviar(cfg, contato.canal, contato.destino, mensagem);
  return registrar({
    parte,
    canal: contato.canal,
    destino: contato.destino,
    mensagem,
    status: ok ? 'entregue' : 'nao_entregue',
    ...(ok ? {} : { motivo: 'falha_envio' }),
  });
}
