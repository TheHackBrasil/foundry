// Decisor como gerador de proposta (spec 0032, RF4; origem Gui
// operador/agente/decisor.ts, RF1/RF2/RF12 da spec 0019 dela). A cada
// ponto de decisao do fluxo (inicio, prazo vencido, contato que falhou),
// o modelo recebe o estado do caso em lista fechada e devolve uma decisao
// tipada: cobrar por um canal, aguardar ou escalar, com o motivo em uma
// frase. O codigo valida a proposta contra os canais que o fluxo pode
// usar; proposta fora disso nao executa e o fluxo segue a escada. O
// agente nunca chama canal nem banco: quem executa rele o plano aprovado
// e a fronteira de autorizacao vigente, pela mesma politica e pelo mesmo
// passo de efeito. A decisao proposta nao e fonte de autorizacao
// (invariante 3 da spec).
//
// O nome da spec 0019 (decidirProximaAcao) segue exportado como alias no
// fim do arquivo: e ele que a porta `decidir` do fluxo consome.

import type { ClienteClaude, UsoClaude } from './claude.js';
import { filtrarCompromisso } from './filtro-compromisso.js';
import type { Caso, Evento } from '../../shared/model.js';

export const ACOES_DECISAO = ['cobrar', 'aguardar', 'escalar', 'consultar_portal'] as const;
export type AcaoDecisao = (typeof ACOES_DECISAO)[number];

// 'portal' esta no tipo porque a decisao pode existir, mas so sai quando
// o canal estiver autorizado: sem 'portal' em canaisDisponiveis, uma
// proposta consultar_portal falha em canal_indisponivel e vira nada.
export const CANAIS_DECISAO = ['email', 'whatsapp', 'ligacao', 'portal'] as const;
export type CanalDecisao = (typeof CANAIS_DECISAO)[number];

export const AGUARDAR_MIN_MINUTOS = 5;
export const AGUARDAR_MAX_MINUTOS = 1440;
export const MAX_MOTIVO = 200;

export type Decisao =
  | { acao: 'cobrar'; canal: CanalDecisao; motivo: string }
  | { acao: 'consultar_portal'; canal: 'portal'; motivo: string }
  | { acao: 'aguardar'; minutos: number; motivo: string }
  | { acao: 'escalar'; motivo: string };

// Estado do caso que o agente ve. So codigos e contagens: nenhum
// telefone, e-mail, nome ou texto de terceiro.
export interface ContextoDecisao {
  momento: 'inicio' | 'prazo_vencido' | 'contato_falhou';
  campo: string | null; // campo divergente, quando houver
  canaisDisponiveis: CanalDecisao[];
  canaisAprovacao: CanalDecisao[]; // canais que, neste nivel, esperam o analista
  tentativas: Partial<Record<CanalDecisao, number>>;
  ultimosResultados: string[]; // ex.: 'email:sem_resposta', 'ligacao:falhou'
  horasDesdeAbertura: number;
  decisoesAnteriores: number;
  // Prazo de resposta configurado para o canal do ultimo contato e o
  // tempo que ja passou desde ele: sem isso o agente julgava "cedo
  // demais" um prazo curto configurado (ajuste de 27/11).
  canalUltimoContato?: CanalDecisao | null;
  prazoRespostaMin?: number | null;
  minutosDesdeUltimoContato?: number | null;
  // Spec 0020 (RF2): como essa transportadora costuma responder, por canal.
  historicoTransportadora?: Partial<Record<CanalDecisao, { tentativas: number; respostas: number; minutosMedioResposta: number | null }>>;
}

export type ResultadoDecisao =
  | { ok: true; decisao: Decisao; modelo: string; uso?: UsoClaude }
  | { ok: false; motivo: string; uso?: UsoClaude };

export const SISTEMA_DECISOR =
  'Você é o operador de cobrança de status de entregas de um embarcador. A cada passo, escolhe a próxima ação de um caso: ' +
  'cobrar a transportadora por um canal disponível, aguardar mais um tempo ou escalar o caso para o analista humano. ' +
  'Regras: escolha só canais da lista "canaisDisponiveis"; prefira o canal mais barato que ainda não falhou; ' +
  'depois de duas tentativas sem resposta no mesmo canal, troque de canal; ligação é o canal mais caro e invasivo, use quando os escritos falharam ou o caso está aberto há muito tempo; ' +
  'o prazo de resposta de cada canal é definido pela empresa (prazoRespostaMin) e vale mais que a sua intuição de tempo: quando minutosDesdeUltimoContato passou desse prazo, a transportadora não respondeu no tempo combinado, então não aguarde de novo sem motivo forte; ' +
  'aguarde só quando o prazo configurado ainda não venceu ou quando não houver outro canal útil; ' +
  'em ultimosResultados, "ligacao:dial_failed", "ligacao:dial_no_answer" e parecidos são falhas da rede telefônica, não recusa da transportadora: vale tentar de novo depois de alguns minutos antes de escalar; destino inválido é dado errado, não falha de rede — siga a escada; ' +
  'quando "portal" estiver em canaisDisponiveis, a transportadora tem portal web: a ação "consultar_portal" lê o status da nota direto no portal dela — não é conversa e não espera resposta; use quando os canais escritos falharam ou antes de gastar a ligação; ' +
  'use historicoTransportadora quando houver: prefira o canal em que essa transportadora costuma responder (mais respostas por tentativa) e cite isso no motivo; ' +
  'escale quando não houver canal útil ou quando já houve muitas decisões sem progresso. ' +
  'O motivo é uma frase curta, em português, citando os fatos do contexto. Nunca prometa nada a ninguém.';

const SCHEMA_DECISAO: Record<string, unknown> = {
  type: 'object',
  properties: {
    acao: { type: 'string', enum: [...ACOES_DECISAO] },
    canal: { anyOf: [{ type: 'string', enum: [...CANAIS_DECISAO] }, { type: 'null' }] },
    minutos: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    motivo: { type: 'string' },
  },
  required: ['acao', 'canal', 'minutos', 'motivo'],
  additionalProperties: false,
};

// Saida do modelo e dado nao confiavel: valida forma, lista de canais,
// limites e o filtro de compromisso no proprio motivo.
export function validarDecisao(valor: Record<string, unknown>, ctx: ContextoDecisao): { ok: true; decisao: Decisao } | { ok: false; motivo: string } {
  const chaves = Object.keys(valor).sort().join(',');
  if (chaves !== 'acao,canal,minutos,motivo') return { ok: false, motivo: 'fora_do_schema' };
  const motivo = typeof valor['motivo'] === 'string' ? valor['motivo'].replace(/\s+/g, ' ').trim() : '';
  if (!motivo) return { ok: false, motivo: 'sem_motivo' };
  const motivoCurto = motivo.slice(0, MAX_MOTIVO);
  if (!filtrarCompromisso(motivoCurto).ok) return { ok: false, motivo: 'motivo_com_compromisso' };
  const acao = valor['acao'];
  if (acao === 'cobrar') {
    const canal = valor['canal'];
    if (typeof canal !== 'string' || !(ctx.canaisDisponiveis as readonly string[]).includes(canal)) {
      return { ok: false, motivo: 'canal_indisponivel' };
    }
    return { ok: true, decisao: { acao, canal: canal as CanalDecisao, motivo: motivoCurto } };
  }
  if (acao === 'aguardar') {
    const minutos = valor['minutos'];
    if (typeof minutos !== 'number' || !Number.isInteger(minutos) || minutos < AGUARDAR_MIN_MINUTOS || minutos > AGUARDAR_MAX_MINUTOS) {
      return { ok: false, motivo: 'espera_fora_do_limite' };
    }
    return { ok: true, decisao: { acao, minutos, motivo: motivoCurto } };
  }
  if (acao === 'escalar') return { ok: true, decisao: { acao, motivo: motivoCurto } };
  if (acao === 'consultar_portal') {
    if (!ctx.canaisDisponiveis.includes('portal')) return { ok: false, motivo: 'canal_indisponivel' };
    return { ok: true, decisao: { acao, canal: 'portal', motivo: motivoCurto } };
  }
  return { ok: false, motivo: 'acao_desconhecida' };
}

// Monta o contexto do decisor a partir do ledger do caso. Tudo aqui e
// codigo e contagem derivada de evento (nunca telefone, e-mail ou texto):
// tentativas por canal, ultimos resultados, prazo do ultimo contato e a
// memoria da transportadora quando ha. A rota consultiva usa o contexto;
// o fluxo nunca o le — a escada continua deterministica.
export interface EntradaContextoCaso {
  eventos: readonly Evento[];
  caso: Caso;
  // Canais ja filtrados pelas guardas deterministicas (adaptador, agenda e
  // destino permitido): o agente so escolhe dentro do que o fluxo usaria.
  canaisDisponiveis: CanalDecisao[];
  canaisAprovacao?: CanalDecisao[];
  historicoTransportadora?: ContextoDecisao['historicoTransportadora'];
  // Prazo de resposta por canal, da configuracao vigente (emailH*60 etc.).
  prazosRespostaMin?: Partial<Record<CanalDecisao, number>>;
  agoraMs: number;
  limiteUltimos?: number; // quantos resultados recentes entram (default 5)
}

const EVENTOS_RESULTADO = new Set(['contato_aceito', 'contato_falhou', 'contato_incerto', 'ligacao_concluida', 'resposta_cobranca']);

function canalDo(payload: Record<string, unknown>): CanalDecisao | null {
  const c = payload['canal'];
  return typeof c === 'string' && (CANAIS_DECISAO as readonly string[]).includes(c) ? (c as CanalDecisao) : null;
}

export function montarContextoDecisao(o: EntradaContextoCaso): ContextoDecisao {
  const doCaso = (ev: Evento): boolean => (ev.payload as { casoId?: unknown } | undefined)?.casoId === o.caso.id;
  const tentativas: Partial<Record<CanalDecisao, number>> = {};
  const ultimos: string[] = [];
  let ultimoContato: { canal: CanalDecisao; ms: number } | null = null;
  let ultimoResultadoTipo: string | null = null;
  let decisoesAnteriores = 0;
  for (const ev of o.eventos) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    if (ev.tipo === 'operador_decidiu') {
      if (doCaso(ev)) decisoesAnteriores += 1;
      continue;
    }
    if (!doCaso(ev) && ev.tipo !== 'ligacao_concluida') continue;
    const canal = canalDo(p);
    if (ev.tipo === 'contato_aceito' && canal) {
      tentativas[canal] = (tentativas[canal] ?? 0) + 1;
      ultimoContato = { canal, ms: Date.parse(ev.ts) };
      ultimos.push(`${canal}:aceito`);
      ultimoResultadoTipo = ev.tipo;
      continue;
    }
    if (!EVENTOS_RESULTADO.has(ev.tipo)) continue;
    ultimoResultadoTipo = ev.tipo;
    if (ev.tipo === 'contato_falhou') ultimos.push(`${canal ?? 'desconhecido'}:${String(p['motivo'] ?? 'falhou')}`);
    else if (ev.tipo === 'contato_incerto') ultimos.push(`${canal ?? 'desconhecido'}:incerto`);
    else if (ev.tipo === 'ligacao_concluida') ultimos.push(`ligacao:${String(p['resultado'] ?? 'desconhecido')}`);
    else if (ev.tipo === 'resposta_cobranca') ultimos.push(`${canal ?? 'desconhecido'}:resposta`);
  }

  const canalUltimoContato = ultimoContato?.canal ?? null;
  const prazoRespostaMin = canalUltimoContato !== null ? (o.prazosRespostaMin?.[canalUltimoContato] ?? null) : null;
  const minutosDesdeUltimoContato = ultimoContato !== null ? Math.max(0, Math.round((o.agoraMs - ultimoContato.ms) / 60_000)) : null;
  const momento: ContextoDecisao['momento'] =
    ultimoResultadoTipo === 'contato_falhou'
      ? 'contato_falhou'
      : prazoRespostaMin !== null && minutosDesdeUltimoContato !== null && minutosDesdeUltimoContato > prazoRespostaMin
        ? 'prazo_vencido'
        : 'inicio';
  const limite = o.limiteUltimos ?? 5;
  return {
    momento,
    campo: o.caso.divergencia?.campo ?? null,
    canaisDisponiveis: o.canaisDisponiveis,
    canaisAprovacao: o.canaisAprovacao ?? [],
    tentativas,
    ultimosResultados: ultimos.slice(-limite),
    horasDesdeAbertura: Math.max(0, Math.round((o.agoraMs - Date.parse(o.caso.abertoEm)) / 3_600_000)),
    decisoesAnteriores,
    canalUltimoContato,
    prazoRespostaMin,
    minutosDesdeUltimoContato,
    ...(o.historicoTransportadora ? { historicoTransportadora: o.historicoTransportadora } : {}),
  };
}

// Funcao de dominio: devolve a proposta tipada, nunca o efeito. Quem a
// usa passa um ClienteClaude pronto e decide o que fazer com a saida.
export async function proporProximaAcao(cliente: ClienteClaude, ctx: ContextoDecisao): Promise<ResultadoDecisao> {
  if (!cliente.disponibilidade.disponivel) return { ok: false, motivo: 'ia_indisponivel' };
  const r = await cliente.gerarEstruturado({
    sistema: SISTEMA_DECISOR,
    tarefa: 'Escolha a próxima ação deste caso no formato do schema.',
    contexto: { ...ctx },
    schema: SCHEMA_DECISAO,
    esforco: 'medium',
    maxTokens: 4_000,
  });
  const uso = r.uso ? { uso: r.uso } : {};
  if (!r.ok) return { ok: false, motivo: `ia_${r.erro.tipo}`, ...uso };
  const v = validarDecisao(r.valor, ctx);
  if (!v.ok) return { ok: false, motivo: v.motivo, ...uso };
  return { ok: true, decisao: v.decisao, modelo: r.modelo, ...uso };
}

// Alias com o nome da spec 0019: a porta `decidir` do fluxo e a bancada
// `autonomo` importam `decidirProximaAcao`; a proposta canonica e
// `proporProximaAcao` (decisao proposta nao e fonte de autorizacao).
export const decidirProximaAcao = proporProximaAcao;
