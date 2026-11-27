// Portas e adaptadores da demonstracao (spec 0020, T021). O cenario fala
// com estas portas; as implementacoes reais da harness chamam cobranca,
// ingest, revisao e projecao do app nas bordas. Nenhum if de simulacao entra
// no dominio principal: quem escolhe este conjunto e a harness, pelo namespace.

import type { Caso, Cobranca, Evento, ItemRevisao } from '../shared/model.js';
import { projetarCasos } from '../shared/casos.js';
import { enviarCobranca } from '../server/cobranca.js';
import { criarRemetente, type SmtpConfig } from '../server/smtp.js';
import { extrairEml } from '../server/ingest/eml.js';
import {
  aprovarRevisao,
  processarRespostaEml,
  type DepsResposta,
} from '../server/pipeline.js';
import type { CanalSSE } from '../server/sse.js';
import type { LedgerStore } from '../server/store.js';
import { ehNamespaceDemo } from './namespace-demo.js';

export interface ResultadoEnvioCobrancaDemo {
  ok: boolean;
  cobrancaId: number;
  messageId?: string;
  motivo?: string;
}

export interface PortaCobrancaDemo {
  enviar(pedidoId: string): Promise<ResultadoEnvioCobrancaDemo>;
  cobrancaPorId(id: number): Promise<Cobranca | null>;
}

export interface ResultadoRespostaDemo {
  aceita: boolean;
}

export interface PortaRespostaDemo {
  processarEml(raw: Buffer): Promise<ResultadoRespostaDemo>;
}

export interface PortaRevisaoDemo {
  pendentes(): Promise<ItemRevisao[]>;
  aprovar(id: number): Promise<Evento[] | null>;
  descartar(id: number): Promise<boolean>;
}

export interface PortaProjecaoDemo {
  eventos(pedidoId: string): Promise<Evento[]>;
  casos(pedidoId: string): Promise<Caso[]>;
}

export interface PortasDemonstracao {
  cobranca: PortaCobrancaDemo;
  resposta: PortaRespostaDemo;
  revisao: PortaRevisaoDemo;
  projecao: PortaProjecaoDemo;
}

/** Adaptadores reais usados pela demo, proibidos fora de namespace demo. */
export function criarPortasDemonstracao(o: {
  store: LedgerStore;
  canal: CanalSSE;
  smtpCfg: SmtpConfig;
  depsResposta: DepsResposta;
}): PortasDemonstracao {
  if (!ehNamespaceDemo(o.store.workspace)) {
    throw new RangeError(`portas de demonstracao exigem namespace demo, recebido: ${o.store.workspace}`);
  }
  const { store, canal, smtpCfg, depsResposta } = o;
  return {
    cobranca: {
      async enviar(pedidoId: string) {
        const cobranca = await store.cobrancaAbertaDoPedido(pedidoId);
        if (!cobranca) throw new RangeError(`sem cobranca aberta para ${pedidoId}`);
        const r = await enviarCobranca(store, cobranca, criarRemetente(smtpCfg), smtpCfg);
        const atual = await store.cobrancaPorId(cobranca.id);
        return {
          ok: r.ok,
          cobrancaId: cobranca.id,
          ...(atual?.messageId ? { messageId: atual.messageId } : {}),
          ...(r.motivo ? { motivo: r.motivo } : {}),
        };
      },
      cobrancaPorId: (id: number) => store.cobrancaPorId(id),
    },
    resposta: {
      async processarEml(raw: Buffer) {
        return { aceita: await processarRespostaEml(store, canal, raw, await extrairEml(raw), depsResposta) };
      },
    },
    revisao: {
      async pendentes() {
        // A fila geral mistura seed e sessao para leitura. A demo decide so os
        // itens do proprio namespace; sem este recorte, uma revisao seed pode
        // ser confundida com a promessa sintetica e impedir a conclusao.
        const rows = await store.banco.query<{
          id: number;
          origem: string;
          motivo: string;
          payload: Record<string, unknown>;
          status: ItemRevisao['status'];
          ts: Date | string;
        }>(
          `SELECT id, origem, motivo, payload, status, ts FROM review_queue WHERE workspace_id = $1 AND status = 'pendente' ORDER BY id`,
          [store.workspace],
        );
        return rows.map((r) => ({ ...r, ts: r.ts instanceof Date ? r.ts.toISOString() : String(r.ts) }));
      },
      aprovar: (id: number) => aprovarRevisao(store, canal, id),
      descartar: (id: number) => store.resolverRevisao(id, 'descartado'),
    },
    projecao: {
      eventos: (pedidoId: string) => store.eventosDoPedido(pedidoId),
      async casos(pedidoId: string) {
        return projetarCasos(await store.eventosDoPedido(pedidoId));
      },
    },
  };
}

/**
 * Contrato que a frente valor-dominio precisa implementar no servidor. A
 * demo atual nao depende dele porque a conclusao coberta aqui e o fechamento
 * deterministico de sem_atualizacao. A invariante de entrega sem comprovante
 * depende deste contrato ou de regra equivalente no dominio.
 */
export const CONTRATO_DECISAO_OPERACIONAL_ESPERADO = {
  endpoint: 'POST /api/casos/:id/decisoes',
  corpo: {
    tipo: ['confirmacao_campo', 'pedido_correcao', 'solicitacao_comprovante', 'encaminhamento_responsavel'],
    motivo: 'string obrigatoria',
    autor: 'string obrigatoria',
    setor: 'string opcional',
    prazo: 'ISO 8601 opcional',
    evidencias: ['hashes ou referencias de evidencia'],
  },
  resposta: {
    decisaoId: 'string estavel',
    estado: ['registrada', 'acao_criada', 'concluida', 'recusada'],
    pendenciaFisica: ['aberta', 'comprovada', 'nao_aplicavel'],
    acoes: ['tarefas ou contatos criados'],
  },
  invariantes: [
    'ciencia de setor nao conclui pendencia fisica',
    'declaracao de entrega sem comprovante valido nao fecha pendencia de comprovante',
    'comprovante valido vinculado permite conclusao humana com evidencia',
    'workspace e autor sao verificados no servidor',
  ],
} as const;
