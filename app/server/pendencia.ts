// Pendencia por tempo e por documento esperado (specs 0010/0011): o
// verificador roda em tick e abre 'pendencia_aberta' — que na projecao vira
// caso como qualquer divergencia. Idempotente por (pedido, motivo).

import { randomUUID } from 'node:crypto';
import { projetarCasos } from '../shared/casos.js';
import { CASOS_ATIVOS, casoDaExcecao, identidadeDaPendencia, pendenciaRecorrente } from '../shared/excecoes.js';
import { consolidarCampos, camposPorFonte } from '../shared/projection.js';
import { TIPOS_DOCUMENTO, type Caso, type Evento } from '../shared/model.js';
import { configCobrancaDoEnv, criarCobrancaParaPendencia, enviarCobranca } from './cobranca.js';
import { avisarOperador } from './sinais-operador.js';
import type { LedgerStore } from './store.js';
import type { CanalSSE } from './sse.js';

export interface ConfigPendencia {
  horasSemAtualizacao: number; // PENDENCIA_HORAS, default 24
  // Spec 0020, RF1: janela da varredura proativa (OPERADOR_VARREDURA_HORAS,
  // default 24). 0 desliga.
  horasVarredura?: number;
}

export function configPendenciaDoEnv(env: Record<string, string | undefined> = process.env): ConfigPendencia {
  const h = Number(env['PENDENCIA_HORAS']);
  const v = Number(env['OPERADOR_VARREDURA_HORAS'] ?? 24);
  return {
    horasSemAtualizacao: Number.isFinite(h) && h > 0 ? h : 24,
    horasVarredura: Number.isFinite(v) && v >= 0 ? v : 24,
  };
}

// Spec 0017, RF20: com OPERADOR_ATIVO=1 e o workspace em OPERADOR_WORKSPACES
// (lista separada por virgula), o operador e o unico que contata a
// transportadora; COBRANCA_AUTO e NVOIP_NOTIFY_ON_TASK nao enviam nada em
// paralelo nesse workspace.
export function operadorAtivoNoWorkspace(
  workspace: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env['OPERADOR_ATIVO']?.trim() !== '1') return false;
  const lista = (env['OPERADOR_WORKSPACES'] ?? '').split(',').map((w) => w.trim());
  return lista.includes(workspace);
}

interface PendenciaDetectada {
  motivo: string;
  detalhe: string;
}

const TIPOS_DOC = new Set<string>(TIPOS_DOCUMENTO);

function detalheSemAtualizacao(limiteHoras: number): string {
  if (limiteHoras < 1) {
    const minutos = limiteHoras * 60;
    const rotulo = minutos < 1 ? '< 1 min' : `${Math.round(minutos)} min`;
    return `pedido sem evento novo ha ${rotulo} (janela acelerada)`;
  }
  return `pedido sem evento novo ha mais de ${limiteHoras}h`;
}

// Spec 0017, RF6: atualizacao do pedido e so documento recebido. Evento
// derivado (mandato, notificacao, caso_*, pendencia_aberta) e evento do
// operador nao renovam a ultima atualizacao.
export function eventosDeDocumento(eventos: Evento[]): Evento[] {
  return eventos.filter((e) => TIPOS_DOC.has(e.tipo));
}

// Pedido entregue ou cancelado por alguma fonte: nao abre pendencia por
// tempo nem pede status a transportadora.
const STATUS_ENCERRADO = new Set<string | undefined>(['entregue', 'cancelada']);

function pedidoEncerrado(eventos: Evento[]): boolean {
  return STATUS_ENCERRADO.has(consolidarCampos(camposPorFonte(eventos)).status);
}

// Regras de pendencia por pedido (spec 0011, RF9):
// - sem_atualizacao: ultimo documento mais velho que o limite
// - cte_sem_nfe: CT-e presente sem NF-e alem do limite
// - entrega_sem_confirmacao: previsao passou e nenhuma fonte disse 'entregue'
export function detectarPendencias(
  eventos: Evento[],
  agora: Date,
  limiteHoras: number,
  horasVarredura = 0,
): PendenciaDetectada[] {
  const docs = eventosDeDocumento(eventos);
  if (docs.length === 0) return [];
  const limiteMs = limiteHoras * 3_600_000;
  const primeiro = new Date(docs[0]!.ts);
  const ultimo = new Date(docs[docs.length - 1]!.ts);
  const tipos = new Set(docs.map((e) => e.tipo));
  const campos = consolidarCampos(camposPorFonte(docs));
  const idade = (d: Date) => agora.getTime() - d.getTime() > limiteMs;
  const encerrado = STATUS_ENCERRADO.has(campos.status);

  const out: PendenciaDetectada[] = [];
  if (!encerrado && idade(ultimo)) {
    out.push({
      motivo: 'sem_atualizacao',
      detalhe: detalheSemAtualizacao(limiteHoras),
    });
  }
  if (tipos.has('cte') && !tipos.has('nfe') && idade(primeiro)) {
    out.push({
      motivo: 'cte_sem_nfe',
      detalhe: 'CT-e presente sem a NF-e correspondente',
    });
  }
  const prev = campos.previsaoEntrega ? Date.parse(campos.previsaoEntrega) : NaN;
  if (!encerrado && !Number.isNaN(prev) && agora.getTime() > prev) {
    out.push({
      motivo: 'entrega_sem_confirmacao',
      detalhe: `previsao ${campos.previsaoEntrega} passou sem status de entrega`,
    });
  }
  // Spec 0020, RF1: previsão chegando sem confirmação. Só quando nada mais
  // foi detectado, para o pedido ter uma pendência por vez.
  const janelaMs = horasVarredura * 3_600_000;
  if (
    out.length === 0 &&
    janelaMs > 0 &&
    !encerrado &&
    campos.status !== 'entregue' &&
    !Number.isNaN(prev) &&
    prev >= agora.getTime() &&
    prev - agora.getTime() <= janelaMs
  ) {
    out.push({
      motivo: 'previsao_proxima_sem_confirmacao',
      detalhe: `previsao ${campos.previsaoEntrega} nas proximas ${horasVarredura}h sem confirmacao`,
    });
  }
  return out;
}

// Spec 0017, RF13: a cobranca so nasce com caso de pendencia aberto (status
// diferente de 'resolvido' na projecao) e uma vez por caso e por ciclo,
// ligada a ele pelo caso_id (T705). Caso que ja teve a sua no ciclo
// corrente (respondida, expirada, erro_envio ou ainda aberta) nao ganha
// outra; reaberto pela recorrencia, a cobranca do episodio anterior nao
// cobre o ciclo novo (spec 0019, RF12). Pedido entregue ou cancelado nao
// pede status.
export async function casoSemCobranca(
  store: LedgerStore,
  pedidoId: string,
  eventos: Evento[],
): Promise<Caso | null> {
  if (pedidoEncerrado(eventos)) return null;
  const abertos = projetarCasos(eventos).filter((c) => c.origem === 'pendencia' && c.status !== 'resolvido');
  for (const caso of abertos) {
    if (!(await store.cobrancaDoCaso(pedidoId, caso.id, caso.cicloInicioEm ?? caso.abertoEm))) return caso;
  }
  return null;
}

// Expira as cobrancas vencidas e grava cobranca_expirada no pedido de cada
// uma (spec 0017, T712), na mesma transacao: o status e o evento mudam
// juntos. Payload so com ids.
export async function expirarCobrancasComEvento(store: LedgerStore, agora: Date): Promise<Evento[]> {
  return store.transaction(async (tx) => {
    const eventos: Evento[] = [];
    for (const c of await tx.expirarCobrancas(agora)) {
      eventos.push(
        await tx.append(c.pedidoId, 'cobranca_expirada', {
          cobrancaId: c.id,
          ...(c.casoId ? { casoId: c.casoId } : {}),
        }),
      );
    }
    return eventos;
  });
}

// Retorno prometido vencido (spec 0019, RF5): marca vencido_em e grava
// retorno_vencido na mesma transacao — o vencimento nao gera prazo novo nem
// contato duplicado; quem acorda e o fluxo do caso, que sobe de degrau.
export async function vencerCompromissosComEvento(store: LedgerStore, agora: Date): Promise<Evento[]> {
  return store.transaction(async (tx) => {
    const eventos: Evento[] = [];
    for (const c of await tx.vencerCompromissos(agora)) {
      eventos.push(
        await tx.append(c.pedidoId, 'retorno_vencido', {
          compromissoId: c.id,
          ...(c.cobrancaId ? { cobrancaId: c.cobrancaId } : {}),
          ...(c.casoId ? { casoId: c.casoId } : {}),
        }),
      );
    }
    return eventos;
  });
}

// Fechamento do caso (spec 0019, RF7): cobrancas pendentes dele viram
// 'cancelada' com o evento cobranca_cancelada e os compromissos abertos
// encerram. Enviadas seguem o prazo natural — ja sairam, nao sao "passos
// ainda nao enviados". Idempotente: o segundo tick nao acha mais pendente.
export async function cancelarPendentesDeCasosFechados(
  store: LedgerStore,
  pedidoId: string,
  eventos: Evento[],
): Promise<Evento[]> {
  const fechados = projetarCasos(eventos).filter((c) => c.status === 'resolvido');
  const out: Evento[] = [];
  for (const caso of fechados) {
    for (const c of await store.cancelarCobrancasPendentesDoCaso(pedidoId, caso.id)) {
      out.push(
        await store.append(pedidoId, 'cobranca_cancelada', {
          cobrancaId: c.id,
          casoId: caso.id,
          motivo: 'caso_fechado',
        }),
      );
    }
    await store.encerrarCompromissosDoCaso(pedidoId, caso.id);
  }
  return out;
}

// Spec 0021, RF7 (T125): a fila da varredura não segue a ordem do banco,
// vai por risco:
//  (a) pedido com a previsão de entrega já vencida primeiro;
//  (b) depois, menos horas até a previsão (negativo = mais atrasado, pior);
//  (c) pedido que o operador já escalou antes (operador_escalou) sobe;
//  empate mantém a ordem em que listarPedidos devolveu.
export interface SinaisRisco {
  previsaoVencida: boolean;
  horasParaPrevisao: number; // Infinity quando não há previsão válida
  escaladoAntes: boolean;
}

export function sinaisDeRiscoPedido(eventos: Evento[], agora: Date): SinaisRisco {
  const campos = consolidarCampos(camposPorFonte(eventosDeDocumento(eventos)));
  const prev = campos.previsaoEntrega ? Date.parse(campos.previsaoEntrega) : NaN;
  const temPrevisao = !Number.isNaN(prev);
  return {
    previsaoVencida: temPrevisao && prev < agora.getTime(),
    horasParaPrevisao: temPrevisao ? (prev - agora.getTime()) / 3_600_000 : Number.POSITIVE_INFINITY,
    escaladoAntes: eventos.some((e) => e.tipo === 'operador_escalou'),
  };
}

export function compararRisco(a: SinaisRisco, b: SinaisRisco): number {
  if (a.previsaoVencida !== b.previsaoVencida) return a.previsaoVencida ? -1 : 1;
  if (a.horasParaPrevisao !== b.horasParaPrevisao) return a.horasParaPrevisao - b.horasParaPrevisao;
  if (a.escaladoAntes !== b.escaladoAntes) return a.escaladoAntes ? -1 : 1;
  return 0;
}

// Cópia ordenada: Array.prototype.sort é estável, então sinais iguais
// preservam a ordem de entrada.
export function ordenarPorRisco<T>(itens: readonly T[], sinaisDe: (item: T) => SinaisRisco): T[] {
  return [...itens].sort((a, b) => compararRisco(sinaisDe(a), sinaisDe(b)));
}

// Uma rodada num workspace: abre pendencia so onde ainda nao existe.
// Gatilho do operador (spec 0017, RF4; T740): recebe o store do workspace
// depois das pendencias abertas e abre o fluxo de cada caso ainda nao
// assumido (operador/index.ts, assumirCasosPendentes). Falha no gatilho
// nao derruba o tick.
export type GatilhoOperador = (store: LedgerStore) => Promise<unknown>;

export async function verificarWorkspace(
  store: LedgerStore,
  canal: CanalSSE,
  agora = new Date(),
  config = configPendenciaDoEnv(),
  gatilho?: GatilhoOperador,
): Promise<number> {
  const pedidos = await store.listarPedidos();
  const cobCfg = configCobrancaDoEnv();
  const enviarSozinho = cobCfg.auto && !operadorAtivoNoWorkspace(store.workspace);
  // Eventos de cada pedido do workspace, lidos uma vez por rodada: servem à
  // ordenação por risco e à varredura, na mesma leitura.
  const eventosPorPedido = new Map<string, Evento[]>();
  for (const p of pedidos) {
    if (p.workspaceId !== store.workspace) continue;
    eventosPorPedido.set(p.pedidoId, await store.eventosDoPedido(p.pedidoId));
  }
  const ordenados = ordenarPorRisco(
    pedidos.filter((p) => p.workspaceId === store.workspace),
    (p) => sinaisDeRiscoPedido(eventosPorPedido.get(p.pedidoId) ?? [], agora),
  );
  let abertas = 0;
  for (const p of ordenados) {
    const eventos = eventosPorPedido.get(p.pedidoId) ?? [];
    const novos: Evento[] = [];
    const casosDoPedido = projetarCasos(eventos);
    // Spec 0020: a varredura não abre um segundo caso em pedido que já tem
    // pendência aberta.
    const comPendenciaAberta = casosDoPedido.some((c) => c.origem === 'pendencia' && c.status !== 'resolvido');
    for (const pend of detectarPendencias(eventos, agora, config.horasSemAtualizacao, config.horasVarredura ?? 0)) {
      if (pend.motivo === 'previsao_proxima_sem_confirmacao' && comPendenciaAberta) continue;
      // Spec 0019, RF12: a identidade canonica da pendencia e o motivo.
      // Caso ativo com ela silencia a duplicata; resolvido, a mesma
      // excecao voltou e caso_recorrencia reabre o caso principal.
      const existente = casoDaExcecao(casosDoPedido, identidadeDaPendencia(pend.motivo));
      if (existente && CASOS_ATIVOS.has(existente.status)) continue;
      if (existente) {
        // Mesmo episodio ainda parado: a resolucao manual vale, a pendencia
        // nao reabre. Recorrencia de verdade pede documento depois da
        // resolucao (pendenciaRecorrente).
        if (!pendenciaRecorrente(eventos, existente)) continue;
        const reabre = await store.append(p.pedidoId, 'caso_recorrencia', {
          casoId: existente.id,
          motivo: pend.motivo,
          detalhe: pend.detalhe,
        });
        canal.evento(reabre, store.workspace);
        abertas += 1;
        novos.push(reabre);
        continue;
      }
      if (await store.pendenciaExiste(p.pedidoId, pend.motivo)) continue;
      const ev = await store.append(p.pedidoId, 'pendencia_aberta', {
        motivo: pend.motivo,
        detalhe: pend.detalhe,
        token: randomUUID(),
      });
      canal.evento(ev, store.workspace);
      abertas += 1;
      novos.push(ev);
    }
    // spec 0010: caso de pendencia aberto tambem sugere cobranca de status a
    // transportadora, uma por caso (RF13 da 0017). Com COBRANCA_AUTO=1 o
    // envio sai sem aprovacao humana; default deixa pendente para o operador.
    // Com o operador ativo no workspace, a cobranca nasce mas nao sai (RF20).
    // `novos` entra na projecao porque `eventos` foi lida antes dos appends.
    const caso = await casoSemCobranca(store, p.pedidoId, [...eventos, ...novos]);
    if (caso) {
      const { cobranca, criada } = await criarCobrancaParaPendencia(store, p.pedidoId, cobCfg.expiraHoras, caso.id);
      if (criada && enviarSozinho && cobranca.status === 'pendente') {
        const r = await enviarCobranca(store, cobranca);
        if (r.evento) canal.evento(r.evento, store.workspace);
      }
    }
    // RF7: caso fechado cancela o que ainda nao saiu (cobranca pendente e
    // compromisso aberto dele). `novos` entra junto: pendencia aberta e
    // caso resolvido no mesmo tick ja cancela na hora.
    for (const ev of await cancelarPendentesDeCasosFechados(store, p.pedidoId, [...eventos, ...novos])) {
      canal.evento(ev, store.workspace);
    }
  }
  // Cobrancas sem resposta expiram: a pendencia segue visivel, o reenvio e
  // manual e respeita a janela (RF5, caso de borda da spec).
  for (const ev of await expirarCobrancasComEvento(store, agora)) canal.evento(ev, store.workspace);
  // RF5 da 0019: o compromisso vencido vira retorno_vencido uma vez e ja
  // acorda o fluxo do pedido — a escalada e dele, sem contato duplicado
  // (quem acorda so rele o estado e sobe de degrau).
  const vencidos = await vencerCompromissosComEvento(store, agora);
  for (const ev of vencidos) canal.evento(ev, store.workspace);
  for (const pedidoId of new Set(vencidos.map((ev) => ev.pedidoId))) {
    avisarOperador({ workspaceId: store.workspace, pedidoId, fonte: 'compromisso' });
  }
  if (gatilho) {
    await gatilho(store).catch((e) =>
      console.error(`pendencias: gatilho do operador falhou (${e instanceof Error ? e.message : e})`),
    );
  }
  return abertas;
}

// Tick global: cada workspace com eventos e verificado em sequencia.
export async function verificarPendencias(
  store: LedgerStore,
  canal: CanalSSE,
  agora = new Date(),
  gatilho?: GatilhoOperador,
): Promise<number> {
  const workspaces = await store.workspacesAtivos();
  let total = 0;
  for (const ws of workspaces) {
    total += await verificarWorkspace(store.paraWorkspace(ws), canal, agora, configPendenciaDoEnv(), gatilho);
  }
  return total;
}

// Liga o tick no boot do servidor: primeira rodada imediata, depois a cada
// PENDENCIA_TICK_MS (default 5 min). Devolve funcao de parada para testes.
export function iniciarTickPendencias(store: LedgerStore, canal: CanalSSE, gatilho?: GatilhoOperador): () => void {
  const tickMs = Number(process.env['PENDENCIA_TICK_MS']) || 5 * 60_000;
  let parado = false;
  const rodar = () => {
    if (parado) return;
    verificarPendencias(store, canal, new Date(), gatilho).catch((e) =>
      console.error(`pendencias: tick falhou (${e instanceof Error ? e.message : e})`),
    );
  };
  rodar();
  const timer = setInterval(rodar, tickMs);
  timer.unref?.();
  return () => {
    parado = true;
    clearInterval(timer);
  };
}
