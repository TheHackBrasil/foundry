// Backoffice do operador (spec 0017): configuracao global que o time ajusta
// pelo site em /#/admin, guardada no banco (operador_config) e valendo por
// cima do env. So entra com a senha de admin (OPERADOR_APROVADOR_TOKEN);
// sem a senha no env, o backoffice fica desligado (503).
//
// - destinos: numeros que a IA pode contatar (WhatsApp e ligacao), E.164.
//   Com a lista do banco, a do env deixa de valer. Mudar a lista no meio de
//   um caso barra o efeito seguinte dele ('destinos_mudaram'): o fluxo leva
//   o caso ao analista em vez de usar a lista nova sem revisar.
// - aprovacaoAberta: aprovar plano de WhatsApp e ligacao sem senha (demo).
//   O plano continua precisando do clique de uma pessoa; so a senha sai.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { normalizarTelefoneE164 } from '../operador/politica.js';
import { calcularMemoriaSemantica, TIPOS_MEMORIA_SEMANTICA } from '../operador/memoria.js';
import { gerarSugestoes, type DecisaoSugestao } from '../operador/sugestao.js';
import { bearerConfere } from './controle.js';
import type { LedgerStore } from './store.js';

export const MAX_DESTINOS = 20;
const CHAVE_DESTINOS = 'destinos';
const CHAVE_APROVACAO_ABERTA = 'aprovacao_aberta';
const CHAVE_AJUSTES = 'ajustes';

// Prazos e limites do operador, editáveis no backoffice. Valem para casos
// acionados depois de salvar: cada caso guarda a foto da política no início.
export interface AjustesOperador {
  prazoEmailMin: number; // espera da resposta do e-mail antes de subir de degrau
  prazoWhatsappMin: number; // espera da resposta do WhatsApp antes da ligação
  validadeAprovacaoMin: number; // quanto tempo um plano aprovado pode sair
  tentativasDia: number; // WhatsApp e ligação por número por dia
  tetoCasoBrl: number; // custo estimado máximo por caso
  tetoDiaBrl: number; // custo estimado máximo por dia, somando todos os casos
  janelaInicio: number; // hora em que contatos por telefone podem começar
  janelaFim: number; // hora em que param
  janelaTodosDias: boolean; // também sábado e domingo
  nivelAutonomia: number; // spec 0019: 0, 1 ou 2
  horaResumo: number; // spec 0019 RF11 e 0020 RF7: hora do resumo diário
  emailAnalista: string; // spec 0020 RF4: aviso de exceção e resumo; '' desliga
  // Spec 0021 (RF6): preferências por transportadora aprovadas no backoffice
  // e o registro das sugestões decididas. Ausentes valem {}: bancos antigos
  // não têm as chaves e seguem iguais.
  preferenciasTransportadora?: PreferenciasTransportadora;
  sugestoesDecididas?: Record<string, DecisaoSugestao>;
}

// Preferência aprovada por transportadora (spec 0021, RF6): a chave do
// record é a mesma transportadora da sugestão — o nome do contato da agenda.
export type CanalPreferencia = 'email' | 'ligacao' | 'whatsapp' | 'portal';
export type JanelaPreferida = 'manha' | 'tarde' | 'noite';
export const CANAIS_PREFERENCIA = ['email', 'ligacao', 'whatsapp', 'portal'] as const;
export const JANELAS_PREFERIDA = ['manha', 'tarde', 'noite'] as const;

export interface PreferenciaTransportadora {
  canalInicial?: CanalPreferencia;
  janelaPreferida?: JanelaPreferida;
}

export type PreferenciasTransportadora = Record<string, PreferenciaTransportadora>;

// Valida o que vem do banco ou do PUT para as chaves novas de ajustes.
// Forma ruim recusa com motivo, como os demais ajustes.
function validarPreferenciasTransportadora(valor: unknown): { ok: true; valor: PreferenciasTransportadora } | { ok: false; erro: string } {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { ok: false, erro: 'preferenciasTransportadora deve ser um objeto.' };
  }
  const out: PreferenciasTransportadora = {};
  for (const [chave, v] of Object.entries(valor)) {
    const nome = chave.trim();
    if (!nome || nome.length > 80) return { ok: false, erro: 'preferenciasTransportadora: nome da transportadora inválido.' };
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return { ok: false, erro: `preferenciasTransportadora["${nome.slice(0, 40)}"] deve ser um objeto.` };
    }
    const pref: PreferenciaTransportadora = {};
    for (const [pk, pv] of Object.entries(v)) {
      if (pk === 'canalInicial') {
        if (!(CANAIS_PREFERENCIA as readonly unknown[]).includes(pv)) {
          return { ok: false, erro: `canalInicial deve ser um de: ${CANAIS_PREFERENCIA.join(', ')}.` };
        }
        pref.canalInicial = pv as CanalPreferencia;
      } else if (pk === 'janelaPreferida') {
        if (!(JANELAS_PREFERIDA as readonly unknown[]).includes(pv)) {
          return { ok: false, erro: `janelaPreferida deve ser uma de: ${JANELAS_PREFERIDA.join(', ')}.` };
        }
        pref.janelaPreferida = pv as JanelaPreferida;
      } else {
        return { ok: false, erro: `Preferência desconhecida: ${pk.slice(0, 40)}.` };
      }
    }
    out[nome] = pref;
  }
  return { ok: true, valor: out };
}

function validarSugestoesDecididas(valor: unknown): { ok: true; valor: Record<string, DecisaoSugestao> } | { ok: false; erro: string } {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { ok: false, erro: 'sugestoesDecididas deve ser um objeto.' };
  }
  const out: Record<string, DecisaoSugestao> = {};
  for (const [id, v] of Object.entries(valor)) {
    const chave = id.trim();
    if (!chave || chave.length > 120) return { ok: false, erro: 'sugestoesDecididas: id inválido.' };
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return { ok: false, erro: `sugestoesDecididas["${chave.slice(0, 60)}"] deve ser um objeto.` };
    }
    const r = v as Record<string, unknown>;
    if (r['status'] !== 'aprovada' && r['status'] !== 'recusada') {
      return { ok: false, erro: `sugestoesDecididas["${chave.slice(0, 60)}"].status deve ser aprovada ou recusada.` };
    }
    if (typeof r['decididaEm'] !== 'string' || !r['decididaEm'] || r['decididaEm'].length > 40) {
      return { ok: false, erro: `sugestoesDecididas["${chave.slice(0, 60)}"].decididaEm deve ser um ISO 8601.` };
    }
    if (r['motivo'] !== undefined && (typeof r['motivo'] !== 'string' || r['motivo'].length > 500)) {
      return { ok: false, erro: `sugestoesDecididas["${chave.slice(0, 60)}"].motivo deve ser um texto de até 500 caracteres.` };
    }
    out[chave] = {
      status: r['status'],
      ...(typeof r['motivo'] === 'string' ? { motivo: r['motivo'] } : {}),
      decididaEm: r['decididaEm'],
    };
  }
  return { ok: true, valor: out };
}

// [mínimo, máximo] de cada número; fora disso a rota recusa com o motivo.
export const LIMITES_AJUSTES: Record<
  Exclude<keyof AjustesOperador, 'janelaTodosDias' | 'emailAnalista' | 'preferenciasTransportadora' | 'sugestoesDecididas'>,
  [number, number]
> = {
  prazoEmailMin: [1, 4320],
  prazoWhatsappMin: [1, 2880],
  validadeAprovacaoMin: [1, 1440],
  tentativasDia: [1, 100],
  tetoCasoBrl: [0, 1000],
  tetoDiaBrl: [0, 10000],
  janelaInicio: [0, 23],
  janelaFim: [1, 24],
  nivelAutonomia: [0, 2],
  horaResumo: [0, 23],
};

export function validarAjustes(atual: AjustesOperador, parcial: Record<string, unknown>): { ok: true; ajustes: AjustesOperador } | { ok: false; erro: string } {
  const novo: AjustesOperador = { ...atual };
  for (const [chave, valor] of Object.entries(parcial)) {
    if (chave === 'emailAnalista') {
      const e = typeof valor === 'string' ? valor.trim().toLowerCase() : null;
      if (e === null || (e !== '' && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e)) || e.length > 200) {
        return { ok: false, erro: 'emailAnalista deve ser um e-mail válido ou vazio.' };
      }
      novo.emailAnalista = e;
      continue;
    }
    if (chave === 'janelaTodosDias') {
      if (typeof valor !== 'boolean') return { ok: false, erro: 'janelaTodosDias deve ser verdadeiro ou falso.' };
      novo.janelaTodosDias = valor;
      continue;
    }
    // Spec 0021: objetos de transportadora e de decisões, validados na forma.
    if (chave === 'preferenciasTransportadora') {
      const p = validarPreferenciasTransportadora(valor);
      if (!p.ok) return { ok: false, erro: p.erro };
      novo.preferenciasTransportadora = p.valor;
      continue;
    }
    if (chave === 'sugestoesDecididas') {
      const d = validarSugestoesDecididas(valor);
      if (!d.ok) return { ok: false, erro: d.erro };
      novo.sugestoesDecididas = d.valor;
      continue;
    }
    const limite = LIMITES_AJUSTES[chave as keyof typeof LIMITES_AJUSTES];
    if (!limite) return { ok: false, erro: `Ajuste desconhecido: ${chave.slice(0, 40)}.` };
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < limite[0] || valor > limite[1]) {
      return { ok: false, erro: `${chave} deve ser um número entre ${limite[0]} e ${limite[1]}.` };
    }
    if (chave === 'nivelAutonomia' && !Number.isInteger(valor)) return { ok: false, erro: 'nivelAutonomia deve ser 0, 1 ou 2.' };
    (novo as unknown as Record<string, number>)[chave] = valor;
  }
  if (novo.janelaInicio >= novo.janelaFim) return { ok: false, erro: 'O horário de início precisa ser antes do fim.' };
  return { ok: true, ajustes: novo };
}

export interface EstadoBackoffice {
  destinos: string[];
  origemDestinos: 'banco' | 'env';
  aprovacaoAberta: boolean;
  ajustes: AjustesOperador;
}

export class ConfigBackoffice {
  private destinosBanco: string[] | null = null;
  private aprovacaoBanco: boolean | null = null;
  private ajustesBanco: AjustesOperador | null = null;
  private readonly ouvintes = new Set<(e: EstadoBackoffice) => void>();

  constructor(
    private readonly destinosEnv: readonly string[],
    private readonly aprovacaoAbertaEnv: boolean,
    private readonly ajustesEnv: AjustesOperador,
  ) {}

  async carregar(store: LedgerStore): Promise<void> {
    const d = await store.lerConfigOperador(CHAVE_DESTINOS);
    this.destinosBanco = Array.isArray(d) ? normalizarLista(d.filter((x): x is string => typeof x === 'string')).validos : null;
    const a = await store.lerConfigOperador(CHAVE_APROVACAO_ABERTA);
    this.aprovacaoBanco = typeof a === 'boolean' ? a : null;
    const aj = await store.lerConfigOperador(CHAVE_AJUSTES);
    if (aj && typeof aj === 'object') {
      const v = validarAjustes(this.ajustesEnv, aj as Record<string, unknown>);
      this.ajustesBanco = v.ok ? v.ajustes : null;
    }
    this.avisar();
  }

  destinos(): string[] {
    return this.destinosBanco ?? normalizarLista(this.destinosEnv).validos;
  }

  aprovacaoAberta(): boolean {
    return this.aprovacaoBanco ?? this.aprovacaoAbertaEnv;
  }

  ajustes(): AjustesOperador {
    return this.ajustesBanco ?? this.ajustesEnv;
  }

  estado(): EstadoBackoffice {
    return {
      destinos: this.destinos(),
      origemDestinos: this.destinosBanco ? 'banco' : 'env',
      aprovacaoAberta: this.aprovacaoAberta(),
      ajustes: this.ajustes(),
    };
  }

  async definir(
    store: LedgerStore,
    mudanca: { destinos?: string[]; aprovacaoAberta?: boolean; ajustes?: AjustesOperador },
  ): Promise<EstadoBackoffice> {
    if (mudanca.ajustes) {
      await store.gravarConfigOperador(CHAVE_AJUSTES, mudanca.ajustes);
      this.ajustesBanco = mudanca.ajustes;
    }
    if (mudanca.destinos) {
      await store.gravarConfigOperador(CHAVE_DESTINOS, mudanca.destinos);
      this.destinosBanco = mudanca.destinos;
    }
    if (mudanca.aprovacaoAberta !== undefined) {
      await store.gravarConfigOperador(CHAVE_APROVACAO_ABERTA, mudanca.aprovacaoAberta);
      this.aprovacaoBanco = mudanca.aprovacaoAberta;
    }
    this.avisar();
    return this.estado();
  }

  aoMudar(fn: (e: EstadoBackoffice) => void): void {
    this.ouvintes.add(fn);
    fn(this.estado());
  }

  private avisar(): void {
    const e = this.estado();
    for (const fn of this.ouvintes) fn(e);
  }
}

// Normaliza para E.164, sem repetir. Invalidos voltam a parte para o erro.
export function normalizarLista(lista: readonly string[]): { validos: string[]; invalidos: string[] } {
  const validos: string[] = [];
  const invalidos: string[] = [];
  for (const bruto of lista) {
    const s = String(bruto).trim();
    if (s === '*') {
      if (!validos.includes('*')) validos.push('*');
      continue;
    }
    const n = normalizarTelefoneE164(s);
    if (!n) invalidos.push(s.slice(0, 40));
    else if (!validos.includes(n)) validos.push(n);
  }
  return { validos, invalidos };
}

export interface OpcoesBackoffice {
  store: LedgerStore;
  config: ConfigBackoffice;
  senha: string | null | undefined; // OPERADOR_APROVADOR_TOKEN
  limiteEscrita?: Record<string, unknown>;
}

// Auth de admin do backoffice: a senha de OPERADOR_APROVADOR_TOKEN no
// cabeçalho Authorization: Bearer. Sem senha no env, o backoffice responde
// 503. Vale para as rotas de config e para as de sugestão do operador.
function criarExigirAdmin(senha: string | null) {
  return (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (!senha) {
      void reply.code(503).send({ erro: 'Backoffice desligado: defina OPERADOR_APROVADOR_TOKEN no servidor.' });
      return false;
    }
    if (!bearerConfere(req.headers.authorization, senha)) {
      void reply.code(401).send({ erro: 'Senha de admin ausente ou inválida.' });
      return false;
    }
    return true;
  };
}

export function registrarRotasBackoffice(app: FastifyInstance, o: OpcoesBackoffice): void {
  const exigir = criarExigirAdmin(o.senha?.trim() || null);

  // Publico: a tela de aprovacao so precisa saber se pede senha.
  app.get('/api/operador/aprovacao', async () => ({ aberta: o.config.aprovacaoAberta() }));

  app.get('/api/admin/config', async (req, reply) => {
    if (!exigir(req, reply)) return reply;
    reply.header('cache-control', 'no-store');
    return o.config.estado();
  });

  app.put<{ Body: { destinos?: unknown; aprovacaoAberta?: unknown; ajustes?: unknown } }>(
    '/api/admin/config',
    { config: o.limiteEscrita ?? {} },
    async (req, reply) => {
      if (!exigir(req, reply)) return reply;
      const b = req.body ?? {};
      const mudanca: { destinos?: string[]; aprovacaoAberta?: boolean; ajustes?: AjustesOperador } = {};
      if (b.ajustes !== undefined) {
        if (!b.ajustes || typeof b.ajustes !== 'object' || Array.isArray(b.ajustes)) {
          return reply.code(400).send({ erro: 'ajustes deve ser um objeto.' });
        }
        const v = validarAjustes(o.config.ajustes(), b.ajustes as Record<string, unknown>);
        if (!v.ok) return reply.code(400).send({ erro: v.erro });
        mudanca.ajustes = v.ajustes;
      }
      if (b.destinos !== undefined) {
        if (!Array.isArray(b.destinos)) return reply.code(400).send({ erro: 'destinos deve ser uma lista de telefones.' });
        const { validos, invalidos } = normalizarLista(b.destinos.map(String));
        if (invalidos.length) return reply.code(400).send({ erro: `Telefone inválido: ${invalidos.join(', ')}. Use o formato +55 11 99999-9999.` });
        if (validos.length > MAX_DESTINOS) return reply.code(400).send({ erro: `No máximo ${MAX_DESTINOS} números.` });
        mudanca.destinos = validos;
      }
      if (b.aprovacaoAberta !== undefined) {
        if (typeof b.aprovacaoAberta !== 'boolean') return reply.code(400).send({ erro: 'aprovacaoAberta deve ser verdadeiro ou falso.' });
        mudanca.aprovacaoAberta = b.aprovacaoAberta;
      }
      reply.header('cache-control', 'no-store');
      return o.config.definir(o.store, mudanca);
    },
  );
}

// --- Sugestões de política do operador (spec 0021, RF6, T123) ---
//
// A sugestão é projeção da memória semântica do ledger do workspace atual
// (últimos 30 dias): nada fica gravado como evento. Decidir grava na config
// global — aprovar aplica o ajuste em `ajustes.preferenciasTransportadora`
// e recusar só registra o motivo, sempre dentro de `ajustes.sugestoesDecididas`.
// Repetir a decisão sobre o mesmo id atualiza a decisão (idempotente).

export interface SugestaoItem {
  id: string;
  transportadora: string;
  tipo: 'canalInicial' | 'janelaPreferida';
  ajuste: { canalInicial?: CanalPreferencia; janelaPreferida?: JanelaPreferida };
  texto?: string; // evidência em pt-BR; ausente numa decidida fora da janela da memória
  status: 'pendente' | 'aprovada' | 'recusada';
  motivo?: string;
  decididaEm?: string;
}

export interface OpcoesSugestoes {
  store: LedgerStore; // raiz: os eventos vêm por req.workspace
  config: ConfigBackoffice;
  senha: string | null | undefined; // OPERADOR_APROVADOR_TOKEN, mesma auth das rotas admin
  limiteEscrita?: Record<string, unknown>;
  janelaMemoriaDias?: number; // default 30, mesma janela do histórico do decisor
  agora?: () => Date; // teste fixa o relógio
}

// A transportadora do workspace é o contato da agenda com parte
// 'transportadora' (a entidade ainda não existe no modelo, BACKLOG 43); sem
// contato cadastrado a chave é 'Transportadora'.
async function transportadoraDoWorkspace(sessao: LedgerStore): Promise<string> {
  const contatos = await sessao.listarContatos();
  // listarContatos traz a sessão + a seed; a transportadora da própria
  // sessão (manual ou bootstrap) vale antes do contato fictício da seed.
  const nome = [...contatos]
    .sort(
      (a, b) => (b.workspaceId === sessao.workspace ? 1 : 0) - (a.workspaceId === sessao.workspace ? 1 : 0),
    )
    .find((c) => c.parte === 'transportadora' && c.nome.trim())?.nome.trim();
  return nome ?? 'Transportadora';
}

async function projetarSugestoes(o: OpcoesSugestoes, workspace: string): Promise<SugestaoItem[]> {
  const sessao = o.store.paraWorkspace(workspace);
  const agora = (o.agora ?? (() => new Date()))();
  const desde = new Date(agora.getTime() - (o.janelaMemoriaDias ?? 30) * 86_400_000).toISOString();
  const eventos = await sessao.eventosDoWorkspaceDesde(desde, TIPOS_MEMORIA_SEMANTICA);
  const memoria = calcularMemoriaSemantica(eventos);
  const geradas = gerarSugestoes(new Map([[await transportadoraDoWorkspace(sessao), memoria]]), agora.toISOString());
  const decididas = o.config.ajustes().sugestoesDecididas ?? {};

  const itens: SugestaoItem[] = geradas.map((s) => {
    const d = decididas[s.id];
    return {
      id: s.id,
      transportadora: s.transportadora,
      tipo: s.tipo,
      ajuste: s.ajuste,
      texto: s.texto,
      status: d?.status ?? 'pendente',
      ...(d?.motivo !== undefined ? { motivo: d.motivo } : {}),
      ...(d ? { decididaEm: d.decididaEm } : {}),
    };
  });
  // Decidida cuja evidência já saiu da janela da memória: continua listada,
  // reconstruída do próprio id ("<slug>:<tipo>").
  const gerados = new Set(geradas.map((s) => s.id));
  const resto = Object.entries(decididas)
    .filter(([id]) => !gerados.has(id))
    .map(([id, d]): SugestaoItem => {
      const [slug, tipo] = id.split(':');
      return {
        id,
        transportadora: slug ?? id,
        tipo: tipo === 'janelaPreferida' ? 'janelaPreferida' : 'canalInicial',
        ajuste: {},
        status: d.status,
        ...(d.motivo !== undefined ? { motivo: d.motivo } : {}),
        decididaEm: d.decididaEm,
      };
    })
    .sort((a, b) => b.decididaEm!.localeCompare(a.decididaEm!));
  return [...itens, ...resto];
}

export function registrarSugestoes(app: FastifyInstance, o: OpcoesSugestoes): void {
  const exigir = criarExigirAdmin(o.senha?.trim() || null);
  const agora = () => (o.agora ?? (() => new Date()))();

  app.get('/api/operador/sugestoes', async (req, reply) => {
    if (!exigir(req, reply)) return reply;
    reply.header('cache-control', 'no-store');
    return { sugestoes: await projetarSugestoes(o, req.workspace) };
  });

  app.post<{ Body: { id?: unknown; acao?: unknown; motivo?: unknown } }>(
    '/api/operador/sugestoes/decidir',
    { config: o.limiteEscrita ?? {} },
    async (req, reply) => {
      if (!exigir(req, reply)) return reply;
      const b = req.body ?? {};
      const id = typeof b.id === 'string' ? b.id.trim() : '';
      if (!id || id.length > 120) return reply.code(400).send({ erro: 'id da sugestão obrigatório.' });
      if (b.acao !== 'aprovar' && b.acao !== 'recusar') {
        return reply.code(400).send({ erro: 'acao deve ser aprovar ou recusar.' });
      }
      let motivo: string | undefined;
      if (b.motivo !== undefined) {
        if (typeof b.motivo !== 'string' || b.motivo.length > 500) {
          return reply.code(400).send({ erro: 'motivo deve ser um texto de até 500 caracteres.' });
        }
        motivo = b.motivo.trim() || undefined;
      }

      // A decisão precisa da evidência atual: sem a sugestão gerada pela
      // memória não há o que aprovar.
      const sessao = o.store.paraWorkspace(req.workspace);
      const desde = new Date(agora().getTime() - (o.janelaMemoriaDias ?? 30) * 86_400_000).toISOString();
      const eventos = await sessao.eventosDoWorkspaceDesde(desde, TIPOS_MEMORIA_SEMANTICA);
      const geradas = gerarSugestoes(
        new Map([[await transportadoraDoWorkspace(sessao), calcularMemoriaSemantica(eventos)]]),
        agora().toISOString(),
      );
      const alvo = geradas.find((s) => s.id === id);
      if (!alvo) return reply.code(404).send({ erro: 'Sugestão não encontrada na evidência atual.' });

      const atual = o.config.ajustes();
      const decididaEm = agora().toISOString();
      const preferencias: PreferenciasTransportadora = { ...(atual.preferenciasTransportadora ?? {}) };
      const feitas: Record<string, DecisaoSugestao> = { ...(atual.sugestoesDecididas ?? {}) };
      if (b.acao === 'aprovar') {
        // Aplicar = fundir o ajuste na preferência da transportadora; a
        // política lê daqui no próximo caso (T143).
        preferencias[alvo.transportadora] = { ...preferencias[alvo.transportadora], ...alvo.ajuste };
        feitas[alvo.id] = { status: 'aprovada', ...(motivo ? { motivo } : {}), decididaEm };
      } else {
        feitas[alvo.id] = { status: 'recusada', ...(motivo ? { motivo } : {}), decididaEm };
      }
      const novo: AjustesOperador = {
        ...atual,
        preferenciasTransportadora: preferencias,
        sugestoesDecididas: feitas,
      };
      await o.config.definir(o.store, { ajustes: novo });
      reply.header('cache-control', 'no-store');
      return { sugestoes: await projetarSugestoes(o, req.workspace) };
    },
  );
}
