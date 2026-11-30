import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ErroApi,
  MENSAGEM_COPIA_SEED_INDISPONIVEL,
  MENSAGEM_DEMO_LOTADA,
  autoForkPedidoNaSessao,
  carregarExemplosNaSessao,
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

describe('resolverConjuntosExemplo, carregarExemplosNaSessao e autoForkPedidoNaSessao', () => {
  it('resolve apenas o conjunto exato para seed conhecida e vazio para ID desconhecido ou chave de protótipo', () => {
    const conhecida = resolverConjuntosExemplo(PACKSUL_ID);
    expect(conhecida.usouFallback).toBe(false);
    expect(conhecida.conjuntos).toHaveLength(1);
    expect(conhecida.conjuntos[0]?.[0]?.arquivo).toBe('packsull-01-nfe.xml');

    const desconhecido = resolverConjuntosExemplo('99999900000000000000000000000000000000000001');
    expect(desconhecido.usouFallback).toBe(true);
    expect(desconhecido.conjuntos).toEqual([]);

    const proto = resolverConjuntosExemplo('toString');
    expect(proto.usouFallback).toBe(true);
    expect(proto.conjuntos).toEqual([]);

    const generico = resolverConjuntosExemplo(null);
    expect(generico.usouFallback).toBe(false);
    expect(generico.conjuntos[0]?.[0]?.arquivo).toBe('nfe-ok.xml');
    expect(generico.conjuntos[1]?.[0]?.arquivo).toBe('krona-01-nfe.xml');
  });

  it('recusa auto-fork sem gravar outro pedido quando o ID alvo não está no mapa da seed', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await autoForkPedidoNaSessao('99999900000000000000000000000000000000000001');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res).toEqual({
      pedidoId: null,
      enviados: 0,
      falhas: [MENSAGEM_COPIA_SEED_INDISPONIVEL],
      usouFallback: true,
      mensagemErro: MENSAGEM_COPIA_SEED_INDISPONIVEL,
    });
  });

  it('recusa auto-fork sem trocar para exemplos genéricos quando os arquivos da seed dão 404', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        return new Response(null, { status: 404 });
      }),
    );

    const res = await autoForkPedidoNaSessao(KRONA_ID);
    expect(res.pedidoId).toBeNull();
    expect(res.enviados).toBe(0);
    expect(res.usouFallback).toBe(true);
    expect(res.mensagemErro).toBe(MENSAGEM_COPIA_SEED_INDISPONIVEL);
    expect(urls.every((u) => u.startsWith('/exemplos/krona-'))).toBe(true);
    expect(urls).not.toContain('/exemplos/nfe-ok.xml');
  });

  it('recusa devolver pedidoId divergente quando o servidor devolve outro pedido durante auto-fork', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/exemplos/')) return new Response('<xml/>', { status: 200 });
        if (url === '/api/ingest') return respJson(200, { pedidoId: 'outro-pedido-diferente', eventos: 2 });
        return new Response(null, { status: 404 });
      }),
    );

    const res = await autoForkPedidoNaSessao(KRONA_ID);
    expect(res.pedidoId).toBeNull();
    expect(res.enviados).toBe(0);
    expect(res.usouFallback).toBe(true);
    expect(res.mensagemErro).toBe(MENSAGEM_COPIA_SEED_INDISPONIVEL);
  });

  it('devolve o pedidoId alvo quando o auto-fork cria exatamente o mesmo pedido da seed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/exemplos/krona-')) return new Response('<xml/>', { status: 200 });
        if (url === '/api/ingest') return respJson(200, { pedidoId: KRONA_ID, eventos: 2 });
        return new Response(null, { status: 404 });
      }),
    );

    const res = await autoForkPedidoNaSessao(KRONA_ID);
    expect(res.pedidoId).toBe(KRONA_ID);
    expect(res.enviados).toBe(3);
    expect(res.usouFallback).toBe(false);
  });

  it('carregarExemplosNaSessao degrada para conjunto Krona quando exemplos genéricos dão 404', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url === '/exemplos/nfe-ok.xml' || url === '/exemplos/cte-ok.xml' || url === '/exemplos/planilha.csv') {
          return new Response(null, { status: 404 });
        }
        if (url.startsWith('/exemplos/krona-')) return new Response('<xml/>', { status: 200 });
        if (url === '/api/ingest') return respJson(200, { pedidoId: KRONA_ID, eventos: 3 });
        return new Response(null, { status: 404 });
      }),
    );

    const res = await carregarExemplosNaSessao();
    expect(res.enviados).toBe(3);
    expect(res.pedidoId).toBe(KRONA_ID);
    expect(res.usouFallback).toBe(true);
    expect(urls).toContain('/exemplos/krona-01-nfe.xml');
  });

  it('interrompe na primeira resposta HTTP 429 sem disparar os arquivos restantes nem fallback', async () => {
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
      const res = await autoForkPedidoNaSessao(KRONA_ID);
      expect(chamadasIngest).toHaveLength(1);
      expect(res.enviados).toBe(0);
      expect(res.pedidoId).toBeNull();
      expect(res.statusErro).toBe(429);
      expect(res.mensagemErro).toContain('demonstração está lotada');
      expect(avisos).toHaveLength(1);
    } finally {
      cancelar();
    }
  });

  it('interrompe na primeira resposta HTTP 507 sem disparar os arquivos restantes nem conjunto de fallback', async () => {
    const avisos429: string[] = [];
    const cancelar = inscreverLimiteDemo((m) => avisos429.push(m));
    const chamadasIngest: number[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/exemplos/')) return new Response('<xml/>', { status: 200 });
        if (url === '/api/ingest') {
          chamadasIngest.push(1);
          return respJson(507, {
            erro: 'A demonstração atingiu o limite de armazenamento e está só para leitura.',
          });
        }
        return new Response(null, { status: 404 });
      }),
    );

    try {
      const res = await carregarExemplosNaSessao();
      expect(chamadasIngest).toHaveLength(1);
      expect(res.enviados).toBe(0);
      expect(res.pedidoId).toBeNull();
      expect(res.statusErro).toBe(507);
      expect(res.mensagemErro).toContain('limite de armazenamento');
      expect(avisos429).toEqual([]);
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
