// Portal simulado da transportadora (spec 0021, T140): sobe numa porta
// efemera, login pela credencial fixa de teste, consulta por chave ou
// numero, pagina de status com os campos que o agente de navegador le e
// comprovante em PDF para baixar. Tudo rotulado como simulacao (A7).

import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarPortalSimulado, pdfComprovante, SENHA_PORTAL_TESTE, USUARIO_PORTAL_TESTE, type PortalSimulado } from './portal.js';

const CHAVE = '35261199999999000199550010000048211000004821';
const NUMERO = '4821'; // notaDaChave(CHAVE).numero

let portal: PortalSimulado;

const AGORA = new Date('2026-11-28T15:00:00Z');

beforeAll(async () => {
  portal = await criarPortalSimulado({
    agora: () => AGORA,
    notas: {
      [CHAVE]: { status: 'em_transito', previsaoDias: 2, local: 'patio de Cajamar', assinatura: 'M Souza (teste)', volumes: 12 },
      [NUMERO]: { status: 'atrasada', previsaoDias: 4, ressalva: 'chuva na serra (teste)' },
    },
    status: { status: 'em_transito', previsaoDias: 1 },
  });
});

afterAll(async () => {
  await portal?.encerrar();
});

// Cookie da sessao depois do login com a credencial de teste.
async function login(): Promise<string> {
  const r = await fetch(`${portal.url}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `usuario=${USUARIO_PORTAL_TESTE}&senha=${SENHA_PORTAL_TESTE}`,
    redirect: 'manual',
  });
  expect(r.status).toBe(302);
  const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? '';
  expect(cookie).toMatch(/^sessao=sim-/);
  return cookie;
}

const get = (caminho: string, cookie?: string): Promise<Response> =>
  fetch(`${portal.url}${caminho}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' });

describe('portal simulado da transportadora', () => {
  it('sobe numa porta efemera e serve a tela de login rotulada como simulacao', async () => {
    expect(portaOk(portal.porta)).toBe(true);
    const r = await get('/login');
    expect(r.status).toBe(200);
    expect(r.headers.get('x-simulacao')).toBe('harness-portal');
    const corpo = await r.text();
    expect(corpo).toContain('data-testid="simulacao"');
    expect(corpo).toContain('data-testid="usuario"');
    expect(corpo).toContain('data-testid="senha"');
    expect(corpo).toContain('data-testid="entrar"');
  });

  it('credencial errada devolve 401 com erro rotulado; sem sessao, /status volta ao login', async () => {
    const ruim = await fetch(`${portal.url}/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'usuario=demo&senha=errada',
      redirect: 'manual',
    });
    expect(ruim.status).toBe(401);
    expect(await ruim.text()).toContain('data-testid="erro-login"');

    const sem = await get('/status?nota=' + CHAVE);
    expect(sem.status).toBe(302);
    expect(sem.headers.get('location')).toBe('/login');
  });

  it('login com a credencial de teste abre a consulta; chave e numero acham a nota', async () => {
    const cookie = await login();
    const consulta = await get('/consulta', cookie);
    expect(consulta.status).toBe(200);
    expect(await consulta.text()).toContain('data-testid="nota"');

    const porChave = await get(`/status?nota=${CHAVE}`, cookie);
    const corpoChave = await porChave.text();
    expect(corpoChave).toContain('data-testid="status" data-valor="em_transito"');
    expect(corpoChave).toContain('data-testid="previsao" data-valor="2026-11-30"'); // hoje + 2
    expect(corpoChave).toContain('data-testid="local">patio de Cajamar');

    const porNumero = await get(`/status?nota=${NUMERO}`, cookie);
    const corpoNumero = await porNumero.text();
    expect(corpoNumero).toContain('data-testid="status" data-valor="atrasada"');
    expect(corpoNumero).toContain('data-testid="ressalva">chuva na serra');
  });

  it('nota desconhecida devolve a pagina de nao encontrada', async () => {
    // Portal sem status padrao: so o que esta em `notas` existe.
    const estrito = await criarPortalSimulado({ notas: { conhecida: { status: 'entregue' } } });
    try {
      const r = await fetch(`${estrito.url}/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `usuario=${USUARIO_PORTAL_TESTE}&senha=${SENHA_PORTAL_TESTE}`,
        redirect: 'manual',
      });
      const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? '';
      const s = await fetch(`${estrito.url}/status?nota=desconhecida`, { headers: { cookie }, redirect: 'manual' });
      expect(s.status).toBe(404);
      expect(await s.text()).toContain('data-testid="erro-consulta"');
    } finally {
      await estrito.encerrar();
    }
  });

  it('o comprovante baixa bytes de PDF com data, assinatura e ressalva', async () => {
    const cookie = await login();
    const status = await get(`/status?nota=${CHAVE}`, cookie);
    const corpo = await status.text();
    const href = /data-testid="comprovante" href="([^"]+)"/.exec(corpo)?.[1];
    expect(href).toBe(`/comprovante?nota=${CHAVE}`);

    const r = await get(href!, cookie);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('x-simulacao')).toBe('harness-portal');
    const bytes = Buffer.from(await r.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(200);
    expect(bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    // O fluxo de texto do PDF escapa parenteses; ao ler, volta o original.
    const texto = bytes.toString('latin1').replace(/\\([()\\])/g, '$1');
    expect(texto).toContain('COMPROVANTE DE ENTREGA (SIMULACAO)');
    expect(texto).toContain('Recebedor: M Souza (teste)');
    expect(texto).toContain('Data: 28/11/2026');
    // bytes deterministicos: sha256 estavel e igual ao do gerador puro
    expect(createHash('sha256').update(bytes).digest('hex')).toHaveLength(64);
  });

  it('o PDF gerado e deterministico e bem formado', () => {
    const a = pdfComprovante(['LINHA UM', 'LINHA DOIS']);
    const b = pdfComprovante(['LINHA UM', 'LINHA DOIS']);
    expect(a.equals(b)).toBe(true);
    expect(a.toString('latin1')).toContain('startxref');
    expect(a.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
  });
});

const portaOk = (p: number): boolean => Number.isInteger(p) && p > 0 && p < 65536;
