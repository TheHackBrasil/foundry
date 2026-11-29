// Rotas minimas de mandatos autonomos (spec 0024/0025). A UI nunca concede
// autoridade: criar proposta usa a sessao do workspace; aprovar, pausar,
// retomar e revogar exigem a credencial server-side de aprovador e a versao
// exata observada.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { validarDefinicaoMandato } from '../shared/mandate.js';
import { custoAutoritativoBrl, type OrdemEfeitoMandato } from '../shared/mandatePolicy.js';
import { bearerConfere } from './controle.js';
import { EffectExecutorMandato } from './effectExecutor.js';
import type { MandateStore } from './mandateStore.js';

export interface OpcoesRotasMandatos {
  store: MandateStore;
  executor?: EffectExecutorMandato;
  executorPara?: (store: MandateStore) => EffectExecutorMandato;
  // Quando o operador DBOS e lider, inicia a rodada duravel e devolve true.
  // False significa indisponivel.
  iniciarRodada?: (workspace: string, mandatoId: string) => Promise<boolean>;
  recuperarPendentes?: (workspace: string) => Promise<boolean>;
  // true quando existe lider duravel nesta instancia; usado para sinalizar o
  // modo de execucao na leitura, sem executar nada.
  duravelDisponivel?: () => boolean;
  // Fallback local (mesmo executor, fora do workflow duravel): so vale quando
  // explicitamente configurado para desenvolvimento/teste. Fora disso, sem
  // lider duravel nenhum efeito sai por replica ou instancia improvisada.
  fallbackLocalPermitido?: () => boolean;
  seedWs: string;
  token: string | null | undefined;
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

// O custo nao e entrada do cliente: vale a tabela autoritativa do servidor
// por acao e canal. Payload que insiste em custo divergente e recusado de
// forma explicita em vez de ser ignorado em silencio; payload sem custo ou
// com o valor exato da tabela segue normalmente.
function ordemValidaHttp(v: unknown): { ordem: OrdemEfeitoMandato } | { erro: string } | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o['acao'] !== 'solicitar_status' || o['canal'] !== 'email_loopback') return null;
  if (typeof o['pedidoId'] !== 'string' || typeof o['casoId'] !== 'string' || typeof o['destinatario'] !== 'string') return null;
  const custoTabela = custoAutoritativoBrl('solicitar_status', 'email_loopback');
  if (custoTabela === null) return null;
  if (o['custoEstimadoBrl'] !== undefined) {
    if (typeof o['custoEstimadoBrl'] !== 'number' || !Number.isFinite(o['custoEstimadoBrl'])) return null;
    if (Math.round(o['custoEstimadoBrl'] * 100) !== Math.round(custoTabela * 100)) return { erro: 'custo_divergente' };
  }
  // Episodio da identidade v2: preservado quando presente e validado no
  // mesmo charset do schema. Campo invalido e recusa explicita, nunca
  // descarte silencioso, porque a tupla autorizada depende dele.
  let episodio: string | undefined;
  if (o['episodio'] !== undefined) {
    if (typeof o['episodio'] !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(o['episodio'])) return { erro: 'episodio_invalido' };
    episodio = o['episodio'];
  }
  return {
    ordem: {
      acao: 'solicitar_status',
      canal: 'email_loopback',
      pedidoId: o['pedidoId'],
      casoId: o['casoId'],
      destinatario: o['destinatario'].toLowerCase(),
      ...(episodio !== undefined ? { episodio } : {}),
      custoEstimadoBrl: custoTabela,
      tentativa: 1,
    },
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
  // Decisao sobre mandato e sempre autenticada: a credencial de aprovador e
  // verificada no servidor em qualquer modo, inclusive demonstracao local. A
  // posse do cookie ou do workspace nunca concede capacidade (spec 0024, RF1);
  // a chave de aprovacao aberta do backoffice vale apenas para os planos
  // antigos do operador e nao se aplica aqui.
  const exigirAprovador = (req: FastifyRequest): void => {
    if (!bearerConfere(req.headers.authorization, o.token)) throw new Recusa(401, 'Credencial de aprovador ausente ou inválida.', 'credencial_invalida');
  };

  const modoExecucao = (): 'duravel' | 'local_degradado' | 'sem_executor' => {
    if (o.duravelDisponivel?.()) return 'duravel';
    if (o.fallbackLocalPermitido?.()) return 'local_degradado';
    return 'sem_executor';
  };

  async function detalhe(store: MandateStore, mandatoId: string): Promise<Record<string, unknown>> {
    const mandato = await store.obter(mandatoId);
    if (!mandato) throw new Recusa(404, 'mandato não encontrado');
    const [uso, intencoes, decisoes, transicoes, efeitos, vinculos] = await Promise.all([
      store.usoDoMandato(mandatoId),
      store.listarIntencoes(mandatoId),
      store.decisoes(mandatoId),
      store.transicoes(mandatoId),
      store.listarEfeitos(mandatoId),
      store.listarVinculos(mandatoId),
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
      vinculos,
      modoExecucao: modoExecucao(),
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
    // Aprovacao e retomada disparam a rodada completa: recuperacao das
    // pendencias mais replanejamento do escopo aprovado. Retomar so recuperar
    // pendencias deixaria parado o mandato pausado antes de qualquer reserva.
    // Sem lider duravel, o fallback local so executa quando explicitamente
    // configurado; fora disso nada sai por esta instancia.
    if (tipo === 'aprovar' || tipo === 'retomar') {
      const duravel = o.iniciarRodada ? await o.iniciarRodada(req.workspace, req.params.id) : false;
      if (!duravel && o.fallbackLocalPermitido?.()) {
        await executorDoReq(req).recuperarPendentes();
        await executorDoReq(req).executarMandato(req.params.id);
      }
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
  // A mesma fronteira de modo da aprovacao vale aqui: sem lider duravel e sem
  // fallback local explicitamente configurado, esta instancia nao pode
  // produzir efeito, entao a rota recusa antes de qualquer intencao. Replica
  // sem lideranca nunca executa como se fosse lider por esta rota.
  app.post<{ Params: { id: string }; Body: { ordem?: unknown } }>(
    '/api/autonomia/mandatos/:id/ordens',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      exigirNaoSeed(req);
      if (modoExecucao() === 'sem_executor') {
        throw new Recusa(503, 'Esta instância não tem executor de mandatos: sem líder durável e sem fallback local configurado. Nenhuma intenção ou efeito foi criado.', 'sem_executor');
      }
      const validada = ordemValidaHttp(req.body?.ordem);
      if (!validada) throw new Recusa(400, 'ordem inválida', 'ordem_invalida');
      if ('erro' in validada) {
        const mensagem = validada.erro === 'episodio_invalido' ? 'episodio inválido; use [A-Za-z0-9._-] de 1 a 64 caracteres' : 'O custo é definido no servidor por ação e canal; o valor informado diverge do autoritativo.';
        throw new Recusa(400, mensagem, validada.erro);
      }
      const resultado = await executorDoReq(req).processarOrdem(req.params.id, validada.ordem);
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
