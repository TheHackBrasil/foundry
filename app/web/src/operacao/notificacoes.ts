// Notificações do operador no navegador (spec 0021, RF8): quando o
// operador escala um caso para o analista ou resolve um sozinho, uma
// Notification do navegador avisa — com a página oculta, onde o painel
// não se vê. Um EventSource próprio em /api/stream (o mesmo do painel)
// filtra os eventos; permissão é pedida uma vez, no clique do analista.

import type { Evento } from '../../../shared/model.ts';
import { rotuloMotivoEscalada } from '../../../shared/rotulos-operador.ts';

export type PermissaoNotificacao = 'padrao' | 'concedida' | 'negada' | 'sem_suporte';

// Motivos de encerramento que devolvem o caso ao analista (espelho do
// MOTIVOS_ESCALADA de server/resumo.ts — mesma lista fechada).
const MOTIVOS_ESCALADA: ReadonlySet<string> = new Set([
  'escalado_pelo_operador',
  'escada_esgotada',
  'politica',
  'contato_incerto',
  'contato_falhou',
  'sem_aprovacao',
  'optout',
]);

// Motivos que contam resolução do operador (espelho de resumo.ts).
const MOTIVOS_RESOLVIDO: ReadonlySet<string> = new Set(['coleta_concluida', 'caso_fechado']);

export function permissaoNotificacoes(): PermissaoNotificacao {
  if (typeof Notification === 'undefined') return 'sem_suporte';
  if (Notification.permission === 'granted') return 'concedida';
  if (Notification.permission === 'denied') return 'negada';
  return 'padrao';
}

export async function pedirPermissaoNotificacao(): Promise<PermissaoNotificacao> {
  if (typeof Notification === 'undefined') return 'sem_suporte';
  try {
    const r = await Notification.requestPermission();
    if (r === 'granted') return 'concedida';
    if (r === 'denied') return 'negada';
    return 'padrao';
  } catch {
    return permissaoNotificacoes();
  }
}

const chaveCurta = (p: string): string => (p.length > 10 ? `…${p.slice(-6)}` : p);
const codigo = (v: unknown): string | undefined =>
  typeof v === 'string' && /^[a-z_]{1,40}$/.test(v) ? v : undefined;

export interface NotificacaoOperador {
  titulo: string;
  corpo: string;
  tag: string;
}

// Evento do SSE vira notificação? Escalada (devolveu) e resolução (resolveu
// ou caso_resolvido). O resto do tráfego do stream não apita.
export function notificacaoDoEvento(evento: Evento): NotificacaoOperador | null {
  const p = (evento.payload ?? {}) as Record<string, unknown>;
  const pedido = `Pedido ${chaveCurta(evento.pedidoId)}`;
  if (evento.tipo === 'operador_encerrou') {
    const motivo = codigo(p['motivo']) ?? '';
    if (MOTIVOS_ESCALADA.has(motivo)) {
      return {
        titulo: 'Operador devolveu um caso para você',
        corpo: `${pedido}: ${rotuloMotivoEscalada(motivo)}`,
        tag: `operador-esc-${String(p['casoId'] ?? evento.pedidoId)}`,
      };
    }
    if (MOTIVOS_RESOLVIDO.has(motivo)) {
      return {
        titulo: 'O operador resolveu um caso',
        corpo: pedido,
        tag: `operador-res-${String(p['casoId'] ?? evento.pedidoId)}`,
      };
    }
    return null;
  }
  if (evento.tipo === 'caso_resolvido') {
    return { titulo: 'Caso resolvido', corpo: pedido, tag: `caso-res-${evento.pedidoId}` };
  }
  return null;
}

export interface OpcoesNotificacoes {
  // Injeções de teste: fonte de eventos, quem dispara a notificação e como
  // saber se a página está oculta. Em produção: EventSource, Notification
  // e document.hidden.
  abrirFonte?: () => EventSource;
  notificar?: (n: NotificacaoOperador) => void;
  oculto?: () => boolean;
}

// Liga o ouvinte. Devolve a função que o desliga (fecha o stream).
export function iniciarNotificacoesOperador(opcoes: OpcoesNotificacoes = {}): () => void {
  const fonte = (opcoes.abrirFonte ?? (() => new EventSource('/api/stream')))();
  const notificar =
    opcoes.notificar ??
    ((n: NotificacaoOperador) => {
      try {
        new Notification(n.titulo, { body: n.corpo, tag: n.tag });
      } catch {
        // Notificação negada entre a permissão e o disparo: o painel já
        // mostra a escalada, então silenciar não perde o caso.
      }
    });
  const oculto = opcoes.oculto ?? (() => typeof document !== 'undefined' && document.hidden);
  fonte.addEventListener('evento', (mensagem) => {
    try {
      const evento = JSON.parse((mensagem as MessageEvent<string>).data) as Evento;
      const n = notificacaoDoEvento(evento);
      if (n && oculto()) notificar(n);
    } catch {
      // quadro malformado: ignora, como o useStream faz
    }
  });
  return () => fonte.close();
}
