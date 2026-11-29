// Canal portal do operador (spec 0021, RF1, T141). Sem API nem resposta
// escrita, o operador abre um agente de navegador — playwright-core sobre o
// Chrome instalado no sistema (channel 'chrome' ou executablePath conhecido,
// sem baixar navegador) — entra no portal da transportadora com a credencial
// da agenda, consulta a nota, le status+previsao+ressalva e baixa o
// comprovante. O resultado volta ao fluxo como leitura: a declaracao entra
// na revisao com fonte portal_transportadora e a evidencia (PDF + captura)
// fica referenciada por sha256.
//
// Falha fechada (invariante 4): sem Chrome, sem credencial, host fora do
// allowlist, login recusado ou nota nao encontrada, enviar devolve
// 'recusado' com o motivo e o fluxo sobe de degrau. OPERADOR_PORTAL_ATIVO
// ausente ou '0' desliga o canal no boot (configPortalDoEnv devolve null).
//
// Allowlist: o host da URL da agenda e sempre aceito (e o proprio portal),
// somado a OPERADOR_PORTAL_HOSTS e a localhost. Vale tambem para o link do
// comprovante: host de fora nao baixa e a omissao entra nos dados da leitura.
//
// Seletores, na ordem: data-testid dos campos do portal; rotulos pt-BR
// comuns (usuario/senha/entrar/nota/consultar/status) como segundo caminho.

import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { CamposObservados } from '../../shared/model.js';
import type { AdaptadorCanal, LeituraCanal, PedidoEnvio, RespostaConsulta, RespostaEnvio } from '../fluxo/caso.js';

export const FORNECEDOR_PORTAL = 'navegador';
export const CUSTO_ESTIMADO_PORTAL_BRL = 0.1;
const TIMEOUT_PORTAL_PADRAO_MS = 30_000;

// --- Config do env ---------------------------------------------------------

export interface CredencialPortal {
  usuario: string;
  senha: string;
}

export interface ConfigPortal {
  timeoutMs: number;
  // Por transportadora: chave e o id do contato na agenda ('*' = qualquer
  // transportadora, como OPERADOR_WORKSPACES='*'). A credencial real vem so
  // de OPERADOR_PORTAL_CREDENCIAIS, nunca do repo.
  credenciais: Readonly<Record<string, CredencialPortal>>;
  hostsPermitidos: readonly string[];
}

// Sem OPERADOR_PORTAL_ATIVO=1 o canal nao existe: devolve null e o boot
// registra o motivo em vez de registrar adaptador.
export function configPortalDoEnv(env: Readonly<Record<string, string | undefined>> = process.env): ConfigPortal | null {
  if (env['OPERADOR_PORTAL_ATIVO']?.trim() !== '1') return null;
  const timeout = Number(env['OPERADOR_PORTAL_TIMEOUT_MS'] ?? '');
  return {
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : TIMEOUT_PORTAL_PADRAO_MS,
    credenciais: credenciaisDoEnv(env['OPERADOR_PORTAL_CREDENCIAIS']),
    hostsPermitidos: (env['OPERADOR_PORTAL_HOSTS'] ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  };
}

// JSON de credenciais: {"<contatoId>": {"usuario": "...", "senha": "..."}}.
// Entrada malformada e ignorada (o JSON invalido inteiro vira {}).
export function credenciaisDoEnv(bruto: string | undefined): Record<string, CredencialPortal> {
  if (!bruto?.trim()) return {};
  try {
    const o = JSON.parse(bruto) as Record<string, unknown>;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    const saida: Record<string, CredencialPortal> = {};
    for (const [k, v] of Object.entries(o)) {
      const c = v as Record<string, unknown> | null;
      const usuario = typeof c?.['usuario'] === 'string' ? c['usuario'].trim() : '';
      const senha = typeof c?.['senha'] === 'string' ? c['senha'] : '';
      if (k.trim() && usuario && senha) saida[k.trim()] = { usuario, senha };
    }
    return saida;
  } catch {
    return {};
  }
}

export function credencialPara(credenciais: Readonly<Record<string, CredencialPortal>>, contatoId: number): CredencialPortal | null {
  return credenciais[String(contatoId)] ?? credenciais['*'] ?? null;
}

// --- Chrome do sistema -------------------------------------------------------

const HOSTS_LOCAL = ['localhost', '127.0.0.1', '::1', '[::1]'] as const;

// Caminhos comuns do Chrome instalado, por plataforma. O channel 'chrome' do
// playwright resolve pelo registro do SO; esta lista e o fallback e tambem a
// sonda do boot (sem executavel achado, o adaptador nem registra).
export function executaveisChrome(env: Readonly<Record<string, string | undefined>> = process.env, plataforma = process.platform): string[] {
  if (plataforma === 'win32') {
    const pf = env['PROGRAMFILES'] ?? 'C:\\Program Files';
    const pfx86 = env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';
    const local = env['LOCALAPPDATA'];
    return [
      `${pf}\\Google\\Chrome\\Application\\chrome.exe`,
      `${pfx86}\\Google\\Chrome\\Application\\chrome.exe`,
      ...(local ? [`${local}\\Google\\Chrome\\Application\\chrome.exe`] : []),
    ];
  }
  if (plataforma === 'darwin') {
    return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  }
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'];
}

export function chromeEncontrado(env?: Readonly<Record<string, string | undefined>>, plataforma?: NodeJS.Platform): string | null {
  for (const c of executaveisChrome(env, plataforma)) {
    try {
      if (existsSync(c)) return c;
    } catch {
      // caminho ilegivel nao conta
    }
  }
  return null;
}

// --- Superficie minima de navegador -----------------------------------------
// O adaptador fala so com estes metodos: playwright-core e envelopado aqui
// dentro e o teste injeta uma implementacao falsa. Headless sempre.

export interface PaginaNavegador {
  url(): string;
  irPara(url: string): Promise<unknown>;
  preencher(seletor: string, valor: string): Promise<void>;
  clicar(seletor: string): Promise<void>;
  existe(seletor: string): Promise<boolean>;
  // Primeiro seletor que aparece dentro do prazo; null se nenhum aparecer.
  esperarUmDe(seletores: readonly string[], timeoutMs: number): Promise<string | null>;
  texto(seletor: string): Promise<string | null>;
  atributo(seletor: string, nome: string): Promise<string | null>;
  captura(): Promise<Uint8Array>;
  // GET autenticado na mesma sessao da pagina (cookies compartilhados).
  baixar(url: string): Promise<{ status: number; corpo: Buffer }>;
  fechar(): Promise<void>;
}

export interface ContextoNavegador {
  novaPagina(): Promise<PaginaNavegador>;
  fechar(): Promise<void>;
}

export interface Navegador {
  novoContexto(opcoes: { locale: string }): Promise<ContextoNavegador>;
  fechar(): Promise<void>;
}

// Devolve null quando nada abre (sem playwright, sem Chrome): 'sem_navegador'.
export type LancarNavegador = (opcoes: { headless: boolean }) => Promise<Navegador | null>;

interface PaginaPlaywright {
  url(): string;
  goto(url: string, o?: { waitUntil?: string }): Promise<unknown>;
  fill(s: string, v: string): Promise<void>;
  click(s: string): Promise<void>;
  locator(s: string): { count(): Promise<number>; first(): { textContent(): Promise<string | null>; getAttribute(n: string): Promise<string | null> } };
  waitForSelector(s: string, o?: { timeout?: number }): Promise<unknown>;
  screenshot(o?: { type?: string }): Promise<Buffer>;
  // `request` e propriedade do BrowserContext no playwright (APIRequestContext),
  // nao metodo: request() falha em runtime e o comprovante cai em download_falhou.
  context(): { request: { get(u: string): Promise<{ status(): number; body(): Promise<Buffer> }> } };
  close(): Promise<void>;
}

const envolverPagina = (p: PaginaPlaywright): PaginaNavegador => ({
  url: () => p.url(),
  irPara: (u) => p.goto(u, { waitUntil: 'domcontentloaded' }),
  preencher: (s, v) => p.fill(s, v),
  clicar: (s) => p.click(s),
  existe: async (s) => (await p.locator(s).count()) > 0,
  esperarUmDe: async (seletores, timeoutMs) => {
    try {
      return await Promise.any(seletores.map((s) => p.waitForSelector(s, { timeout: timeoutMs }).then(() => s)));
    } catch {
      return null;
    }
  },
  texto: (s) => p.locator(s).first().textContent(),
  atributo: (s, n) => p.locator(s).first().getAttribute(n),
  captura: () => p.screenshot({ type: 'png' }),
  baixar: async (u) => {
    const r = await p.context().request.get(u);
    return { status: r.status(), corpo: await r.body() };
  },
  fechar: () => p.close(),
});

interface NavegadorPlaywright {
  newContext(o: { locale: string }): Promise<{ newPage(): Promise<PaginaPlaywright>; close(): Promise<void> }>;
  close(): Promise<void>;
}

const envolverNavegador = (b: NavegadorPlaywright): Navegador => ({
  novoContexto: async (o) => {
    const ctx = await b.newContext({ locale: o.locale });
    return { novaPagina: async () => envolverPagina(await ctx.newPage()), fechar: () => ctx.close() };
  },
  fechar: () => b.close(),
});

// Lancador real: playwright-core importado em runtime (dependencia opcional
// na pratica: o pacote esta no package.json, mas a importacao falha fechado
// se ele sumir). Tenta o executavel achado e depois o channel 'chrome' —
// cobre Chrome em local nao padrao resolvido pelo registro do SO.
export function lancarChromeReal(executavel: string | null): LancarNavegador {
  return async ({ headless }) => {
    let mod: { chromium: { launch(o: Record<string, unknown>): Promise<NavegadorPlaywright> } };
    try {
      mod = (await import('playwright-core')) as unknown as typeof mod;
    } catch {
      return null;
    }
    const tentativas: Array<() => Promise<NavegadorPlaywright>> = [];
    if (executavel) tentativas.push(() => mod.chromium.launch({ executablePath: executavel, headless }));
    tentativas.push(() => mod.chromium.launch({ channel: 'chrome', headless }));
    for (const t of tentativas) {
      try {
        return envolverNavegador(await t());
      } catch {
        // proxima tentativa
      }
    }
    return null;
  };
}

// --- URL e allowlist --------------------------------------------------------

export type ResultadoUrlPortal = { ok: true; url: URL } | { ok: false; motivo: 'url_invalida' | 'protocolo_invalido' | 'host_nao_permitido' };

// A URL da agenda (destino do contato portal) validada: http/https, sem
// usuario nem senha. O host dela entra no allowlist por definicao (veio da
// agenda manual da propria empresa).
export function validarUrlPortal(bruta: string): ResultadoUrlPortal {
  let url: URL;
  try {
    url = new URL(bruta);
  } catch {
    return { ok: false, motivo: 'url_invalida' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, motivo: 'protocolo_invalido' };
  if (url.username || url.password) return { ok: false, motivo: 'url_invalida' };
  return { ok: true, url };
}

export function hostPermitido(host: string, hosts: readonly string[]): boolean {
  const h = host.trim().toLowerCase();
  return (HOSTS_LOCAL as readonly string[]).includes(h) || hosts.includes(h);
}

// --- Leitura da pagina de status -------------------------------------------

// Texto extraido do portal e dado de terceiro: saneia antes de devolver
// (sem controle, sem acumulo, teto curto).
export function sanearTextoPortal(texto: string | null | undefined, limite = 160): string {
  if (!texto) return '';
  return texto.replace(/[-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limite);
}

const STATUS_POR_TEXTO: ReadonlyArray<[RegExp, string]> = [
  [/em\s*tr[aâ]nsito/i, 'em_transito'],
  [/atras/i, 'atrasada'],
  [/entregue/i, 'entregue'],
  [/emitid/i, 'emitida'],
  [/cancelad/i, 'cancelada'],
];

function statusDoTexto(texto: string | null): string | undefined {
  const t = sanearTextoPortal(texto).toLowerCase();
  if (!t) return undefined;
  for (const [re, status] of STATUS_POR_TEXTO) if (re.test(t)) return status;
  return undefined;
}

function dataIsoDe(bruta: string | null): string | undefined {
  const t = sanearTextoPortal(bruta);
  if (!t) return undefined;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return undefined;
}

function inteiroDe(bruta: string | null): number | undefined {
  const t = sanearTextoPortal(bruta);
  const n = Number(t);
  return /^\d+$/.test(t) && Number.isSafeInteger(n) ? n : undefined;
}

// Leitura de um campo so se ele existe na pagina: textContent/getAttribute
// do playwright esperam o elemento ate o prazo padrao, e um testid ausente
// custaria o timeout inteiro do portal (bug que o E2E expoe: pagina sem
// data-entrega travava a leitura). `existe` usa count(), que nao espera.
async function campoDaPagina(pagina: PaginaNavegador, seletor: string): Promise<{ valor: string | null; texto: string | null }> {
  if (!(await pagina.existe(seletor))) return { valor: null, texto: null };
  return { valor: await pagina.atributo(seletor, 'data-valor'), texto: await pagina.texto(seletor) };
}

// Campos da pagina de status: prefere o atributo data-valor (enum/data ja
// normalizados pelo portal) e cai para o texto visivel. Nada de "deduzir":
// campo ausente fica ausente.
export async function camposDaPaginaPortal(pagina: PaginaNavegador): Promise<{ campos: CamposObservados; local: string; ressalva: string }> {
  const campos: CamposObservados = {};
  const sStatus = await campoDaPagina(pagina, '[data-testid="status"]');
  const status = sanearTextoPortal(sStatus.valor) || statusDoTexto(sStatus.texto);
  if (status) campos.status = status;
  const sPrev = await campoDaPagina(pagina, '[data-testid="previsao"]');
  const previsao = dataIsoDe(sPrev.valor) ?? dataIsoDe(sPrev.texto);
  if (previsao) campos.previsaoEntrega = previsao;
  const sEntrega = await campoDaPagina(pagina, '[data-testid="data-entrega"]');
  const entrega = dataIsoDe(sEntrega.valor) ?? dataIsoDe(sEntrega.texto);
  if (entrega && !previsao) campos.previsaoEntrega = entrega;
  const sVol = await campoDaPagina(pagina, '[data-testid="volumes"]');
  const volumes = inteiroDe(sVol.valor) ?? inteiroDe(sVol.texto);
  if (volumes !== undefined) campos.volumes = volumes;
  return {
    campos,
    local: sanearTextoPortal((await campoDaPagina(pagina, '[data-testid="local"]')).texto),
    ressalva: sanearTextoPortal((await campoDaPagina(pagina, '[data-testid="ressalva"]')).texto),
  };
}

// --- Adaptador --------------------------------------------------------------

export interface OpcoesCanalPortal {
  credenciais: Readonly<Record<string, CredencialPortal>>;
  hostsPermitidos?: readonly string[];
  timeoutMs?: number;
  lancar: LancarNavegador;
  // Persistencia da evidencia fora do ledger (hash no item de revisao). Sem
  // a porta, a leitura ainda sai — so os arquivos nao se gravam.
  guardarEvidencia?: (workspace: string, hash: string, tipo: string, conteudo: Buffer) => Promise<void>;
  custoEstimadoBrl?: number;
}

// Motivos estaveis de recusa: vao para contato_falhou no ledger.
export const MOTIVOS_PORTAL = [
  'canal_incompativel',
  'url_invalida',
  'protocolo_invalido',
  'sem_credencial',
  'sem_navegador',
  'portal_timeout',
  'sem_formulario',
  'login_falhou',
  'login_sem_resposta',
  'nota_nao_encontrada',
  'consulta_sem_resposta',
  'portal_sem_status',
  'portal_erro',
] as const;

export class ErroPortal extends Error {
  constructor(readonly codigo: string) {
    super(codigo);
    this.name = 'ErroPortal';
  }
}

const sha256Hex = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

// URL que entra nos dados da leitura: origem + caminho, sem query nem hash
// (a query pode carregar sessao ou a chave inteira).
function urlLimpa(bruta: string): string {
  try {
    const u = new URL(bruta);
    return `${u.origin}${u.pathname}`;
  } catch {
    return '';
  }
}

async function comTimeout<T>(p: Promise<T>, ms: number, codigo: string): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_r, rej) => {
        t = setTimeout(() => rej(new ErroPortal(codigo)), ms);
      }),
    ]);
  } finally {
    if (t) clearTimeout(t);
  }
}

// O passeio inteiro pelo portal: login (se a pagina o pedir), consulta da
// nota, leitura do status e do comprovante, captura de tela. Devolve a
// leitura; qualquer passo sem resposta vira ErroPortal com o codigo.
async function lerPortal(
  pedido: PedidoEnvio,
  base: URL,
  hosts: readonly string[],
  credencial: CredencialPortal,
  navegador: Navegador,
  op: OpcoesCanalPortal,
): Promise<LeituraCanal> {
  const timeoutMs = op.timeoutMs ?? TIMEOUT_PORTAL_PADRAO_MS;
  const ctx = await navegador.novoContexto({ locale: 'pt-BR' });
  try {
    const pagina = await ctx.novaPagina();
    await pagina.irPara(base.href);

    // Formulario de consulta direto ou login antes.
    const alvo = await pagina.esperarUmDe(['[data-testid="nota"]', '[data-testid="usuario"]', 'input[name="usuario"]', 'input[type="password"]'], timeoutMs);
    if (!alvo) throw new ErroPortal('sem_formulario');
    if (alvo !== '[data-testid="nota"]') {
      const selUsuario = (await pagina.existe('[data-testid="usuario"]')) ? '[data-testid="usuario"]' : 'input[name="usuario"]';
      if (!(await pagina.existe(selUsuario))) throw new ErroPortal('sem_formulario');
      await pagina.preencher(selUsuario, credencial.usuario);
      const selSenha = (await pagina.existe('[data-testid="senha"]')) ? '[data-testid="senha"]' : 'input[type="password"]';
      await pagina.preencher(selSenha, credencial.senha);
      const selEntrar = (await pagina.existe('[data-testid="entrar"]')) ? '[data-testid="entrar"]' : 'button[type="submit"]';
      await pagina.clicar(selEntrar);
      const depois = await pagina.esperarUmDe(['[data-testid="nota"]', '[data-testid="erro-login"]'], timeoutMs);
      if (depois === '[data-testid="erro-login"]') throw new ErroPortal('login_falhou');
      if (!depois) throw new ErroPortal('login_sem_resposta');
    }

    // Consulta: a nota entra pela chave (44 digitos) que o portal aceita ou
    // mapeia para o numero; fora isso, cai na pagina de nao encontrada.
    await pagina.preencher('[data-testid="nota"]', pedido.pedidoId);
    const selConsultar = (await pagina.existe('[data-testid="consultar"]')) ? '[data-testid="consultar"]' : 'button[type="submit"]';
    await pagina.clicar(selConsultar);
    const depois = await pagina.esperarUmDe(['[data-testid="status"]', '[data-testid="erro-consulta"]'], timeoutMs);
    if (depois === '[data-testid="erro-consulta"]') throw new ErroPortal('nota_nao_encontrada');
    if (!depois) throw new ErroPortal('consulta_sem_resposta');

    const { campos, local, ressalva } = await camposDaPaginaPortal(pagina);
    if (!campos.status && !campos.previsaoEntrega) throw new ErroPortal('portal_sem_status');

    // Comprovante: so baixa com o host na mesma allowlist do portal; host
    // de fora fica anotado (a revisao decide se o anexo falta).
    const dados: Record<string, unknown> = { canal: 'portal', urlPagina: urlLimpa(pagina.url()) };
    // Guarda de existencia: getAttribute num link ausente esperaria o prazo
    // padrao do playwright inteiro (mesmo motivo de campoDaPagina).
    const href = (await pagina.existe('[data-testid="comprovante"]')) ? await pagina.atributo('[data-testid="comprovante"]', 'href') : null;
    if (href) {
      let alvoPdf: URL | null = null;
      try {
        alvoPdf = new URL(href, pagina.url());
      } catch {
        alvoPdf = null;
      }
      if (alvoPdf && (alvoPdf.protocol === 'http:' || alvoPdf.protocol === 'https:') && hostPermitido(alvoPdf.hostname, hosts)) {
        const baixado = await pagina.baixar(alvoPdf.href).catch(() => null);
        if (baixado && baixado.status >= 200 && baixado.status < 300 && baixado.corpo.length > 0) {
          const hash = sha256Hex(baixado.corpo);
          await op.guardarEvidencia?.(pedido.workspace, hash, 'documento', baixado.corpo);
          dados['evidenciaHash'] = hash;
        } else {
          dados['comprovante'] = 'download_falhou';
        }
      } else {
        dados['comprovante'] = 'host_nao_permitido';
      }
    } else {
      dados['comprovante'] = 'sem_link';
    }

    // Captura da pagina de status: a prova visual do que foi lido.
    const png = await pagina.captura().catch(() => null);
    if (png && png.length > 0) {
      const hash = sha256Hex(png);
      await op.guardarEvidencia?.(pedido.workspace, hash, 'captura_portal', Buffer.from(png));
      dados['capturaHash'] = hash;
    }

    if (local) dados['local'] = local;
    if (ressalva) dados['observacao'] = ressalva.slice(0, 200);

    return { fonte: 'portal_transportadora', campos, dados, confianca: 0.95 };
  } finally {
    await ctx.fechar().catch(() => undefined);
  }
}

export function criarCanalPortal(op: OpcoesCanalPortal): AdaptadorCanal {
  const hostsBase = (op.hostsPermitidos ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean);
  return {
    canal: 'portal',
    fornecedor: FORNECEDOR_PORTAL,
    custoEstimadoBrl: op.custoEstimadoBrl ?? CUSTO_ESTIMADO_PORTAL_BRL,

    async enviar(pedido: PedidoEnvio): Promise<RespostaEnvio> {
      if (pedido.canal !== 'portal') return { status: 'recusado', motivo: 'canal_incompativel' };
      const alvo = validarUrlPortal(pedido.destino);
      if (!alvo.ok) return { status: 'recusado', motivo: alvo.motivo };
      const credencial = credencialPara(op.credenciais, pedido.contatoId);
      if (!credencial) return { status: 'recusado', motivo: 'sem_credencial' };
      const hosts = [...new Set([...hostsBase, alvo.url.hostname.toLowerCase()])];
      const navegador = await op.lancar({ headless: true }).catch(() => null);
      if (!navegador) return { status: 'recusado', motivo: 'sem_navegador' };
      try {
        const leitura = await comTimeout(lerPortal(pedido, alvo.url, hosts, credencial, navegador, op), op.timeoutMs ?? TIMEOUT_PORTAL_PADRAO_MS, 'portal_timeout');
        return { status: 'aceito', idExterno: `portal:${pedido.chave.slice(0, 24)}`, leitura };
      } catch (e) {
        return { status: 'recusado', motivo: e instanceof ErroPortal ? e.codigo : 'portal_erro' };
      } finally {
        await navegador.fechar().catch(() => undefined);
      }
    },

    // Nao ha consulta pos-hoc: a leitura do portal e uma sessao, nao um id
    // duravel no fornecedor. A intencao gravada sem aceite visivel devolve
    // o caso ao analista (mesmo fechamento dos outros canais).
    async consultar(_chave: string): Promise<RespostaConsulta> {
      return { status: 'desconhecido' };
    },
  };
}
