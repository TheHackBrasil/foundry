// Contratos do valor operacional consumidos pela web (spec 0020). Os tipos
// vêm de app/shared sempre que o servidor expõe o mesmo shape; nada aqui
// inventa campo para completar a UI.

import type { AcaoSetor, DadoOperacional, DecisaoOperacional, NovaDecisaoInput } from '../../../shared/decisao.ts';
import type { DossieCaso } from '../../../shared/dossie.ts';
import type { EstadoEntrega } from '../../../shared/entrega.ts';
import type { ResultadoMetricasOperacionais } from '../../../shared/metricas-operacionais.ts';
import type { AvisoConfiguracaoConsolidado, ItemFilaOperacional } from '../../../shared/prioridade.ts';
import type { ContatoTransportadora, Transportadora, Viagem } from '../../../shared/transportadoras.ts';
import { ErroApi, notificarLimiteDemo } from '../api.ts';

async function pedirJson<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, init);
  } catch {
    throw new ErroApi('Sem conexão com o servidor.', 0);
  }
  if (!resposta.ok) {
    const corpo: unknown = await resposta.json().catch(() => null);
    const obj = typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>) : null;
    const msgBruta =
      (typeof obj?.['mensagem'] === 'string' && obj['mensagem'].trim()) ||
      (typeof obj?.['erro'] === 'string' && obj['erro'].trim()) ||
      '';
    const msg =
      resposta.status === 429
        ? notificarLimiteDemo(msgBruta)
        : msgBruta || `O servidor respondeu ${resposta.status}.`;
    throw new ErroApi(msg, resposta.status);
  }
  return (await resposta.json()) as T;
}

function comJson(method: string, corpo?: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo ?? {}),
  };
}

const post = <T>(caminho: string, corpo?: unknown): Promise<T> => pedirJson<T>(caminho, comJson('POST', corpo));
const patch = <T>(caminho: string, corpo?: unknown): Promise<T> => pedirJson<T>(caminho, comJson('PATCH', corpo));

export interface FilaOperacionalResposta {
  geradoEm: string;
  itens: ItemFilaOperacional[];
  avisosConfiguracao: AvisoConfiguracaoConsolidado[];
}

export const listarFilaOperacional = (): Promise<FilaOperacionalResposta> => pedirJson('/api/fila-operacional');

export interface DecisoesAcoesResposta {
  decisoes: DecisaoOperacional[];
  acoes: AcaoSetor[];
  entrega: EstadoEntrega;
}

const rotaCaso = (id: string): string => `/api/casos/${encodeURIComponent(id)}`;

export const listarDecisoesCaso = (casoId: string): Promise<DecisoesAcoesResposta> =>
  pedirJson(`${rotaCaso(casoId)}/decisoes`);

export const registrarDecisaoCaso = (
  casoId: string,
  input: NovaDecisaoInput,
): Promise<{ decisao: DecisaoOperacional; acoes: AcaoSetor[] }> =>
  post(`${rotaCaso(casoId)}/decisoes`, input);

export const finalizarDecisaoOperacional = (
  decisaoId: string,
  destino: 'concluir' | 'cancelar',
  autor: string,
): Promise<{ decisao: DecisaoOperacional }> =>
  post(`/api/decisoes/${encodeURIComponent(decisaoId)}/${destino}`, { autor });

export const registrarCienciaAcao = (acaoId: string, autor: string): Promise<{ acao: AcaoSetor }> =>
  post(`/api/acoes/${encodeURIComponent(acaoId)}/ciencia`, { autor });

export const concluirAcaoSetor = (
  acaoId: string,
  autor: string,
  evidenciaHash?: string | null,
): Promise<{ acao: AcaoSetor }> =>
  post(`/api/acoes/${encodeURIComponent(acaoId)}/concluir`, { autor, evidenciaHash: evidenciaHash ?? null });

export const vincularComprovanteCaso = (
  casoId: string,
  autor: string,
  evidenciaHash: string,
): Promise<{ ok: true; entrega: DossieCaso['entrega'] }> =>
  post(`${rotaCaso(casoId)}/comprovante`, { autor, evidenciaHash, valido: true });

export const obterDossieCaso = (casoId: string): Promise<{ dossie: DossieCaso }> =>
  pedirJson(`${rotaCaso(casoId)}/dossie`);

export const criarCompartilhamentoDossie = (
  casoId: string,
  input: { criadoPor: string; expiraEm?: string | null },
): Promise<{ id: string; token: string; escopo: 'dossie_leitura'; url: string }> =>
  post(`${rotaCaso(casoId)}/compartilhamentos`, input);

export const obterDadosOperacionais = (pedidoId: string): Promise<{ dados: DadoOperacional[] }> =>
  pedirJson(`/api/pedidos/${encodeURIComponent(pedidoId)}/dados-operacionais`);

export interface DocumentoProbatorioApi {
  hash: string;
  seq: number;
  tipo: string;
  fonte: string | null;
  ts: string;
  statusDeclarado: string | null;
  serveComprovanteEntrega: boolean;
}

export const listarDocumentosPedido = (pedidoId: string): Promise<{ documentos: DocumentoProbatorioApi[] }> =>
  pedirJson(`/api/pedidos/${encodeURIComponent(pedidoId)}/documentos`);

export interface TransportadoraComContatos extends Transportadora {
  contatos: ContatoTransportadora[];
}

export interface ViagemComCargas extends Viagem {
  cargas: Array<{ pedidoId: string; chaveNfe: string | null }>;
}

export const listarTransportadoras = (): Promise<{ transportadoras: TransportadoraComContatos[] }> =>
  pedirJson('/api/transportadoras');

export const criarTransportadora = (input: { nome: string; cnpj?: string | null }): Promise<{ transportadora: Transportadora }> =>
  post('/api/transportadoras', input);

export const atualizarTransportadora = (
  id: string,
  input: { nome?: string; cnpj?: string | null },
): Promise<{ transportadora: Transportadora }> =>
  patch(`/api/transportadoras/${encodeURIComponent(id)}`, input);

export const adicionarContatoTransportadora = (
  transportadoraId: string,
  input: { nome: string; canal: 'email' | 'whatsapp' | 'ligacao'; destino: string; naoContatarIa?: boolean },
): Promise<{ contato: ContatoTransportadora }> =>
  post(`/api/transportadoras/${encodeURIComponent(transportadoraId)}/contatos`, input);

export const listarViagens = (): Promise<{ viagens: ViagemComCargas[] }> => pedirJson('/api/viagens');

export const criarViagem = (input: {
  transportadoraId: string;
  codigo: string;
  tipo: 'viagem' | 'romaneio';
}): Promise<{ viagem: Viagem }> => post('/api/viagens', input);

export const associarCargaViagem = (
  viagemId: string,
  input: { pedidoId: string; chaveNfe?: string | null },
): Promise<{ ok: true }> =>
  post(`/api/viagens/${encodeURIComponent(viagemId)}/cargas`, input);

export interface ResultadoSolicitacaoViagem {
  ok: boolean;
  criada: boolean;
  naJanela: boolean;
  motivo?: string;
  solicitacao: {
    id: number;
    viagemId: string;
    status: 'pendente' | 'pendente_envio' | 'enviada' | 'erro_envio' | 'encerrada';
    tentativas: number;
    messageId?: string;
  };
  cobrancas: Array<{ id: number; pedidoId: string; status: string }>;
  eventos: unknown[];
}

export const solicitarPosicaoViagem = (viagemId: string): Promise<ResultadoSolicitacaoViagem> =>
  post(`/api/viagens/${encodeURIComponent(viagemId)}/solicitar-posicao`);

export const obterMetricasOperacionais = (input: { horas?: number; incluirDemonstracao?: boolean } = {}): Promise<ResultadoMetricasOperacionais> => {
  const params = new URLSearchParams();
  if (input.horas) params.set('horas', String(input.horas));
  if (input.incluirDemonstracao) params.set('incluirDemonstracao', '1');
  const q = params.toString();
  return pedirJson(`/api/metricas-operacionais${q ? `?${q}` : ''}`);
};

// Contrato da demonstração interativa costurado em paralelo (spec 0020).
// A UI consome só os campos declarados no contrato e trata 404 como cenário
// ainda inexistente, nunca como operação real.
export interface DemoAcao {
  etapa?: string;
  titulo?: string;
  [chave: string]: unknown;
}

export interface DemoPasso {
  etapa?: string;
  ok?: boolean;
  resumo?: string;
  evidencias?: Record<string, unknown>;
  relogio?: {
    simulado?: boolean;
    avancoMs?: number;
    fator?: number;
    [chave: string]: unknown;
  };
  sintetico?: true;
  rotulo?: string;
  [chave: string]: unknown;
}

export interface DemoEstado {
  namespace?: string;
  pedidoId?: string;
  etapaAtual?: string | null;
  concluida?: boolean;
  passos?: DemoPasso[];
  sintetico?: true;
  rotulo?: string;
  [chave: string]: unknown;
}

export interface DemoQuota {
  passos?: number;
  documentos?: number;
  eventos?: number;
  [chave: string]: unknown;
}

export interface DemoSessaoResposta {
  namespace: string;
  rotulo: string;
  quota: DemoQuota;
  estado: DemoEstado | string;
  sintetico?: true;
}

export interface DemoCenarioResposta {
  estado: DemoEstado;
  proximaAcao: DemoAcao | string | null;
  passos?: DemoPasso[];
  sintetico?: true;
  rotulo?: string;
}

export interface DemoAvancoResposta {
  estado: DemoEstado;
  proximaAcao: DemoAcao | string | null;
  passo: DemoPasso;
  sintetico?: true;
  rotulo?: string;
}

export const criarSessaoDemo = (): Promise<DemoSessaoResposta> => post('/api/demo/sessoes');
export const criarCenarioDemo = (): Promise<DemoCenarioResposta> => post('/api/demo/cenarios');
export const obterCenarioDemo = async (): Promise<DemoCenarioResposta | null> => {
  const r = await pedirJson<DemoCenarioResposta & { ausente?: boolean }>('/api/demo/cenario');
  return r.ausente === true ? null : r;
};
export const avancarCenarioDemo = (): Promise<DemoAvancoResposta> => post('/api/demo/cenario/avancar');
export const resetarDemo = (): Promise<{ namespace: string; estado: DemoEstado | string; sintetico?: true; rotulo?: string }> =>
  post('/api/demo/reset');
