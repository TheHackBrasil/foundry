// Canal portal do operador (spec 0021, T141): o adaptador dirige um agente
// de navegador — login, consulta da nota, leitura do status, comprovante e
// captura — e devolve a leitura ao fluxo. Os testes de orquestracao rodam
// com navegador falso; o E2E sobe o portal simulado do harness e o Chrome
// real quando ele existe na maquina (sem Chrome, pula — o canal falha
// fechado em producao do mesmo jeito).

import { describe, expect, it } from 'vitest';
import { criarPortalSimulado, SENHA_PORTAL_TESTE, USUARIO_PORTAL_TESTE, type PortalSimulado } from '../../harness/portal.js';
import {
  camposDaPaginaPortal,
  chromeEncontrado,
  configPortalDoEnv,
  credencialPara,
  credenciaisDoEnv,
  criarCanalPortal,
  hostPermitido,
  lancarChromeReal,
  sanearTextoPortal,
  validarUrlPortal,
  type LancarNavegador,
  type Navegador,
  type PaginaNavegador,
} from './portal.js';
import type { PedidoEnvio } from '../fluxo/caso.js';

const CHAVE = '35261199999999000199550010000048211000004821';
const CHAVE_EFEITO = 'f'.repeat(64);

const pedido = (destino = 'http://127.0.0.1:9/portal/login'): PedidoEnvio => ({
  chave: CHAVE_EFEITO,
  canal: 'portal',
  workspace: 'ws-teste',
  pedidoId: CHAVE,
  casoId: 'caso-1',
  contatoId: 7,
  destino,
});

// --- Navegador falso ---------------------------------------------------------
// Roteiro de paginas: por url, os elementos (data-testid/inputs) e para
// onde cada clique navega. Bastante para a orquestracao do adaptador.

interface ElementoFalso {
  texto?: string;
  attrs?: Record<string, string>;
}
interface PaginaFalsa {
  url: string;
  elementos: Record<string, ElementoFalso>;
  aoClicar: Record<string, string>;
}
type RoteiroFalso = Record<string, { elementos?: Record<string, ElementoFalso>; aoClicar?: Record<string, string> }>;

function navegadorDeRoteiro(roteiro: RoteiroFalso, downloads: Record<string, Buffer> = {}): LancarNavegador {
  return async () => {
    const navegador: Navegador = {
      novoContexto: async () => ({
        novaPagina: async () => paginaDeRoteiro(roteiro, downloads),
        fechar: async () => undefined,
      }),
      fechar: async () => undefined,
    };
    return navegador;
  };
}

function paginaDeRoteiro(roteiro: RoteiroFalso, downloads: Record<string, Buffer>): PaginaNavegador {
  const estado: PaginaFalsa = { url: 'about:blank', elementos: {}, aoClicar: {} };
  const carregar = (url: string): void => {
    estado.url = url;
    const p = roteiro[url];
    estado.elementos = p?.elementos ?? {};
    estado.aoClicar = p?.aoClicar ?? {};
  };
  return {
    url: () => estado.url,
    irPara: async (u) => carregar(u),
    preencher: async (seletor) => {
      if (!(seletor in estado.elementos)) throw new Error(`campo ausente: ${seletor}`);
    },
    clicar: async (seletor) => {
      const proxima = estado.aoClicar[seletor];
      if (!proxima) throw new Error(`botao sem rota: ${seletor}`);
      carregar(proxima);
    },
    existe: async (seletor) => seletor in estado.elementos,
    esperarUmDe: async (seletores) => seletores.find((s) => s in estado.elementos) ?? null,
    texto: async (seletor) => estado.elementos[seletor]?.texto ?? null,
    atributo: async (seletor, nome) => estado.elementos[seletor]?.attrs?.[nome] ?? null,
    captura: async () => Buffer.from('png-falso'),
    baixar: async (u) => {
      const corpo = downloads[u];
      return corpo ? { status: 200, corpo } : { status: 404, corpo: Buffer.alloc(0) };
    },
    fechar: async () => undefined,
  };
}

// Portal completo no roteiro: login -> consulta -> status -> comprovante.
const PORTAL_OK: RoteiroFalso = {
  'http://portal.test/login': {
    elementos: {
      '[data-testid="usuario"]': {},
      '[data-testid="senha"]': {},
      '[data-testid="entrar"]': {},
    },
    aoClicar: { '[data-testid="entrar"]': 'http://portal.test/consulta' },
  },
  'http://portal.test/consulta': {
    elementos: {
      '[data-testid="nota"]': {},
      '[data-testid="consultar"]': {},
    },
    aoClicar: { '[data-testid="consultar"]': `http://portal.test/status?nota=${CHAVE}` },
  },
  [`http://portal.test/status?nota=${CHAVE}`]: {
    elementos: {
      '[data-testid="status"]': { texto: 'em transito', attrs: { 'data-valor': 'em_transito' } },
      '[data-testid="previsao"]': { texto: '30/11/2026', attrs: { 'data-valor': '2026-11-30' } },
      '[data-testid="local"]': { texto: 'patio de Cajamar' },
      '[data-testid="ressalva"]': { texto: 'chuva na serra (teste)' },
      '[data-testid="comprovante"]': { attrs: { href: '/comprovante?nota=' + CHAVE } },
    },
    aoClicar: {},
  },
};

const opcoesBase = {
  credenciais: { '*': { usuario: 'u', senha: 's' } },
  timeoutMs: 5_000,
};

describe('config do canal portal (env)', () => {
  it('desligado sem OPERADOR_PORTAL_ATIVO=1, independente das outras envs', () => {
    expect(configPortalDoEnv({})).toBeNull();
    expect(configPortalDoEnv({ OPERADOR_PORTAL_ATIVO: '0', OPERADOR_PORTAL_CREDENCIAIS: '{"*":{"usuario":"u","senha":"s"}}' })).toBeNull();
  });

  it('ativo: le timeout, hosts e credenciais JSON', () => {
    const c = configPortalDoEnv({
      OPERADOR_PORTAL_ATIVO: '1',
      OPERADOR_PORTAL_TIMEOUT_MS: '15000',
      OPERADOR_PORTAL_HOSTS: 'Portal.Transp.BR, outro.host.dev ',
      OPERADOR_PORTAL_CREDENCIAIS: '{"7":{"usuario":"ana","senha":"x"},"*":{"usuario":"g","senha":"y"},"ruim":{"usuario":""}}',
    });
    expect(c).not.toBeNull();
    expect(c!.timeoutMs).toBe(15_000);
    expect(c!.hostsPermitidos).toEqual(['portal.transp.br', 'outro.host.dev']);
    expect(c!.credenciais).toEqual({ '7': { usuario: 'ana', senha: 'x' }, '*': { usuario: 'g', senha: 'y' } });
  });

  it('credenciais: JSON invalido vira mapa vazio; id de contato e curinga', () => {
    expect(credenciaisDoEnv('nao-json')).toEqual({});
    expect(credenciaisDoEnv('[]')).toEqual({});
    const m = credenciaisDoEnv('{"7":{"usuario":"a","senha":"b"},"*":{"usuario":"g","senha":"h"}}');
    expect(credencialPara(m, 7)).toEqual({ usuario: 'a', senha: 'b' });
    expect(credencialPara(m, 99)).toEqual({ usuario: 'g', senha: 'h' });
    expect(credencialPara({}, 7)).toBeNull();
  });
});

describe('url e allowlist do portal', () => {
  it('aceita http e https, recusa o resto e credencial embutida', () => {
    expect(validarUrlPortal('http://portal.t/x').ok).toBe(true);
    expect(validarUrlPortal('https://portal.t/x').ok).toBe(true);
    expect(validarUrlPortal('ftp://portal.t').ok).toBe(false);
    expect(validarUrlPortal('file:///etc/passwd').ok).toBe(false);
    expect(validarUrlPortal('http://u:s@portal.t').ok).toBe(false);
    expect(validarUrlPortal('nao-url')).toEqual({ ok: false, motivo: 'url_invalida' });
  });

  it('localhost sempre vale; o resto so na lista', () => {
    expect(hostPermitido('127.0.0.1', [])).toBe(true);
    expect(hostPermitido('LOCALHOST', [])).toBe(true);
    expect(hostPermitido('portal.transp.br', ['portal.transp.br'])).toBe(true);
    expect(hostPermitido('evil.example', ['portal.transp.br'])).toBe(false);
    expect(hostPermitido('sub.portal.transp.br', ['portal.transp.br'])).toBe(false);
  });
});

describe('leitura da pagina de status', () => {
  it('prefere data-valor e cai para o texto; ausente fica ausente', async () => {
    const pagina = paginaDeRoteiro({
      'http://x/s': {
        elementos: {
          '[data-testid="status"]': { texto: 'EM TRANSITO', attrs: { 'data-valor': 'em_transito' } },
          '[data-testid="previsao"]': { texto: '30/11/2026' },
          '[data-testid="volumes"]': { texto: '12' },
          '[data-testid="ressalva"]': { texto: 'chuva na serra (teste)' },
        },
      },
    }, {});
    await pagina.irPara('http://x/s');
    const r = await camposDaPaginaPortal(pagina);
    expect(r.campos).toEqual({ status: 'em_transito', previsaoEntrega: '2026-11-30', volumes: 12 });
    expect(r.ressalva).toBe('chuva na serra (teste)');
  });

  it('texto humano vira enum: atraso -> atrasada, entregue -> entregue', async () => {
    const pagina = paginaDeRoteiro({ 'http://x/s': { elementos: { '[data-testid="status"]': { texto: 'Em atraso por chuva' } } } }, {});
    await pagina.irPara('http://x/s');
    expect((await camposDaPaginaPortal(pagina)).campos.status).toBe('atrasada');
    const p2 = paginaDeRoteiro({ 'http://x/s': { elementos: { '[data-testid="status"]': { texto: 'ENTREGUE' } } } }, {});
    await p2.irPara('http://x/s');
    expect((await camposDaPaginaPortal(p2)).campos.status).toBe('entregue');
  });

  it('sanearTextoPortal corta controle e limita o tamanho', () => {
    expect(sanearTextoPortal('  texto   com\nespacos ')).toBe('texto com espacos');
    expect(sanearTextoPortal(null)).toBe('');
    expect(sanearTextoPortal('x'.repeat(500))).toHaveLength(160);
  });
});

describe('enviar do adaptador (navegador falso)', () => {
  const evidencias = new Map<string, { tipo: string; conteudo: Buffer }>();
  const guardar = async (_ws: string, hash: string, tipo: string, conteudo: Buffer): Promise<void> => {
    evidencias.set(hash, { tipo, conteudo });
  };

  it('recusa rapida: canal errado, url invalida, sem credencial, sem navegador', async () => {
    const ad = criarCanalPortal({ ...opcoesBase, lancar: navegadorDeRoteiro(PORTAL_OK) });
    expect(await ad.enviar({ ...pedido(), canal: 'email' })).toEqual({ status: 'recusado', motivo: 'canal_incompativel' });
    expect(await ad.enviar(pedido('javascript:alert(1)'))).toEqual({ status: 'recusado', motivo: 'protocolo_invalido' });
    const semCred = criarCanalPortal({ ...opcoesBase, credenciais: {}, lancar: navegadorDeRoteiro(PORTAL_OK) });
    expect(await semCred.enviar(pedido('http://portal.test/login'))).toEqual({ status: 'recusado', motivo: 'sem_credencial' });
    const semNav = criarCanalPortal({ ...opcoesBase, lancar: async () => null });
    expect(await semNav.enviar(pedido('http://portal.test/login'))).toEqual({ status: 'recusado', motivo: 'sem_navegador' });
  });

  it('caminho feliz: login, consulta, status, comprovante e captura', async () => {
    evidencias.clear();
    const pdf = Buffer.from('%PDF-1.4\nfake');
    const ad = criarCanalPortal({
      ...opcoesBase,
      lancar: navegadorDeRoteiro(PORTAL_OK, { [`http://portal.test/comprovante?nota=${CHAVE}`]: pdf }),
      guardarEvidencia: guardar,
    });
    const r = await ad.enviar(pedido('http://portal.test/login'));
    expect(r.status).toBe('aceito');
    if (r.status !== 'aceito') return;
    expect(r.idExterno).toMatch(/^portal:/);
    expect(r.leitura?.fonte).toBe('portal_transportadora');
    expect(r.leitura?.campos).toEqual({ status: 'em_transito', previsaoEntrega: '2026-11-30' });
    expect(r.leitura?.dados?.['canal']).toBe('portal');
    expect(r.leitura?.dados?.['urlPagina']).toBe('http://portal.test/status');
    expect(r.leitura?.dados?.['local']).toBe('patio de Cajamar');
    const ev = r.leitura?.dados?.['evidenciaHash'] as string;
    expect(evidencias.get(ev)?.conteudo.equals(pdf)).toBe(true);
    expect(evidencias.get(ev)?.tipo).toBe('documento');
    expect(r.leitura?.dados?.['capturaHash']).toHaveLength(64);
    expect(r.leitura?.confianca).toBeGreaterThan(0.8);
  });

  it('login recusado e nota nao encontrada viram falha declarada', async () => {
    const ad = criarCanalPortal({
      ...opcoesBase,
      lancar: navegadorDeRoteiro({
        'http://portal.test/login': {
          elementos: { '[data-testid="usuario"]': {}, '[data-testid="senha"]': {}, '[data-testid="entrar"]': {} },
          aoClicar: { '[data-testid="entrar"]': 'http://portal.test/login?erro=1' },
        },
        'http://portal.test/login?erro=1': { elementos: { '[data-testid="erro-login"]': { texto: 'invalidos' } } },
      }),
    });
    expect(await ad.enviar(pedido('http://portal.test/login'))).toEqual({ status: 'recusado', motivo: 'login_falhou' });

    const ad2 = criarCanalPortal({
      ...opcoesBase,
      lancar: navegadorDeRoteiro({
        'http://portal.test/consulta': {
          elementos: { '[data-testid="nota"]': {}, '[data-testid="consultar"]': {} },
          aoClicar: { '[data-testid="consultar"]': 'http://portal.test/status?erro=1' },
        },
        'http://portal.test/status?erro=1': { elementos: { '[data-testid="erro-consulta"]': { texto: 'nao achou' } } },
      }),
    });
    expect(await ad2.enviar(pedido('http://portal.test/consulta'))).toEqual({ status: 'recusado', motivo: 'nota_nao_encontrada' });
  });

  it('pagina de status sem campo util e portal_sem_status', async () => {
    const ad = criarCanalPortal({
      ...opcoesBase,
      lancar: navegadorDeRoteiro({
        'http://portal.test/consulta': {
          elementos: { '[data-testid="nota"]': {}, '[data-testid="consultar"]': {} },
          aoClicar: { '[data-testid="consultar"]': 'http://portal.test/status' },
        },
        'http://portal.test/status': { elementos: { '[data-testid="status"]': { texto: '' } } },
      }),
    });
    expect(await ad.enviar(pedido('http://portal.test/consulta'))).toEqual({ status: 'recusado', motivo: 'portal_sem_status' });
  });

  it('comprovante fora do allowlist nao baixa e fica anotado', async () => {
    evidencias.clear();
    const ad = criarCanalPortal({
      ...opcoesBase,
      lancar: navegadorDeRoteiro({
        'http://portal.test/consulta': {
          elementos: { '[data-testid="nota"]': {}, '[data-testid="consultar"]': {} },
          aoClicar: { '[data-testid="consultar"]': 'http://portal.test/status' },
        },
        'http://portal.test/status': {
          elementos: {
            '[data-testid="status"]': { attrs: { 'data-valor': 'entregue' } },
            '[data-testid="comprovante"]': { attrs: { href: 'http://evil.example/c.pdf' } },
          },
        },
      }),
      guardarEvidencia: guardar,
    });
    const r = await ad.enviar(pedido('http://portal.test/consulta'));
    expect(r.status).toBe('aceito');
    if (r.status !== 'aceito') return;
    expect(r.leitura?.dados?.['comprovante']).toBe('host_nao_permitido');
    expect(r.leitura?.dados?.['evidenciaHash']).toBeUndefined();
  });

  it('consultar pos-hoc e sempre desconhecido (a leitura e uma sessao)', async () => {
    const ad = criarCanalPortal({ ...opcoesBase, lancar: navegadorDeRoteiro(PORTAL_OK) });
    expect(await ad.consultar('qualquer')).toEqual({ status: 'desconhecido' });
  });
});

// --- E2E com o portal simulado e o Chrome de verdade --------------------------
// Sem Chrome na maquina o describe.skipIf corta: a mesma condicao em
// producao deixa o canal indisponivel (log chrome_ausente no boot).

const CHROME = chromeEncontrado();
const e2e = describe.runIf(CHROME !== null);

e2e('adaptador portal contra o portal simulado (Chrome real)', () => {
  it('le status e baixa o comprovante, de login ao fim', async () => {
    const portal: PortalSimulado = await criarPortalSimulado({
      agora: () => new Date('2026-11-28T15:00:00Z'),
      notas: {
        [CHAVE]: { status: 'em_transito', previsaoDias: 2, local: 'patio de Cajamar', assinatura: 'M Souza (teste)', volumes: 12 },
      },
    });
    try {
      const evidencias = new Map<string, { tipo: string; conteudo: Buffer }>();
      const ad = criarCanalPortal({
        credenciais: { '*': { usuario: USUARIO_PORTAL_TESTE, senha: SENHA_PORTAL_TESTE } },
        timeoutMs: 20_000,
        lancar: lancarChromeReal(CHROME),
        guardarEvidencia: async (_ws, hash, tipo, conteudo) => void evidencias.set(hash, { tipo, conteudo }),
      });
      const r = await ad.enviar(pedido(`${portal.url}/login`));
      expect(r.status).toBe('aceito');
      if (r.status !== 'aceito') return;
      expect(r.leitura?.campos.status).toBe('em_transito');
      expect(r.leitura?.campos.previsaoEntrega).toBe('2026-11-30');
      const ev = r.leitura?.dados?.['evidenciaHash'] as string;
      expect(evidencias.get(ev)?.conteudo.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
      expect(r.leitura?.dados?.['capturaHash']).toHaveLength(64);
    } finally {
      await portal.encerrar();
    }
  }, 60_000);

  it('credencial errada vira login_falhou; nota desconhecida, nota_nao_encontrada', async () => {
    const portal = await criarPortalSimulado({ notas: { conhecida: { status: 'entregue' } } });
    try {
      const ad = criarCanalPortal({
        credenciais: { '*': { usuario: USUARIO_PORTAL_TESTE, senha: 'errada' } },
        timeoutMs: 20_000,
        lancar: lancarChromeReal(CHROME),
      });
      expect(await ad.enviar(pedido(`${portal.url}/login`))).toEqual({ status: 'recusado', motivo: 'login_falhou' });

      const ad2 = criarCanalPortal({
        credenciais: { '*': { usuario: USUARIO_PORTAL_TESTE, senha: SENHA_PORTAL_TESTE } },
        timeoutMs: 20_000,
        lancar: lancarChromeReal(CHROME),
      });
      expect(await ad2.enviar(pedido(`${portal.url}/login`))).toEqual({ status: 'recusado', motivo: 'nota_nao_encontrada' });
    } finally {
      await portal.encerrar();
    }
  }, 60_000);
});
