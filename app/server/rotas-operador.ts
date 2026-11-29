// Rotas do operador (spec 0017): acionar numa divergencia (RF4, T741),
// planos de contato e a decisao do analista (RF11, T750), linha do tempo e
// evidencia do caso (RF26, T770).
//
// Autorizacao (matriz do plano):
// - acionar, planos, linha do tempo e evidencia: sessao dona do pedido. A
//   seed e so leitura (403) e pedido de outro workspace nao existe (404).
// - aprovar, recusar e ajustar: credencial de aprovador (Bearer
//   OPERADOR_APROVADOR_TOKEN, comparada em tempo constante), nunca o cookie.
//   O plano e achado pelo planoId em qualquer workspace, menos a seed.
//
// Decisao sob a trava do pedido (a mesma do fluxo antes do efeito, T751):
// 409 quando o plano nao esta proposto, o prazo venceu, o caso fechou, a
// versao e antiga ou o roteiro mudou. O evento leva planoId, versao e hash do
// roteiro; o fluxo e sinalizado depois do commit e rele o ledger.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { linhaDoTempoCaso, projetarCasos, projetarPlanosContato } from '../shared/casos.js';
import type { Caso, Evento, FonteDocumento, Parte } from '../shared/model.js';
import { propagar } from '../shared/rules.js';
import type { AlvoOperador } from '../operador/index.js';
import { CANAIS_COM_APROVACAO, preferenciaDeTransportadora, type CanalOperador, type PreferenciasTransportadora } from '../operador/politica.js';
import type { PortasFluxo } from '../operador/fluxo/caso.js';
import { ajustarRoteiro, hashRoteiro, lerRoteiroGuardado, serializarRoteiro } from '../operador/roteiro.js';
import { bearerConfere } from './controle.js';
import { pedidoDoCaso } from './portas-operador.js';
import type { CanalSSE } from './sse.js';
import type { ContatoDaAgenda, LedgerStore } from './store.js';
import { memoriasPorTransportadora, chaveTransportadoraDoPedido, type MemoriaSemantica } from '../operador/memoria.js';
import { canaisDisponiveisDoCaso } from '../operador/fluxo/caso.js';
import { gerarSugestoes, type DecisaoSugestao, type SugestaoPolitica } from '../operador/sugestao.js';
import { calcularResumo, inicioDoDiaSaoPaulo } from '../operador/resumo.js';
import { montarContextoDecisao, proporProximaAcao, type CanalDecisao } from '../operador/agente/decisor.js';
import type { ClienteClaude } from '../operador/agente/claude.js';
import { ValorStore } from './valor-store.js';
import { mimeDocumentoEvidencia } from './evidencia-mime.js';

export interface OpcoesRotasOperador {
  store: LedgerStore; // raiz
  canal: CanalSSE;
  seedWs: string;
  token: string | null | undefined; // OPERADOR_APROVADOR_TOKEN
  // Backoffice: aprovar plano sem senha (demo). O clique continua humano.
  aprovacaoAberta?: () => boolean;
  operador: AlvoOperador;
  // As mesmas portas do fluxo, quando ele existe: a tela pergunta aqui quais
  // canais o operador consegue usar no caso (regra identica a lerCanais).
  portasFluxo?: () => PortasFluxo | null;
  limiteEscrita?: Record<string, unknown>; // config de rate limit das escritas
  retencaoDias?: number;
  agora?: () => number;
  // Canais com adaptador configurado neste ambiente (as mesmas chaves do
  // mapa de portas do fluxo). Ausente: nenhum canal sai como disponivel —
  // nunca se declara canal que o fluxo nao executaria (spec 0032, RF5).
  canaisOperador?: readonly string[];
  // Lista de destinos da politica (a do backoffice, mesma do fluxo).
  destinosPermitidos?: () => readonly string[];
  // Cliente do decisor (spec 0032, RF4): a rota consultiva monta o contexto
  // deterministico e chama proporProximaAcao. Ausente: proposta null com
  // motivo, nunca erro nem efeito.
  decisorCliente?: () => ClienteClaude;
  // Prazo de resposta por canal para o contexto do decisor (mesma fonte do
  // backoffice, relida a cada chamada).
  prazosRespostaMin?: () => Partial<Record<CanalDecisao, number>>;
}

// Declaracao vinda de canal do operador: caso nascido dela nao aciona
// escada nova (invariante 7).
const FONTES_DO_OPERADOR: ReadonlySet<FonteDocumento> = new Set<FonteDocumento>([
  'email_transportadora',
  'whatsapp_transportadora',
  'ligacao_transportadora',
]);

const HEX64 = /^[0-9a-f]{64}$/;
const CODIGO = /^[a-z][a-z0-9_]{0,47}$/;
const DIA_MS = 86_400_000;

class Recusa extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly motivo?: string,
  ) {
    super(message);
  }
}

const recusar = (reply: FastifyReply, r: Recusa): FastifyReply =>
  reply.code(r.status).send({ erro: r.message, ...(r.motivo ? { motivo: r.motivo } : {}) });

// Media type servido para cada tipo de evidencia. Conteudo de terceiro: o
// e-mail bruto sai como texto e nada e interpretado como HTML.
function tipoDeConteudo(tipo: string, conteudo: Buffer): string {
  if (tipo === 'roteiro') return 'application/json; charset=utf-8';
  if (tipo === 'audio') {
    const cab = conteudo.subarray(0, 4).toString('latin1');
    if (cab === 'RIFF') return 'audio/wav';
    if (cab === 'OggS') return 'audio/ogg';
    if (cab.startsWith('ID3') || (conteudo[0] === 0xff && ((conteudo[1] ?? 0) & 0xe0) === 0xe0)) return 'audio/mpeg';
    if (cab === 'fLaC') return 'audio/flac';
    return 'application/octet-stream';
  }
  if (tipo === 'documento') return mimeDocumentoEvidencia(conteudo);
  if (tipo === 'transcricao' || tipo === 'whatsapp') {
    try {
      JSON.parse(conteudo.toString('utf8'));
      return 'application/json; charset=utf-8';
    } catch {
      return 'text/plain; charset=utf-8';
    }
  }
  return 'text/plain; charset=utf-8'; // eml e o resto
}

export type ResultadoAcionar =
  | { ok: true; fluxoId: string; parte: Parte }
  | { ok: false; status: number; erro: string; motivo?: string };

// Acionar o operador num caso (T741). A rota e a ferramenta do Assistente
// IA (spec 0020, RF6) passam por aqui: mesma regra, mesma política.
export async function acionarCaso(
  o: Pick<OpcoesRotasOperador, 'store' | 'seedWs' | 'operador'>,
  workspace: string,
  casoId: string,
): Promise<ResultadoAcionar> {
  const nao = (status: number, erro: string, motivo?: string): ResultadoAcionar => ({ ok: false, status, erro, ...(motivo ? { motivo } : {}) });
  const pedidoId = pedidoDoCaso(casoId);
  if (!pedidoId) return nao(404, 'caso não encontrado');
  const dono = await o.store.paraWorkspace(workspace).wsDoPedido(pedidoId);
  if (dono === null) return nao(404, 'caso não encontrado');
  const s = o.store.paraWorkspace(dono);
  if (s.workspace === o.seedWs) return nao(403, 'Pedidos de exemplo são somente leitura: não dá para acionar o operador neles.');
  const eventos = await s.eventosDoPedido(pedidoId);
  const caso = projetarCasos(eventos).find((c) => c.id === casoId);
  if (!caso) return nao(404, 'caso não encontrado');
  if (caso.origem !== 'divergencia' || !caso.divergencia) {
    return nao(409, 'Só um caso de divergência aciona o operador.', 'caso_nao_divergencia');
  }
  const d = caso.divergencia;
  if (FONTES_DO_OPERADOR.has(d.fonteA) || FONTES_DO_OPERADOR.has(d.fonteB)) {
    return nao(409, 'Divergência nascida de resposta a um canal do operador não abre escada nova.', 'caso_de_canal_do_operador');
  }
  if (caso.status === 'resolvido') return nao(409, 'Caso resolvido: reabra antes de acionar o operador.', 'caso_fechado');
  if (!o.operador.habilitado(s.workspace)) {
    return nao(403, 'O operador não está habilitado para este workspace.', 'workspace_nao_habilitado');
  }
  const assumido = eventos.some((e) => e.tipo === 'operador_assumiu' && (e.payload as { casoId?: unknown }).casoId === caso.id);
  if (assumido) return nao(409, 'O operador já foi acionado nesta divergência.', 'ja_acionado');
  const fluxo = o.operador.fluxo();
  if (!fluxo) return nao(503, 'O operador não está no ar nesta instância. Tente de novo em instantes.', 'operador_indisponivel');
  const parte: Parte = propagar(d)[0]?.parte ?? 'transportadora';
  const r = await fluxo.abrir(o.operador.entradaDoCaso(s.workspace, caso, 'acionar_operador', parte));
  if (!r.aberto) {
    return nao(
      409,
      r.motivo === 'fluxo_ativo'
        ? 'Já há um operador trabalhando outro caso deste pedido com a mesma parte. Aguarde ele terminar ou resolva aquele caso.'
        : 'O operador já foi acionado nesta divergência.',
      r.motivo,
    );
  }
  return { ok: true, fluxoId: r.fluxoId, parte };
}

export function registrarRotasOperador(app: FastifyInstance, o: OpcoesRotasOperador): void {
  const agora = (): number => (o.agora ? o.agora() : Date.now());

  // Store do dono do caso entre os visiveis (sessao + seed); 404 fora disso.
  async function donoDoCaso(req: FastifyRequest, casoId: string): Promise<{ s: LedgerStore; pedidoId: string }> {
    const pedidoId = pedidoDoCaso(casoId);
    if (!pedidoId) throw new Recusa(404, 'caso não encontrado');
    const dono = await o.store.paraWorkspace(req.workspace).wsDoPedido(pedidoId);
    if (dono === null) throw new Recusa(404, 'caso não encontrado');
    return { s: o.store.paraWorkspace(dono), pedidoId };
  }

  // Sessao dona: a seed e visivel a todos, mas o caso dela nao e da sessao.
  async function casoDaSessao(req: FastifyRequest, casoId: string): Promise<{ s: LedgerStore; eventos: Evento[]; caso: Caso }> {
    const { s, pedidoId } = await donoDoCaso(req, casoId);
    if (s.workspace !== req.workspace) throw new Recusa(403, 'Só a sessão dona do caso vê o trabalho do operador.');
    const eventos = await s.eventosDoPedido(pedidoId);
    const caso = projetarCasos(eventos).find((c) => c.id === casoId);
    if (!caso) throw new Recusa(404, 'caso não encontrado');
    return { s, eventos, caso };
  }

  const tratar = <R extends FastifyRequest>(fn: (req: R, reply: FastifyReply) => Promise<unknown>) =>
    async (req: R, reply: FastifyReply): Promise<unknown> => {
      try {
        return await fn(req, reply);
      } catch (e) {
        if (e instanceof Recusa) return recusar(reply, e);
        throw e;
      }
    };

  // Fontes da leitura da escada. Com as portas do fluxo (a mesma instancia
  // que executa o caso, injetada tambem pelos testes) contato, adaptadores
  // e destinos vem delas; sem operador no ar, a agenda do store e o mapa de
  // canais do ambiente respondem pela mesma regra.
  const fontesDaEscada = (
    s: LedgerStore,
  ): {
    portas: PortasFluxo | null;
    canais: readonly string[];
    contato: (workspace: string, parte: Parte, canal: CanalOperador) => Promise<ContatoDaAgenda | null>;
    destinosPermitidos: () => Promise<readonly string[]>;
  } => {
    const portas = o.portasFluxo?.() ?? null;
    return {
      portas,
      canais: portas ? Object.keys(portas.canais) : (o.canaisOperador ?? []),
      contato: portas ? (ws, p, c) => portas.contato(ws, p, c) : (_ws, p, c) => s.contatoDaParte(p, c),
      destinosPermitidos: portas ? () => portas.destinosPermitidos() : async () => o.destinosPermitidos?.() ?? [],
    };
  };

  // --- US3: acionar o operador numa divergencia (T741) ---

  app.post<{ Params: { id: string } }>(
    '/api/casos/:id/acionar',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      const r = await acionarCaso(o, req.workspace, req.params.id);
      if (!r.ok) throw new Recusa(r.status, r.erro, r.motivo);
      return r;
    }),
  );

  // --- US2: planos de contato (T750) ---

  app.get<{ Params: { id: string } }>(
    '/api/casos/:id/planos',
    tratar(async (req) => {
      const { eventos, caso } = await casoDaSessao(req, req.params.id);
      return { planos: projetarPlanosContato(eventos).filter((p) => p.casoId === caso.id) };
    }),
  );

  // Canais do caso (spec 0032, RF5): a mesma regra da escada — agenda,
  // adaptador configurado e destino permitido — respondida pela rota, nao
  // estimada pela tela. 'preferido' so aparece quando o canal preferido da
  // transportadora tambem esta autorizado (preferencia nao cria canal): a
  // preferencia aprovada e procurada pelas mesmas chaves do lerCanais do
  // fluxo (id e nome dos contatos, transportadora do pedido, parte, '*').
  app.get<{ Params: { id: string } }>(
    '/api/casos/:id/canais',
    tratar(async (req) => {
      const { s, eventos, caso } = await casoDaSessao(req, req.params.id);
      const parte: Parte = caso.divergencia
        ? (propagar(caso.divergencia)[0]?.parte ?? 'transportadora')
        : (caso.donoPapel ?? 'transportadora');
      const fontes = fontesDaEscada(s);
      const canais = await canaisDisponiveisDoCaso({
        canais: fontes.canais,
        contato: fontes.contato,
        destinosPermitidos: fontes.destinosPermitidos,
        workspace: s.workspace,
        parte,
      });
      // O lerCanais da escada le o contato de TODOS os canais — o nome e
      // chave de preferencia aprovada mesmo sem adaptador. A faixa so
      // consultou os canais com adaptador; para o resto da escada a agenda
      // e lida aqui, so para as chaves.
      const chavesPreferencia: string[] = [];
      for (const c of canais) {
        const contato = c.contato ?? (c.motivo === 'sem_canal' ? await fontes.contato(s.workspace, parte, c.canal) : null);
        if (!contato) continue;
        chavesPreferencia.push(String(contato.id));
        const nome = contato.nome.trim();
        if (nome) chavesPreferencia.push(nome);
      }
      const chaveT = chaveTransportadoraDoPedido(eventos, caso.pedidoId);
      if (chaveT !== null) chavesPreferencia.push(chaveT);
      chavesPreferencia.push(parte, '*');
      // As portas do fluxo ja fundem base/backoffice + workspace config;
      // sem elas (instancia sem operador) vale a leitura direta do config.
      const mapa = fontes.portas?.preferenciasTransportadora
        ? await fontes.portas.preferenciasTransportadora(s.workspace)
        : ((await s.lerConfigWorkspace(CHAVE_PREFS)) as PreferenciasTransportadora | null);
      const pref = preferenciaDeTransportadora(mapa ?? undefined, chavesPreferencia);
      const preferido =
        pref?.canalInicial && canais.some((c) => c.canal === pref.canalInicial && c.disponivel)
          ? pref.canalInicial
          : undefined;
      return {
        parte,
        canais: canais.map((c) => ({
          canal: c.canal,
          disponivel: c.disponivel,
          ...(c.motivo ? { motivo: c.motivo } : {}),
          ...(c.contato ? { contato: { nome: c.contato.nome, destino: c.contato.destino } } : {}),
        })),
        ...(preferido ? { preferido } : {}),
      };
    }),
  );

  // Proposta consultiva da proxima acao (spec 0032, RF4). O contexto sai do
  // ledger do caso filtrado pelas mesmas guardas do fluxo (canaisDisponiveis
  // da regra da escada, memoria por transportadora, prazos do backoffice); o
  // modelo so devolve a decisao tipada, e validarDecisao ja rejeita canal
  // que a guarda nao deu. Nenhum efeito sai daqui: a proposta e dado para o
  // analista, nunca mandato — executar segue o caminho normal de plano e
  // aprovacao.
  app.post<{ Params: { id: string } }>(
    '/api/casos/:id/proxima-acao',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      const { s, eventos, caso } = await casoDaSessao(req, req.params.id);
      const parte: Parte = caso.divergencia
        ? (propagar(caso.divergencia)[0]?.parte ?? 'transportadora')
        : (caso.donoPapel ?? 'transportadora');
      const fontes = fontesDaEscada(s);
      const canais = await canaisDisponiveisDoCaso({
        canais: fontes.canais,
        contato: fontes.contato,
        destinosPermitidos: fontes.destinosPermitidos,
        workspace: s.workspace,
        parte,
      });
      const disponiveis = canais.filter((c) => c.disponivel).map((c) => c.canal as CanalDecisao);
      const { mapa } = await memoriasDaSessao(s);
      const ctx = montarContextoDecisao({
        eventos,
        caso,
        canaisDisponiveis: disponiveis,
        canaisAprovacao: disponiveis.filter((c) => (CANAIS_COM_APROVACAO as readonly string[]).includes(c)),
        historicoTransportadora: mapa.get(chaveTransportadoraDoPedido(eventos, caso.pedidoId))?.historico,
        prazosRespostaMin: o.prazosRespostaMin?.(),
        agoraMs: agora(),
      });
      const base = { momento: ctx.momento, canaisDisponiveis: disponiveis };
      const cliente = o.decisorCliente?.();
      if (!cliente) return { ...base, proposta: null, motivo: 'ia_indisponivel' };
      const r = await proporProximaAcao(cliente, ctx);
      if (!r.ok) return { ...base, proposta: null, motivo: r.motivo, ...(r.uso ? { uso: r.uso } : {}) };
      return { ...base, proposta: r.decisao, modelo: r.modelo, ...(r.uso ? { uso: r.uso } : {}) };
    }),
  );

  const exigirAprovador = (req: FastifyRequest): void => {
    if (o.aprovacaoAberta?.()) return;
    if (!bearerConfere(req.headers.authorization, o.token)) throw new Recusa(401, 'Credencial de aprovador ausente ou inválida.');
  };

  type Acao = 'aprovar' | 'recusar' | 'ajustar';
  type CorpoDecisao = { versao?: unknown; hashRoteiro?: unknown; motivo?: unknown; campos?: unknown };

  const decidir = (acao: Acao) =>
    tratar<FastifyRequest<{ Params: { planoId: string }; Body: CorpoDecisao }>>(async (req, reply) => {
      exigirAprovador(req);
      const { planoId } = req.params;
      if (!HEX64.test(planoId)) throw new Recusa(404, 'plano não encontrado');
      const b = req.body ?? {};
      if (typeof b.versao !== 'number' || !Number.isInteger(b.versao) || b.versao < 1) throw new Recusa(400, 'versao deve ser inteiro positivo');
      const versao = b.versao;
      if (acao === 'aprovar' && (typeof b.hashRoteiro !== 'string' || !HEX64.test(b.hashRoteiro))) {
        throw new Recusa(400, 'hashRoteiro deve ser o sha256 do roteiro aprovado');
      }
      if (acao === 'recusar' && (typeof b.motivo !== 'string' || !CODIGO.test(b.motivo))) {
        throw new Recusa(400, 'motivo deve ser um código curto (letras minúsculas, dígitos e _)');
      }
      if (acao === 'ajustar' && (!b.campos || typeof b.campos !== 'object' || Array.isArray(b.campos))) {
        throw new Recusa(400, 'campos deve ser um objeto');
      }

      const donos = await o.store.pedidosDoPlano(planoId);
      if (donos.length !== 1) throw new Recusa(404, 'plano não encontrado');
      const { workspaceId, pedidoId } = donos[0]!;
      if (workspaceId === o.seedWs) throw new Recusa(403, 'Pedidos de exemplo são somente leitura.');
      const s = o.store.paraWorkspace(workspaceId);

      const r = await s.transaction(async (tx) => {
        await tx.travarPedido(pedidoId);
        const eventos = await tx.eventosDoPedido(pedidoId);
        const plano = projetarPlanosContato(eventos).find((p) => p.planoId === planoId);
        if (!plano) throw new Recusa(404, 'plano não encontrado');
        const caso = projetarCasos(eventos).find((c) => c.id === plano.casoId);
        if (!caso || caso.status === 'resolvido') throw new Recusa(409, 'O caso já fechou: nada sai.', 'caso_fechado');
        if (plano.estado !== 'proposto') throw new Recusa(409, `O plano não está esperando decisão (${plano.estado}).`, `plano_${plano.estado}`);
        const prazo = Date.parse(plano.prazo);
        if (!Number.isFinite(prazo) || prazo <= agora()) throw new Recusa(409, 'O prazo de decisão do plano venceu.', 'prazo_vencido');
        if (versao !== plano.versao) throw new Recusa(409, `Versão antiga do plano: a atual é a ${plano.versao}.`, 'versao_antiga');
        const planejado = [...eventos]
          .reverse()
          .find((e) => e.tipo === 'contato_planejado' && (e.payload as { planoId?: unknown }).planoId === planoId);
        const pl = (planejado?.payload ?? {}) as Record<string, unknown>;
        const fluxoId = typeof pl['fluxoId'] === 'string' ? pl['fluxoId'] : null;
        const base = { ...(fluxoId ? { fluxoId } : {}), casoId: caso.id, planoId, aprovador: 'aprovador' };

        if (acao === 'aprovar') {
          if (b.hashRoteiro !== plano.hashRoteiro) throw new Recusa(409, 'O roteiro mudou desde que a tela carregou.', 'roteiro_mudou');
          const ev = await tx.append(pedidoId, 'contato_aprovado', { ...base, versao, hashRoteiro: plano.hashRoteiro });
          return { ev, fluxoId, versao };
        }
        if (acao === 'recusar') {
          const ev = await tx.append(pedidoId, 'contato_recusado', { ...base, versao, hashRoteiro: plano.hashRoteiro, motivo: b.motivo });
          return { ev, fluxoId, versao };
        }
        // Ajustar: versao nova com os campos mudados, roteiro novo em evidencia.
        const guardado = await tx.evidencia(plano.hashRoteiro);
        const roteiro = guardado ? lerRoteiroGuardado(guardado) : null;
        if (!roteiro) throw new Recusa(409, 'O roteiro deste plano não está mais disponível.', 'roteiro_indisponivel');
        const ajuste = ajustarRoteiro(roteiro, b.campos);
        if (!ajuste.ok) throw new Recusa(400, ajuste.erro);
        const conteudo = serializarRoteiro(ajuste.roteiro);
        const hash = hashRoteiro(conteudo);
        await tx.guardarEvidencia(hash, 'roteiro', conteudo, new Date(agora() + (o.retencaoDias ?? 90) * DIA_MS));
        const nova = plano.versao + 1;
        const ev = await tx.append(pedidoId, 'contato_planejado', {
          ...(fluxoId ? { fluxoId } : {}),
          casoId: caso.id,
          planoId,
          versao: nova,
          canal: plano.canal,
          contatoId: plano.contatoId,
          hashRoteiro: hash,
          prazo: plano.prazo,
          custoEstimadoBrl: plano.custoEstimadoBrl,
          ...(typeof pl['motivo'] === 'string' ? { motivo: pl['motivo'] } : {}),
          ajustadoPor: 'aprovador',
        });
        return { ev, fluxoId, versao: nova };
      });

      o.canal.evento(r.ev, workspaceId);
      // O sinal so acelera: sem ele, o fluxo rele o ledger no prazo.
      const fluxo = o.operador.fluxo();
      if (fluxo && r.fluxoId) await fluxo.aprovar(r.fluxoId, planoId, r.versao).catch(() => undefined);
      const plano = projetarPlanosContato(await s.eventosDoPedido(pedidoId)).find((p) => p.planoId === planoId);
      return reply.send({ ok: true, plano });
    });

  app.post('/api/planos/:planoId/aprovar', { config: o.limiteEscrita ?? {} }, decidir('aprovar'));
  app.post('/api/planos/:planoId/recusar', { config: o.limiteEscrita ?? {} }, decidir('recusar'));
  app.post('/api/planos/:planoId/ajustar', { config: o.limiteEscrita ?? {} }, decidir('ajustar'));

  // --- US5: linha do tempo e evidencia (T770) ---

  app.get<{ Params: { id: string } }>(
    '/api/casos/:id/linha-tempo',
    tratar(async (req) => {
      const { eventos, caso } = await casoDaSessao(req, req.params.id);
      return { itens: linhaDoTempoCaso(eventos, caso.id) };
    }),
  );

  // So hash citado na linha do tempo do caso, no workspace da sessao: nem
  // outro caso nem outro workspace servem de atalho para a tabela.
  app.get<{ Params: { id: string; hash: string } }>(
    '/api/casos/:id/evidencias/:hash',
    tratar(async (req, reply) => {
      const hash = req.params.hash.toLowerCase();
      if (!HEX64.test(hash)) throw new Recusa(404, 'evidência não encontrada');
      const { s, eventos, caso } = await casoDaSessao(req, req.params.id);
      const citados = new Set(linhaDoTempoCaso(eventos, caso.id).flatMap((i) => i.hashes ?? []));
      if (!citados.has(hash)) throw new Recusa(404, 'evidência não encontrada');
      const ev = await s.evidenciaComTipo(hash);
      if (!ev) throw new Recusa(404, 'evidência não encontrada');
      return reply
        .header('content-type', tipoDeConteudo(ev.tipo, ev.conteudo))
        .header('cache-control', 'private, no-store')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .header('x-evidencia-tipo', ev.tipo)
        .send(ev.conteudo);
    }),
  );

  // --- Memoria, sugestoes, permissao de inferencia e resumo (spec 0032) ---
  // Tudo escopado no workspace da sessao: a memoria e projecao do proprio
  // ledger, a decisao de sugestao e a permissao de visao so gravam no
  // workspace da sessao, e o resumo nao cruza fronteira. Aprovacao segue a
  // mesma regra dos planos: credencial de aprovador, nunca so o cookie.

  const DIAS_MEMORIA = 30;
  const CHAVE_PREFS = 'preferencias_transportadora';
  const CHAVE_DECIDIDAS = 'sugestoes_decididas';
  const CHAVE_VISAO = 'permissao_visao';
  const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const aprovadorOk = (req: FastifyRequest): boolean => bearerConfere(req.headers.authorization, o.token) || o.aprovacaoAberta?.() === true;

  // Memorias por transportadora do workspace + rotulo legivel quando a
  // entidade existe (transp:<id> -> nome; as demais chaves valem por si).
  async function memoriasDaSessao(s: LedgerStore): Promise<{ mapa: Map<string, MemoriaSemantica>; rotulos: Map<string, string> }> {
    const desde = new Date(agora() - DIAS_MEMORIA * DIA_MS).toISOString();
    const eventos = await s.eventosDoWorkspaceDesde(desde);
    const mapa = memoriasPorTransportadora(eventos);
    const rotulos = new Map<string, string>();
    if ([...mapa.keys()].some((k) => k.startsWith('transp:'))) {
      const v = new ValorStore(s.banco, s.workspace);
      for (const t of await v.transportadoras()) {
        const chave = `transp:${t.id}`;
        if (mapa.has(chave)) rotulos.set(chave, t.nome);
      }
    }
    for (const k of mapa.keys()) if (!rotulos.has(k)) rotulos.set(k, k);
    return { mapa, rotulos };
  }

  // Sugestao com rotulo no texto (a chave estavel continua no id e no
  // campo transportadora; o texto le o rotulo para o analista).
  function sugestaoRotulada(s: SugestaoPolitica, rotulos: Map<string, string>): SugestaoPolitica & { rotulo: string } {
    const rotulo = rotulos.get(s.transportadora) ?? s.transportadora;
    return { ...s, rotulo, texto: s.texto.replace(`${s.transportadora}:`, `${rotulo}:`) };
  }

  app.get(
    '/api/operador/memoria',
    tratar(async (req) => {
      const s = o.store.paraWorkspace(req.workspace);
      const { mapa, rotulos } = await memoriasDaSessao(s);
      const transportadoras = [...mapa.keys()].sort().map((chave) => ({
        chave,
        rotulo: rotulos.get(chave) ?? chave,
        memoria: mapa.get(chave)!,
      }));
      return { geradaEm: new Date(agora()).toISOString(), transportadoras };
    }),
  );

  app.get(
    '/api/operador/sugestoes',
    tratar(async (req) => {
      const s = o.store.paraWorkspace(req.workspace);
      const { mapa, rotulos } = await memoriasDaSessao(s);
      const decididas = (await s.lerConfigWorkspace(CHAVE_DECIDIDAS)) as Record<string, DecisaoSugestao> | null;
      const agoraIso = new Date(agora()).toISOString();
      const sugestoes = gerarSugestoes(mapa, agoraIso).map((sg) => {
        const d = decididas?.[sg.id];
        return { ...sugestaoRotulada(sg, rotulos), status: d?.status ?? 'pendente', ...(d?.motivo ? { motivo: d.motivo } : {}), ...(d?.decididaEm ? { decididaEm: d.decididaEm } : {}) };
      });
      return { sugestoes };
    }),
  );

  // Aprovar ou recusar a sugestao: credencial de aprovador, id por id. A
  // aprovada vira preferencia do workspace so para a chave da propria
  // sugestao — nunca amplia mandato nem troca destino.
  app.post<{ Body: { id?: unknown; acao?: unknown; motivo?: unknown } }>(
    '/api/operador/sugestoes/decidir',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      if (!aprovadorOk(req)) throw new Recusa(401, 'Credencial de aprovador ausente ou inválida.');
      const id = typeof req.body?.id === 'string' ? req.body.id : null;
      const acao = req.body?.acao;
      const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.slice(0, 200) : undefined;
      if (!id || (acao !== 'aprovar' && acao !== 'recusar')) throw new Recusa(422, 'id e acao (aprovar|recusar) são obrigatórios');
      const s = o.store.paraWorkspace(req.workspace);
      const { mapa, rotulos } = await memoriasDaSessao(s);
      const atual = gerarSugestoes(mapa, new Date(agora()).toISOString()).find((sg) => sg.id === id);
      if (!atual) throw new Recusa(404, 'sugestão não encontrada');
      // Decisao e ajuste da preferencia sao uma so gravacao: a trava
      // serializa decisoes concorrentes e a transacao garante que nunca
      // fica decisao aprovada sem o ajuste dela (nem o contrario).
      const decisao = await s.transaction(async (tx) => {
        await tx.travarConfigWorkspace(CHAVE_DECIDIDAS);
        const decididas = ((await tx.lerConfigWorkspace(CHAVE_DECIDIDAS)) as Record<string, DecisaoSugestao> | null) ?? {};
        const d: DecisaoSugestao = {
          status: acao === 'aprovar' ? 'aprovada' : 'recusada',
          ...(motivo ? { motivo } : {}),
          decididaEm: new Date(agora()).toISOString(),
        };
        decididas[id] = d;
        const prefs = ((await tx.lerConfigWorkspace(CHAVE_PREFS)) as Record<string, Record<string, unknown>> | null) ?? {};
        if (acao === 'aprovar') {
          prefs[atual.transportadora] = { ...(prefs[atual.transportadora] ?? {}), ...atual.ajuste };
        } else {
          // Recusar desfaz o ajuste que a mesma sugestao tinha aprovado.
          const cur = prefs[atual.transportadora];
          if (cur) {
            for (const k of Object.keys(atual.ajuste)) if (cur[k] === (atual.ajuste as Record<string, unknown>)[k]) delete cur[k];
            if (Object.keys(cur).length === 0) delete prefs[atual.transportadora];
          }
        }
        await tx.gravarConfigWorkspace(CHAVE_DECIDIDAS, decididas);
        await tx.gravarConfigWorkspace(CHAVE_PREFS, prefs);
        return d;
      });
      const comRotulo = sugestaoRotulada(atual, rotulos);
      return { ok: true, sugestao: { ...comRotulo, status: decisao.status, ...(motivo ? { motivo } : {}), decididaEm: decisao.decididaEm } };
    }),
  );

  // Permissao executavel de inferencia de comprovante, por workspace
  // (spec 0032, RF3). GET le da sessao; PUT escreve so com credencial de
  // aprovador — nao e flag de cliente nem a presenca de chave.
  app.get(
    '/api/operador/permissoes/visao',
    tratar(async (req) => {
      const s = o.store.paraWorkspace(req.workspace);
      const v = await s.lerConfigWorkspace(CHAVE_VISAO);
      return { workspaceId: s.workspace, visaoComprovante: !!v && typeof v === 'object' && (v as { visaoComprovante?: unknown }).visaoComprovante === true };
    }),
  );

  // O escopo e sempre o da sessao: workspaceId no body tem de bater com ela;
  // um alvo divergente e rejeitado (administrar outro workspace exigiria um
  // contrato separado, nao um PUT oportunista).
  app.put<{ Body: { workspaceId?: unknown; visaoComprovante?: unknown } }>(
    '/api/operador/permissoes/visao',
    { config: o.limiteEscrita ?? {} },
    tratar(async (req) => {
      if (!aprovadorOk(req)) throw new Recusa(401, 'Credencial de aprovador ausente ou inválida.');
      const wid = req.body?.workspaceId;
      if (wid !== undefined && (typeof wid !== 'string' || !REGEX_UUID.test(wid))) {
        throw new Recusa(400, 'workspaceId deve ser o UUID do workspace da sessão.');
      }
      if (typeof wid === 'string' && wid !== req.workspace) {
        throw new Recusa(403, 'A permissão só pode ser alterada no workspace da sessão.', 'workspace_divergente');
      }
      const ligada = req.body?.visaoComprovante === true;
      const s = o.store.paraWorkspace(req.workspace);
      await s.gravarConfigWorkspace(CHAVE_VISAO, { visaoComprovante: ligada });
      return { ok: true, workspaceId: req.workspace, visaoComprovante: ligada };
    }),
  );

  // Resumo do operador (RF5): projecao do proprio ledger; desde opcional,
  // padrao meia-noite de Sao Paulo. Nunca vaza entre workspaces.
  app.get<{ Querystring: { desde?: string } }>(
    '/api/operador/resumo',
    tratar(async (req) => {
      const desdeParam = req.query?.desde;
      const desde = typeof desdeParam === 'string' && !Number.isNaN(Date.parse(desdeParam)) ? new Date(desdeParam).toISOString() : inicioDoDiaSaoPaulo(agora());
      const s = o.store.paraWorkspace(req.workspace);
      const eventos = await s.eventosDoWorkspaceDesde(desde);
      return calcularResumo(eventos, desde);
    }),
  );
}
