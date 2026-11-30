import type { OrigemWorkspace } from '../../shared/namespaces.ts';
import type {
  Parte,
  ProjecaoPedido,
  RespostaAuditoria,
  RespostaMandato,
  ResultadoIngest,
  ViewSpec,
} from '../../shared/model.ts';

// Resumo enriquecido de GET /api/pedidos (compatível com ResumoPedidoLista de shared/model.ts).
export interface PedidoResumo {
  pedidoId: string;
  workspaceId?: string;
  totalEventos: number;
  criadoEm: string;
  ultimoEm: string;
  daSessao?: boolean;
  // Posse e origem são eixos separados: uma sessão demo é dona de dados sintéticos.
  proveniencia?: OrigemWorkspace;
  emitente?: string | null;
  destinatario?: string | null;
  status?: string | null;
  previsaoEntrega?: string | null;
  atrasoDias?: number | null;
  divergencias?: number;
  tarefas?: number;
  ancorado?: boolean;
}

const PEDIDO_KRONA = '35260211222333000181550010000048211000004821';
const PEDIDO_PACKSUL = '35260244555666000192550010000073101000007310';

export interface EstadoDemo {
  escritaDesabilitada: boolean;
}

export const MENSAGEM_ESCRITA_DESABILITADA =
  'Modo somente leitura ativo: novas escritas nesta demonstração estão temporariamente desabilitadas. Os pedidos de exemplo seguem abertos para consulta.';

export const MENSAGEM_DEMO_LOTADA =
  'A demonstração está lotada agora: novas sessões de escrita estão temporariamente pausadas. Os pedidos de exemplo seguem abertos para leitura.';

export const MENSAGEM_COPIA_SEED_INDISPONIVEL =
  'Não há cópia automática disponível para este pedido de exemplo. Envie seus próprios arquivos ou carregue os exemplos da sessão para continuar.';

export function formatarErroLimite429(mensagemApi?: string | null): string {
  const limpa = typeof mensagemApi === 'string' ? mensagemApi.trim() : '';
  return limpa || MENSAGEM_DEMO_LOTADA;
}

type OuvinteLimiteDemo = (mensagem: string) => void;
const ouvintesLimiteDemo = new Set<OuvinteLimiteDemo>();

export function inscreverLimiteDemo(ouvinte: OuvinteLimiteDemo): () => void {
  ouvintesLimiteDemo.add(ouvinte);
  return () => {
    ouvintesLimiteDemo.delete(ouvinte);
  };
}

export function notificarLimiteDemo(mensagemApi?: string | null): string {
  const mensagem = formatarErroLimite429(mensagemApi);
  for (const ouvinte of ouvintesLimiteDemo) ouvinte(mensagem);
  return mensagem;
}

// Prioriza pedidos da sessão do visitante no topo e ordena por relevância operacional
// (divergências, atraso, tarefas e recência). O ID da seed Krona atua só como desempate
// suave, degradando sem erro se o corpus de exemplo mudar.
export function ordenarPedidosOperacionais(lista: readonly PedidoResumo[]): PedidoResumo[] {
  return [...lista].sort((a, b) => {
    const sessaoDif = Number(Boolean(b.daSessao)) - Number(Boolean(a.daSessao));
    if (sessaoDif !== 0) return sessaoDif;
    const divDif = (b.divergencias ?? 0) - (a.divergencias ?? 0);
    if (divDif !== 0) return divDif;
    const atrasoDif = (b.atrasoDias ?? 0) - (a.atrasoDias ?? 0);
    if (atrasoDif !== 0) return atrasoDif;
    const tarefasDif = (b.tarefas ?? 0) - (a.tarefas ?? 0);
    if (tarefasDif !== 0) return tarefasDif;
    const kronaDif = Number(b.pedidoId === PEDIDO_KRONA) - Number(a.pedidoId === PEDIDO_KRONA);
    if (kronaDif !== 0) return kronaDif;
    const recenciaDif = (b.ultimoEm ?? '').localeCompare(a.ultimoEm ?? '');
    if (recenciaDif !== 0) return recenciaDif;
    return a.pedidoId.localeCompare(b.pedidoId);
  });
}

// Quando o visitante sobe o mesmo pedido da seed na propria sessao, /api/pedidos
// devolve as duas entradas: priorizamos a da sessao para nao duplicar na barra.
export function deduplicarPedidos(
  lista: readonly PedidoResumo[],
  workspace?: string,
): PedidoResumo[] {
  const mapa = new Map<string, PedidoResumo>();
  for (const item of lista) {
    if (!item || typeof item.pedidoId !== 'string' || !item.pedidoId.trim()) continue;
    const daSessao = Boolean(workspace && item.workspaceId === workspace);
    const enriquecido: PedidoResumo = { ...item, daSessao };
    const existente = mapa.get(item.pedidoId);
    if (!existente) {
      mapa.set(item.pedidoId, enriquecido);
    } else if (daSessao && !existente.daSessao) {
      mapa.set(item.pedidoId, enriquecido);
    }
  }
  return [...mapa.values()];
}

export class ErroApi extends Error {
  readonly status: number;
  readonly codigo?: string;
  readonly versaoAtual?: number;

  constructor(mensagem: string, status: number, codigo?: string, versaoAtual?: number) {
    super(mensagem);
    this.name = 'ErroApi';
    this.status = status;
    if (codigo !== undefined) this.codigo = codigo;
    if (versaoAtual !== undefined) this.versaoAtual = versaoAtual;
  }
}

export class ErroMandatoApi extends ErroApi {
  readonly motivo?: string;

  constructor(mensagem: string, status: number, motivo?: string) {
    super(mensagem, status);
    this.name = 'ErroMandatoApi';
    if (motivo !== undefined) this.motivo = motivo;
  }
}

const CODIGOS_CRUS = new Set(['invalido', 'indisponivel']);

function fallbackMandato(status: number): string {
  switch (status) {
    case 503:
      return 'Serviço de IA indisponível nesta instalação. O restante da torre funciona normalmente.';
    case 429:
      return 'Muitos comandos seguidos a partir deste endereço. Tente de novo em alguns minutos.';
    case 422:
      return 'Não foi possível interpretar o comando. Reformule ou seja mais específico.';
    case 403:
      return 'Os pedidos de exemplo são somente leitura. Envie arquivos na sua sessão para comandar.';
    case 400:
      return 'Digite um comando em português para continuar.';
    default:
      return `O servidor respondeu ${status}.`;
  }
}

// 422 e 503 mandam a frase pt-BR em corpo.mensagem (e um codigo curto em
// corpo.erro); 400, 403, 429 e 507 vem de ErroRequisicao e usam corpo.erro.
export function extrairMensagemErroMandato(
  status: number,
  corpo: unknown,
): { mensagem: string; motivo?: string } {
  const obj =
    typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo)
      ? (corpo as Record<string, unknown>)
      : null;
  const motivo = typeof obj?.['motivo'] === 'string' && obj['motivo'].trim() ? obj['motivo'].trim() : undefined;
  const mensagemApi = typeof obj?.['mensagem'] === 'string' ? obj['mensagem'].trim() : '';
  if (mensagemApi) return motivo ? { mensagem: mensagemApi, motivo } : { mensagem: mensagemApi };

  const erroApi = typeof obj?.['erro'] === 'string' ? obj['erro'].trim() : '';
  if (erroApi && !CODIGOS_CRUS.has(erroApi)) {
    return motivo ? { mensagem: erroApi, motivo } : { mensagem: erroApi };
  }
  const fallback = fallbackMandato(status);
  return motivo ? { mensagem: fallback, motivo } : { mensagem: fallback };
}

async function pedirJson<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, init);
  } catch {
    throw new ErroApi('Sem conexão com o servidor.', 0);
  }
  if (!resposta.ok) {
    const corpo = (await resposta.json().catch(() => null)) as {
      erro?: string;
      mensagem?: string;
    } | null;
    const msgBruta =
      (typeof corpo?.mensagem === 'string' && corpo.mensagem.trim()) ||
      (typeof corpo?.erro === 'string' && corpo.erro.trim()) ||
      '';
    const msg =
      resposta.status === 429
        ? notificarLimiteDemo(msgBruta)
        : msgBruta || `O servidor respondeu ${resposta.status}.`;
    throw new ErroApi(msg, resposta.status);
  }
  return (await resposta.json()) as T;
}

// Consulta silenciosa do estado da demonstração (kill-switch MAX_WRITING_WORKSPACES=0).
// Falha de rede, 404 (backend antigo) ou formato inesperado devolvem null sem interromper a UI.
export async function obterEstadoDemo(signal?: AbortSignal): Promise<EstadoDemo | null> {
  try {
    const resposta = await fetch('/api/demo/estado', signal ? { signal } : undefined);
    if (!resposta.ok) return null;
    const corpo: unknown = await resposta.json().catch(() => null);
    if (
      typeof corpo === 'object' &&
      corpo !== null &&
      !Array.isArray(corpo) &&
      typeof (corpo as Record<string, unknown>)['escritaDesabilitada'] === 'boolean'
    ) {
      return { escritaDesabilitada: (corpo as Record<string, unknown>)['escritaDesabilitada'] as boolean };
    }
    return null;
  } catch {
    return null;
  }
}

export async function listarPedidos(): Promise<PedidoResumo[]> {
  const r = await pedirJson<{ pedidos?: PedidoResumo[]; workspace?: string }>('/api/pedidos');
  const lista = Array.isArray(r.pedidos) ? r.pedidos : [];
  return ordenarPedidosOperacionais(deduplicarPedidos(lista, r.workspace));
}

export const obterPedido = (id: string): Promise<ProjecaoPedido> =>
  pedirJson<ProjecaoPedido>(`/api/pedidos/${encodeURIComponent(id)}`);

export const auditarPedido = (id: string): Promise<RespostaAuditoria> =>
  pedirJson<RespostaAuditoria>(`/api/pedidos/${encodeURIComponent(id)}/audit`);

export const obterViewSpec = (
  pedidoId: string,
  papel: Parte,
  signal?: AbortSignal,
): Promise<ViewSpec> =>
  pedirJson<ViewSpec>(
    `/api/pedidos/${encodeURIComponent(pedidoId)}/view-spec?papel=${encodeURIComponent(papel)}`,
    signal ? { signal } : undefined,
  );

export async function enviarMandato(texto: string, pedidoId?: string): Promise<RespostaMandato> {
  let resposta: Response;
  try {
    resposta = await fetch('/api/mandatos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pedidoId ? { texto, pedidoId } : { texto }),
    });
  } catch {
    throw new ErroMandatoApi('Sem conexão com o servidor.', 0);
  }
  if (!resposta.ok) {
    const corpo: unknown = await resposta.json().catch(() => null);
    const { mensagem, motivo } = extrairMensagemErroMandato(resposta.status, corpo);
    if (resposta.status === 429) notificarLimiteDemo(mensagem);
    throw new ErroMandatoApi(mensagem, resposta.status, motivo);
  }
  return (await resposta.json()) as RespostaMandato;
}

export function enviarArquivo(arquivo: File): Promise<ResultadoIngest> {
  const form = new FormData();
  form.append('file', arquivo, arquivo.name);
  return pedirJson<ResultadoIngest>('/api/ingest', { method: 'POST', body: form });
}

export interface ArquivoExemploSpec {
  readonly arquivo: string;
  readonly tipo: string;
}

export interface ResultadoCargaExemplos {
  pedidoId: string | null;
  enviados: number;
  falhas: string[];
  usouFallback?: boolean;
  statusErro?: number;
  mensagemErro?: string;
}

const EXEMPLOS_SESSAO: readonly ArquivoExemploSpec[] = [
  { arquivo: 'nfe-ok.xml', tipo: 'application/xml' },
  { arquivo: 'cte-ok.xml', tipo: 'application/xml' },
  { arquivo: 'planilha.csv', tipo: 'text/csv' },
];

const EXEMPLOS_POR_PEDIDO: Readonly<Record<string, readonly ArquivoExemploSpec[]>> = {
  [PEDIDO_KRONA]: [
    { arquivo: 'krona-01-nfe.xml', tipo: 'application/xml' },
    { arquivo: 'krona-02-cte.xml', tipo: 'application/xml' },
    { arquivo: 'krona-03-planilha.csv', tipo: 'text/csv' },
  ],
  [PEDIDO_PACKSUL]: [
    { arquivo: 'packsull-01-nfe.xml', tipo: 'application/xml' },
    { arquivo: 'packsull-02-planilha.csv', tipo: 'text/csv' },
  ],
};

// Resolve os conjuntos de exemplo conforme a intenção da chamada:
// - Com pedidoId alvo: retorna apenas o conjunto exato daquele pedido da seed
//   (nunca troca por outro pedido genérico, evitando escrita/âncora no pedido errado).
// - Sem pedidoId alvo: usa os exemplos genéricos da sessão com fallback para Krona.
export function resolverConjuntosExemplo(pedidoId?: string | null): {
  conjuntos: readonly (readonly ArquivoExemploSpec[])[];
  usouFallback: boolean;
} {
  const limpo = typeof pedidoId === 'string' ? pedidoId.trim() : '';
  if (limpo) {
    if (Object.hasOwn(EXEMPLOS_POR_PEDIDO, limpo)) {
      return {
        conjuntos: [EXEMPLOS_POR_PEDIDO[limpo]!],
        usouFallback: false,
      };
    }
    return {
      conjuntos: [],
      usouFallback: true,
    };
  }
  const conjuntos: (readonly ArquivoExemploSpec[])[] = [EXEMPLOS_SESSAO];
  const krona = EXEMPLOS_POR_PEDIDO[PEDIDO_KRONA];
  if (krona) conjuntos.push(krona);
  return {
    conjuntos,
    usouFallback: false,
  };
}

// Ingestao real dos exemplos ficticios na sessao do visitante, em ordem: a NF-e
// cria o pedido e os arquivos seguintes anexam divergencias ao mesmo ledger.
async function carregarConjuntoNaSessao(
  conjunto: readonly ArquivoExemploSpec[],
): Promise<ResultadoCargaExemplos> {
  let pedidoId: string | null = null;
  let enviados = 0;
  const falhas: string[] = [];
  let statusErro: number | undefined;
  let mensagemErro: string | undefined;

  for (const item of conjunto) {
    try {
      const resp = await fetch(`/exemplos/${item.arquivo}`);
      if (!resp.ok) {
        const msg = `${item.arquivo}: exemplo indisponível (${resp.status}).`;
        falhas.push(msg);
        if (statusErro === undefined) {
          statusErro = resp.status;
          mensagemErro = msg;
        }
        continue;
      }
      const blob = await resp.blob();
      const arquivo = new File([blob], item.arquivo, { type: item.tipo });
      const r = await enviarArquivo(arquivo);
      enviados += 1;
      if (r.pedidoId) pedidoId = r.pedidoId;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'falhou.';
      falhas.push(`${item.arquivo}: ${msg}`);
      if (e instanceof ErroApi && (e.status === 429 || e.status === 507)) {
        statusErro = e.status;
        mensagemErro = e.message;
        break;
      }
      if (statusErro === undefined) {
        statusErro = e instanceof ErroApi ? e.status : 0;
        mensagemErro = msg;
      }
    }
  }
  return {
    pedidoId,
    enviados,
    falhas,
    ...(statusErro !== undefined ? { statusErro } : {}),
    ...(mensagemErro !== undefined ? { mensagemErro } : {}),
  };
}

export async function carregarExemplosNaSessao(): Promise<ResultadoCargaExemplos> {
  const { conjuntos } = resolverConjuntosExemplo(null);
  const todasFalhas: string[] = [];
  let ultimoStatus: number | undefined;
  let ultimaMensagem: string | undefined;

  for (let i = 0; i < conjuntos.length; i += 1) {
    const res = await carregarConjuntoNaSessao(conjuntos[i]!);
    if (res.enviados > 0) {
      return { ...res, usouFallback: i > 0 };
    }
    todasFalhas.push(...res.falhas);
    if (res.statusErro !== undefined) ultimoStatus = res.statusErro;
    if (res.mensagemErro !== undefined) ultimaMensagem = res.mensagemErro;
    if (res.statusErro === 429 || res.statusErro === 507) {
      return {
        pedidoId: null,
        enviados: 0,
        falhas: todasFalhas,
        usouFallback: i > 0,
        statusErro: res.statusErro,
        ...(res.mensagemErro !== undefined ? { mensagemErro: res.mensagemErro } : {}),
      };
    }
  }

  return {
    pedidoId: null,
    enviados: 0,
    falhas: todasFalhas,
    usouFallback: true,
    ...(ultimoStatus !== undefined ? { statusErro: ultimoStatus } : {}),
    ...(ultimaMensagem !== undefined ? { mensagemErro: ultimaMensagem } : {}),
  };
}

// Copia o pedido específico da seed para a sessão isolada antes de escritas
// (notificar, propagar, aplicar hipótese, ancorar). Se o ID alvo não existir no
// mapa da seed, seus arquivos falharem (404) ou o servidor devolver outro pedidoId,
// recusa sem substituir por outro pedido; em 429/507 interrompe sem repetir envios.
export async function autoForkPedidoNaSessao(
  pedidoId?: string | null,
): Promise<ResultadoCargaExemplos> {
  const alvo = typeof pedidoId === 'string' ? pedidoId.trim() : '';
  if (!alvo) {
    return carregarExemplosNaSessao();
  }

  const { conjuntos } = resolverConjuntosExemplo(alvo);
  if (conjuntos.length === 0) {
    return {
      pedidoId: null,
      enviados: 0,
      falhas: [MENSAGEM_COPIA_SEED_INDISPONIVEL],
      usouFallback: true,
      mensagemErro: MENSAGEM_COPIA_SEED_INDISPONIVEL,
    };
  }

  const res = await carregarConjuntoNaSessao(conjuntos[0]!);
  if (res.statusErro === 429 || res.statusErro === 507) {
    return {
      pedidoId: null,
      enviados: 0,
      falhas: res.falhas,
      usouFallback: false,
      statusErro: res.statusErro,
      ...(res.mensagemErro !== undefined ? { mensagemErro: res.mensagemErro } : {}),
    };
  }

  if (res.enviados === 0 || !res.pedidoId || res.pedidoId !== alvo) {
    const falhas =
      res.pedidoId && res.pedidoId !== alvo
        ? [...res.falhas, MENSAGEM_COPIA_SEED_INDISPONIVEL]
        : res.falhas.length > 0
          ? res.falhas
          : [MENSAGEM_COPIA_SEED_INDISPONIVEL];
    return {
      pedidoId: null,
      enviados: 0,
      falhas,
      usouFallback: true,
      ...(res.statusErro !== undefined ? { statusErro: res.statusErro } : {}),
      mensagemErro: MENSAGEM_COPIA_SEED_INDISPONIVEL,
    };
  }

  return { ...res, usouFallback: false };
}
