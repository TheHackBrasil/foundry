// Memoria por transportadora (spec 0032, RF2; origem Gui operador/memoria.ts).
// Projecao pura do ledger do workspace, sem texto: por canal, quantas
// tentativas aceitas houve, quantas tiveram resposta e o tempo medio ate a
// resposta. Entra no contexto do decisor para ele escolher o canal que essa
// transportadora costuma atender.
//
// Diferenca da origem: no Gui a memoria era do contato unico da agenda;
// aqui os eventos se agrupam pela chave estavel da transportadora —
// `transp:<id>` do transportadora_vinculada mais recente do pedido,
// `contato:<contatoId>` quando nao ha vinculo, `pedido:<pedidoId>` sem os
// dois (identidade desconhecida nao agrega cargas; contrato corrigido). A
// taxonomia de resposta e a da base: resposta_cobranca com classe
// informativa conta; automatica e nao_relacionada nao.

import type { Evento } from '../shared/model.js';

export const TIPOS_MEMORIA = ['contato_aceito', 'resposta_cobranca', 'ligacao_concluida'] as const;

// A projecao semantica precisa tambem do contato_iniciado: e ele quem liga a
// chave do contato ao contatoId da agenda. E do transportadora_vinculada:
// e ele quem da a chave estavel `transp:<id>` do pedido.
export const TIPOS_MEMORIA_SEMANTICA = [...TIPOS_MEMORIA, 'contato_iniciado', 'transportadora_vinculada'] as const;

export interface MemoriaCanal {
  tentativas: number;
  respostas: number;
  minutosMedioResposta: number | null;
}

export const CANAIS_MEMORIA = ['email', 'whatsapp', 'ligacao', 'portal'] as const;
export type CanalMemoria = (typeof CANAIS_MEMORIA)[number];

export type HistoricoTransportadora = Partial<Record<CanalMemoria, MemoriaCanal>>;

// Faixa do dia em que a resposta chegou, no fuso de Brasilia: manha 6h as
// 12h, tarde 12h as 18h, noite 18h em diante — a madrugada entra na noite.
export const FAIXAS_HORARIO = ['manha', 'tarde', 'noite'] as const;
export type FaixaHorario = (typeof FAIXAS_HORARIO)[number];

export interface ContatoQueRespondeu {
  canal: CanalMemoria;
  em: string; // instante da resposta, ISO
  contatoId?: number;
  nome?: string;
  destino?: string;
}

export interface NotasTransportadora {
  canalMelhor: CanalMemoria | null;
  faixasPorCanal: Partial<Record<CanalMemoria, Partial<Record<FaixaHorario, number>>>>;
  ultimoContatoQueRespondeu: ContatoQueRespondeu | null;
}

export interface MemoriaSemantica {
  historico: HistoricoTransportadora;
  notas: NotasTransportadora;
}

// Ligacao conta como resposta quando alguem atendeu e conversou.
const LIGACAO_ATENDIDA = new Set(['user_hangup', 'agent_hangup', 'call_transfer']);
// Classes da taxonomia da base (shared/resposta.ts) que contam como
// resposta com conteudo. automatica e nao_relacionada ficam fora.
const CLASSES_COM_RESPOSTA = new Set(['status_informado', 'retorno_prometido', 'pergunta_sem_informacao']);

// America/Sao_Paulo sem horario de verao desde 2019: UTC-3 o ano todo.
const OFFSET_SP_MS = -3 * 3_600_000;

function canalDe(c: unknown): CanalMemoria | null {
  return (CANAIS_MEMORIA as readonly string[]).includes(String(c)) ? (c as CanalMemoria) : null;
}

// Resposta com conteudo ou ligacao atendida com conversa (>= 10s).
function eventoRespondeu(ev: Evento, p: Record<string, unknown>): boolean {
  return (
    (ev.tipo === 'resposta_cobranca' && CLASSES_COM_RESPOSTA.has(String(p['classe']))) ||
    (ev.tipo === 'ligacao_concluida' && LIGACAO_ATENDIDA.has(String(p['resultado'])) && Number(p['duracaoS'] ?? 0) >= 10)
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
  // Ultimo aceite por pedido e canal, para medir o tempo ate a resposta.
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

// Minimo de tentativas para o canal entrar na disputa de "que mais responde".
export const MIN_TENTATIVAS_CANAL_MELHOR = 2;

export function canalMelhorDoHistorico(historico: HistoricoTransportadora): CanalMemoria | null {
  let melhor: CanalMemoria | null = null;
  let melhorTaxa = 0;
  let melhorRespostas = 0;
  for (const canal of CANAIS_MEMORIA) {
    const m = historico[canal];
    if (!m || m.tentativas < MIN_TENTATIVAS_CANAL_MELHOR) continue;
    const taxa = m.respostas / m.tentativas;
    // Desempate deterministico: mais respostas; persistindo, a ordem de
    // CANAIS_MEMORIA decide.
    if (taxa > melhorTaxa || (taxa === melhorTaxa && m.respostas > melhorRespostas)) {
      melhor = canal;
      melhorTaxa = taxa;
      melhorRespostas = m.respostas;
    }
  }
  return melhor !== null && melhorRespostas > 0 ? melhor : null;
}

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

// --- Agrupamento por transportadora (chave estavel, spec 0032) ----------------

// Legado do primeiro contrato: a chave unica 'sem_vinculo' agrupava pedidos
// de transportadoras desconhecidas, e o historico de uma carga contaminava
// a preferencia de outra sem vinculo comprovado. O fallback agora e por
// pedido (`pedido:<pedidoId>`) e nenhuma sugestao sai dele — a constante
// fica so para leitura de configs antigas.
export const CHAVE_SEM_VINCULO = 'sem_vinculo';

export function chaveDeTransportadoraId(id: string): string {
  return `transp:${id}`;
}

export function chaveDeContatoId(id: number | string): string {
  return `contato:${id}`;
}

// Chave estavel do pedido: transportadora_vinculada mais recente; sem ela,
// o primeiro contato_iniciado identificavel; sem os dois, o proprio pedido
// (`pedido:<id>`) — identidade desconhecida nunca agrega cargas distintas,
// entao a memoria fica por pedido e nenhuma preferencia compartilhada sai
// desse grupo.
export function chaveTransportadoraDoPedido(eventos: readonly Evento[], pedidoId: string): string {
  const doPedido = eventos.filter((e) => e.pedidoId === pedidoId).sort((a, b) => a.ts.localeCompare(b.ts));
  let transp: string | null = null;
  let contato: number | null = null;
  for (const ev of doPedido) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    if (ev.tipo === 'transportadora_vinculada' && typeof p['transportadoraId'] === 'string' && p['transportadoraId']) {
      transp = p['transportadoraId'];
    }
    if (contato === null && ev.tipo === 'contato_iniciado') {
      const c = Number(p['contatoId']);
      if (Number.isInteger(c) && c > 0) contato = c;
    }
  }
  if (transp) return chaveDeTransportadoraId(transp);
  if (contato !== null) return chaveDeContatoId(contato);
  return `pedido:${pedidoId}`;
}

// Memorias por transportadora do workspace: os eventos da janela se
// agrupam pela chave estavel e cada grupo vira uma MemoriaSemantica.
export function memoriasPorTransportadora(eventos: readonly Evento[]): Map<string, MemoriaSemantica> {
  const grupos = new Map<string, Evento[]>();
  for (const ev of eventos) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    const relevante =
      ev.tipo === 'contato_aceito' ||
      ev.tipo === 'contato_iniciado' ||
      ev.tipo === 'resposta_cobranca' ||
      (ev.tipo === 'ligacao_concluida' && typeof p['canal'] === 'string');
    if (!relevante) continue;
    const chave = chaveTransportadoraDoPedido(eventos, ev.pedidoId);
    const g = grupos.get(chave) ?? [];
    g.push(ev);
    grupos.set(chave, g);
  }
  const out = new Map<string, MemoriaSemantica>();
  for (const [chave, evs] of grupos) out.set(chave, calcularMemoriaSemantica(evs));
  return out;
}
