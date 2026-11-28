// Memória por transportadora (spec 0020, RF2). Projeção pura do ledger do
// workspace, sem texto: por canal, quantas tentativas aceitas houve, quantas
// tiveram resposta e o tempo médio até a resposta. Entra no contexto do
// decisor para ele escolher o canal que essa transportadora costuma
// atender. A memória é do contato da agenda (parte transportadora do
// workspace); a transportadora como entidade fica para o BACKLOG 43.

import type { Evento } from '../shared/model.js';

export const TIPOS_MEMORIA = ['contato_aceito', 'resposta_classificada', 'ligacao_concluida'] as const;

export interface MemoriaCanal {
  tentativas: number;
  respostas: number;
  minutosMedioResposta: number | null;
}

export type HistoricoTransportadora = Partial<Record<'email' | 'whatsapp' | 'ligacao', MemoriaCanal>>;

// Ligação conta como resposta quando alguém atendeu e conversou.
const LIGACAO_ATENDIDA = new Set(['user_hangup', 'agent_hangup', 'call_transfer']);
const CLASSES_COM_RESPOSTA = new Set(['status', 'promessa_com_prazo', 'pergunta', 'pedido_de_compromisso', 'alerta', 'sem_conteudo']);

export function calcularMemoria(eventos: readonly Evento[]): HistoricoTransportadora {
  const acc: Record<string, { tentativas: number; respostas: number; somaMin: number; nMin: number }> = {};
  const canalDe = (c: unknown): string | null => (c === 'email' || c === 'whatsapp' || c === 'ligacao' ? c : null);
  const slot = (c: string) => (acc[c] ??= { tentativas: 0, respostas: 0, somaMin: 0, nMin: 0 });
  // Último aceite por pedido e canal, para medir o tempo até a resposta.
  const ultimoAceite = new Map<string, number>();
  const ordenados = [...eventos].sort((a, b) => a.ts.localeCompare(b.ts));
  for (const ev of ordenados) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    const canal = canalDe(p['canal']);
    if (!canal) continue;
    const chave = `${ev.pedidoId}:${canal}`;
    const ms = Date.parse(ev.ts);
    if (ev.tipo === 'contato_aceito') {
      slot(canal).tentativas += 1;
      ultimoAceite.set(chave, ms);
      continue;
    }
    const respondeu =
      (ev.tipo === 'resposta_classificada' && CLASSES_COM_RESPOSTA.has(String(p['classe']))) ||
      (ev.tipo === 'ligacao_concluida' && LIGACAO_ATENDIDA.has(String(p['resultado'])) && Number(p['duracaoS'] ?? 0) >= 10);
    if (!respondeu) continue;
    const s = slot(canal);
    s.respostas += 1;
    const desde = ultimoAceite.get(chave);
    if (desde !== undefined && ms >= desde) {
      s.somaMin += (ms - desde) / 60_000;
      s.nMin += 1;
      ultimoAceite.delete(chave);
    }
  }
  const out: HistoricoTransportadora = {};
  for (const [canal, s] of Object.entries(acc)) {
    out[canal as keyof HistoricoTransportadora] = {
      tentativas: s.tentativas,
      respostas: s.respostas,
      minutosMedioResposta: s.nMin > 0 ? Math.round(s.somaMin / s.nMin) : null,
    };
  }
  return out;
}
