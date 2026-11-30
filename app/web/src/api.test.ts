import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ErroApi,
  MENSAGEM_DEMO_LOTADA,
  autoForkPedidoNaSessao,
  deduplicarPedidos,
  enviarArquivo,
  formatarErroLimite429,
  inscreverLimiteDemo,
  listarPedidos,
  obterEstadoDemo,
  ordenarPedidosOperacionais,
  resolverConjuntosExemplo,
  type PedidoResumo,
} from './api.ts';

const KRONA_ID = '35260211222333000181550010000048211000004821';
const PACKSUL_ID = '35260244555666000192550010000073101000007310';

const pedido = (id: string, extra: Partial<PedidoResumo> = {}): PedidoResumo => ({
  pedidoId: id,
  totalEventos: 4,
  criadoEm: '2026-11-20T10:00:00Z',
  ultimoEm: '2026-11-20T12:00:00Z',
  ...extra,
});

function respJson(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ordenarPedidosOperacionais e deduplicarPedidos', () => {
  it('ordena por sessão e relevância operacional mesmo quando o corpus muda e Krona/Packsul não existem', () => {
    const lista = [
      pedido('novo-sem-desvio', { divergencias: 0, atrasoDias: 0, ultimoEm: '2026-11-29T18:00:00Z' }),
      pedido('novo-com-atraso', { divergencias: 1, atrasoDias: 3, ultimoEm: '2026-11-29T10:00:00Z' }),
      pedido('novo-com-mais-desvios', { divergencias: 4, atrasoDias: 1, ultimoEm: '2026-11-29T09:00:00Z' }),
      pedido('sessao-visitante', { daSessao: true, divergencias: 0, ultimoEm: '2026-11-28T08:00:00Z' }),
    ];

    const ordenados = ordenarPedidosOperacionais(lista);
    expect(ordenados.map((p) => p.pedidoId)).toEqual([
      'sessao-visitante',
      'novo-com-mais-desvios',
      'novo-com-atraso',
      'novo-sem-desvio',
    ]);
  });

  it('tolera campos opcionais ausentes sem lançar exceção', () => {
    const lista = [
      { ...pedido('b'), ultimoEm: '' },
      { ...pedido('a'), ultimoEm: '' },
    ];
    expect(ordenarPedidosOperacionais(lista).map((p) => p.pedidoId)).toEqual(['a', 'b']);
  });

  it('desempata a favor da seed Krona apenas quando os critérios operacionais empatam', () => {
    const lista = [
      pedido(PACKSUL_ID, { divergencias: 0, ultimoEm: '2026-11-29T15:00:00Z' }),
      pedido(KRONA_ID, { divergencias: 0, ultimoEm: '2026-11-29T10:00:00Z' }),
    ];
    expect(ordenarPedidosOperacionais(lista)[0]?.pedidoId).toBe(KRONA_ID);
  });

  it('deduplicarPedidos ignora entradas malformadas e prioriza a cópia da sessão', () => {
    const malformado = { pedidoId: '  ', totalEventos: 1, criadoEm: '', ultimoEm: '' } as PedidoResumo;
    const seed = pedido('p-1', { workspaceId: 'seed' });
    const sessao = pedido('p-1', { workspaceId: 'ws-1', totalEventos: 9 });

    const res = deduplicarPedidos([malformado, seed, sessao], 'ws-1');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ pedidoId: 'p-1', daSessao: true, totalEventos: 9 });
  });

  it('listarPedidos degrada para lista vazia quando o corpo não traz array pedidos', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respJson(200, {})));
    await expect(listarPedidos()).resolves.toEqual([]);
  });
});

describe('resolverConjuntosExemplo e autoForkPedidoNaSessao', () => {
  it('resolve seed conhecida primeiro e mantém exemplos genéricos como fallback', () => {
    const r = resolverConjuntosExemplo(PACKSUL_ID);
    expect(r.usouFallback).toBe(false);
    expect(r.conjuntos[0]?.[0]?.arquivo).toBe('packsull-01-nfe.xml');
    expect(r.conjuntos[1]?.[0]?.arquivo).toBe('nfe-ok.xml');
  });

  it('usa exemplos genéricos quando o corpus muda e rejeita chaves do Object.prototype', () => {
    const desconhecido = resolverConjuntosExemplo('99999900000000000000000000000000000000000001');
    expect(desconhecido.usouFallback).toBe(true);
    expect(desconhecido.conjuntos[0]?.[0]?.arquivo).toBe('nfe-ok.xml');

    const proto = resolverConjuntosExemplo('toString');
    expect(proto.usouFallback).toBe(true);
    expect(proto.conjuntos[0]?.[0]?.arquivo).toBe('nfe-ok.xml');
  });

  it('degrada para exemplos genéricos quando os arquivos da seed não existem mais (404)', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.startsWith('/exemplos/krona-')) return new Response(null, { status: 404 });
        if (url.startsWith('/exemplos/')) return new Response('<xml/>', { status: 200 });
        if (url === '/api/ingest') return respJson(200, { pedidoId: 'pedido-generico', eventos: 3 });
        return new Response(null, { status: 404 });
      }),
    );

    const res = await autoForkPedidoNaSessao(KRONA_ID);
    expect(res.enviados).toBe(3);
    expect(res.pedidoId).toBe('pedido-generico');
    expect(res.usouFallback).toBe(true);
    expect(urls).toContain('/exemplos/nfe-ok.xml');
  });

  it('interrompe na primeira resposta HTTP 429 sem disparar os arquivos restantes nem o conjunto de fallback', async () => {
    const avisos: string[] = [];
    const cancelar = inscreverLimiteDemo((m) => avisos.push(m));
    const chamadasIngest: number[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/exemplos/')) return new Response('<xml/>', { status: 200 });
        if (url === '/api/ingest') {
          chamadasIngest.push(1);
          return respJson(429, {
            erro: 'A demonstração está lotada agora: muitas sessões de teste foram criadas.',
          });
        }
        return new Response(null, { status: 404 });
      }),
    );

    try {
      const res = await autoForkPedidoNaSessao('pedido-novo-no-corpus');
      expect(chamadasIngest).toHaveLength(1);
      expect(res.enviados).toBe(0);
      expect(res.statusErro).toBe(429);
      expect(res.mensagemErro).toContain('demonstração está lotada');
      expect(avisos).toHaveLength(1);
    } finally {
      cancelar();
    }
  });
});

describe('obterEstadoDemo e tratamento de HTTP 429', () => {
  it('lê { escritaDesabilitada: boolean } em GET /api/demo/estado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respJson(200, { escritaDesabilitada: true })));
    await expect(obterEstadoDemo()).resolves.toEqual({ escritaDesabilitada: true });

    vi.stubGlobal('fetch', vi.fn(async () => respJson(200, { escritaDesabilitada: false })));
    await expect(obterEstadoDemo()).resolves.toEqual({ escritaDesabilitada: false });
  });

  it('trata 404, payload inválido e erro de rede silenciosamente como null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    await expect(obterEstadoDemo()).resolves.toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => respJson(200, { ok: true })));
    await expect(obterEstadoDemo()).resolves.toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    await expect(obterEstadoDemo()).resolves.toBeNull();
  });

  it('usa mensagem amigável de demonstração lotada em 429 vazio e notifica ouvintes', async () => {
    const avisos: string[] = [];
    const cancelar = inscreverLimiteDemo((m) => avisos.push(m));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 429 })));

    try {
      const arquivo = new File(['<xml/>'], 'teste.xml', { type: 'application/xml' });
      await expect(enviarArquivo(arquivo)).rejects.toMatchObject({
        name: 'ErroApi',
        status: 429,
        message: MENSAGEM_DEMO_LOTADA,
      } satisfies Partial<ErroApi>);
      expect(avisos).toEqual([MENSAGEM_DEMO_LOTADA]);
      expect(formatarErroLimite429('   ')).toBe(MENSAGEM_DEMO_LOTADA);
    } finally {
      cancelar();
    }
  });
});
