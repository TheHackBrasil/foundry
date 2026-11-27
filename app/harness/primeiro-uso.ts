// Primeiro uso real local (spec 0020, T024): sobe o app Fastify real com
// PGlite, fala por HTTP em loopback e executa upload, cadastro de contato,
// revisao ambigua e primeira excecao. Nao usa SMTP externo, IMAP externo,
// telefone, DNS ou LLM.

import type { FastifyInstance } from 'fastify';
import { configDoEnv } from '../server/config.js';
import { createLiteDb } from '../server/db.js';
import { buildServer } from '../server/index.js';
import type { AlvoOperador } from '../operador/index.js';
import type { Caso, ItemRevisao } from '../shared/model.js';
import { analisarNamespaceDemo } from '../shared/namespaces.js';
import { criarInsumosPrimeiroUso, type InsumosPrimeiroUso } from './insumos-primeiro-uso.js';

export interface AppPrimeiroUso {
  app: FastifyInstance;
  baseUrl: string;
  encerrar(): Promise<void>;
}

// Mesmo se o shell tiver OPERADOR_ATIVO ou credenciais Retell, a prova de
// primeiro uso nao pode ligar canais reais. Injetar o alvo inerte tambem faz
// buildServer pular configRetellDoEnv e o webhook externo.
const OPERADOR_INERTE: AlvoOperador = {
  fluxo: () => null,
  habilitado: () => false,
  entradaDoCaso: () => {
    throw new Error('operador inerte da prova de primeiro uso nao abre fluxo');
  },
};

/** Sobe o servidor real em loopback com banco PGlite isolado do processo. */
export async function iniciarAppPrimeiroUso(): Promise<AppPrimeiroUso> {
  const db = await createLiteDb();
  const { app } = await buildServer(db, {
    config: configDoEnv({}),
    operador: OPERADOR_INERTE,
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const endereco = app.server.address();
  if (!endereco || typeof endereco === 'string') throw new Error('servidor de primeiro uso sem porta loopback');
  return {
    app,
    baseUrl: `http://127.0.0.1:${endereco.port}`,
    async encerrar() {
      await app.close();
    },
  };
}

interface RespostaHttp {
  status: number;
  corpo: unknown;
}

function setCookies(res: Response): string[] {
  const comLista = res.headers as Headers & { getSetCookie?: () => string[] };
  const lista = comLista.getSetCookie?.();
  if (lista && lista.length > 0) return lista;
  const unico = res.headers.get('set-cookie');
  return unico ? [unico] : [];
}

export interface ClientePrimeiroUso {
  criarSessaoDemo(seed: string): Promise<RespostaHttp>;
  upload(nome: string, conteudo: Buffer): Promise<RespostaHttp>;
  putContato(contato: InsumosPrimeiroUso['contatoTransportadora']): Promise<RespostaHttp>;
  getPedido(pedidoId: string): Promise<RespostaHttp>;
  getRevisao(): Promise<RespostaHttp>;
  decidirRevisao(id: number, status: 'aprovado' | 'descartado'): Promise<RespostaHttp>;
  getCasos(): Promise<RespostaHttp>;
  workspaceId(): string | null;
}

/** Cliente HTTP da prova. Guarda so o cookie local emitido pela app. */
export function criarClientePrimeiroUso(baseUrl: string): ClientePrimeiroUso {
  let cookie: string | null = null;
  const requisitar = async (caminho: string, init: RequestInit): Promise<RespostaHttp> => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    const res = await fetch(`${baseUrl}${caminho}`, { ...init, headers });
    const novos = setCookies(res);
    const sessao = novos.find((v) => v.startsWith('foundry_ws='));
    if (sessao) cookie = sessao.split(';', 1)[0] ?? null;
    let corpo: unknown = null;
    try {
      corpo = await res.json();
    } catch {
      corpo = null;
    }
    return { status: res.status, corpo };
  };
  return {
    criarSessaoDemo(seed: string) {
      return requisitar('/api/demo/sessoes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seed }),
      });
    },
    async upload(nome: string, conteudo: Buffer) {
      const form = new FormData();
      form.append('arquivo', new Blob([new Uint8Array(conteudo)], { type: 'application/octet-stream' }), nome);
      return requisitar('/api/ingest', { method: 'POST', body: form });
    },
    putContato(contato: InsumosPrimeiroUso['contatoTransportadora']) {
      return requisitar('/api/contatos', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(contato),
      });
    },
    getPedido(pedidoId: string) {
      return requisitar(`/api/pedidos/${pedidoId}`, { method: 'GET' });
    },
    getRevisao() {
      return requisitar('/api/revisao', { method: 'GET' });
    },
    decidirRevisao(id: number, status: 'aprovado' | 'descartado') {
      return requisitar(`/api/revisao/${id}/decisao`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
    },
    getCasos() {
      return requisitar('/api/casos', { method: 'GET' });
    },
    workspaceId() {
      return cookie?.split('=', 2)[1] ?? null;
    },
  };
}

function exigirStatus(r: RespostaHttp, esperado: number, passo: string): void {
  if (r.status !== esperado) {
    throw new Error(`${passo}: HTTP ${r.status}, esperado ${esperado}; corpo=${JSON.stringify(r.corpo)}`);
  }
}

export interface ResultadoPrimeiroUso {
  ok: boolean;
  sintetico: true;
  workspaceIsolado: boolean;
  uploadNfe: { pedidoId: string; eventos: number };
  contato: { destino: string; fonte: 'manual' };
  revisaoAmbigua: { revisaoId: number; motivo: string; decisao: 'descartado' };
  primeiraExcecao: { casoId: string; campo: string; status: string };
  reingestaoNfe: { eventos: number; semDuplicacao: boolean };
  evidencias: Record<string, unknown>;
}

/** Executa a trilha por HTTP e devolve evidencias estruturadas. */
export async function executarPrimeiroUsoReal(
  cliente: ClientePrimeiroUso,
  insumos: InsumosPrimeiroUso = criarInsumosPrimeiroUso(),
): Promise<ResultadoPrimeiroUso> {
  const sessao = await cliente.criarSessaoDemo('primeiro-uso');
  exigirStatus(sessao, 200, 'criacao da sessao demo');
  const namespace = String((sessao.corpo as { namespace?: unknown } | null)?.namespace ?? '');
  if (!analisarNamespaceDemo(namespace).valido) throw new Error(`sessao demo invalida: ${JSON.stringify(sessao.corpo)}`);

  const upload1 = await cliente.upload(insumos.nfe.nome, insumos.nfe.conteudo);
  exigirStatus(upload1, 200, 'upload NF-e');
  const pedidoId = insumos.nfe.chave;

  const detalhe = await cliente.getPedido(pedidoId);
  exigirStatus(detalhe, 200, 'consulta do pedido');

  const contato = await cliente.putContato(insumos.contatoTransportadora);
  exigirStatus(contato, 200, 'cadastro da transportadora');
  if ((contato.corpo as { fonte?: unknown } | null)?.fonte !== 'manual') {
    throw new Error(`contato da transportadora sem fonte manual: ${JSON.stringify(contato.corpo)}`);
  }

  const orfao = await cliente.upload(insumos.cteSemReferencia.nome, insumos.cteSemReferencia.conteudo);
  exigirStatus(orfao, 200, 'upload CT-e sem referencia');
  const fila = await cliente.getRevisao();
  exigirStatus(fila, 200, 'leitura da revisao');
  const itens = ((fila.corpo as { itens?: unknown } | null)?.itens ?? []) as ItemRevisao[];
  const ambiguo = itens.find((item) =>
    item.motivo === 'pedido_desconhecido' &&
    (item.payload['pedidoId'] === insumos.cteSemReferencia.chave || item.origem === insumos.cteSemReferencia.nome),
  );
  if (!ambiguo) throw new Error('CT-e sem referencia nao apareceu como revisao pedido_desconhecido');
  const descarte = await cliente.decidirRevisao(ambiguo.id, 'descartado');
  exigirStatus(descarte, 200, 'descarte da revisao ambigua');

  const referenciado = await cliente.upload(insumos.cteReferenciado.nome, insumos.cteReferenciado.conteudo);
  exigirStatus(referenciado, 200, 'upload CT-e referenciado');
  const casosResp = await cliente.getCasos();
  exigirStatus(casosResp, 200, 'leitura de casos');
  const casos = ((casosResp.corpo as { casos?: unknown } | null)?.casos ?? []) as Caso[];
  const excecao = casos.find((caso) =>
    caso.pedidoId === pedidoId &&
    caso.origem === 'divergencia' &&
    caso.status !== 'resolvido' &&
    (caso.divergencia?.campo === 'volumes' || caso.divergencia?.campo === 'pesoTotal'),
  );
  if (!excecao?.divergencia) throw new Error('CT-e referenciado nao abriu a primeira excecao de divergencia');

  const casosAntes = casos.length;
  const repetido = await cliente.upload(insumos.nfe.nome, insumos.nfe.conteudo);
  exigirStatus(repetido, 200, 'reingestao da mesma NF-e');
  const eventosRepetidos = Number((repetido.corpo as { eventos?: unknown } | null)?.eventos ?? -1);
  const casosDepoisResp = await cliente.getCasos();
  exigirStatus(casosDepoisResp, 200, 'leitura de casos apos reingestao');
  const casosDepois = ((casosDepoisResp.corpo as { casos?: unknown } | null)?.casos ?? []) as Caso[];

  const resultado: ResultadoPrimeiroUso = {
    ok: eventosRepetidos === 0 && casosDepois.length === casosAntes,
    sintetico: true,
    workspaceIsolado: cliente.workspaceId() === namespace && analisarNamespaceDemo(cliente.workspaceId() ?? '').valido,
    uploadNfe: {
      pedidoId,
      eventos: Number((upload1.corpo as { eventos?: unknown } | null)?.eventos ?? 0),
    },
    contato: { destino: insumos.contatoTransportadora.destino, fonte: 'manual' },
    revisaoAmbigua: { revisaoId: ambiguo.id, motivo: ambiguo.motivo, decisao: 'descartado' },
    primeiraExcecao: {
      casoId: excecao.id,
      campo: excecao.divergencia.campo,
      status: excecao.status,
    },
    reingestaoNfe: { eventos: eventosRepetidos, semDuplicacao: eventosRepetidos === 0 && casosDepois.length === casosAntes },
    evidencias: {
      sessaoDemo: sessao.corpo,
      detalhePedido: detalhe.corpo,
      respostaContato: contato.corpo,
      revisaoOrfao: { id: ambiguo.id, origem: ambiguo.origem },
      uploadOrfao: orfao.corpo,
      uploadReferenciado: referenciado.corpo,
      excecao,
    },
  };
  if (!resultado.ok) throw new Error(`primeiro uso incompleto: ${JSON.stringify(resultado)}`);
  return resultado;
}
