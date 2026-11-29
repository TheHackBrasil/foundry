// Decisao deterministica de mandato (spec 0024, RF5 e RF6). Funcao pura:
// mandato, estado, uso, ordem e instante entram por parametro. A mesma entrada
// produz a mesma saida em UI, API, job e executor.

import { estadoEfetivoMandato, type AcaoCobertaMandato, type CanalAutorizadoMandato, type DefinicaoMandato, type EstadoMandato, type JanelaMandato } from './mandate.js';

export const MOTIVOS_DECISAO_MANDATO = [
  'mandato_inexistente',
  'mandato_proposto',
  'mandato_pausado',
  'mandato_revogado',
  'mandato_expirado',
  'mandato_concluido',
  'vigencia_nao_iniciada',
  'acao_fora_do_mandato',
  'canal_fora_do_mandato',
  'pedido_fora_do_escopo',
  'caso_fora_do_escopo',
  'destinatario_fora_da_regra',
  'combinacao_fora_do_escopo',
  'limite_efeitos',
  'limite_custo',
  'fora_da_janela',
  'ordem_invalida',
  'kill_switch_global',
  'kill_switch_workspace',
  'limite_tentativas',
  'precondicao_operacional',
] as const;

export type MotivoDecisaoMandato = (typeof MOTIVOS_DECISAO_MANDATO)[number];

export interface UsoMandato {
  efeitosReservadosOuIniciados: number;
  custoReservadoBrl: number;
}

export interface OrdemEfeitoMandato {
  acao: AcaoCobertaMandato;
  canal: CanalAutorizadoMandato;
  pedidoId: string;
  casoId: string;
  destinatario: string;
  // Episodio explicito do efeito de negocio: precisa ser identico ao do alvo
  // autorizado. Ausente dos dois lados significa episodio unico implicito.
  episodio?: string;
  custoEstimadoBrl: number;
  tentativa: number;
}

export type DecisaoMandato =
  | { tipo: 'permitir'; motivos: [] }
  | { tipo: 'aguardar'; motivos: MotivoDecisaoMandato[]; retomarEm: string }
  | { tipo: 'bloquear'; motivos: MotivoDecisaoMandato[] }
  | { tipo: 'propor_ampliacao'; motivos: MotivoDecisaoMandato[]; ampliacao: Record<string, unknown> };

export interface EntradaDecisaoMandato {
  definicao: DefinicaoMandato | null;
  estado: EstadoMandato | null;
  uso: UsoMandato;
  ordem: OrdemEfeitoMandato;
  agoraMs: number;
  // Kill switch lido na fronteira de decisao (RF5). Ausente na entrada pura
  // significa desligado; o executor sempre preenche a partir do banco.
  killSwitch?: { global: boolean; workspace: boolean };
}

// Custo estimado autoritativo por acao e canal, definido no servidor/politica
// e nunca pelo cliente. O loopback e simulacao local, mas o custo simbolico
// maior que zero e o que torna o teto de custo testavel de verdade.
export const CUSTO_AUTORITATIVO_BRL: Readonly<Record<AcaoCobertaMandato, Readonly<Record<CanalAutorizadoMandato, number>>>> = {
  solicitar_status: { email_loopback: 0.01 },
};

export function custoAutoritativoBrl(acao: AcaoCobertaMandato, canal: CanalAutorizadoMandato): number | null {
  return CUSTO_AUTORITATIVO_BRL[acao]?.[canal] ?? null;
}

function centavos(v: number): number {
  return Math.round(v * 100);
}

const FORMATO_LOCAL = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const DIA_SEMANA: Readonly<Record<string, number>> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function local(ms: number): { diaSemana: number; minutos: number } {
  const partes = FORMATO_LOCAL.formatToParts(ms);
  const parte = (tipo: Intl.DateTimeFormatPartTypes): string => partes.find((p) => p.type === tipo)?.value ?? '';
  return { diaSemana: DIA_SEMANA[parte('weekday')] ?? Number.NaN, minutos: (Number(parte('hour')) % 24) * 60 + Number(parte('minute')) };
}

function dentroJanela(ms: number, janela: JanelaMandato): boolean {
  const l = local(ms);
  if (!janela.todosOsDias && !(l.diaSemana >= 1 && l.diaSemana <= 5)) return false;
  return l.minutos >= janela.inicioHora * 60 && l.minutos < janela.fimHora * 60;
}

// Proxima abertura em até oito dias. O calculo usa minutos locais e avanca em
// passos de um minuto apenas ate a borda do dia; 11.520 iteracoes no maximo.
export function proximaAberturaJanela(ms: number, janela: JanelaMandato): number {
  for (let i = 0; i < 8 * 24 * 60; i += 1) {
    const candidato = ms + i * 60_000;
    if (dentroJanela(candidato, janela)) return candidato;
  }
  return ms + 8 * 24 * 3_600_000;
}

function ordemValida(ordem: OrdemEfeitoMandato): boolean {
  return Boolean(
    ordem.pedidoId.trim() &&
      ordem.casoId.trim() &&
      ordem.destinatario.trim() &&
      Number.isFinite(ordem.custoEstimadoBrl) &&
      ordem.custoEstimadoBrl >= 0 &&
      Number.isInteger(ordem.tentativa) &&
      ordem.tentativa >= 1 &&
      (ordem.episodio === undefined || /^[A-Za-z0-9._-]{1,64}$/.test(ordem.episodio)),
  );
}

export function avaliarMandato(entrada: EntradaDecisaoMandato): DecisaoMandato {
  const ampliacao: MotivoDecisaoMandato[] = [];
  const espera: MotivoDecisaoMandato[] = [];
  const bloqueio: MotivoDecisaoMandato[] = [];
  const { definicao, estado, uso, ordem, agoraMs } = entrada;
  if (!definicao || !estado) return { tipo: 'bloquear', motivos: ['mandato_inexistente'] };
  if (!ordemValida(ordem)) bloqueio.push('ordem_invalida');

  const efetivo = estadoEfetivoMandato(estado, definicao, agoraMs);
  if (efetivo === 'proposto') bloqueio.push('mandato_proposto');
  if (efetivo === 'pausado') bloqueio.push('mandato_pausado');
  if (efetivo === 'revogado') bloqueio.push('mandato_revogado');
  if (efetivo === 'expirado') bloqueio.push('mandato_expirado');
  if (efetivo === 'concluido') bloqueio.push('mandato_concluido');

  if (entrada.killSwitch?.global) bloqueio.push('kill_switch_global');
  if (entrada.killSwitch?.workspace) bloqueio.push('kill_switch_workspace');

  const inicia = Date.parse(definicao.vigencia.iniciaEm);
  if (efetivo === 'ativo' && agoraMs < inicia) espera.push('vigencia_nao_iniciada');
  if (!definicao.acoes.includes(ordem.acao)) ampliacao.push('acao_fora_do_mandato');
  if (!definicao.canais.includes(ordem.canal)) ampliacao.push('canal_fora_do_mandato');
  // Escopo fechado e a tupla exata aprovada em alvos, nao a pertinencia
  // independente nos tres conjuntos: pedido do alvo 1 combinado com caso do
  // alvo 2 nao foi autorizado e vira proposta de ampliacao com zero efeito.
  const pedidoDeclarado = definicao.escopo.pedidos.includes(ordem.pedidoId);
  const casoDeclarado = definicao.escopo.casos.includes(ordem.casoId);
  const destinatarioDeclarado = definicao.escopo.destinatarios.includes(ordem.destinatario);
  if (!pedidoDeclarado) ampliacao.push('pedido_fora_do_escopo');
  if (!casoDeclarado) ampliacao.push('caso_fora_do_escopo');
  if (!destinatarioDeclarado) ampliacao.push('destinatario_fora_da_regra');
  const tuplaAprovada = definicao.escopo.alvos.some(
    (a) => a.pedidoId === ordem.pedidoId && a.casoId === ordem.casoId && a.destinatario === ordem.destinatario && (a.episodio ?? '') === (ordem.episodio ?? ''),
  );
  if (pedidoDeclarado && casoDeclarado && destinatarioDeclarado && !tuplaAprovada) ampliacao.push('combinacao_fora_do_escopo');

  if (uso.efeitosReservadosOuIniciados >= definicao.limites.maxEfeitos) bloqueio.push('limite_efeitos');
  if (centavos(uso.custoReservadoBrl) + centavos(ordem.custoEstimadoBrl) > centavos(definicao.limites.tetoCustoBrl)) {
    bloqueio.push('limite_custo');
  }
  const janela = definicao.limites.janela;
  if (janela && !dentroJanela(agoraMs, janela)) espera.push('fora_da_janela');

  // Escopo insuficiente pede ampliacao; regra proibida ou limite batido fica
  // bloqueado. Espera operacional so vale quando nao ha outra recusa.
  if (ampliacao.length > 0) {
    return {
      tipo: 'propor_ampliacao',
      motivos: [...new Set([...ampliacao, ...bloqueio])],
      ampliacao: {
        ...(ampliacao.includes('acao_fora_do_mandato') ? { acao: ordem.acao } : {}),
        ...(ampliacao.includes('canal_fora_do_mandato') ? { canal: ordem.canal } : {}),
        ...(ampliacao.includes('pedido_fora_do_escopo') ? { pedidoId: ordem.pedidoId } : {}),
        ...(ampliacao.includes('caso_fora_do_escopo') ? { casoId: ordem.casoId } : {}),
        ...(ampliacao.includes('destinatario_fora_da_regra') ? { destinatario: ordem.destinatario } : {}),
        ...(ampliacao.includes('combinacao_fora_do_escopo') ? { alvo: { pedidoId: ordem.pedidoId, casoId: ordem.casoId, destinatario: ordem.destinatario } } : {}),
      },
    };
  }
  if (bloqueio.length > 0) return { tipo: 'bloquear', motivos: [...new Set(bloqueio)] };
  if (espera.length > 0) {
    let retomarMs = inicia;
    if (espera.includes('fora_da_janela') && janela) retomarMs = Math.max(retomarMs, proximaAberturaJanela(agoraMs, janela));
    if (!Number.isFinite(retomarMs) || retomarMs <= agoraMs) retomarMs = agoraMs + 60_000;
    return { tipo: 'aguardar', motivos: [...new Set(espera)], retomarEm: new Date(retomarMs).toISOString() };
  }
  return { tipo: 'permitir', motivos: [] };
}

// Replanejamento deterministico dentro do escopo: a lista aprovada de alvos
// vira ordens na ordem declarada; o executor reexecuta esta funcao apos cada
// recibo, entao evidencia nova pode mudar o que falta sem renovar mandato.
// O custo sai da tabela autoritativa da politica, nunca de parametro externo.
export function planejarOrdensDoMandato(definicao: DefinicaoMandato): OrdemEfeitoMandato[] {
  if (!definicao.acoes.includes('solicitar_status') || !definicao.canais.includes('email_loopback')) return [];
  const custo = custoAutoritativoBrl('solicitar_status', 'email_loopback');
  if (custo === null) return [];
  return definicao.escopo.alvos.map((alvo) => ({
    acao: 'solicitar_status',
    canal: 'email_loopback',
    pedidoId: alvo.pedidoId,
    casoId: alvo.casoId,
    destinatario: alvo.destinatario,
    ...(alvo.episodio !== undefined ? { episodio: alvo.episodio } : {}),
    custoEstimadoBrl: custo,
    tentativa: 1,
  }));
}
