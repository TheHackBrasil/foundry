// Mandato autorizado duravel (spec 0024, RF1 a RF4). Este modulo e puro:
// valida a representacao canonica, calcula hash e aplica a maquina de
// estados. Nenhum campo omitido vira permissao ampla.

import { createHash } from 'node:crypto';

export const VERSAO_SCHEMA_MANDATO = 1 as const;

export type EstadoMandato = 'proposto' | 'ativo' | 'pausado' | 'revogado' | 'expirado' | 'concluido';

export const ESTADOS_MANDATO = ['proposto', 'ativo', 'pausado', 'revogado', 'expirado', 'concluido'] as const;

// Primeiro recorte executavel: pedido de status por transporte local
// persistido. Novas acoes/canais entram por ampliacao explicita de schema e
// de mandato, nunca por inferencia do modelo.
export type AcaoCobertaMandato = 'solicitar_status';
export type CanalAutorizadoMandato = 'email_loopback';

export const ACOES_COBERTAS_MANDATO = ['solicitar_status'] as const;
export const CANAIS_MANDATO = ['email_loopback'] as const;

export interface AlvoMandato {
  pedidoId: string;
  casoId: string;
  destinatario: string;
  // Episodio explicito do efeito de negocio (identidade v2): cobranças de
  // ciclos diferentes do mesmo caso nao se deduplicam entre si. Charset
  // restrito porque o episodio compoe a chave canonica do efeito.
  episodio?: string;
}

export interface EscopoMandato {
  // Escopo fechado e explicito: os tres conjuntos precisam cobrir o alvo.
  pedidos: string[];
  casos: string[];
  destinatarios: string[];
  alvos: AlvoMandato[];
}

export interface JanelaMandato {
  inicioHora: number;
  fimHora: number;
  todosOsDias?: boolean;
}

export interface LimitesMandato {
  maxEfeitos: number;
  maxTentativasPorEfeito: number;
  tetoCustoBrl: number;
  janela?: JanelaMandato;
}

export interface RegraDestinatariosMandato {
  tipo: 'destinatarios_explicitos';
}

export interface VigenciaMandato {
  iniciaEm: string; // ISO 8601
  expiraEm: string; // ISO 8601, exclusivo
}

export interface RegrasParadaMandato {
  pararEmPrimeiroBloqueio: boolean;
}

export interface DefinicaoMandato {
  versaoSchema: typeof VERSAO_SCHEMA_MANDATO;
  objetivo: string;
  escopo: EscopoMandato;
  acoes: AcaoCobertaMandato[];
  canais: CanalAutorizadoMandato[];
  regraDestinatarios: RegraDestinatariosMandato;
  vigencia: VigenciaMandato;
  limites: LimitesMandato;
  parada: RegrasParadaMandato;
}

export interface MandatoRegistrado {
  workspaceId: string;
  mandatoId: string;
  versao: number;
  estado: EstadoMandato;
  definicao: DefinicaoMandato;
  hash: string;
  criadoPor: string;
  criadoEm: string;
  atualizadoEm: string;
}

export type TransicaoMandato = 'criar' | 'aprovar' | 'pausar' | 'retomar' | 'revogar' | 'expirar' | 'concluir';

const TRANSICOES: Record<EstadoMandato, Partial<Record<TransicaoMandato, EstadoMandato>>> = {
  proposto: { aprovar: 'ativo', revogar: 'revogado' },
  ativo: { pausar: 'pausado', revogar: 'revogado', expirar: 'expirado', concluir: 'concluido' },
  pausado: { retomar: 'ativo', revogar: 'revogado', expirar: 'expirado' },
  revogado: {},
  expirado: {},
  concluido: {},
};

export function estadoAoTransicionar(estado: EstadoMandato, transicao: TransicaoMandato): EstadoMandato | null {
  return TRANSICOES[estado][transicao] ?? null;
}

function texto(v: unknown, min = 1, max = 120): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : null;
}

function iso(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function listaTexto(v: unknown, maxItem = 120, maxItens = 50): string[] | null {
  if (!Array.isArray(v) || v.length > maxItens) return null;
  const saida: string[] = [];
  for (const item of v) {
    const t = texto(item, 1, maxItem);
    if (!t) return null;
    saida.push(t);
  }
  return [...new Set(saida)];
}

function inteiro(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function dinheiro(v: unknown, max: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) / 100 : null;
}

function normalizarDestinatario(v: unknown): string | null {
  const t = texto(v, 5, 160)?.toLowerCase() ?? null;
  if (!t || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(t)) return null;
  return t;
}

function objeto(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function janelaValida(j: Record<string, unknown>): JanelaMandato | null {
  const inicioHora = inteiro(j['inicioHora'], 0, 23);
  const fimHora = inteiro(j['fimHora'], 1, 24);
  if (inicioHora === null || fimHora === null || inicioHora >= fimHora) return null;
  return { inicioHora, fimHora, ...(j['todosOsDias'] === true ? { todosOsDias: true } : {}) };
}

// Validacao estrita da versao 1. O transporte local nunca manda para rede;
// mesmo assim o contrato exige destinatarios sinteticos de demonstracao para
// impedir que um endereco real entre por acidente neste recorte.
export function destinatarioLocalControlado(destinatario: string): boolean {
  const dominio = destinatario.split('@')[1] ?? '';
  return dominio === 'loopback.test' || dominio.endsWith('.loopback.test') || dominio === 'example.test' || dominio.endsWith('.example.test');
}

export function validarDefinicaoMandato(entrada: unknown): { ok: true; definicao: DefinicaoMandato } | { ok: false; erros: string[] } {
  const erros: string[] = [];
  const raiz = objeto(entrada);
  if (!raiz) return { ok: false, erros: ['definicao_invalida'] };
  if (raiz['versaoSchema'] !== VERSAO_SCHEMA_MANDATO) erros.push('versao_schema_invalida');
  const objetivo = texto(raiz['objetivo'], 8, 300);
  if (!objetivo) erros.push('objetivo_invalido');

  const escopoBruto = objeto(raiz['escopo']);
  const pedidos = listaTexto(escopoBruto?.['pedidos']);
  const casos = listaTexto(escopoBruto?.['casos']);
  const destinatariosBrutos = listaTexto(escopoBruto?.['destinatarios'], 160);
  const destinatarios = destinatariosBrutos?.map(normalizarDestinatario) ?? null;
  const alvosBrutos = Array.isArray(escopoBruto?.['alvos']) ? escopoBruto?.['alvos'] : null;
  const alvos: AlvoMandato[] = [];
  if (!pedidos || pedidos.length === 0) erros.push('escopo_pedidos_invalido');
  if (!casos || casos.length === 0) erros.push('escopo_casos_invalido');
  if (!destinatariosBrutos || destinatariosBrutos.length === 0 || !destinatarios || destinatarios.some((d) => d === null)) {
    erros.push('escopo_destinatarios_invalido');
  } else if ((destinatarios as string[]).some((d) => !destinatarioLocalControlado(d))) {
    erros.push('destinatario_nao_controlado');
  }
  if (!alvosBrutos || alvosBrutos.length === 0 || alvosBrutos.length > 20) {
    erros.push('escopo_alvos_invalido');
  } else {
    for (const item of alvosBrutos) {
      const a = objeto(item);
      const pedidoId = texto(a?.['pedidoId'], 1, 120);
      const casoId = texto(a?.['casoId'], 1, 140);
      const destinatario = normalizarDestinatario(a?.['destinatario']);
      const episodioBruto = a?.['episodio'];
      const episodio =
        episodioBruto === undefined ? undefined : typeof episodioBruto === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(episodioBruto) ? episodioBruto : null;
      if (!pedidoId || !casoId || !destinatario || episodio === null) {
        erros.push('alvo_invalido');
        continue;
      }
      alvos.push({ pedidoId, casoId, destinatario, ...(episodio !== undefined ? { episodio } : {}) });
    }
    const chaves = new Set(alvos.map((a) => `${a.pedidoId}:${a.casoId}:${a.episodio ?? ''}`));
    if (chaves.size !== alvos.length) erros.push('alvos_duplicados');
    if (pedidos && casos && destinatarios) {
      for (const a of alvos) {
        if (!pedidos.includes(a.pedidoId) || !casos.includes(a.casoId) || !(destinatarios as (string | null)[]).includes(a.destinatario)) {
          erros.push('alvo_fora_do_escopo_declarado');
          break;
        }
      }
    }
  }

  const acoesBrutas = Array.isArray(raiz['acoes']) ? raiz['acoes'] : [];
  const acoes = [...new Set(acoesBrutas)].filter((a): a is AcaoCobertaMandato => (ACOES_COBERTAS_MANDATO as readonly string[]).includes(String(a)));
  if (acoes.length === 0 || acoes.length !== acoesBrutas.length) erros.push('acoes_invalidas');
  const canaisBrutos = Array.isArray(raiz['canais']) ? raiz['canais'] : [];
  const canais = [...new Set(canaisBrutos)].filter((c): c is CanalAutorizadoMandato => (CANAIS_MANDATO as readonly string[]).includes(String(c)));
  if (canais.length === 0 || canais.length !== canaisBrutos.length) erros.push('canais_invalidos');
  const regra = objeto(raiz['regraDestinatarios']);
  if (regra?.['tipo'] !== 'destinatarios_explicitos') erros.push('regra_destinatarios_invalida');

  const vigenciaBruta = objeto(raiz['vigencia']);
  const iniciaEm = iso(vigenciaBruta?.['iniciaEm']);
  const expiraEm = iso(vigenciaBruta?.['expiraEm']);
  if (!iniciaEm || !expiraEm || Date.parse(expiraEm) <= Date.parse(iniciaEm)) erros.push('vigencia_invalida');

  const limitesBrutos = objeto(raiz['limites']);
  const maxEfeitos = inteiro(limitesBrutos?.['maxEfeitos'], 1, 100);
  const maxTentativasPorEfeito = inteiro(limitesBrutos?.['maxTentativasPorEfeito'], 1, 10);
  const tetoCustoBrl = dinheiro(limitesBrutos?.['tetoCustoBrl'], 500);
  if (maxEfeitos === null || maxTentativasPorEfeito === null || tetoCustoBrl === null) erros.push('limites_invalidos');
  let janela: JanelaMandato | undefined;
  if (limitesBrutos?.['janela'] !== undefined) {
    const j = objeto(limitesBrutos['janela']);
    const validada = j ? janelaValida(j) : null;
    if (!validada) erros.push('janela_invalida');
    else janela = validada;
  }
  const paradaBruta = objeto(raiz['parada']);
  if (typeof paradaBruta?.['pararEmPrimeiroBloqueio'] !== 'boolean') erros.push('regras_parada_invalidas');

  if (erros.length > 0) return { ok: false, erros: [...new Set(erros)] };
  return {
    ok: true,
    definicao: {
      versaoSchema: VERSAO_SCHEMA_MANDATO,
      objetivo: objetivo!,
      escopo: {
        pedidos: pedidos!,
        casos: casos!,
        destinatarios: (destinatarios as string[]),
        alvos,
      },
      acoes,
      canais,
      regraDestinatarios: { tipo: 'destinatarios_explicitos' },
      vigencia: { iniciaEm: iniciaEm!, expiraEm: expiraEm! },
      limites: {
        maxEfeitos: maxEfeitos!,
        maxTentativasPorEfeito: maxTentativasPorEfeito!,
        tetoCustoBrl: tetoCustoBrl!,
        ...(janela ? { janela } : {}),
      },
      parada: { pararEmPrimeiroBloqueio: paradaBruta!['pararEmPrimeiroBloqueio'] as boolean },
    },
  };
}

function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (typeof valor === 'object' && valor !== null) {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonico(v)]),
    );
  }
  return valor;
}

export function serializarMandatoCanonico(definicao: DefinicaoMandato): string {
  return JSON.stringify(canonico(definicao));
}

export function hashDefinicaoMandato(definicao: DefinicaoMandato): string {
  return createHash('sha256').update(serializarMandatoCanonico(definicao)).digest('hex');
}

export function estadoEfetivoMandato(estado: EstadoMandato, definicao: DefinicaoMandato, agoraMs: number): EstadoMandato {
  if ((estado === 'ativo' || estado === 'pausado') && agoraMs >= Date.parse(definicao.vigencia.expiraEm)) return 'expirado';
  return estado;
}
