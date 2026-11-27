// Metricas auditaveis (spec 0020, RF42-RF50). Cada numero carrega unidade,
// janela, denominador, recorte de workspace e composicao com drill-down.
// Caso fechado nao vira "atraso resolvido"; custo sem fonte nao entra como
// impacto real.

import type { Evento } from './model.js';
import { origemWorkspace, type OrigemWorkspace } from './namespaces.js';

export interface EventoComWorkspace {
  workspaceId: string;
  evento: Evento;
}

export interface ComponenteMetrica {
  id: string;
  pedidoId: string;
  casoId: string | null;
  workspaceId: string;
  ts: string;
  eventoSeq: number;
  rota: string;
}

export interface MetricaAuditavel {
  codigo: string;
  titulo: string;
  valor: number;
  unidade: string;
  janela: { inicio: string | null; fim: string };
  denominador: { descricao: string; valor: number };
  workspace: { filtro: string | null; origens: Record<OrigemWorkspace, number> };
  definicao: string;
  composicao: ComponenteMetrica[];
  avisos: string[];
}

function dentro(ts: string, inicioMs: number | null, fimMs: number): boolean {
  const ms = Date.parse(ts);
  return Number.isFinite(ms) && ms <= fimMs && (inicioMs === null || ms >= inicioMs);
}

function componente(e: EventoComWorkspace): ComponenteMetrica {
  const p = e.evento.payload as { casoId?: unknown; cobrancaId?: unknown; chave?: unknown };
  const casoId = typeof p.casoId === 'string' ? p.casoId : null;
  return {
    id: `${e.workspaceId}:${e.evento.pedidoId}:${e.evento.seq}`,
    pedidoId: e.evento.pedidoId,
    casoId,
    workspaceId: e.workspaceId,
    ts: e.evento.ts,
    eventoSeq: e.evento.seq ?? 0,
    rota: `#/operacao?pedido=${encodeURIComponent(e.evento.pedidoId)}${casoId ? `&caso=${encodeURIComponent(casoId)}` : ''}`,
  };
}

function origens(componentes: readonly ComponenteMetrica[], seedWorkspace: string): Record<OrigemWorkspace, number> {
  const out: Record<OrigemWorkspace, number> = { real: 0, seed: 0, demonstracao: 0 };
  for (const c of componentes) out[origemWorkspace(c.workspaceId, seedWorkspace)] += 1;
  return out;
}

function metrica(
  codigo: string,
  titulo: string,
  unidade: string,
  definicao: string,
  denominador: string,
  denominadorValor: number,
  componentes: ComponenteMetrica[],
  fim: string,
  inicio: string | null,
  seedWorkspace: string,
  filtro: string | null,
  avisos: string[] = [],
): MetricaAuditavel {
  return {
    codigo,
    titulo,
    valor: componentes.length,
    unidade,
    janela: { inicio, fim },
    denominador: { descricao: denominador, valor: denominadorValor },
    workspace: { filtro, origens: origens(componentes, seedWorkspace) },
    definicao,
    composicao: componentes,
    avisos,
  };
}

export interface ResultadoMetricasOperacionais {
  geradoEm: string;
  janela: { inicio: string | null; fim: string };
  workspace: { filtro: string | null; seed: string; incluirDemonstracao: boolean };
  metricas: MetricaAuditavel[];
  custo: {
    incluidoComoImpactoReal: false;
    explicacao: string;
  };
}

// Retentativas nao contam como trabalho novo: a chave de dedupe e o caso/cobranca
// quando presente, senao pedido+tipo. O hash completo do evento fica no drill-down.
export function calcularMetricasOperacionais(input: {
  eventos: readonly EventoComWorkspace[];
  totalPedidos: number;
  totalCasos: number;
  agoraMs: number;
  horas?: number;
  workspaceFiltro?: string | null;
  seedWorkspace?: string;
  incluirDemonstracao?: boolean;
}): ResultadoMetricasOperacionais {
  const seed = input.seedWorkspace ?? 'seed';
  const horas = input.horas ?? 24 * 7;
  const fimMs = input.agoraMs;
  const inicioMs = Number.isFinite(horas) && horas > 0 ? fimMs - horas * 3_600_000 : null;
  const inicio = inicioMs === null ? null : new Date(inicioMs).toISOString();
  const fim = new Date(fimMs).toISOString();
  const visiveis = input.eventos.filter((e) =>
    (input.workspaceFiltro ? e.workspaceId === input.workspaceFiltro : true) &&
    (input.incluirDemonstracao === true || origemWorkspace(e.workspaceId, seed) !== 'demonstracao') &&
    dentro(e.evento.ts, inicioMs, fimMs),
  );

  const trabalho = new Map<string, ComponenteMetrica>();
  for (const e of visiveis) {
    if (e.evento.tipo !== 'contato_iniciado' && e.evento.tipo !== 'cobranca_enviada') continue;
    const p = e.evento.payload as { casoId?: unknown; cobrancaId?: unknown; chave?: unknown; solicitacaoViagemId?: unknown };
    // A mensagem logica da viagem e uma unidade de trabalho so: sem a
    // precedencia da solicitacao, cada carga ligada contaria um contato
    // (cobranca propria) e o envio agrupado inflaria a metrica.
    const chaveBase = typeof p.solicitacaoViagemId === 'number' || typeof p.solicitacaoViagemId === 'string' ? `solicitacao-viagem:${p.solicitacaoViagemId}` : typeof p.casoId === 'string' ? `caso:${p.casoId}` : typeof p.cobrancaId === 'number' || typeof p.cobrancaId === 'string' ? `cobranca:${p.cobrancaId}` : typeof p.chave === 'string' ? `chave:${p.chave}` : `pedido:${e.evento.pedidoId}:${e.evento.tipo}`;
    const chave = `${e.workspaceId}:${chaveBase}`;
    if (!trabalho.has(chave)) trabalho.set(chave, componente(e));
  }

  const respostas = visiveis.filter((e) => e.evento.tipo === 'resposta_cobranca' && (e.evento.payload as { classe?: unknown }).classe !== 'automatica').map(componente);
  const decisoes = visiveis.filter((e) => e.evento.tipo === 'decisao_registrada').map(componente);
  const comprovantes = visiveis.filter((e) => e.evento.tipo === 'comprovante_vinculado').map(componente);
  const falhasConfig = visiveis.filter((e) => e.evento.tipo === 'notificacao' && /SMTP nao configurado/i.test(String((e.evento.payload as { motivo?: unknown }).motivo ?? ''))).map(componente);

  const avisoCusto = 'Custo operacional não entra como impacto real sem fonte; simulação declarada fica fora destas métricas.';
  const metricas = [
    metrica('trabalho_automatico', 'Trabalho automático de contato', 'contatos lógicos', 'Contato iniciado ou cobrança enviada, deduplicado por solicitação de viagem/caso/cobrança/chave; retentativas e cargas da mesma mensagem lógica não somam trabalho novo.', 'pedidos no recorte', input.totalPedidos, [...trabalho.values()], fim, inicio, seed, input.workspaceFiltro ?? null),
    metrica('respostas_utilizaveis', 'Respostas úteis recebidas', 'respostas', 'Resposta relacionada a cobrança, excluídas respostas automáticas; classificação não implica veracidade.', 'contatos lógicos', trabalho.size, respostas, fim, inicio, seed, input.workspaceFiltro ?? null),
    metrica('decisoes_humanas', 'Decisões humanas registradas', 'decisões', 'Decisões operacionais com autor, tipo e motivo registrados.', 'casos no recorte', input.totalCasos, decisoes, fim, inicio, seed, input.workspaceFiltro ?? null),
    metrica('comprovantes_vinculados', 'Comprovantes válidos vinculados', 'comprovantes', 'Vínculos humanos de evidência válida a caso de entrega.', 'casos no recorte', input.totalCasos, comprovantes, fim, inicio, seed, input.workspaceFiltro ?? null),
    metrica('falhas_configuracao', 'Falhas de configuração observadas', 'ocorrências', 'Falhas repetidas de configuração, como SMTP ausente. Métrica de exposição; a fila consolida a correção.', 'pedidos no recorte', input.totalPedidos, falhasConfig, fim, inicio, seed, input.workspaceFiltro ?? null, falhasConfig.length > 0 ? ['Consolidar a correção na fila operacional, não tratar cada repetição como caso novo.'] : []),
  ];
  return {
    geradoEm: fim,
    janela: { inicio, fim },
    workspace: { filtro: input.workspaceFiltro ?? null, seed, incluirDemonstracao: input.incluirDemonstracao === true },
    metricas,
    custo: { incluidoComoImpactoReal: false, explicacao: avisoCusto },
  };
}
