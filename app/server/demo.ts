// API server-side da demonstracao (spec 0020): a sessao cria um namespace
// canonico no banco, o cenario usa o mesmo motor interativo da harness e a
// unica borda substituida continua sendo a transportadora sintetica. O SMTP
// compartilhado escuta so em loopback e e explicitamente injetado na cobranca.

import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  analisarNamespaceDemo,
  criarNamespaceDemo,
  ehWorkspaceDemonstracao,
  ROTULO_SINTETICO_DEMO,
  type QuotaNamespaceDemo,
} from '../shared/namespaces.js';
import { criarDemonstracaoInterativa, type DemonstracaoInterativa } from '../harness/demo-interativa.js';
import { criarServidorSmtp, type ServidorSmtp } from '../harness/servidor-smtp.js';
import type { Db } from './db.js';
import { DemoStore, type SessaoDemo } from './demo-store.js';
import { ErroRequisicao } from './protecao.js';

const COOKIE_WS = 'foundry_ws';

function cookieSeguro(req: FastifyRequest): boolean {
  return String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0]?.trim() === 'https';
}

function definirCookieDemo(req: FastifyRequest, reply: FastifyReply, namespace: string): void {
  reply.header(
    'set-cookie',
    `${COOKIE_WS}=${namespace}; Path=/; HttpOnly; SameSite=Lax${cookieSeguro(req) ? '; Secure' : ''}`,
  );
}

function estadoSessao(sessao: SessaoDemo): Record<string, unknown> {
  return {
    seed: sessao.seed,
    geracao: sessao.geracao,
    consumo: sessao.consumo,
    substituidoPor: sessao.substituidoPor,
    criadoEm: sessao.criadoEm,
    atualizadoEm: sessao.atualizadoEm,
    sintetico: true,
    rotulo: ROTULO_SINTETICO_DEMO,
  };
}

function payloadSessao(sessao: SessaoDemo): Record<string, unknown> {
  return {
    namespace: sessao.namespace,
    rotulo: ROTULO_SINTETICO_DEMO,
    quota: sessao.quota,
    estado: estadoSessao(sessao),
    sintetico: true,
  };
}

function payloadCenario(sessao: SessaoDemo, demo: DemonstracaoInterativa): Record<string, unknown> {
  return {
    estado: {
      ...estadoSessao(sessao),
      cenario: demo.estado(),
    },
    proximaAcao: demo.proximaAcao(),
    sintetico: true,
    rotulo: ROTULO_SINTETICO_DEMO,
  };
}

export class DemoService {
  private readonly cenarios = new Map<string, DemonstracaoInterativa>();
  private readonly filas = new Map<string, Promise<unknown>>();
  private sink: Promise<ServidorSmtp> | null = null;

  constructor(
    private readonly db: Db,
    readonly sessoes: DemoStore,
  ) {}

  private obterSink(): Promise<ServidorSmtp> {
    this.sink ??= criarServidorSmtp({ porta: 0, host: '127.0.0.1' });
    return this.sink;
  }

  private async exclusivo<T>(namespace: string, fn: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(namespace) ?? Promise.resolve();
    const atual = anterior.catch(() => undefined).then(fn);
    const rastreada = atual.catch(() => undefined);
    this.filas.set(namespace, rastreada);
    try {
      return await atual;
    } finally {
      if (this.filas.get(namespace) === rastreada) this.filas.delete(namespace);
    }
  }

  async criarSessao(seed: string): Promise<SessaoDemo> {
    // A entropia impede que dois visitantes com a mesma seed humana compartilhem
    // ledger. O reset nao usa entropia nova: ele preserva raiz e incrementa g<N>.
    const namespace = criarNamespaceDemo(seed, 1, randomUUID());
    return this.sessoes.criar(namespace, seed);
  }

  async sessao(namespace: string): Promise<SessaoDemo | null> {
    if (!analisarNamespaceDemo(namespace).valido) return null;
    return this.sessoes.sessao(namespace);
  }

  async criarCenario(sessao: SessaoDemo): Promise<{ sessao: SessaoDemo; demo: DemonstracaoInterativa }> {
    return this.exclusivo(sessao.namespace, async () => {
      if (sessao.substituidoPor) throw new ErroRequisicao(409, 'sessao demo resetada; use a geracao nova');
      if (this.cenarios.has(sessao.namespace)) {
        throw new ErroRequisicao(409, 'cenario demo ja existe nesta sessao');
      }
      const demo = await criarDemonstracaoInterativa({
        seed: sessao.seed,
        namespace: sessao.namespace,
        db: this.db,
        smtpExterno: await this.obterSink(),
      });
      this.cenarios.set(sessao.namespace, demo);
      // Consumo observado no proprio ledger da demo. Nao e tempo nem custo real.
      const eventos = await demo.portas.projecao.eventos(demo.estado().pedidoId);
      let atual = await this.sessoes.consumir(sessao.namespace, 'documentos');
      if (eventos.length > 0) atual = await this.sessoes.consumir(sessao.namespace, 'eventos', eventos.length);
      return { sessao: atual, demo };
    });
  }

  async cenario(sessao: SessaoDemo): Promise<DemonstracaoInterativa | null> {
    return this.cenarios.get(sessao.namespace) ?? null;
  }

  async avancar(sessao: SessaoDemo): Promise<{
    sessao: SessaoDemo;
    demo: DemonstracaoInterativa;
    passo: NonNullable<Awaited<ReturnType<DemonstracaoInterativa['executarProxima']>>>;
  }> {
    return this.exclusivo(sessao.namespace, async () => {
      if (sessao.substituidoPor) throw new ErroRequisicao(409, 'sessao demo resetada; use a geracao nova');
      const demo = this.cenarios.get(sessao.namespace);
      if (!demo) throw new ErroRequisicao(404, 'cenario demo nao encontrado');
      const pedidoId = demo.estado().pedidoId;
      const antes = (await demo.portas.projecao.eventos(pedidoId)).length;
      const passo = await demo.executarProxima();
      if (!passo) throw new ErroRequisicao(409, 'cenario demo ja esta concluido');
      let atual = await this.sessoes.consumir(sessao.namespace, 'passos');
      const depois = (await demo.portas.projecao.eventos(pedidoId)).length;
      const novosEventos = Math.max(0, depois - antes);
      if (novosEventos > 0) atual = await this.sessoes.consumir(sessao.namespace, 'eventos', novosEventos);
      return { sessao: atual, demo, passo };
    });
  }

  async resetar(sessao: SessaoDemo): Promise<{ anterior: SessaoDemo; nova: SessaoDemo }> {
    return this.exclusivo(sessao.namespace, async () => {
      const anteriorDemo = this.cenarios.get(sessao.namespace);
      this.cenarios.delete(sessao.namespace);
      if (anteriorDemo) await anteriorDemo.encerrar();
      try {
        return await this.sessoes.resetar(sessao.namespace);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes('ja foi resetada')) throw new ErroRequisicao(409, 'sessao demo ja foi resetada');
        if (msg.includes('desconhecida')) throw new ErroRequisicao(403, 'sessao demo desconhecida');
        throw e;
      }
    });
  }

  async encerrar(): Promise<void> {
    await Promise.all([...this.cenarios.values()].map((demo) => demo.encerrar().catch(() => undefined)));
    this.cenarios.clear();
    if (this.sink) {
      const sink = await this.sink.catch(() => null);
      if (sink) await sink.encerrar();
      this.sink = null;
    }
  }
}

export function normalizarSeedDemo(body: unknown): string {
  const bruto = (body as { seed?: unknown } | undefined)?.seed;
  if (bruto === undefined || bruto === null || bruto === '') return 'visitante';
  if (typeof bruto !== 'string') throw new ErroRequisicao(400, 'seed deve ser texto');
  const seed = bruto.trim();
  if (!seed) return 'visitante';
  if (seed.length > 64) throw new ErroRequisicao(400, 'seed e longa demais');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u.test(seed)) {
    throw new ErroRequisicao(400, 'seed contem caracteres nao permitidos');
  }
  return seed;
}

async function sessaoDaRequisicao(service: DemoService, req: FastifyRequest): Promise<SessaoDemo> {
  const namespace = req.workspace;
  if (!ehWorkspaceDemonstracao(namespace) || !analisarNamespaceDemo(namespace).valido) {
    throw new ErroRequisicao(403, 'sessao demo ausente ou invalida');
  }
  const sessao = await service.sessao(namespace);
  if (!sessao) throw new ErroRequisicao(403, 'namespace demo nao foi criado pelo servidor');
  return sessao;
}

export function registrarRotasDemo(
  app: FastifyInstance,
  service: DemoService,
  limiteEscrita: Record<string, unknown>,
): void {
  const escrita = { config: limiteEscrita };
  app.post('/api/demo/sessoes', escrita, async (req, reply) => {
    const seed = normalizarSeedDemo(req.body);
    const sessao = await service.criarSessao(seed);
    definirCookieDemo(req, reply, sessao.namespace);
    return payloadSessao(sessao);
  });

  app.post('/api/demo/cenarios', escrita, async (req) => {
    const sessao = await sessaoDaRequisicao(service, req);
    const criado = await service.criarCenario(sessao);
    return payloadCenario(criado.sessao, criado.demo);
  });

  app.get('/api/demo/cenario', async (req) => {
    if (!ehWorkspaceDemonstracao(req.workspace) || !analisarNamespaceDemo(req.workspace).valido) {
      return { ausente: true, sintetico: true, rotulo: ROTULO_SINTETICO_DEMO };
    }
    const sessao = await service.sessao(req.workspace);
    if (!sessao) throw new ErroRequisicao(403, 'namespace demo nao foi criado pelo servidor');
    const demo = await service.cenario(sessao);
    if (!demo) return { ausente: true, sintetico: true, rotulo: ROTULO_SINTETICO_DEMO };
    return { ...payloadCenario(sessao, demo), passos: demo.estado().passos };
  });

  app.post('/api/demo/cenario/avancar', escrita, async (req) => {
    const sessao = await sessaoDaRequisicao(service, req);
    const r = await service.avancar(sessao);
    return {
      estado: {
        ...estadoSessao(r.sessao),
        cenario: r.demo.estado(),
      },
      proximaAcao: r.demo.proximaAcao(),
      passo: r.passo,
      sintetico: true,
      rotulo: ROTULO_SINTETICO_DEMO,
    };
  });

  app.post('/api/demo/reset', escrita, async (req, reply) => {
    const sessao = await sessaoDaRequisicao(service, req);
    const r = await service.resetar(sessao);
    definirCookieDemo(req, reply, r.nova.namespace);
    return {
      namespace: r.nova.namespace,
      estado: {
        ...estadoSessao(r.nova),
        geracaoAnterior: r.anterior.geracao,
        namespaceAnterior: r.anterior.namespace,
      },
      quota: r.nova.quota,
      rotulo: ROTULO_SINTETICO_DEMO,
      sintetico: true,
    };
  });
}

export type { QuotaNamespaceDemo };
