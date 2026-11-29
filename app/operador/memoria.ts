// Memória por transportadora (spec 0020, RF2; spec 0021, RF5). Projeção pura
// do ledger do workspace, sem texto: por canal, quantas tentativas aceitas
// houve, quantas tiveram resposta e o tempo médio até a resposta. Entra no
// contexto do decisor para ele escolher o canal que essa transportadora
// costuma atender. A memória é do contato da agenda (parte transportadora
// do workspace); a transportadora como entidade fica para o BACKLOG 43.
//
// Spec 0021: `calcularMemoriaSemantica` devolve, junto com o histórico, as
// notas derivadas dos mesmos eventos — o canal que mais responde, a faixa
// de horário das respostas por canal e o último contato identificável que
// respondeu. Só fatos de evento: nenhum nome ou destino sai daqui quando o
// payload não o carrega (RF5 da spec, A5).

import type { Evento } from '../shared/model.js';

export const TIPOS_MEMORIA = ['contato_aceito', 'resposta_classificada', 'ligacao_concluida', 'conversa_concluida'] as const;

// A projeção semântica precisa também do contato_iniciado: é ele quem liga a
// chave do contato ao contatoId da agenda.
export const TIPOS_MEMORIA_SEMANTICA = [...TIPOS_MEMORIA, 'contato_iniciado'] as const;

export interface MemoriaCanal {
  tentativas: number;
  respostas: number;
  minutosMedioResposta: number | null;
}

// Canais que a memória conta (spec 0021: 'portal' entra junto dos antigos).
export const CANAIS_MEMORIA = ['email', 'whatsapp', 'ligacao', 'portal'] as const;
export type CanalMemoria = (typeof CANAIS_MEMORIA)[number];

export type HistoricoTransportadora = Partial<Record<CanalMemoria, MemoriaCanal>>;

// Faixa do dia em que a resposta chegou (spec 0021, RF5), no fuso de
// Brasília: manhã 6h às 12h, tarde 12h às 18h, noite 18h em diante — a
// madrugada (0h às 6h) entra na noite.
export const FAIXAS_HORARIO = ['manha', 'tarde', 'noite'] as const;
export type FaixaHorario = (typeof FAIXAS_HORARIO)[number];

// O que o payload identifica do contato que respondeu, sem inventar:
// contatoId quando a chave liga a resposta ao contato_iniciado; nome e
// destino só quando o próprio evento os carrega.
export interface ContatoQueRespondeu {
  canal: CanalMemoria;
  em: string; // instante da resposta, ISO
  contatoId?: number;
  nome?: string;
  destino?: string;
}

export interface NotasTransportadora {
  // Maior taxa respostas/tentativas entre canais com 2+ tentativas; null sem
  // base (menos de 2 tentativas em todos os canais ou nenhuma resposta).
  canalMelhor: CanalMemoria | null;
  // Respostas por faixa, por canal: {ligacao: {tarde: 2}}.
  faixasPorCanal: Partial<Record<CanalMemoria, Partial<Record<FaixaHorario, number>>>>;
  ultimoContatoQueRespondeu: ContatoQueRespondeu | null;
}

export interface MemoriaSemantica {
  historico: HistoricoTransportadora;
  notas: NotasTransportadora;
}

// Ligação conta como resposta quando alguém atendeu e conversou.
const LIGACAO_ATENDIDA = new Set(['user_hangup', 'agent_hangup', 'call_transfer']);
const CLASSES_COM_RESPOSTA = new Set(['status', 'promessa_com_prazo', 'pergunta', 'pedido_de_compromisso', 'alerta', 'sem_conteudo']);

// America/Sao_Paulo sem horário de verão desde 2019: UTC-3 o ano todo, como
// portas-operador.ts já assume para a janela de contato.
const OFFSET_SP_MS = -3 * 3_600_000;

function canalDe(c: unknown): CanalMemoria | null {
  return (CANAIS_MEMORIA as readonly string[]).includes(String(c)) ? (c as CanalMemoria) : null;
}

// Mesmo critério do histórico: resposta classificada com conteúdo ou ligação
// atendida com conversa (>= 10s).
function eventoRespondeu(ev: Evento, p: Record<string, unknown>): boolean {
  return (
    (ev.tipo === 'resposta_classificada' && CLASSES_COM_RESPOSTA.has(String(p['classe']))) ||
    (ev.tipo === 'ligacao_concluida' && LIGACAO_ATENDIDA.has(String(p['resultado'])) && Number(p['duracaoS'] ?? 0) >= 10) ||
    // Spec 0027: conversa no WhatsApp em que a transportadora escreveu.
    (ev.tipo === 'conversa_concluida' && Number(p['mensagensTransportadora'] ?? 0) > 0)
  );
}

function faixaDaHora(ts: string): FaixaHorario {
  const hora = new Date(Date.parse(ts) + OFFSET_SP_MS).getUTCHours();
  if (hora >= 6 && hora < 12) return 'manha';
  if (hora >= 12 && hora < 18) return 'tarde';
  return 'noite';
}

export function calcularMemoria(eventos: readonly Evento[]): HistoricoTransportadora {
  const acc: Record<string, { tentativas: number; respostas: number; somaMin: number; nMin: number }> = {};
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
    if (!eventoRespondeu(ev, p)) continue;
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

// Mínimo de tentativas para o canal entrar na disputa de "que mais responde".
export const MIN_TENTATIVAS_CANAL_MELHOR = 2;

export function canalMelhorDoHistorico(historico: HistoricoTransportadora): CanalMemoria | null {
  let melhor: CanalMemoria | null = null;
  let melhorTaxa = 0;
  let melhorRespostas = 0;
  for (const canal of CANAIS_MEMORIA) {
    const m = historico[canal];
    if (!m || m.tentativas < MIN_TENTATIVAS_CANAL_MELHOR) continue;
    const taxa = m.respostas / m.tentativas;
    // Desempate determinístico: mais respostas; persistindo, a ordem de
    // CANAIS_MEMORIA decide.
    if (taxa > melhorTaxa || (taxa === melhorTaxa && m.respostas > melhorRespostas)) {
      melhor = canal;
      melhorTaxa = taxa;
      melhorRespostas = m.respostas;
    }
  }
  return melhor !== null && melhorRespostas > 0 ? melhor : null;
}

// Histórico + notas derivadas dos mesmos eventos (spec 0021, RF5). O
// histórico sai do mesmo passe de `calcularMemoria`; as notas leem a hora da
// resposta (Brasília) e a identificação que o payload traz.
export function calcularMemoriaSemantica(eventos: readonly Evento[]): MemoriaSemantica {
  const historico = calcularMemoria(eventos);
  // chave do contato -> o que o contato_iniciado identifica (contatoId e,
  // quando o payload carrega, nome/destino).
  const contatoPorChave = new Map<string, { contatoId?: number; nome?: string; destino?: string }>();
  const ordenados = [...eventos].sort((a, b) => a.ts.localeCompare(b.ts));
  for (const ev of ordenados) {
    if (ev.tipo !== 'contato_iniciado') continue;
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    const chave = typeof p['chave'] === 'string' ? p['chave'] : null;
    if (!chave) continue;
    const contatoId = Number(p['contatoId']);
    contatoPorChave.set(`${ev.pedidoId}:${chave}`, {
      ...(Number.isInteger(contatoId) && contatoId > 0 ? { contatoId } : {}),
      ...(typeof p['nome'] === 'string' && p['nome'] ? { nome: p['nome'] } : {}),
      ...(typeof p['destino'] === 'string' && p['destino'] ? { destino: p['destino'] } : {}),
    });
  }

  const faixasPorCanal: NotasTransportadora['faixasPorCanal'] = {};
  let ultimo: ContatoQueRespondeu | null = null;
  for (const ev of ordenados) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    const canal = canalDe(p['canal']);
    if (!canal || !eventoRespondeu(ev, p)) continue;
    const faixas = (faixasPorCanal[canal] ??= {});
    const faixa = faixaDaHora(ev.ts);
    faixas[faixa] = (faixas[faixa] ?? 0) + 1;
    // Identificação: o próprio evento primeiro; depois a chave do contato.
    const chave = typeof p['chave'] === 'string' ? contatoPorChave.get(`${ev.pedidoId}:${p['chave']}`) : undefined;
    const contatoIdDireto = Number(p['contatoId']);
    ultimo = {
      canal,
      em: ev.ts,
      ...(Number.isInteger(contatoIdDireto) && contatoIdDireto > 0
        ? { contatoId: contatoIdDireto }
        : chave?.contatoId !== undefined
          ? { contatoId: chave.contatoId }
          : {}),
      ...(typeof p['nome'] === 'string' && p['nome'] ? { nome: p['nome'] } : chave?.nome !== undefined ? { nome: chave.nome } : {}),
      ...(typeof p['destino'] === 'string' && p['destino']
        ? { destino: p['destino'] }
        : chave?.destino !== undefined
          ? { destino: chave.destino }
          : {}),
    };
  }

  return {
    historico,
    notas: {
      canalMelhor: canalMelhorDoHistorico(historico),
      faixasPorCanal,
      ultimoContatoQueRespondeu: ultimo,
    },
  };
}
