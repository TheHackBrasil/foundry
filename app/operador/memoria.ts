// Memoria por transportadora (spec 0032, RF2; origem Gui operador/memoria.ts,
// specs 0020/RF2 e 0021/RF5 dela). Projecao pura do ledger do workspace, sem
// texto: por canal, quantas tentativas aceitas houve, quantas tiveram
// resposta e o tempo medio ate a resposta. Entra no contexto do decisor para
// ele escolher o canal que essa transportadora costuma atender.
//
// Agrupamento: os eventos se agrupam pela chave estavel da transportadora —
// `transp:<id>` do transportadora_vinculada mais recente do pedido,
// `contato:<contatoId>` quando nao ha vinculo, `pedido:<pedidoId>` sem os
// dois (identidade desconhecida nao agrega cargas; contrato corrigido).
//
// Spec 0021: `calcularMemoriaSemantica` devolve, junto com o historico, as
// notas derivadas dos mesmos eventos — o canal que mais responde, a faixa
// de horario das respostas por canal e o ultimo contato identificavel que
// respondeu. So fatos de evento: nenhum nome ou destino sai daqui quando o
// payload nao o carrega (RF5 da spec, A5).
//
// Taxonomias de resposta: as duas convivem no ledger — resposta_cobranca
// (pipeline da base, classes status_informado/retorno_prometido/...) e
// resposta_classificada (spec 0019, classes status/promessa_com_prazo/...).
// automatica e nao_relacionada nunca contam como resposta com conteudo.
// conversa_concluida conta quando houve fala da transportadora (spec 0027).

import type { Evento } from '../shared/model.js';

export const TIPOS_MEMORIA = ['contato_aceito', 'resposta_cobranca', 'resposta_classificada', 'ligacao_concluida', 'conversa_concluida'] as const;

// A projecao semantica precisa tambem do contato_iniciado: e ele quem liga a
// chave do contato ao contatoId da agenda. E do transportadora_vinculada:
// e ele quem da a chave estavel `transp:<id>` do pedido.
export const TIPOS_MEMORIA_SEMANTICA = [...TIPOS_MEMORIA, 'contato_iniciado', 'transportadora_vinculada'] as const;

export interface MemoriaCanal {
  tentativas: number;
  respostas: number;
  minutosMedioResposta: number | null;
}

// Canais que a memoria conta (spec 0021: 'portal' entra junto dos antigos).
export const CANAIS_MEMORIA = ['email', 'whatsapp', 'ligacao', 'portal'] as const;
export type CanalMemoria = (typeof CANAIS_MEMORIA)[number];

export type HistoricoTransportadora = Partial<Record<CanalMemoria, MemoriaCanal>>;

// Faixa do dia em que a resposta chegou (spec 0021, RF5), no fuso de
// Brasilia: manha 6h as 12h, tarde 12h as 18h, noite 18h em diante — a
// madrugada (0h as 6h) entra na noite.
export const FAIXAS_HORARIO = ['manha', 'tarde', 'noite'] as const;
export type FaixaHorario = (typeof FAIXAS_HORARIO)[number];

// O que o payload identifica do contato que respondeu, sem inventar:
// contatoId quando a chave liga a resposta ao contato_iniciado; nome e
// destino so quando o proprio evento os carrega.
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

// Ligacao conta como resposta quando alguem atendeu e conversou.
const LIGACAO_ATENDIDA = new Set(['user_hangup', 'agent_hangup', 'call_transfer']);
// Classes com conteudo nas duas taxonomias do ledger: a da base
// (status_informado/retorno_prometido/pergunta_sem_informacao, de
// shared/resposta.ts) e a do Gui (status/promessa_com_prazo/pergunta/
// sem_conteudo/pedido_de_compromisso/alerta, de agente/classificador.ts).
// automatica e nao_relacionada ficam fora.
const CLASSES_COM_RESPOSTA = new Set([
  'status_informado',
  'retorno_prometido',
  'pergunta_sem_informacao',
  'status',
  'promessa_com_prazo',
  'pergunta',
  'sem_conteudo',
  'pedido_de_compromisso',
  'alerta',
]);

// America/Sao_Paulo sem horario de verao desde 2019: UTC-3 o ano todo, como
// portas-operador.ts ja assume para a janela de contato.
const OFFSET_SP_MS = -3 * 3_600_000;

function canalDe(c: unknown): CanalMemoria | null {
  return (CANAIS_MEMORIA as readonly string[]).includes(String(c)) ? (c as CanalMemoria) : null;
}

// Resposta com conteudo (resposta_cobranca da base ou resposta_classificada
// da spec 0019) ou ligacao atendida com conversa (>= 10s).
function eventoRespondeu(ev: Evento, p: Record<string, unknown>): boolean {
  return (
    ((ev.tipo === 'resposta_cobranca' || ev.tipo === 'resposta_classificada') &&
      CLASSES_COM_RESPOSTA.has(String(p['classe']))) ||
    (ev.tipo === 'ligacao_concluida' && LIGACAO_ATENDIDA.has(String(p['resultado'])) && Number(p['duracaoS'] ?? 0) >= 10) ||
    // Spec 0027: conversa no WhatsApp em que a transportadora escreveu.
    (ev.tipo === 'conversa_concluida' && Number(p['mensagensTransportadora'] ?? 0) > 0)
  );
}

// A consolidacao emite resposta_cobranca e resposta_classificada para o
// mesmo e-mail. O emlHash identifica o recebimento unico; evento sem hash
// segue contando como antes para não apagar histórico antigo.
function chaveRespostaDuplicada(ev: Evento, p: Record<string, unknown>): string | null {
  if (ev.tipo !== 'resposta_cobranca' && ev.tipo !== 'resposta_classificada') return null;
  const hash = p['emlHash'];
  return typeof hash === 'string' && hash ? `${ev.pedidoId}:${hash}` : null;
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
  const respostasVistas = new Set<string>();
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
    const duplicada = chaveRespostaDuplicada(ev, p);
    if (duplicada !== null) {
      if (respostasVistas.has(duplicada)) continue;
      respostasVistas.add(duplicada);
    }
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

// Historico + notas derivadas dos mesmos eventos (spec 0021, RF5). O
// historico sai do mesmo passe de `calcularMemoria`; as notas leem a hora da
// resposta (Brasilia) e a identificacao que o payload traz.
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
  const respostasVistas = new Set<string>();
  let ultimo: ContatoQueRespondeu | null = null;
  for (const ev of ordenados) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    const canal = canalDe(p['canal']);
    if (!canal || !eventoRespondeu(ev, p)) continue;
    const duplicada = chaveRespostaDuplicada(ev, p);
    if (duplicada !== null) {
      if (respostasVistas.has(duplicada)) continue;
      respostasVistas.add(duplicada);
    }
    const faixas = (faixasPorCanal[canal] ??= {});
    const faixa = faixaDaHora(ev.ts);
    faixas[faixa] = (faixas[faixa] ?? 0) + 1;
    // Identificacao: o proprio evento primeiro; depois a chave do contato.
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
      ev.tipo === 'resposta_classificada' ||
      ev.tipo === 'conversa_concluida' ||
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
