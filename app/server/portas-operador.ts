// Adaptadores das portas do operador (spec 0017) sobre o LedgerStore real.
// mcp.ts, webhooks.ts e evidencia.ts definem as portas sem conhecer o banco;
// aqui cada uma vira consulta escopada pelo workspace que o token, o aceite
// do fornecedor ou o registro trazem. O store passado e o raiz: cada leitura
// abre paraWorkspace(ws) e nunca le a seed junto (A2).

import { projetarCasos, projetarPlanosContato, projetarTentativas, type PlanoContatoProjetado } from '../shared/casos.js';
import { chaveConversa } from '../operador/canais/conversa-whatsapp.js';
import { TIPOS_DOCUMENTO, type Evento } from '../shared/model.js';
import { projetar } from '../shared/projection.js';
import {
  avaliarPolitica,
  CANAIS_COM_APROVACAO,
  normalizarTelefoneE164,
  type ContadoresPolitica,
  type EstadoKillSwitch,
  type PreferenciasTransportadora,
} from '../operador/politica.js';
import {
  chaveEfeito,
  hashDestinos,
  type ResultadoEfeito,
  type RespostaEnvio,
  type EstadoCasoFluxo,
  type PortasFluxo,
} from '../operador/fluxo/caso.js';
import { chaveTransportadoraDoPedido } from '../operador/memoria.js';
import type { PedidoEfeitoImediato, PedidoRetorno } from './agente/tipos.js';
import type { CasoLidoMcp, EscopoTokenMcp, PortaMcp } from '../operador/mcp.js';
import type { PortaDedupeWebhook, PortaTentativasWebhook, PortasWebhook, WebhookAceito } from '../operador/webhooks.js';
import type { PortaEvidencias, RegistroEvidencia } from '../operador/evidencia.js';
import type { LedgerStore } from './store.js';

// casoId = pedidoId:seq (spec 0011). null quando a forma nao bate.
export function pedidoDoCaso(casoId: string): string | null {
  const m = /^(.+):(\d+)$/.exec(casoId);
  return m ? m[1]! : null;
}

const DOCUMENTOS: ReadonlySet<string> = new Set(TIPOS_DOCUMENTO);

// Pergunta fechada do plano mais recente do caso, quando o fluxo a grava no
// payload como codigo (o roteiro preenchido fica fora do ledger, RF25).
function perguntaDoCaso(eventos: readonly Evento[], casoId: string): string | null {
  for (let i = eventos.length - 1; i >= 0; i -= 1) {
    const ev = eventos[i]!;
    if (ev.tipo !== 'contato_planejado') continue;
    const p = ev.payload as { casoId?: unknown; pergunta?: unknown };
    if (p.casoId === casoId && typeof p.pergunta === 'string') return p.pergunta;
  }
  return null;
}

// Projecao do caso para o MCP. Devolve campos a mais do que a lista fechada
// nao precisa; projetarCasoMcp filtra de novo campo a campo.
export async function lerCasoParaMcp(raiz: LedgerStore, workspaceId: string, casoId: string): Promise<CasoLidoMcp | null> {
  const pedidoId = pedidoDoCaso(casoId);
  if (!pedidoId) return null;
  const eventos = await raiz.paraWorkspace(workspaceId).eventosDoPedido(pedidoId);
  const caso = projetarCasos(eventos).find((c) => c.id === casoId);
  if (!caso) return null;
  const campos = projetar(eventos).pedido?.campos ?? {};
  const ultimoDoc = [...eventos].reverse().find((e) => DOCUMENTOS.has(e.tipo));
  return {
    statusCaso: caso.status,
    chaveNota: pedidoId,
    abertoEm: caso.abertoEm,
    previsaoEntrega: campos.previsaoEntrega ?? null,
    ultimaAtualizacaoEm: ultimoDoc?.ts ?? null,
    statusPedido: campos.status ?? null,
    perguntaPendente: perguntaDoCaso(eventos, casoId),
  };
}

// Token revogado: a tentativa nao existe no caso, ja concluiu (ligacao_
// concluida) ou terminou sem efeito. So iniciada e aceita seguem valendo.
export async function tentativaMcpRevogada(raiz: LedgerStore, escopo: EscopoTokenMcp): Promise<boolean> {
  const pedidoId = pedidoDoCaso(escopo.casoId);
  if (!pedidoId) return true;
  const eventos = await raiz.paraWorkspace(escopo.workspaceId).eventosDoPedido(pedidoId);
  const t = projetarTentativas(eventos).find((x) => x.chave === escopo.tentativa);
  if (!t || t.casoId !== escopo.casoId) return true;
  return t.estado !== 'iniciada' && t.estado !== 'aceita';
}

export function portaMcpDoStore(raiz: LedgerStore): PortaMcp {
  return {
    lerCaso: (workspaceId, casoId) => lerCasoParaMcp(raiz, workspaceId, casoId),
    tentativaRevogada: (escopo) => tentativaMcpRevogada(raiz, escopo),
  };
}

// Webhook (RF17): o id externo do contato_aceito e a unica ponte para
// workspace, pedido e caso. Ambiguo (dois aceites) ou sem caso: null, e a
// rota responde 404 sem gravar nada.
export function portaTentativasWebhookDoStore(raiz: LedgerStore): PortaTentativasWebhook {
  return {
    async porIdExterno(fornecedor, idExterno) {
      const aceites = await raiz.aceitesPorIdExterno(fornecedor, idExterno);
      if (aceites.length !== 1) return null;
      const a = aceites[0]!;
      const eventos = await raiz.paraWorkspace(a.workspaceId).eventosDoPedido(a.pedidoId);
      const t = projetarTentativas(eventos).find((x) => x.chave === a.chave);
      if (!t?.casoId) return null;
      return { workspaceId: a.workspaceId, pedidoId: a.pedidoId, casoId: t.casoId, chave: a.chave };
    },
  };
}

export function portaDedupeWebhookDoStore(raiz: LedgerStore): PortaDedupeWebhook {
  return {
    registrarSeInedito: (fornecedor, idEvento) => raiz.registrarWebhookSeInedito(fornecedor, idEvento),
    esquecer: (fornecedor, idEvento) => raiz.esquecerWebhook(fornecedor, idEvento),
  };
}

export function portasWebhookDoStore(raiz: LedgerStore, aoReceber: (evento: WebhookAceito) => Promise<void>): PortasWebhook {
  return { tentativas: portaTentativasWebhookDoStore(raiz), dedupe: portaDedupeWebhookDoStore(raiz), aoReceber };
}

// Evidencia (RF25): grava no workspace do registro, idempotente por
// (workspace, hash), com apagar_em para o job de retencao.
export function portaEvidenciasDoStore(raiz: LedgerStore): PortaEvidencias {
  return {
    gravar: (r: RegistroEvidencia) => raiz.paraWorkspace(r.workspaceId).guardarEvidencia(r.hash, r.tipo, r.conteudo, r.apagarEm),
  };
}

// Kill switch (RF10): o operador chama antes de cada efeito externo e passa
// o resultado para avaliarPolitica.
export function lerKillSwitchOperador(raiz: LedgerStore): Promise<EstadoKillSwitch> {
  return raiz.lerKillSwitch();
}

// true quando nenhum efeito pode sair neste workspace agora.
export async function efeitoBloqueado(raiz: LedgerStore, workspaceId: string): Promise<boolean> {
  const k = await raiz.lerKillSwitch();
  return k.global || k.workspaces.includes(workspaceId);
}

// --- Portas do fluxo do caso (spec 0017, T724 a T751) ---

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
// America/Sao_Paulo sem horario de verao desde 2019: UTC-3 o ano todo
// (o mesmo que politica.ts assume para a janela).
const OFFSET_SP_MS = -3 * HORA_MS;

export function inicioDoDiaSaoPaulo(agoraMs: number): number {
  return Math.floor((agoraMs + OFFSET_SP_MS) / DIA_MS) * DIA_MS - OFFSET_SP_MS;
}

// Contadores da politica (RF9) a partir dos contato_iniciado: tentativas do
// dia por destino E.164 somando workspaces, gasto do caso e gasto do dia.
// O custo e a estimativa gravada na intencao (A7), reservada antes do efeito.
export async function contadoresDoStore(
  raiz: LedgerStore,
  consulta: { workspace: string; casoId: string; destinoE164: string | null; agoraMs: number },
): Promise<ContadoresPolitica> {
  const inicioDia = inicioDoDiaSaoPaulo(consulta.agoraMs);
  const linhas = await raiz.intencoesParaContadores(new Date(inicioDia).toISOString(), consulta.workspace, consulta.casoId);
  const hoje = linhas.filter((l) => Date.parse(l.ts) >= inicioDia);
  let tentativasHojeDestino = 0;
  if (consulta.destinoE164) {
    const porTelefone = hoje.filter((l) => l.contatoId !== null && (CANAIS_COM_APROVACAO as readonly string[]).includes(l.canal ?? ''));
    const destinos = await raiz.destinosDosContatos(porTelefone.map((l) => l.contatoId!));
    tentativasHojeDestino = porTelefone.filter((l) => normalizarTelefoneE164(destinos.get(l.contatoId!) ?? '') === consulta.destinoE164).length;
  }
  const doCaso = linhas.filter((l) => l.workspaceId === consulta.workspace && l.casoId === consulta.casoId);
  const soma = (ls: typeof linhas): number => ls.reduce((a, l) => a + l.custo, 0);
  return { tentativasHojeDestino, gastoCasoBrl: soma(doCaso), gastoDiaBrl: soma(hoje) };
}

// Estado do caso relido pelo fluxo ao acordar (o ledger e a fonte). A
// declaracao aprovada na revisao chega como sinal em operador_sinais (RF18):
// lido aqui e marcado, ele reinicia o prazo do degrau uma vez.
export async function estadoCasoDoStore(
  raiz: LedgerStore,
  workspace: string,
  pedidoId: string,
  casoId: string,
  opcoes: { consumirRetornoVencido?: boolean } = {},
): Promise<EstadoCasoFluxo> {
  const s = raiz.paraWorkspace(workspace);
  const eventos = await s.eventosDoPedido(pedidoId);
  const caso = projetarCasos(eventos).find((c) => c.id === casoId);
  const casoFechado = !caso || caso.status === 'resolvido';
  const optout = eventos.some((e) => e.tipo === 'contato_optout');
  let declaracao: EstadoCasoFluxo['declaracao'] = 'nenhuma';
  if (await s.declaracaoEmRevisao(pedidoId)) declaracao = 'em_revisao';
  else {
    const sinais = await s.sinaisOperadorPendentes(pedidoId);
    for (const sinal of sinais) await s.marcarSinalLido(sinal.id);
    // Só conta declaração feita depois que o operador assumiu este caso: um
    // aviso antigo do mesmo pedido (outro caso, outro fluxo) não encerra a
    // coleta de agora.
    const desde = seqAssumido(eventos, casoId);
    if (sinais.some((sinal) => sinal.seqDeclaracao === null || sinal.seqDeclaracao > desde)) declaracao = 'aceita';
  }
  const compromisso = await estadoDosCompromissos(s, pedidoId, casoId, eventos, casoFechado, opcoes);
  const promessa = promessaDoCaso(eventos, casoId);
  return {
    casoFechado,
    optout,
    declaracao,
    ...compromisso,
    ...fimDaLigacao(eventos, casoId),
    ...(await fimDaConversa(eventos, casoId, (k) => raiz.lerConfigOperador(k))),
    ...(promessa ? { promessaAteMs: promessa } : {}),
  };
}

// Compromissos de retorno (spec 0019, RF4-RF5): do caso ou do pedido sem
// caso. Caso fechado cancela os abertos; documento novo depois da promessa
// cumpre o retorno. Vencido so e consumido quando a escada decide subir
// por ele (consumirRetornoVencido): a leitura comum deixa o aviso inteiro
// para a pausa passar. Vigente devolve o tempo ate o prazo prometido.
async function estadoDosCompromissos(
  s: LedgerStore,
  pedidoId: string,
  casoId: string,
  eventos: readonly Evento[],
  casoFechado: boolean,
  opcoes: { consumirRetornoVencido?: boolean },
): Promise<Pick<EstadoCasoFluxo, 'compromisso' | 'compromissoRestanteMs' | 'compromissosVencidosIds'>> {
  const abertos = (await s.compromissosAbertosDoPedido(pedidoId)).filter(
    (c) => c.casoId === casoId || c.casoId === undefined,
  );
  if (abertos.length === 0) return { compromisso: 'nenhuma' };
  if (casoFechado) {
    for (const c of abertos) await s.encerrarCompromisso(c.id);
    return { compromisso: 'nenhuma' };
  }
  const ultimoDocMs = Math.max(
    0,
    ...eventos.filter((e) => DOCUMENTOS.has(e.tipo)).map((e) => Date.parse(e.ts)),
  );
  // Chegou documento depois da promessa: o retorno veio, compromisso cumprido.
  const cumpridos = abertos.filter((c) => ultimoDocMs > Date.parse(c.prometidoEm));
  for (const c of cumpridos) await s.encerrarCompromisso(c.id);
  const restam = abertos.filter((c) => !cumpridos.includes(c));
  if (restam.length === 0) return { compromisso: 'nenhuma' };
  const agora = Date.now();
  const vencidos = restam.filter((c) => c.consumidoEm === undefined && Date.parse(c.venceEm) <= agora);
  if (vencidos.length > 0) {
    if (opcoes.consumirRetornoVencido) await s.consumirCompromissosVencidos(vencidos.map((c) => c.id));
    return { compromisso: 'vencido', compromissosVencidosIds: vencidos.map((c) => c.id) };
  }
  return {
    compromisso: 'vigente',
    compromissoRestanteMs: Math.max(0, Math.min(...restam.map((c) => Date.parse(c.venceEm))) - agora),
  };
}

// Consome so os vencimentos que a leitura da decisao viu. O recorte por
// pedido/caso impede que um id fora do contexto feche promessa alheia; o
// filtro de vencimento repete a condicao original.
export async function consumirRetornosVencidosDoStore(
  raiz: LedgerStore,
  workspace: string,
  pedidoId: string,
  casoId: string,
  ids: readonly number[],
): Promise<void> {
  if (ids.length === 0) return;
  const s = raiz.paraWorkspace(workspace);
  const agora = Date.now();
  const abertos = (await s.compromissosAbertosDoPedido(pedidoId)).filter(
    (c) => ids.includes(c.id) && (c.casoId === casoId || c.casoId === undefined) && Date.parse(c.venceEm) <= agora,
  );
  await s.consumirCompromissosVencidos(abertos.map((c) => c.id));
}

// Prazo da promessa mais recente da transportadora depois que o operador
// assumiu o caso (spec 0019, T030); undefined sem promessa.
export function promessaDoCaso(eventos: readonly Evento[], casoId: string): number | undefined {
  const desde = seqAssumido(eventos, casoId);
  let ate: number | undefined;
  for (const e of eventos) {
    if (e.tipo !== 'resposta_classificada' || (e.seq ?? 0) <= desde) continue;
    const p = e.payload as { classe?: unknown; prometidoAte?: unknown };
    if (p.classe !== 'promessa_com_prazo' || typeof p.prometidoAte !== 'string') continue;
    const ms = Date.parse(p.prometidoAte);
    if (Number.isFinite(ms)) ate = ms;
  }
  return ate;
}

// Seq do operador_assumiu mais recente do caso; 0 sem fluxo.
export function seqAssumido(eventos: readonly Evento[], casoId: string): number {
  let seq = 0;
  for (const e of eventos) {
    if (e.tipo === 'operador_assumiu' && (e.payload as { casoId?: unknown }).casoId === casoId) seq = Math.max(seq, e.seq ?? 0);
  }
  return seq;
}

// Ligacao (RF17): o contato so termina quando a ligacao_concluida chega pelo
// webhook. Enquanto isso o fluxo espera (fimContatoMs null) em vez de
// encerrar a escada no aceite. Se o aviso nunca chegar, o fluxo segue depois
// de ESPERA_MAX_LIGACAO_MS contados do aceite. Outro canal: undefined (vale o
// instante do aceite, como antes).
export const ESPERA_MAX_LIGACAO_MS = 30 * 60_000;

export function fimDaLigacao(
  eventos: readonly Evento[],
  casoId: string,
  agoraMs: number = Date.now(),
): { fimContatoMs?: number | null; resultadoContato?: string } {
  const aceites = eventos.filter((e) => e.tipo === 'contato_aceito' && (e.payload as { casoId?: unknown }).casoId === casoId);
  const ultimo = aceites.at(-1);
  if (!ultimo || (ultimo.payload as { canal?: unknown }).canal !== 'ligacao') return {};
  const chave = (ultimo.payload as { chave?: unknown }).chave;
  const fim = eventos.find((e) => e.tipo === 'ligacao_concluida' && (e.payload as { chave?: unknown }).chave === chave);
  if (fim) {
    const resultado = (fim.payload as { resultado?: unknown }).resultado;
    return { fimContatoMs: Date.parse(fim.ts), ...(typeof resultado === 'string' ? { resultadoContato: resultado } : {}) };
  }
  const aceitoMs = Date.parse(ultimo.ts);
  return { fimContatoMs: agoraMs - aceitoMs >= ESPERA_MAX_LIGACAO_MS ? aceitoMs + ESPERA_MAX_LIGACAO_MS : null };
}

// Conversa no WhatsApp (spec 0027, RF9): enquanto a transportadora
// conversa (conversa aberta com ao menos uma fala dela), o degrau espera
// como a ligacao espera a chamada. conversa_concluida marca o fim e o
// resultado do contato. Sem fala dela (ou sem conversa aberta) o prazo
// corre como hoje: a resposta avulsa ainda chega pelo caminho generico.
export async function fimDaConversa(
  eventos: readonly Evento[],
  casoId: string,
  ler: (chave: string) => Promise<unknown>,
): Promise<{ fimContatoMs?: number | null; resultadoContato?: string }> {
  const aceites = eventos.filter((e) => e.tipo === 'contato_aceito' && (e.payload as { casoId?: unknown }).casoId === casoId);
  const ultimo = aceites.at(-1);
  if (!ultimo || (ultimo.payload as { canal?: unknown }).canal !== 'whatsapp') return {};
  const chave = (ultimo.payload as { chave?: unknown }).chave;
  const fim = eventos.find((e) => e.tipo === 'conversa_concluida' && (e.payload as { chave?: unknown }).chave === chave);
  if (fim) {
    const resultado = (fim.payload as { resultado?: unknown }).resultado;
    return { fimContatoMs: Date.parse(fim.ts), ...(typeof resultado === 'string' ? { resultadoContato: resultado } : {}) };
  }
  const v = typeof chave === 'string' ? await ler(chaveConversa(chave)) : null;
  const c = v as { falas?: Array<{ quem?: unknown }> } | null;
  if (c?.falas?.some((f) => f.quem === 'transportadora')) return { fimContatoMs: null };
  return {};
}

export async function planoDoStore(raiz: LedgerStore, workspace: string, pedidoId: string, planoId: string): Promise<PlanoContatoProjetado | null> {
  const eventos = await raiz.paraWorkspace(workspace).eventosDoPedido(pedidoId);
  return projetarPlanosContato(eventos).find((p) => p.planoId === planoId) ?? null;
}

// --- Efeito imediato e retorno agendado (spec 0021, RF8) ------------------

// E-mail imediato do operador no caso: o mesmo passo de efeito do fluxo,
// rodado fora do workflow (a tool do Assistente o dispara). Ordem igual à
// do caso.ts: chave do fluxo que assumiu, intenção já gravada, kill switch,
// contato, hash dos destinos, contadores, política, marca de intenção e só
// então o envio — nunca direto no adaptador. E-mail não pede plano de
// aprovação (CANAIS_COM_APROVACAO cobre só WhatsApp e ligação).
export async function efeitoImediatoOperador(portas: PortasFluxo, pedido: PedidoEfeitoImediato): Promise<ResultadoEfeito> {
  const canal = 'email' as const;
  const chave = chaveEfeito(pedido.fluxoId, canal, pedido.tentativa);
  const adaptador = portas.canais[canal];
  if (!adaptador) return { tipo: 'bloqueado', motivos: ['canal_sem_adaptador'] };

  const consultar = async (motivo: string): Promise<ResultadoEfeito> => {
    try {
      const r = await adaptador.consultar(chave);
      if (r.status === 'aceito') {
        return { tipo: 'aceito', chave, idExterno: r.idExterno, instanteMs: portas.agora(), consultado: true };
      }
    } catch {
      // Consulta sem resposta tambem devolve ao analista.
    }
    return { tipo: 'incerto', chave, motivo };
  };

  if (await portas.ledger.intencaoExiste(pedido.workspace, pedido.pedidoId, chave)) {
    return consultar('intencao_sem_aceite');
  }

  const killSwitch = await portas.killSwitch();
  const contato = await portas.contato(pedido.workspace, pedido.parte, canal);
  if (!contato) return { tipo: 'bloqueado', motivos: ['sem_contato'] };
  const destinos = await portas.destinosPermitidos();
  const motivos: string[] = [];
  if (hashDestinos(destinos) !== pedido.politica.destinosHash) motivos.push('destinos_mudaram');
  const agoraMs = portas.agora();
  const contadores = await portas.contadores({ workspace: pedido.workspace, casoId: pedido.casoId, destinoE164: null, agoraMs });
  const p = pedido.politica;
  const decisao = avaliarPolitica({
    config: {
      workspacesHabilitados: p.workspaceHabilitado ? [pedido.workspace] : [],
      destinosPermitidos: motivos.length ? [] : destinos,
      janela: p.janela,
      tentativasPorDestinoDia: p.tentativasPorDestinoDia,
      tetoCasoBrl: p.tetoCasoBrl,
      tetoDiaBrl: p.tetoDiaBrl,
    },
    acao: { canal, workspace: pedido.workspace, contato, custoEstimadoBrl: adaptador.custoEstimadoBrl },
    contadores,
    agoraMs,
    killSwitch,
  });
  motivos.push(...decisao.motivos);
  if (motivos.length) return { tipo: 'bloqueado', motivos };

  const gravou = await portas.ledger.registrarIntencao(pedido.workspace, pedido.pedidoId, {
    fluxoId: pedido.fluxoId,
    casoId: pedido.casoId,
    chave,
    canal,
    fornecedor: adaptador.fornecedor,
    contatoId: contato.id,
    tentativa: pedido.tentativa,
    custoEstimadoBrl: adaptador.custoEstimadoBrl,
  });
  if (gravou === 'ja_existia') return consultar('intencao_sem_aceite');
  if (typeof gravou === 'object') return { tipo: 'bloqueado', motivos: [gravou.bloqueado] };

  let resposta: RespostaEnvio;
  try {
    resposta = await adaptador.enviar({
      chave,
      canal,
      workspace: pedido.workspace,
      pedidoId: pedido.pedidoId,
      casoId: pedido.casoId,
      contatoId: contato.id,
      destino: contato.destino,
    });
  } catch {
    return consultar('falha_ambigua');
  }
  if (resposta.status === 'recusado') return { tipo: 'falhou', chave, motivo: resposta.motivo };
  return { tipo: 'aceito', chave, idExterno: resposta.idExterno, instanteMs: portas.agora(), consultado: false };
}

// Retorno agendado (spec 0021, RF8): marca um timer para acordar os fluxos
// do pedido na hora pedida. Em memória — um restart perde o agendamento e o
// fluxo segue pela agenda própria; o mandato gravado pela tool deixa a hora
// visível na linha do tempo. `agendar` entra por injeção para o teste
// disparar na hora sem relógio real.
export function programarRetornoOperador(
  acordarPedido: (workspace: string, pedidoId: string) => Promise<number>,
  pedido: PedidoRetorno,
  agoraMs: number = Date.now(),
  agendar: (fn: () => void, atrasoMs: number) => void = (fn, ms) => {
    setTimeout(fn, ms).unref();
  },
): { ok: true } | { ok: false; erro: string } {
  if (!Number.isFinite(pedido.emMs)) return { ok: false, erro: 'instante_invalido' };
  const atrasoMs = Math.max(0, pedido.emMs - agoraMs);
  // Timer do Node estoura acima de ~24,8 dias: recusa declarada em vez de
  // estourar em silêncio (a tool já limita o pedido a uma semana).
  if (atrasoMs > 2_000_000_000) return { ok: false, erro: 'muito_distante' };
  agendar(() => {
    void acordarPedido(pedido.workspace, pedido.pedidoId).catch(() => undefined);
  }, atrasoMs);
  return { ok: true };
}

export interface OpcoesPortasServidor {
  raiz: LedgerStore; // store raiz, com o seed certo
  base: PortasFluxo; // portas padrao do modulo (ledger do DBOS)
  // Lista fixa ou lida a cada efeito (backoffice no banco).
  destinosPermitidos: readonly string[] | (() => readonly string[]);
  // Preferências aprovadas por transportadora (spec 0021, RF6/T143): lidas
  // ao vivo do backoffice como os destinos. Ausente, vale o snapshot da
  // base (o mapa da politica do env).
  preferenciasTransportadora?: () => PreferenciasTransportadora | null;
  canais: PortasFluxo['canais'];
  aoEvento?: (evento: Evento, workspace: string) => void; // repasse ao SSE
  agora?: () => number;
  retencaoDias?: number;
}

// Portas reais do fluxo sobre o store do app. O kill switch e lido do banco
// antes de cada efeito (RF10); os eventos gravados pelo fluxo vao ao SSE.
export function portasDoServidor(o: OpcoesPortasServidor): PortasFluxo {
  const retencaoMs = (o.retencaoDias ?? 90) * DIA_MS;
  const agora = o.agora ?? (() => Date.now());
  return {
    ...o.base,
    ledger: {
      ...o.base.ledger,
      async registrar(nome, workspace, pedidoId, eventos) {
        const gravados = await o.base.ledger.registrar(nome, workspace, pedidoId, eventos);
        for (const ev of gravados) o.aoEvento?.(ev, workspace);
        return gravados;
      },
    },
    canais: o.canais,
    killSwitch: () => lerKillSwitchOperador(o.raiz),
    contato: (workspace, parte, canal) => o.raiz.paraWorkspace(workspace).contatoDaParte(parte, canal),
    contadores: (consulta) => contadoresDoStore(o.raiz, consulta),
    destinosPermitidos: async () => (typeof o.destinosPermitidos === 'function' ? o.destinosPermitidos() : o.destinosPermitidos),
    estadoCaso: (workspace, pedidoId, casoId, opcoes) => estadoCasoDoStore(o.raiz, workspace, pedidoId, casoId, opcoes),
    consumirRetornosVencidos: (workspace, pedidoId, casoId, ids) =>
      consumirRetornosVencidosDoStore(o.raiz, workspace, pedidoId, casoId, ids),
    // Preferencia aprovada vale para o proximo caso, sem restart: lida de
    // novo a cada lerCanais do fluxo. Fontes do mais geral ao mais
    // especifico: o callback do backoffice (ou o snapshot da base), e a
    // preferencia decidida na sessao em operador_workspace_config
    // ('preferencias_transportadora', spec 0032) que sobrepoe as duas.
    async preferenciasTransportadora(workspace) {
      const base = o.preferenciasTransportadora
        ? o.preferenciasTransportadora()
        : await o.base.preferenciasTransportadora?.(workspace);
      const v = await o.raiz.paraWorkspace(workspace).lerConfigWorkspace('preferencias_transportadora');
      const ws = v && typeof v === 'object' ? (v as PreferenciasTransportadora) : null;
      if (!base && !ws) return null;
      return { ...(base ?? {}), ...(ws ?? {}) };
    },
    planoContato: (workspace, pedidoId, planoId) => planoDoStore(o.raiz, workspace, pedidoId, planoId),
    guardarEvidencia: (workspace, hash, tipo, conteudo) =>
      o.raiz.paraWorkspace(workspace).guardarEvidencia(hash, tipo, conteudo, new Date(agora() + retencaoMs)),
    async nomeEmpresa(workspace, pedidoId) {
      const proj = projetar(await o.raiz.paraWorkspace(workspace).eventosDoPedido(pedidoId));
      return proj.pedido?.emitente.nome ?? null;
    },
    async chaveTransportadora(workspace, pedidoId) {
      const eventos = await o.raiz.paraWorkspace(workspace).eventosDoPedido(pedidoId);
      return chaveTransportadoraDoPedido(eventos, pedidoId);
    },
    agora,
  };
}
