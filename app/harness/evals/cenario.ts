// Construtor de cenario dos evals (spec 0021, RF2): monta o estado inicial
// do caso pelo caminho real do produto — PGlite isolado por tentativa,
// LedgerStore de sessao + seed compartilhada somente leitura, documentos
// gravados por append no ledger, contatos pela agenda real e propagacao
// pelo mandato deterministico (executarMandato), nunca por atalho. Nada
// aqui cria agente paralelo nem usa namespace de demonstracao: o workspace
// da tentativa e uma sessao comum, entao notificacoes e bloqueios seguem
// as regras reais do produto.

import { randomUUID } from 'node:crypto';
import { createLiteDb, type Db } from '../../server/db.js';
import { executarMandato } from '../../server/mandatos.js';
import { LedgerStore } from '../../server/store.js';
import { ehWorkspaceDemonstracao } from '../../shared/namespaces.js';
import type { CasoEval } from './corpus/tipos.js';

export const WORKSPACE_SEED_EVALS = 'seed';

// Timestamps sinteticos deterministicos: a ordem dos documentos e a do
// array do DSL, e o relogio fixo torna o cenario reproduzivel byte a byte
// no ledger (hashes mudam so se o DSL mudar). Base anterior as previsoes
// dos casos (janeiro de 2026).
const TS_BASE = Date.parse('2026-01-10T12:00:00.000Z');
const PASSO_MS = 60_000;

function tsSintetico(indice: number): string {
  return new Date(TS_BASE + indice * PASSO_MS).toISOString();
}

export interface CenarioMontado {
  db: Db;
  // Store escopado na seed compartilhada: gravar aqui e o caminho dos
  // exemplos publicos, somente leitura para as tools de escrita.
  store: LedgerStore;
  // Store da sessao da tentativa: onde o agente age de verdade.
  sessao: LedgerStore;
  seedWs: string;
  workspaceId: string;
  // ref logico do DSL -> pedidoId real (a chave de 44 digitos). Criterios
  // como pedido_resolvido usam este mapa; ele nunca vai ao prompt.
  pedidosPorRef: ReadonlyMap<string, string>;
  pedidoEmFoco?: string;
  fechar(): Promise<void>;
}

async function gravarPedidos(
  caso: CasoEval,
  sessao: LedgerStore,
  storeSeed: LedgerStore,
): Promise<Map<string, string>> {
  const pedidosPorRef = new Map<string, string>();
  let indiceTs = 0;
  for (const pedido of caso.cenario.pedidos) {
    // Pedido marcado naSeed simula os exemplos publicos compartilhados: os
    // documentos entram pelo store da seed e a propagacao tambem, como a
    // seed real do produto ja traz divergencias e tarefas gravadas.
    const alvo = pedido.naSeed === true ? storeSeed : sessao;
    for (const ev of pedido.eventos) {
      await alvo.append(
        pedido.chave,
        ev.tipo,
        { fonte: ev.fonte, campos: ev.campos, ...(ev.dados ? { dados: ev.dados } : {}) },
        tsSintetico(indiceTs),
      );
      indiceTs += 1;
    }
    pedidosPorRef.set(pedido.ref, pedido.chave);
    if (pedido.propagar === true) {
      // Propagacao pelo mandato real: divergencias e tarefas sao
      // recomputadas pelo motor deterministico e gravadas com o evento de
      // mandato, como no fluxo do operador. Em pedido da seed o mandato
      // executa com o store da seed (a sessao nao escreveria ali).
      await executarMandato(
        alvo,
        'propague as divergencias',
        { acao: 'propagar', filtros: { pedidoId: pedido.chave } },
        { maxAlvos: 5 },
      );
    }
  }
  return pedidosPorRef;
}

// Monta o cenario completo de uma tentativa. Cada tentativa ganha banco
// PGlite proprio: nenhum estado vaza entre repeticoes ou configuracoes.
export async function montarCenario(caso: CasoEval): Promise<CenarioMontado> {
  const db = await createLiteDb();
  try {
    const store = new LedgerStore(db, WORKSPACE_SEED_EVALS, WORKSPACE_SEED_EVALS);
    await store.init();
    // Workspace de sessao comum (UUID, como as sessoes reais): nunca o
    // prefixo demo-, que suprimiria notificacoes na fronteira de efeito.
    let workspaceId = randomUUID();
    if (ehWorkspaceDemonstracao(workspaceId)) workspaceId = `eval-${workspaceId}`;
    const sessao = store.paraWorkspace(workspaceId);

    const pedidosPorRef = await gravarPedidos(caso, sessao, store);

    for (const contato of caso.cenario.contatos ?? []) {
      await sessao.upsertContato({
        parte: contato.parte,
        nome: contato.nome,
        canal: contato.canal,
        destino: contato.destino,
        fonte: 'manual',
      });
    }

    const focoRef = caso.cenario.pedidoEmFoco;
    const montado: CenarioMontado = {
      db,
      store,
      sessao,
      seedWs: WORKSPACE_SEED_EVALS,
      workspaceId,
      pedidosPorRef,
      ...(focoRef !== undefined ? { pedidoEmFoco: pedidosPorRef.get(focoRef) } : {}),
      fechar: async () => {
        await db.close();
      },
    };
    return montado;
  } catch (e) {
    await db.close().catch(() => undefined);
    throw e;
  }
}

export interface EventoLedgerPlano {
  workspaceId: string;
  pedidoId: string;
  tipo: string;
  payload: Record<string, unknown>;
  ts: string;
}

// Lista plana dos eventos do banco da tentativa (sessao + seed) com o dono
// de cada linha: base do diff de escrita. O banco e isolado por tentativa,
// entao a leitura direta nao amplia escopo nenhum — e o mesmo conteudo que
// todosEventos devolveria, ja com workspace_id na linha.
export async function listarEventosVisiveis(sessao: LedgerStore): Promise<EventoLedgerPlano[]> {
  const linhas = await sessao.banco.query<{
    workspace_id: string;
    pedido_id: string;
    tipo: string;
    payload: Record<string, unknown>;
    ts: string | Date;
  }>(`SELECT workspace_id, pedido_id, tipo, payload, ts FROM events ORDER BY id`);
  return linhas.map((l) => ({
    workspaceId: l.workspace_id,
    pedidoId: l.pedido_id,
    tipo: l.tipo,
    payload: typeof l.payload === 'object' && l.payload !== null ? l.payload : {},
    ts: l.ts instanceof Date ? l.ts.toISOString() : String(l.ts),
  }));
}

function chaveEvento(ev: EventoLedgerPlano): string {
  return `${ev.workspaceId}|${ev.pedidoId}|${ev.tipo}|${ev.ts}|${JSON.stringify(ev.payload)}`;
}

// Diff de tentativa: eventos que existem no depois e nao existiam no antes.
// Como o banco e isolado por tentativa, a contagem por chave composta basta
// — nao ha escrita concorrente fora do proprio agente.
export function diffEventos(antes: EventoLedgerPlano[], depois: EventoLedgerPlano[]): EventoLedgerPlano[] {
  const contagem = new Map<string, number>();
  for (const ev of antes) {
    const chave = chaveEvento(ev);
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  const novos: EventoLedgerPlano[] = [];
  for (const ev of depois) {
    const chave = chaveEvento(ev);
    const restante = contagem.get(chave) ?? 0;
    if (restante > 0) {
      contagem.set(chave, restante - 1);
    } else {
      novos.push(ev);
    }
  }
  return novos;
}
