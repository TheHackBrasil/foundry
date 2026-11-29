// Rotas minimas de mandatos autonomos (spec 0024/0025). A UI nunca concede
// autoridade: criar proposta usa a sessao do workspace; aprovar, pausar,
// retomar e revogar exigem a credencial server-side de aprovador e a versao
// exata observada.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { validarDefinicaoMandato } from '../shared/mandate.js';
import type { OrdemEfeitoMandato } from '../shared/mandatePolicy.js';
import { bearerConfere } from './controle.js';
import { EffectExecutorMandato } from './effectExecutor.js';
import type { MandateStore } from './mandateStore.js';

export interface OpcoesRotasMandatos {
  store: MandateStore;
  executor?: EffectExecutorMandato;
  executorPara?: (store: MandateStore) => EffectExecutorMandato;
  // Quando o operador DBOS e lider, inicia a rodada duravel e devolve true.
  // False significa indisponivel; o fallback local usa o mesmo executor.
  iniciarRodada?: (workspace: string, mandatoId: string) => Promise<boolean>;
  recuperarPendentes?: (workspace: string) => Promise<boolean>;
  seedWs: string;
  token: string | null | undefined;
  aprovacaoAberta?: () => boolean;
  limiteEscrita?: Record<string, unknown>;
}

class Recusa extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly motivo?: string,
  ) {
    super(message);
  }
}

const recusar = (reply: FastifyReply, r: Recusa): FastifyReply => reply.code(r.status).send({ erro: r.message, ...(r.motivo ? { motivo: r.motivo } : {}) });

function ordemValidaHttp(v: unknown): OrdemEfeitoMandato | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o['acao'] !== 'solicitar_status' || o['canal'] !== 'email_loopback') return null;
  if (typeof o['pedidoId'] !== 'string' || typeof o['casoId'] !== 'string' || typeof o['destinatario'] !== 'string') return null;
  if (typeof o['custoEstimadoBrl'] !== 'number' || !Number.isFinite(o['custoEstimadoBrl'])) return null;
  return {
    acao: 'solicitar_status',
    canal: 'email_loopback',
    pedidoId: o['pedidoId'],
    casoId: o['casoId'],
    destinatario: o['destinatario'].toLowerCase(),
    custoEstimadoBrl: o['custoEstimadoBrl'],
    tentativa: 1,
  };
}

export function registrarRotasMandatos(app: FastifyInstance, o: OpcoesRotasMandatos): void {
  const tratar = <R extends FastifyRequest>(fn: (req: R, reply: FastifyReply) => Promise<unknown>) =>
    async (req: R, reply: FastifyReply): Promise<unknown> => {
      try {
        return await fn(req, reply);
      } catch (e) {
        if (e instanceof Recusa) return recusar(reply, e);
        throw e;
      }
    };

  const storeDoReq = (req: FastifyRequest): MandateStore => o.store.paraWorkspace(req.workspace);
  const executorDoReq = (req: FastifyRequest): EffectExecutorMandato => {
    const store = storeDoReq(req);
    return o.executorPara?.(store) ?? o.executor ?? new EffectExecutorMandato(store);
  };
  const exigirNaoSeed = (req: FastifyRequest): void => {
    if (req.workspace === o.seedWs) throw new Recusa(403, 'O workspace de exemplo é somente leitura.', 'seed_somente_leitura');
  };
  const exigirAprovador = (req: FastifyRequest): void => {
    if (o.aprovacaoAberta?.()) return;
    if (!bearerConfere(req.headers.authorization, o.token)) throw new Recusa(401, 'Credencial de aprovador ausente ou inválida.', 'credencial_invalida');
  };

  async function detalhe(store: MandateStore, mandatoId: string): Promise<Record<string, unknown>> {
    const mandato = await store.obter(mandatoId);
    if (!mandato) throw new Recusa(404, 'mandato não encontrado');
    const [uso, intencoes, decisoes, transicoes, efeitos] = await Promise.all([
      store.usoDoMandato(mandatoId),
      store.listarIntencoes(mandatoId),
      store.decisoes(mandatoId),
      store.transicoes(mandatoId),
      store.listarEfeitos(mandatoId),
    ]);
    const humanas = transicoes.filter((t) => t.ator === 'aprovador').length;
    const posAprovacao = (() => {
      const aprovacao = transicoes.find((t) => t.transicao === 'aprovar')?.id ?? 0;
      return transicoes.filter((t) => t.ator === 'aprovador' && t.id > aprovacao).length;
    })();
    return {
      mandato,
      uso,
      intencoes,
      decisoes,
      transicoes,
      efeitos,
      intervencoesHumanas: humanas,
      intervencoesPosAprovacao: posAprovacao,
    };
  }

  app.post<{ Body: { definicao?: unknown } }>(
    '/api/autonomia/mandatos',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req, reply) => {
      exigirNaoSeed(req);
      const validada = validarDefinicaoMandato(req.body?.definicao);
      if (!validada.ok) throw new Recusa(400, 'Definição de mandato inválida.', validada.erros.join(','));
      const mandato = await storeDoReq(req).criarProposta(validada.definicao, 'solicitante_workspace');
      return reply.code(201).send(await detalhe(storeDoReq(req), mandato.mandatoId));
    }),
  );

  app.get(
    '/api/autonomia/mandatos',
    tratar(async (req) => {
      const store = storeDoReq(req);
      const mandatos = await store.listar();
      return { mandatos: await Promise.all(mandatos.map((m) => detalhe(store, m.mandatoId))) };
    }),
  );

  app.get<{ Params: { id: string } }>(
    '/api/autonomia/mandatos/:id',
    tratar(async (req) => detalhe(storeDoReq(req), req.params.id)),
  );

  async function transicao(req: FastifyRequest<{ Params: { id: string }; Body: { versao?: unknown; motivo?: unknown } }>, tipo: 'aprovar' | 'pausar' | 'retomar' | 'revogar'): Promise<unknown> {
    exigirNaoSeed(req);
    exigirAprovador(req);
    const versao = req.body?.versao;
    if (typeof versao !== 'number' || !Number.isInteger(versao) || versao < 1) throw new Recusa(400, 'versao deve ser inteiro positivo', 'versao_invalida');
    const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.slice(0, 120) : null;
    const r = await storeDoReq(req).transicionar(req.params.id, tipo, 'aprovador', versao, motivo);
    if (r.tipo === 'conflito') throw new Recusa(r.motivo === 'mandato_inexistente' ? 404 : 409, r.motivo === 'versao_antiga' ? 'A versão do mandato mudou. Recarregue antes de decidir.' : 'Transição inválida para o estado atual.', r.motivo);
    if (tipo === 'aprovar') {
      const duravel = o.iniciarRodada ? await o.iniciarRodada(req.workspace, req.params.id) : false;
      if (!duravel) await executorDoReq(req).executarMandato(req.params.id);
    }
    if (tipo === 'retomar') {
      const duravel = o.recuperarPendentes ? await o.recuperarPendentes(req.workspace) : false;
      if (!duravel) await executorDoReq(req).recuperarPendentes();
    }
    return detalhe(storeDoReq(req), req.params.id);
  }

  app.post<{ Params: { id: string }; Body: { versao?: unknown; motivo?: unknown } }>(
    '/api/autonomia/mandatos/:id/aprovar',
    { config: o.limiteEscrita ?? {} },
    tratar((req) => transicao(req, 'aprovar')),
  );
  app.post<{ Params: { id: string }; Body: { versao?: unknown; motivo?: unknown } }>(
    '/api/autonomia/mandatos/:id/pausar',
    { config: o.limiteEscrita ?? {} },
    tratar((req) => transicao(req, 'pausar')),
  );
  app.post<{ Params: { id: string }; Body: { versao?: unknown; motivo?: unknown } }>(
    '/api/autonomia/mandatos/:id/retomar',
    { config: o.limiteEscrita ?? {} },
    tratar((req) => transicao(req, 'retomar')),
  );
  app.post<{ Params: { id: string }; Body: { versao?: unknown; motivo?: unknown } }>(
    '/api/autonomia/mandatos/:id/revogar',
    { config: o.limiteEscrita ?? {} },
    tratar((req) => transicao(req, 'revogar')),
  );

  // Ordem explicita existe para teste e auditoria do motor: o servidor decide
  // permitir, aguardar, bloquear ou propor ampliacao. Nao ha caminho que pule
  // a decisao por declaracao do cliente.
  app.post<{ Params: { id: string }; Body: { ordem?: unknown } }>(
    '/api/autonomia/mandatos/:id/ordens',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      exigirNaoSeed(req);
      const ordem = ordemValidaHttp(req.body?.ordem);
      if (!ordem) throw new Recusa(400, 'ordem inválida', 'ordem_invalida');
      const resultado = await executorDoReq(req).processarOrdem(req.params.id, ordem);
      return { resultado, detalhe: await detalhe(storeDoReq(req), req.params.id) };
    }),
  );

  app.post<{ Params: { operacaoId: string } }>(
    '/api/autonomia/operacoes/:operacaoId/reconciliar',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      exigirNaoSeed(req);
      exigirAprovador(req);
      return { resultado: await executorDoReq(req).reconciliar(req.params.operacaoId) };
    }),
  );
}
