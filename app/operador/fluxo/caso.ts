// Fluxo duravel por caso (spec 0017, RF1, RF12, NFR-dados; T725). Um fluxo
// DBOS por caso, com id `workspace:pedidoId:seqOrigem:ciclo`, e no maximo um
// fluxo ativo por workspace, pedido e contraparte.
//
// O fluxo guarda passos, nunca fatos: o estado de negocio fica no ledger, e
// todo evento do operador e gravado num passo transacional (db-dbos.ts), com
// evento e checkpoint na mesma transacao. A excecao e o `contato_iniciado`,
// gravado com commit proprio dentro do passo do efeito, logo antes da chamada
// ao fornecedor: e a marca duravel da intencao (invariante 1) e o indice
// unico da chave (store.ts) impede duas intencoes iguais.
//
// Efeito externo (RF12): `contato_iniciado` e depois `contato_aceito`,
// `contato_incerto` ou `contato_falhou`. O passo do efeito nao tem retry.
// Se o passo roda de novo (queda no meio) e acha a intencao ja gravada, ele
// nao reenvia: consulta o fornecedor pela chave e, sem resposta, o caso volta
// ao analista.
//
// A politica do caso entra como snapshot no `operador_assumiu` (destinos e
// workspaces so como hash) e o fluxo nao le env depois disso. Kill switch,
// contato, contadores e lista de destinos vem por porta e sao lidos antes de
// cada efeito; a lista de destinos so vale se o hash bater com o snapshot.

import { createHash } from 'node:crypto';
import { DBOS, type WorkflowHandle } from '@dbos-inc/dbos-sdk';
import { projetarCasos, projetarPlanosContato, type PlanoContatoProjetado } from '../../shared/casos.js';
import type { CamposObservados, Evento, FonteDocumento, Parte, TipoEvento } from '../../shared/model.js';
import type { ContatoDaAgenda } from '../../server/store.js';
import { hashRoteiro, montarRoteiro, serializarRoteiro } from '../roteiro.js';
import { CANAIS_DECISAO, type CanalDecisao, type ContextoDecisao, type ResultadoDecisao } from '../agente/decisor.js';
import { contemEmail, contemTelefone } from '../evidencia.js';
import {
  avaliarPolitica,
  CANAIS_COM_APROVACAO,
  normalizarTelefoneE164,
  preferenciaDeTransportadora,
  saiSozinho,
  workspaceNaLista,
  type CanalOperador,
  type ConfigPolitica,
  type ContadoresPolitica,
  type EstadoKillSwitch,
  type JanelaPolitica,
  type PreferenciasTransportadora,
} from '../politica.js';
import {
  CANAIS_ESCADA,
  configEscada,
  degrauInicial,
  proximoPasso,
  type CanalEscada,
  type DegrauEscada,
  type EstadoCompromisso,
  type MotivoPulo,
  type PuloDegrau,
} from './escada.js';

// --- Portas -----------------------------------------------------------------

export interface EventoNovo {
  tipo: TipoEvento;
  payload: Record<string, unknown>;
}

// Ledger do caso. `registrar` roda no passo transacional do DBOS (evento e
// checkpoint juntos); `registrarIntencao` grava com commit proprio e devolve
// 'ja_existia' quando o indice unico da chave recusa a segunda intencao.
// Com `revalidar`, a intencao so e gravada sob a trava do pedido (a mesma
// das rotas de plano) e depois de a funcao, lendo os eventos ja travados,
// devolver null; um codigo devolvido barra o efeito (T751).
export type ResultadoIntencao = 'gravado' | 'ja_existia' | { bloqueado: string };

export interface PortaLedger {
  registrar(nome: string, workspace: string, pedidoId: string, eventos: EventoNovo[]): Promise<Evento[]>;
  registrarIntencao(
    workspace: string,
    pedidoId: string,
    payload: Record<string, unknown>,
    revalidar?: (eventos: Evento[]) => string | null,
  ): Promise<ResultadoIntencao>;
  intencaoExiste(workspace: string, pedidoId: string, chave: string): Promise<boolean>;
}

// O que o fluxo le do caso ao acordar (o ledger e a fonte; o sinal so acelera).
export interface EstadoCasoFluxo {
  casoFechado: boolean;
  optout: boolean;
  declaracao: 'nenhuma' | 'em_revisao' | 'aceita';
  // Compromisso de retorno da contraparte (spec 0019): 'vencido' dispara a
  // subida de degrau uma so vez; quem le com consumirRetornoVencido marca
  // consumido_em na mesma leitura — o laco de espera so consome depois de
  // decidir subir por ele.
  compromisso?: EstadoCompromisso;
  compromissoRestanteMs?: number;
  // Ids dos vencidos vistos pela leitura que decidiu: o consumo posterior
  // mira exatamente eles, sem queimar sinal nem promessa que venceu depois.
  compromissosVencidosIds?: number[];
  // Fim do contato do degrau (na ligacao, fim da chamada). null: ainda nao
  // terminou. Ausente: vale o instante do aceite.
  fimContatoMs?: number | null;
  // Spec 0019: como a ligação do degrau terminou (motivo do fornecedor,
  // ex.: 'invalid_destination', 'user_hangup'). Ausente fora da ligação.
  resultadoContato?: string;
  // Spec 0019 (T030): até quando a transportadora prometeu retornar.
  promessaAteMs?: number;
}

export interface PedidoEnvio {
  chave: string;
  canal: CanalOperador;
  workspace: string;
  pedidoId: string;
  casoId: string;
  contatoId: number;
  destino: string; // so atravessa a porta; nunca vai para evento nem checkpoint
  // WhatsApp e ligacao: o roteiro aprovado, pelo hash da evidencia (RF11).
  hashRoteiro?: string;
}

// Leitura devolvida por um canal de consulta (spec 0021, portal): a resposta
// chega junto do aceite, ja estruturada. So campos e referencias — nunca
// texto cru nem bytes — para o resultado caber no checkpoint do passo.
export interface LeituraCanal {
  fonte: FonteDocumento; // 'portal_transportadora'
  campos: CamposObservados;
  dados?: Record<string, unknown>; // canal, urlPagina, evidenciaHash, capturaHash...
  confianca: number;
}

export type RespostaEnvio =
  | { status: 'aceito'; idExterno: string; leitura?: LeituraCanal }
  | { status: 'recusado'; motivo: string };

export type RespostaConsulta = { status: 'aceito'; idExterno: string } | { status: 'desconhecido' };

// Um adaptador por canal e fornecedor. `enviar` que lanca e falha ambigua
// (timeout depois do pedido): o fluxo consulta pela chave antes de concluir.
// O adaptador repete a checagem de destino da politica (RF8).
export interface AdaptadorCanal {
  readonly canal: CanalOperador;
  readonly fornecedor: string;
  readonly custoEstimadoBrl: number;
  enviar(pedido: PedidoEnvio): Promise<RespostaEnvio>;
  consultar(chave: string): Promise<RespostaConsulta>;
}

export interface PortasFluxo {
  ledger: PortaLedger;
  canais: Partial<Record<CanalOperador, AdaptadorCanal>>;
  killSwitch(): Promise<EstadoKillSwitch>;
  contato(workspace: string, parte: Parte, canal: CanalOperador): Promise<ContatoDaAgenda | null>;
  contadores(consulta: { workspace: string; casoId: string; destinoE164: string | null; agoraMs: number }): Promise<ContadoresPolitica>;
  destinosPermitidos(): Promise<readonly string[]>;
  estadoCaso(
    workspace: string,
    pedidoId: string,
    casoId: string,
    // consumirRetornoVencido: a leitura marca consumido_em nos compromissos
    // vencidos (spec 0019); so o passo que efetivamente sobe por
    // retorno_vencido passa true — a leitura que decide vai sem a opcao.
    opcoes?: { consumirRetornoVencido?: boolean },
  ): Promise<EstadoCasoFluxo>;
  // Plano projetado do ledger (relido a cada vez que o fluxo acorda).
  // Consumo cirurgico dos vencimentos que fundamentaram a decisao de subir
  // (spec 0019, RF5). Separado de estadoCaso: reler o estado inteiro aqui
  // marcava sinais de declaracao como lidos sem usa-los.
  consumirRetornosVencidos(workspace: string, pedidoId: string, casoId: string, ids: readonly number[]): Promise<void>;
  planoContato(workspace: string, pedidoId: string, planoId: string): Promise<PlanoContatoProjetado | null>;
  // Roteiro preenchido e outras evidencias: fora do ledger (RF25).
  guardarEvidencia(workspace: string, hash: string, tipo: string, conteudo: Buffer): Promise<void>;
  // Nome da empresa contratante dito no roteiro; null usa o padrao.
  nomeEmpresa?(workspace: string, pedidoId: string): Promise<string | null>;
  // Chave estavel da transportadora do pedido (mesma regra da memoria):
  // transp:<id>, contato:<id> ou pedido:<id> sem vinculo.
  chaveTransportadora?(workspace: string, pedidoId: string): Promise<string | null>;
  agora(): number;
  // Spec 0021: leitura de canal sem assinatura (portal) entra na fila de
  // revisao com a mesma forma dos itens do operador; devolve o id do item.
  declaracaoParaRevisao?(
    workspace: string,
    pedidoId: string,
    item: { motivo: string; fonte: FonteDocumento; campos: CamposObservados; dados: Record<string, unknown>; confianca: number },
  ): Promise<number>;
  // Spec 0021 (T143) / spec 0032 (RF2): mapa de preferencias aprovadas por
  // chave de transportadora (id e nome do contato, parte, '*'), relido como
  // a lista de destinos; ausente, nao ha preferencia. So reordena a escada
  // dentro dos canais autorizados; nunca cria canal nem destino.
  preferenciasTransportadora?(workspace: string): Promise<PreferenciasTransportadora | null>;
  // Spec 0019: decisão do agente no ponto de escolha. Ausente ou sem IA, o
  // fluxo segue a escada da spec 0018 (RF13).
  decidir?(ctx: ContextoDecisao): Promise<ResultadoDecisao>;
  // Spec 0020 (RF2): memória da transportadora do workspace, sem texto.
  historico?(workspace: string, parte: Parte): Promise<ContextoDecisao['historicoTransportadora']>;
}

// Revalidacao sob a trava, antes do efeito (RF11, invariante 2): o caso
// segue aberto e o plano esta aprovado na versao e no roteiro que o fluxo
// leu, dentro da validade da aprovacao. Pura; devolve o codigo do bloqueio.
export function motivoAprovacaoInvalida(
  eventos: readonly Evento[],
  alvo: { casoId: string; planoId: string; versao: number; hashRoteiro: string; agoraMs: number; validadeMin: number },
): string | null {
  const caso = projetarCasos([...eventos]).find((c) => c.id === alvo.casoId);
  if (!caso || caso.status === 'resolvido') return 'caso_fechado';
  const plano = projetarPlanosContato(eventos).find((p) => p.planoId === alvo.planoId);
  if (!plano) return 'plano_ausente';
  if (plano.estado !== 'aprovado') return 'plano_nao_aprovado';
  if (plano.versao !== alvo.versao) return 'versao_antiga';
  if (plano.hashRoteiro !== alvo.hashRoteiro) return 'roteiro_mudou';
  const aprovadoEm = Date.parse(plano.atualizadoEm);
  if (!Number.isFinite(aprovadoEm) || alvo.agoraMs - aprovadoEm > alvo.validadeMin * 60_000) return 'aprovacao_vencida';
  return null;
}

// --- Entrada e snapshot -----------------------------------------------------

// Politica gravada no operador_assumiu: so o que pode ir para o ledger.
export interface SnapshotPolitica {
  workspaceHabilitado: boolean;
  workspacesHash: string;
  destinosHash: string;
  janela: JanelaPolitica;
  tentativasPorDestinoDia: number;
  tetoCasoBrl: number;
  tetoDiaBrl: number;
  prazoEmailH: number;
  prazoWhatsappH: number;
  aprovacaoValidadeMin: number;
  // Espera registrada antes de religar apos falha de rede (spec 0032, RF6).
  // Opcional por replay: fluxos iniciados antes do campo seguem no default.
  esperaReligarMin?: number;
  // Spec 0019: ausente nos casos acionados antes dela (vale 0).
  nivelAutonomia?: number;
}

export interface EntradaFluxoCaso {
  workspace: string;
  pedidoId: string;
  casoId: string;
  seqOrigem: number;
  ciclo: number;
  parte: Parte;
  gatilho: 'pendencia_aberta' | 'acionar_operador';
  politica: SnapshotPolitica;
}

export function sha256(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

// Hash da lista de destinos: E.164 normalizado, ordenado e sem repeticao.
export function hashDestinos(destinos: readonly string[]): string {
  const norm = [...new Set(destinos.map((d) => normalizarTelefoneE164(d) ?? `invalido:${d.trim()}`))].sort();
  return sha256(`destinos:${norm.join(',')}`);
}

export function hashWorkspaces(workspaces: readonly string[]): string {
  return sha256(`workspaces:${[...new Set(workspaces.map((w) => w.trim()))].sort().join(',')}`);
}

// Monta o snapshot uma vez, a partir da config lida do env fora daqui.
export function snapshotPolitica(
  workspace: string,
  config: ConfigPolitica,
  prazos: { emailH: number; whatsappH: number; aprovacaoValidadeMin: number; esperaReligarMin?: number },
): SnapshotPolitica {
  return {
    workspaceHabilitado: workspaceNaLista(config.workspacesHabilitados, workspace),
    workspacesHash: hashWorkspaces(config.workspacesHabilitados),
    destinosHash: hashDestinos(config.destinosPermitidos),
    janela: { ...config.janela },
    tentativasPorDestinoDia: config.tentativasPorDestinoDia,
    tetoCasoBrl: config.tetoCasoBrl,
    tetoDiaBrl: config.tetoDiaBrl,
    prazoEmailH: prazos.emailH,
    prazoWhatsappH: prazos.whatsappH,
    aprovacaoValidadeMin: prazos.aprovacaoValidadeMin,
    esperaReligarMin: esperaReligarMinDoSnapshot(prazos.esperaReligarMin),
    ...(config.nivelAutonomia !== undefined ? { nivelAutonomia: config.nivelAutonomia } : {}),
  };
}

export function idFluxo(e: Pick<EntradaFluxoCaso, 'workspace' | 'pedidoId' | 'seqOrigem' | 'ciclo'>): string {
  return `${e.workspace}:${e.pedidoId}:${e.seqOrigem}:${e.ciclo}`;
}

// Chave do efeito (RF12): hash de fluxo, degrau e tentativa.
export function chaveEfeito(fluxoId: string, degrau: CanalEscada, tentativa: number): string {
  return sha256(`efeito:${fluxoId}:${degrau}:${tentativa}`);
}

// --- Resultado do efeito ----------------------------------------------------

export type ResultadoEfeito =
  | { tipo: 'bloqueado'; motivos: string[] }
  | { tipo: 'aceito'; chave: string; idExterno: string; instanteMs: number; consultado: boolean; leitura?: LeituraCanal }
  | { tipo: 'falhou'; chave: string; motivo: string }
  | { tipo: 'incerto'; chave: string; motivo: string };

export type FimFluxo = { motivo: string; degrau: DegrauEscada };

export const TOPICO_ACORDAR = 'acordar';
export const TOPICO_APROVACAO = 'aprovacao';
const ESPERA_LONGA_S = 3600;
// Spec 0019: teto de decisões do agente por fluxo; passou, o caso escala.
export const MAX_DECISOES = 6;

// Falha de rede na ligacao (rota, operadora, destino recusado): religar na
// hora tende a cair na mesma rota. Regra no codigo, nao so no prompt: o
// operador espera ESPERA_RELIGAR_MIN antes de ligar de novo.
export const ESPERA_RELIGAR_MIN = 5;
// Spec 0019 (T030): margem depois do prazo prometido antes de cobrar de novo.
export const MARGEM_PROMESSA_MS = 5 * 60_000;

// Spec 0032, RF6 (origem Gui): falha da rede telefonica nao e recusa da
// transportadora. No primeiro motivo dessa familia o fluxo espera o tempo
// configurado (default ESPERA_RELIGAR_MIN) registrado no evento e tenta o
// mesmo degrau uma vez; a segunda falha segue a escada normal. So vale no
// degrau ligacao e so para falha terminal comprovada — resultado incerto
// nunca retenta. 'invalid_destination' fica fora de proposito: numero
// invalido e dado errado (falha definitiva), nao avaria transitoria de
// rede — segue a escada na hora, sem espera nem retentativa.
const FALHAS_REDE_LIGACAO = ['dial_failed', 'dial_busy', 'dial_no_answer', 'sip_routing_error'];

export function falhaDeRede(motivo: string | undefined): boolean {
  return (
    motivo !== undefined &&
    (FALHAS_REDE_LIGACAO.includes(motivo) || motivo.startsWith('telephony_provider_') || motivo.startsWith('error_'))
  );
}

// Motivo do agente vai para o ledger: e-mail ou telefone nunca entram.
export function racionalSeguro(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim().slice(0, 200);
  return contemEmail(t) || contemTelefone(t) ? 'Motivo omitido: o texto citava um contato.' : t;
}
export const NOME_FLUXO_CASO = 'fluxoCaso';

// Espera configuravel com default: so um numero finito e positivo vale;
// campo ausente, NaN ou nao positivo volta ao default (snapshot antigo ou
// configuracao invalida nunca zeram a espera).
export function esperaReligarMinDoSnapshot(valor: number | undefined): number {
  return valor !== undefined && Number.isFinite(valor) && valor > 0 ? valor : ESPERA_RELIGAR_MIN;
}

// Releitura da autoridade depois da espera (RF6): a espera nao congela o
// mundo — caso fechado ou opt-out encerram, kill switch (pausa/revogacao)
// barra como politica. So 'retry' segue para a nova tentativa, que de
// qualquer forma rele plano aprovado, contadores e destinos no passo do
// efeito. Escopo declarado: a fronteira deste fluxo e kill switch mais
// estado do caso; mandatos do MandateStore (spec 0024) tem fluxo proprio
// e nao passam por esta releitura. Em duvida nunca retenta.
export function autoridadeParaReligar(o: {
  killSwitch: EstadoKillSwitch;
  estado: EstadoCasoFluxo;
  workspace: string;
}): { retry: true } | { fim: { motivo: string; degrau: DegrauEscada; extra?: Record<string, unknown> } } {
  if (o.estado.casoFechado) return { fim: { motivo: 'caso_fechado', degrau: 'ligacao' } };
  if (o.estado.optout) return { fim: { motivo: 'optout', degrau: 'analista' } };
  const ks = o.killSwitch;
  if (ks.global) return { fim: { motivo: 'politica', degrau: 'ligacao', extra: { motivos: ['kill_switch_global'] } } };
  if (ks.workspaces.includes(o.workspace)) {
    return { fim: { motivo: 'politica', degrau: 'ligacao', extra: { motivos: ['kill_switch_workspace'] } } };
  }
  return { retry: true };
}

// --- Fluxo ------------------------------------------------------------------

export interface FluxoCaso {
  workflow: (entrada: EntradaFluxoCaso) => Promise<FimFluxo>;
  abrir(entrada: EntradaFluxoCaso): Promise<ResultadoAbrir>;
  acordar(fluxoId: string): Promise<void>;
  // Sinal de plano (aprovado, recusado ou ajustado): o fluxo rele o ledger.
  aprovar(fluxoId: string, planoId: string, versao: number): Promise<void>;
  // Acorda os fluxos ativos do pedido (declaracao aprovada na revisao, RF18).
  acordarPedido(workspace: string, pedidoId: string): Promise<number>;
}

// 'fluxo_existente': o mesmo id ja rodou (terminou ou esta rodando); o caso
// nao ganha segunda escada.
export type ResultadoAbrir =
  | { aberto: true; fluxoId: string; handle: WorkflowHandle<FimFluxo> }
  | { aberto: false; motivo: 'fluxo_ativo' | 'fluxo_existente'; fluxoId: string };

const STATUS_ATIVOS = ['PENDING', 'ENQUEUED', 'DELAYED', 'SUSPENDED'] as const;

// Disponibilidade de canal do caso (spec 0032, RF5): a mesma regra do
// lerCanais da escada, lida para a tela. A diferenca e o motivo
// 'sem_canal': na escada a falta de adaptador cai em 'sem_contato'; na
// leitura para o operador o canal inexistente no ambiente e dito.
export type MotivoCanalCaso = MotivoPulo | 'sem_canal';

export interface CanalDoCaso {
  canal: CanalEscada;
  disponivel: boolean;
  motivo?: MotivoCanalCaso;
  contato?: ContatoDaAgenda;
}

export async function canaisDisponiveisDoCaso(o: {
  // Canais com adaptador neste ambiente (as chaves de PortasFluxo.canais).
  canais: readonly string[];
  contato: (workspace: string, parte: Parte, canal: CanalOperador) => Promise<ContatoDaAgenda | null>;
  destinosPermitidos: () => Promise<readonly string[]>;
  workspace: string;
  parte: Parte;
}): Promise<CanalDoCaso[]> {
  const comAdaptador = new Set(o.canais);
  const destinos = await o.destinosPermitidos();
  const permitidos = new Set(destinos.map(normalizarTelefoneE164));
  const canais: CanalDoCaso[] = [];
  for (const canal of CANAIS_ESCADA) {
    if (!comAdaptador.has(canal)) {
      canais.push({ canal, disponivel: false, motivo: 'sem_canal' });
      continue;
    }
    const c = await o.contato(o.workspace, o.parte, canal);
    let motivo: MotivoPulo | null = null;
    if (!c) motivo = 'sem_contato';
    else if (c.fonte === 'seed') motivo = 'contato_seed';
    else if (c.fonte === 'documento') motivo = 'contato_documento';
    else if (c.naoContatarIa) motivo = 'nao_contatar_ia';
    else if ((CANAIS_COM_APROVACAO as readonly string[]).includes(canal)) {
      const e164 = normalizarTelefoneE164(c.destino);
      if (!e164 || !permitidos.has(e164)) motivo = 'destino_nao_permitido';
    }
    canais.push({
      canal,
      disponivel: motivo === null,
      ...(motivo ? { motivo } : {}),
      ...(c ? { contato: c } : {}),
    });
  }
  return canais;
}

// Registra o fluxo no DBOS (antes de DBOS.launch) com as portas dadas.
export function registrarFluxoCaso(portas: PortasFluxo): FluxoCaso {
  const registrar = (nome: string, entrada: EntradaFluxoCaso, eventos: EventoNovo[]): Promise<Evento[]> =>
    portas.ledger.registrar(nome, entrada.workspace, entrada.pedidoId, eventos);

  // Canais com contato utilizavel, sem telefone na saida (vai para checkpoint).
  // Junta ids e nomes dos contatos achados e resolve a preferencia aprovada
  // da transportadora (T143): a sugestao grava a preferencia pelo nome do
  // contato, entao o nome e tao chave quanto o id. canalInicial valido e
  // disponivel vira `preferido`, a tentativa extra que o fluxo faz antes da
  // ordem normal da escada.
  async function lerCanais(entrada: EntradaFluxoCaso): Promise<{
    canaisDisponiveis: CanalEscada[];
    motivosPulo: Partial<Record<CanalEscada, MotivoPulo>>;
    preferido?: CanalEscada;
  }> {
    const destinos = await portas.destinosPermitidos();
    const permitidos = new Set(destinos.map(normalizarTelefoneE164));
    const canaisDisponiveis: CanalEscada[] = [];
    const motivosPulo: Partial<Record<CanalEscada, MotivoPulo>> = {};
    const chavesPreferencia: string[] = [];
    for (const canal of CANAIS_ESCADA) {
      // O contato e lido mesmo sem adaptador no canal: o nome dele e chave
      // de preferencia aprovada (a sugestao grava pelo nome da agenda).
      const c = await portas.contato(entrada.workspace, entrada.parte, canal);
      if (c) {
        chavesPreferencia.push(String(c.id));
        const nome = c.nome.trim();
        if (nome) chavesPreferencia.push(nome);
      }
      let motivo: MotivoPulo | null = null;
      if (!c || !portas.canais[canal]) motivo = 'sem_contato';
      else if (c.fonte === 'seed') motivo = 'contato_seed';
      else if (c.fonte === 'documento') motivo = 'contato_documento';
      else if (c.naoContatarIa) motivo = 'nao_contatar_ia';
      else if ((CANAIS_COM_APROVACAO as readonly string[]).includes(canal)) {
        const e164 = normalizarTelefoneE164(c.destino);
        if (!e164 || !permitidos.has(e164)) motivo = 'destino_nao_permitido';
      }
      if (motivo) motivosPulo[canal] = motivo;
      else canaisDisponiveis.push(canal);
    }
    const mapa = portas.preferenciasTransportadora ? await portas.preferenciasTransportadora(entrada.workspace) : null;
    const pref = preferenciaDeTransportadora(mapa ?? undefined, [...chavesPreferencia, entrada.parte, '*']);
    const preferido = pref?.canalInicial && canaisDisponiveis.includes(pref.canalInicial) ? pref.canalInicial : undefined;
    return preferido ? { canaisDisponiveis, motivosPulo, preferido } : { canaisDisponiveis, motivosPulo };
  }

  // Passo do efeito, sem retry. Ordem: intencao ja gravada (passo rodando de
  // novo) leva a consulta; senao politica com kill switch lido agora, depois
  // a intencao e so entao o fornecedor.
  async function efeito(
    entrada: EntradaFluxoCaso,
    fluxoId: string,
    canal: CanalEscada,
    tentativa: number,
    plano: { planoId: string; versao: number; hashRoteiro: string } | null,
  ): Promise<ResultadoEfeito> {
    const chave = chaveEfeito(fluxoId, canal, tentativa);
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

    if (await portas.ledger.intencaoExiste(entrada.workspace, entrada.pedidoId, chave)) {
      return consultar('intencao_sem_aceite');
    }

    const killSwitch = await portas.killSwitch();
    const contato = await portas.contato(entrada.workspace, entrada.parte, canal);
    if (!contato) return { tipo: 'bloqueado', motivos: ['sem_contato'] };
    const destinos = await portas.destinosPermitidos();
    const motivos: string[] = [];
    if (hashDestinos(destinos) !== entrada.politica.destinosHash) motivos.push('destinos_mudaram');
    const agoraMs = portas.agora();
    // Destino normalizado so conta para canal de telefone; e-mail e portal
    // (URL) nao entram no limite por destino nem na lista de E.164.
    const destinoE164 = canal === 'email' || canal === 'portal' ? null : normalizarTelefoneE164(contato.destino);
    const contadores = await portas.contadores({ workspace: entrada.workspace, casoId: entrada.casoId, destinoE164, agoraMs });
    const p = entrada.politica;
    const decisao = avaliarPolitica({
      config: {
        workspacesHabilitados: p.workspaceHabilitado ? [entrada.workspace] : [],
        destinosPermitidos: motivos.length ? [] : destinos,
        janela: p.janela,
        tentativasPorDestinoDia: p.tentativasPorDestinoDia,
        tetoCasoBrl: p.tetoCasoBrl,
        tetoDiaBrl: p.tetoDiaBrl,
      },
      acao: { canal, workspace: entrada.workspace, contato, custoEstimadoBrl: adaptador.custoEstimadoBrl },
      contadores,
      agoraMs,
      killSwitch,
    });
    motivos.push(...decisao.motivos);
    if (motivos.length) return { tipo: 'bloqueado', motivos };

    // WhatsApp e ligacao: a aprovacao e revalidada sob a trava do pedido, na
    // mesma transacao que grava a intencao (T751). Canal sem plano (e-mail)
    // revalida o caso aberto: fechado entre a decisao e a intencao, nenhum
    // contato novo sai (spec 0019, RF7).
    const revalidar = plano
      ? (eventos: Evento[]) =>
          motivoAprovacaoInvalida(eventos, {
            casoId: entrada.casoId,
            planoId: plano.planoId,
            versao: plano.versao,
            hashRoteiro: plano.hashRoteiro,
            agoraMs,
            validadeMin: p.aprovacaoValidadeMin,
          })
      : (eventos: Evento[]) => {
          const caso = projetarCasos(eventos).find((c) => c.id === entrada.casoId);
          return !caso || caso.status === 'resolvido' ? 'caso_fechado' : null;
        };
    const gravou = await portas.ledger.registrarIntencao(
      entrada.workspace,
      entrada.pedidoId,
      {
        fluxoId,
        casoId: entrada.casoId,
        chave,
        canal,
        fornecedor: adaptador.fornecedor,
        contatoId: contato.id,
        tentativa,
        custoEstimadoBrl: adaptador.custoEstimadoBrl,
        ...(plano ? { planoId: plano.planoId, versao: plano.versao, hashRoteiro: plano.hashRoteiro } : {}),
      },
      revalidar,
    );
    if (gravou === 'ja_existia') return consultar('intencao_sem_aceite');
    if (typeof gravou === 'object') return { tipo: 'bloqueado', motivos: [gravou.bloqueado] };

    let resposta: RespostaEnvio;
    try {
      resposta = await adaptador.enviar({
        chave,
        canal,
        workspace: entrada.workspace,
        pedidoId: entrada.pedidoId,
        casoId: entrada.casoId,
        contatoId: contato.id,
        destino: contato.destino,
        ...(plano ? { hashRoteiro: plano.hashRoteiro } : {}),
      });
    } catch {
      return consultar('falha_ambigua');
    }
    if (resposta.status === 'recusado') return { tipo: 'falhou', chave, motivo: resposta.motivo };
    return {
      tipo: 'aceito',
      chave,
      idExterno: resposta.idExterno,
      instanteMs: portas.agora(),
      consultado: false,
      ...(resposta.leitura ? { leitura: resposta.leitura } : {}),
    };
  }

  async function fluxoCaso(entrada: EntradaFluxoCaso): Promise<FimFluxo> {
    const fluxoId = DBOS.workflowID ?? idFluxo(entrada);
    const config = configEscada({ emailH: entrada.politica.prazoEmailH, whatsappH: entrada.politica.prazoWhatsappH });
    const canais = await DBOS.runStep(() => lerCanais(entrada), { name: 'lerCanais' });
    const inicial = degrauInicial(canais);
    // Preferencia aprovada da transportadora (T143): tentativa antes da
    // ordem normal — o "bonus". Saiu do degrau dela sem resolver, a escada
    // volta ao degrau inicial normal e ela nao se repete na posicao natural.
    let bonus: CanalEscada | null = canais.preferido && canais.preferido !== inicial.degrau ? canais.preferido : null;
    const largarBonus = (remover: boolean): void => {
      if (bonus === null) return;
      if (remover) {
        const i = canais.canaisDisponiveis.indexOf(bonus);
        if (i >= 0) canais.canaisDisponiveis.splice(i, 1);
      }
      bonus = null;
    };
    const degrauAbertura: DegrauEscada = bonus ?? inicial.degrau;
    await registrar('assumir', entrada, [
      {
        tipo: 'operador_assumiu',
        payload: {
          fluxoId,
          casoId: entrada.casoId,
          gatilho: entrada.gatilho,
          parte: entrada.parte,
          politica: { ...entrada.politica },
          degrau: degrauAbertura,
          pulos: inicial.pulos,
          ...(bonus ? { preferencia: bonus } : {}),
        },
      },
    ]);

    const encerrar = async (degrau: DegrauEscada, motivo: string, extra: Record<string, unknown> = {}): Promise<FimFluxo> => {
      await registrar('encerrar', entrada, [
        { tipo: 'operador_encerrou', payload: { fluxoId, casoId: entrada.casoId, degrau, motivo, ...extra } },
      ]);
      return { motivo, degrau };
    };
    const escalar = async (de: DegrauEscada, para: DegrauEscada, motivo: string, pulos: PuloDegrau[]): Promise<void> => {
      await registrar('escalar', entrada, [
        { tipo: 'operador_escalou', payload: { fluxoId, casoId: entrada.casoId, de, para, motivo, pulos } },
      ]);
    };

    // Plano proposto (roteiro em evidencia, so o hash no ledger) e espera do
    // OK. Cada vez que acorda, o fluxo rele o plano e o caso no ledger; o
    // sinal da rota so acelera. Caso fechado ou opt-out cancela o plano que
    // nao saiu; prazo vencido sem decisao grava contato_expirado.
    type PlanoAprovado = { planoId: string; versao: number; hashRoteiro: string };
    const esperarAprovacao = async (
      canal: 'whatsapp' | 'ligacao',
      planoId: string,
      motivo: string,
    ): Promise<{ plano: PlanoAprovado } | { fim: FimFluxo }> => {
      const prep = await DBOS.runStep(
        async () => {
          const contato = await portas.contato(entrada.workspace, entrada.parte, canal);
          if (!contato) return null;
          const empresa = portas.nomeEmpresa ? await portas.nomeEmpresa(entrada.workspace, entrada.pedidoId) : null;
          const roteiro = montarRoteiro({
            canal,
            chaveNota: entrada.pedidoId,
            motivo,
            contato: { nome: contato.nome, destino: contato.destino },
            empresa,
          });
          const conteudo = serializarRoteiro(roteiro);
          const hash = hashRoteiro(conteudo);
          await portas.guardarEvidencia(entrada.workspace, hash, 'roteiro', conteudo);
          // So id e hash saem do passo: o telefone nao vai para o checkpoint.
          return { contatoId: contato.id, hashRoteiro: hash, prazoMs: portas.agora() + entrada.politica.aprovacaoValidadeMin * 60_000 };
        },
        { name: 'prepararPlano' },
      );
      if (!prep) return { fim: await encerrar(canal, 'politica', { motivos: ['sem_contato'] }) };
      await registrar('planejar', entrada, [
        {
          tipo: 'contato_planejado',
          payload: {
            fluxoId,
            casoId: entrada.casoId,
            planoId,
            versao: 1,
            canal,
            contatoId: prep.contatoId,
            hashRoteiro: prep.hashRoteiro,
            prazo: new Date(prep.prazoMs).toISOString(),
            custoEstimadoBrl: portas.canais[canal]?.custoEstimadoBrl ?? null,
            motivo,
          },
        },
      ]);
      // Spec 0019 (RF4): no nível que deixa o canal sair sozinho, o próprio
      // operador aprova o plano; o resto do caminho (revalidação sob trava,
      // política e efeito) é o mesmo da aprovação humana.
      if (saiSozinho(entrada.politica.nivelAutonomia, canal)) {
        await registrar('autoaprovar', entrada, [
          {
            tipo: 'contato_aprovado',
            payload: { fluxoId, casoId: entrada.casoId, planoId, versao: 1, hashRoteiro: prep.hashRoteiro, aprovador: 'operador', autonomo: true },
          },
        ]);
      }
      const fechar = (tipo: 'contato_expirado', versao: number): Promise<Evento[]> =>
        registrar('expirar', entrada, [{ tipo, payload: { fluxoId, casoId: entrada.casoId, planoId, versao } }]);
      for (;;) {
        const agora = await DBOS.runStep(async () => portas.agora(), { name: 'agora' });
        const atual = await DBOS.runStep(() => portas.planoContato(entrada.workspace, entrada.pedidoId, planoId), { name: 'lerPlano' });
        const caso = await DBOS.runStep(() => portas.estadoCaso(entrada.workspace, entrada.pedidoId, entrada.casoId), {
          name: 'estadoCaso',
        });
        if (caso.casoFechado || caso.optout) {
          if (atual && (atual.estado === 'proposto' || atual.estado === 'aprovado')) await fechar('contato_expirado', atual.versao);
          return { fim: await encerrar(caso.casoFechado ? canal : 'analista', caso.casoFechado ? 'caso_fechado' : 'optout') };
        }
        if (!atual) return { fim: await encerrar(canal, 'plano_ausente') };
        if (atual.estado === 'aprovado') return { plano: { planoId, versao: atual.versao, hashRoteiro: atual.hashRoteiro } };
        if (atual.estado !== 'proposto') {
          return { fim: await encerrar(canal, atual.estado === 'recusado' ? 'plano_recusado' : `plano_${atual.estado}`) };
        }
        const restanteMs = Date.parse(atual.prazo) - agora;
        if (!(restanteMs > 0)) {
          await fechar('contato_expirado', atual.versao);
          return { fim: await encerrar(canal, 'sem_aprovacao') };
        }
        await DBOS.recv<unknown>(TOPICO_APROVACAO, { timeoutSeconds: Math.max(1, Math.ceil(restanteMs / 1000)) });
      }
    };

    let degrau: DegrauEscada = degrauAbertura;
    let motivoDegrau = entrada.gatilho === 'acionar_operador' ? 'divergencia' : 'pendencia';
    const tentativas: Partial<Record<CanalEscada, number>> = {};
    // Retentativas por falha de rede no degrau ligacao (spec 0032, RF6): no
    // maximo uma por fluxo, registrada em operador_decidiu.
    let religaresFeitos = 0;

    // Spec 0019: o agente escolhe a próxima ação nos pontos de escolha.
    // Resposta nula: sem decisor, sem IA ou decisão inválida; vale a escada.
    type Escolha = { tipo: 'canal'; canal: CanalEscada } | { tipo: 'aguardar'; minutos: number } | { tipo: 'escalar' };
    const resultados: string[] = [];
    let decisoes = 0;
    const inicioMs = await DBOS.runStep(async () => portas.agora(), { name: 'inicio' });
    let ultimoContato: { canal: CanalEscada; ms: number } | null = null;
    const decidirPasso = async (momento: ContextoDecisao['momento']): Promise<Escolha | null> => {
      if (!portas.decidir) return null;
      if (decisoes >= MAX_DECISOES) return { tipo: 'escalar' };
      decisoes += 1;
      const agoraMs = await DBOS.runStep(async () => portas.agora(), { name: 'agoraDecisao' });
      const disponiveis = canais.canaisDisponiveis.filter((c): c is CanalDecisao => (CANAIS_DECISAO as readonly string[]).includes(c));
      const ctx: ContextoDecisao = {
        momento,
        campo: null,
        canaisDisponiveis: disponiveis,
        canaisAprovacao: disponiveis.filter((c) => !saiSozinho(entrada.politica.nivelAutonomia, c)),
        tentativas: { ...tentativas },
        ultimosResultados: resultados.slice(-6),
        horasDesdeAbertura: Math.round(((agoraMs - inicioMs) / 3_600_000) * 10) / 10,
        decisoesAnteriores: decisoes - 1,
        canalUltimoContato: ultimoContato?.canal ?? null,
        prazoRespostaMin: ultimoContato ? Math.round(config.prazoMs[ultimoContato.canal] / 60_000) : null,
        minutosDesdeUltimoContato: ultimoContato ? Math.max(0, Math.round((agoraMs - ultimoContato.ms) / 60_000)) : null,
      };
      if (portas.historico) {
        const h = await DBOS.runStep(() => portas.historico!(entrada.workspace, entrada.parte), { name: 'historico' });
        if (h && Object.keys(h).length > 0) ctx.historicoTransportadora = h;
      }
      const r = await DBOS.runStep(() => portas.decidir!(ctx), { name: 'decidir' });
      const custoUso = (r.uso as { custoEstimadoBrl?: unknown } | undefined)?.custoEstimadoBrl;
      const custo = typeof custoUso === 'number' ? { custoEstimadoBrl: custoUso } : {};
      if (!r.ok) {
        await registrar('decidir', entrada, [
          {
            tipo: 'operador_decidiu',
            payload: {
              fluxoId,
              casoId: entrada.casoId,
              acao: 'escada',
              motivo: r.motivo,
              racional: 'Sem decisão válida da IA: segui a escada padrão.',
              nivelAutonomia: entrada.politica.nivelAutonomia ?? 0,
              ...custo,
            },
          },
        ]);
        return null;
      }
      const d = r.decisao;
      await registrar('decidir', entrada, [
        {
          tipo: 'operador_decidiu',
          payload: {
            fluxoId,
            casoId: entrada.casoId,
            acao: d.acao,
            ...(d.acao === 'cobrar' || d.acao === 'consultar_portal' ? { canal: d.canal } : {}),
            ...(d.acao === 'aguardar' ? { minutos: d.minutos } : {}),
            racional: racionalSeguro(d.motivo),
            modelo: r.modelo,
            nivelAutonomia: entrada.politica.nivelAutonomia ?? 0,
            ...custo,
          },
        },
      ]);
      if (d.acao === 'cobrar' || d.acao === 'consultar_portal') return { tipo: 'canal', canal: d.canal };
      if (d.acao === 'aguardar') return { tipo: 'aguardar', minutos: d.minutos };
      return { tipo: 'escalar' };
    };

    // Preferencia aprovada pelo analista e decisao de politica (RF6/T143):
    // o fluxo ja abre no degrau dela e o agente so escolhe nos pontos
    // seguintes. Sem bonus, o inicio e um ponto de escolha normal.
    if (!bonus) {
      const primeira = await decidirPasso('inicio');
      if (primeira?.tipo === 'escalar') return encerrar('analista', 'escalado_pelo_operador');
      if (primeira?.tipo === 'canal') degrau = primeira.canal;
    }
    for (;;) {
      if (degrau === 'analista') return encerrar('analista', 'escada_esgotada');
      const canal: CanalEscada = degrau;
      const tentativa = (tentativas[canal] ?? 0) + 1;
      tentativas[canal] = tentativa;

      // WhatsApp e ligacao: plano proposto e espera do OK (RF7, RF11, T751).
      let plano: { planoId: string; versao: number; hashRoteiro: string } | null = null;
      if ((CANAIS_COM_APROVACAO as readonly string[]).includes(canal)) {
        const planoId = sha256(`plano:${fluxoId}:${canal}:${tentativa}`);
        const r = await esperarAprovacao(canal as 'whatsapp' | 'ligacao', planoId, motivoDegrau);
        if ('fim' in r) return r.fim;
        plano = r.plano;
      }

      const r = await DBOS.runStep(() => efeito(entrada, fluxoId, canal, tentativa, plano), {
        name: `efeito:${canal}`,
        retriesAllowed: false,
      });
      if (r.tipo === 'bloqueado') {
        // Plano aprovado que nao saiu fecha como falhou, sem chave (a
        // projecao entende), e o caso volta ao analista.
        if (plano) {
          await registrar('barrado', entrada, [
            {
              tipo: 'contato_falhou',
              payload: { fluxoId, casoId: entrada.casoId, planoId: plano.planoId, versao: plano.versao, canal, motivo: r.motivos[0] ?? 'politica' },
            },
          ]);
        }
        return encerrar(canal, 'politica', { motivos: r.motivos });
      }
      if (r.tipo === 'incerto') {
        await registrar('incerto', entrada, [
          { tipo: 'contato_incerto', payload: { fluxoId, casoId: entrada.casoId, chave: r.chave, canal, motivo: r.motivo } },
        ]);
        return encerrar(canal, 'contato_incerto');
      }
      if (r.tipo === 'falhou') {
        await registrar('falhou', entrada, [
          { tipo: 'contato_falhou', payload: { fluxoId, casoId: entrada.casoId, chave: r.chave, canal, motivo: r.motivo } },
        ]);
        // Falha da rede telefonica (spec 0032, RF6): espera registrada do
        // tempo configurado e uma nova tentativa no mesmo degrau; a segunda
        // falha de rede segue o caminho normal — a decisao do agente, e sem
        // decisor a escada. Incerto nunca retenta: saiu acima pelo caminho
        // proprio.
        if (canal === 'ligacao' && falhaDeRede(r.motivo) && religaresFeitos < 1) {
          religaresFeitos += 1;
          const esperaMin = esperaReligarMinDoSnapshot(entrada.politica.esperaReligarMin);
          await registrar('decidirReligar', entrada, [
            {
              tipo: 'operador_decidiu',
              payload: {
                fluxoId,
                casoId: entrada.casoId,
                acao: 'aguardar',
                motivo: 'espera_religar',
                minutos: esperaMin,
                canal,
                resultado: r.motivo,
              },
            },
          ]);
          // O acordar so antecipa a espera: ao voltar, kill switch e caso
          // sao relidos aqui; plano aprovado, contadores e destinos sao
          // relidos de novo no passo do efeito — nada fica congelado
          // durante a espera.
          await DBOS.recv<unknown>(TOPICO_ACORDAR, { timeoutSeconds: esperaMin * 60 });
          const autoridade = await DBOS.runStep(
            async () =>
              autoridadeParaReligar({
                killSwitch: await portas.killSwitch(),
                estado: await portas.estadoCaso(entrada.workspace, entrada.pedidoId, entrada.casoId),
                workspace: entrada.workspace,
              }),
            { name: 'relerAutoridadeReligar' },
          );
          if ('fim' in autoridade) return encerrar(autoridade.fim.degrau, autoridade.fim.motivo, autoridade.fim.extra ?? {});
          continue;
        }
        resultados.push(`${canal}:falhou`);
        const escolha = await decidirPasso('contato_falhou');
        if (escolha?.tipo === 'escalar') return encerrar('analista', 'escalado_pelo_operador');
        if (escolha?.tipo === 'canal') {
          if (escolha.canal !== canal) await escalar(canal, escolha.canal, 'decisao_do_operador', []);
          largarBonus(false);
          degrau = escolha.canal;
          motivoDegrau = 'contato_falhou';
          continue;
        }
        if (escolha?.tipo === 'aguardar') {
          await DBOS.recv<unknown>(TOPICO_ACORDAR, { timeoutSeconds: escolha.minutos * 60 });
          continue;
        }
        // Canal da preferencia que falhou: volta ao inicio da escada normal,
        // sem repetir a tentativa extra na posicao natural.
        if (bonus === canal) {
          largarBonus(true);
          await escalar(canal, inicial.degrau, 'contato_falhou', []);
          degrau = inicial.degrau;
          motivoDegrau = 'contato_falhou';
          continue;
        }
        // Sem retry no mesmo degrau: falha definitiva conta como prazo vencido.
        const passo = proximoPasso(
          { ...canais, degrau: canal, decorridoMs: Number.POSITIVE_INFINITY, declaracao: 'nenhuma', optout: false, casoFechado: false },
          config,
        );
        if (passo.acao !== 'subir') return encerrar('analista', 'contato_falhou');
        await escalar(canal, passo.para, 'contato_falhou', passo.pulos);
        // Saindo do bonus da preferencia, a escada volta ao inicio normal:
        // os degraus anteriores ao bonus nunca sao pulados.
        degrau = bonus !== null && canal === bonus ? inicial.degrau : passo.para;
        motivoDegrau = 'contato_falhou';
        continue;
      }
      await registrar('aceito', entrada, [
        {
          tipo: 'contato_aceito',
          payload: { fluxoId, casoId: entrada.casoId, chave: r.chave, canal, idExterno: r.idExterno, consultado: r.consultado },
        },
      ]);

      // Leitura devolvida pelo canal de consulta (spec 0021, portal): canal
      // sem assinatura, entao a declaracao vai a fila de revisao — nunca
      // direto como status_declarado — e o fluxo encerra: quem decide a
      // declaracao agora e o analista, nao mais a escada.
      if (r.leitura) {
        const leitura = r.leitura;
        const revisaoId = await DBOS.runStep(
          async () =>
            portas.declaracaoParaRevisao
              ? await portas.declaracaoParaRevisao(entrada.workspace, entrada.pedidoId, {
                  motivo: 'canal_sem_assinatura',
                  fonte: leitura.fonte,
                  campos: leitura.campos,
                  dados: leitura.dados ?? {},
                  confianca: leitura.confianca,
                })
              : null,
          { name: 'leituraParaRevisao' },
        );
        await registrar('leituraPortal', entrada, [
          {
            tipo: 'resposta_classificada',
            payload: {
              fluxoId,
              casoId: entrada.casoId,
              chave: r.chave,
              canal,
              classe: 'status',
              motivo: 'leitura_portal',
              sinais: ['schema'],
              forte: false,
              ...(revisaoId !== null ? { revisaoId } : {}),
            },
          },
        ]);
        return encerrar(canal, revisaoId !== null ? 'declaracao_em_revisao' : 'declaracao_sem_fila');
      }

      ultimoContato = { canal, ms: r.instanteMs };
      // Espera no degrau: o sinal so acelera, o fluxo rele o caso ao acordar.
      let inicioPrazo = r.instanteMs;
      let esperaS = 0;
      let esperarAteMs = 0; // decisão "aguardar" do agente
      let coletaConcluida = false; // declaração aceita neste degrau
      let promessaRegistrada = 0; // prazo de promessa já anotado na linha do tempo
      for (;;) {
        if (esperaS > 0) await DBOS.recv<unknown>(TOPICO_ACORDAR, { timeoutSeconds: esperaS });
        // Leitura sem consumir (spec 0019, RF5): marcar consumido_em aqui
        // queimava o vencimento antes da decisao — uma declaracao em
        // revisao pausava a escada e o mesmo compromisso nao escalava mais.
        const estado = await DBOS.runStep(
          () => portas.estadoCaso(entrada.workspace, entrada.pedidoId, entrada.casoId),
          { name: 'estadoCaso' },
        );
        const agora = await DBOS.runStep(async () => portas.agora(), { name: 'agora' });
        const fim = estado.fimContatoMs === undefined ? inicioPrazo : estado.fimContatoMs;
        const decorridoMs = fim === null ? null : Math.max(0, agora - Math.max(fim, inicioPrazo));
        const passo = proximoPasso(
          {
            ...canais,
            degrau: canal,
            decorridoMs,
            declaracao: estado.declaracao,
            optout: estado.optout,
            casoFechado: estado.casoFechado,
            compromisso: estado.compromisso,
            compromissoRestanteMs: estado.compromissoRestanteMs,
          },
          config,
        );
        if (estado.declaracao === 'aceita') coletaConcluida = true;
        const vencido = passo.acao === 'subir' || (passo.acao === 'encerrar' && passo.motivo === 'escada_esgotada');
        // Promessa da transportadora: espera até o prazo dela, mais uma margem.
        if (vencido && estado.promessaAteMs && agora < estado.promessaAteMs + MARGEM_PROMESSA_MS) {
          if (promessaRegistrada !== estado.promessaAteMs) {
            promessaRegistrada = estado.promessaAteMs;
            const ate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(estado.promessaAteMs));
            await registrar('esperarPromessa', entrada, [
              {
                tipo: 'operador_decidiu',
                payload: {
                  fluxoId,
                  casoId: entrada.casoId,
                  acao: 'aguardar',
                  motivo: 'promessa_da_transportadora',
                  racional: `A transportadora prometeu retornar até ${ate}; espero esse prazo antes de cobrar de novo.`,
                  nivelAutonomia: entrada.politica.nivelAutonomia ?? 0,
                },
              },
            ]);
          }
          esperaS = Math.max(1, Math.ceil((estado.promessaAteMs + MARGEM_PROMESSA_MS - agora) / 1000));
          continue;
        }
        if (vencido && agora < esperarAteMs) {
          esperaS = Math.max(1, Math.ceil((esperarAteMs - agora) / 1000));
          continue;
        }
        // Ciclo de coleta encerrado: a transportadora declarou e foi aceito.
        if (vencido && coletaConcluida) return encerrar(canal, 'coleta_concluida');
        if (vencido && portas.decidir) {
          resultados.push(`${canal}:${estado.resultadoContato ?? 'sem_resposta'}`);
          let escolha = await decidirPasso('prazo_vencido');
          // Religar logo depois de falha de rede: espera antes (registrado).
          if (escolha?.tipo === 'canal' && escolha.canal === 'ligacao' && canal === 'ligacao' && falhaDeRede(estado.resultadoContato)) {
            const desdeFalhaMin = estado.fimContatoMs ? (agora - estado.fimContatoMs) / 60_000 : 0;
            if (desdeFalhaMin < ESPERA_RELIGAR_MIN) {
              const minutos = Math.max(1, Math.ceil(ESPERA_RELIGAR_MIN - desdeFalhaMin));
              await registrar('esperarReligar', entrada, [
                {
                  tipo: 'operador_decidiu',
                  payload: {
                    fluxoId,
                    casoId: entrada.casoId,
                    acao: 'aguardar',
                    minutos,
                    motivo: 'espera_religar',
                    racional: `A ligação anterior falhou na rede (${estado.resultadoContato}); espero ${minutos} min antes de religar para tentar outra rota.`,
                    nivelAutonomia: entrada.politica.nivelAutonomia ?? 0,
                  },
                },
              ]);
              esperarAteMs = agora + minutos * 60_000;
              esperaS = minutos * 60;
              escolha = null;
              continue;
            }
          }
          if (escolha?.tipo === 'escalar') return encerrar('analista', 'escalado_pelo_operador');
          if (escolha?.tipo === 'aguardar') {
            esperarAteMs = agora + escolha.minutos * 60_000;
            esperaS = escolha.minutos * 60;
            continue;
          }
          if (escolha?.tipo === 'canal') {
            if (escolha.canal !== canal) await escalar(canal, escolha.canal, 'decisao_do_operador', []);
            largarBonus(false);
            degrau = escolha.canal;
            motivoDegrau = 'prazo_vencido';
            break;
          }
        }
        // Preferencia que nao resolveu na vez extra: volta ao inicio da
        // escada normal em vez de subir direto ao analista (portal e o
        // ultimo degrau — sair dele pela ordem esgotaria a escada cedo).
        // So prazo vencido/esgotada desvia; caso_fechado e optout terminam.
        if (bonus === canal && (passo.acao === 'subir' || (passo.acao === 'encerrar' && passo.motivo === 'escada_esgotada'))) {
          largarBonus(true);
          await escalar(canal, inicial.degrau, passo.motivo, []);
          degrau = inicial.degrau;
          motivoDegrau = passo.motivo;
          break;
        }
        if (passo.acao === 'encerrar') return encerrar(passo.para, passo.motivo);
        if (passo.acao === 'subir') {
          // O consumo acontece so quando a escada decide subir pelo
          // vencimento: a mesma promessa nao escala duas vezes e a pausa
          // nao perde o aviso (RF5).
          if (passo.motivo === 'retorno_vencido') {
            await DBOS.runStep(
              () =>
                portas.consumirRetornosVencidos(
                  entrada.workspace,
                  entrada.pedidoId,
                  entrada.casoId,
                  estado.compromissosVencidosIds ?? [],
                ),
              { name: 'consumirRetornoVencido' },
            );
          }
          await escalar(canal, passo.para, passo.motivo, passo.pulos);
          // Saindo do bonus da preferencia, a escada volta ao inicio normal.
          degrau = bonus !== null && canal === bonus ? inicial.degrau : passo.para;
          motivoDegrau = passo.motivo;
          break;
        }
        if (passo.acao === 'reiniciar') inicioPrazo = agora;
        esperaS =
          passo.acao === 'manter' && passo.restanteMs !== undefined
            ? Math.max(1, Math.ceil(passo.restanteMs / 1000))
            : passo.acao === 'reiniciar'
              ? Math.max(1, Math.ceil(config.prazoMs[canal] / 1000))
              : ESPERA_LONGA_S;
      }
    }
  }

  const workflow = DBOS.registerWorkflow(fluxoCaso, { name: NOME_FLUXO_CASO });

  // Fila local: so ha um executor (lock de lider), entao serializar aqui
  // fecha a corrida entre conferir e abrir.
  let fila: Promise<unknown> = Promise.resolve();
  const emFila = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = fila.then(fn, fn);
    fila = p.catch(() => undefined);
    return p;
  };

  return {
    workflow,
    abrir: (entrada) =>
      emFila(async () => {
        const fluxoId = idFluxo(entrada);
        const ativos = await DBOS.listWorkflows({
          workflowName: NOME_FLUXO_CASO,
          workflow_id_prefix: `${entrada.workspace}:${entrada.pedidoId}:`,
          status: [...STATUS_ATIVOS],
          loadInput: true,
        });
        const outro = ativos.find((w) => {
          const e = w.input?.[0] as Partial<EntradaFluxoCaso> | undefined;
          return w.workflowID === fluxoId || (e?.workspace === entrada.workspace && e?.pedidoId === entrada.pedidoId && e?.parte === entrada.parte);
        });
        if (outro) return { aberto: false as const, motivo: 'fluxo_ativo' as const, fluxoId: outro.workflowID };
        if (await DBOS.getWorkflowStatus(fluxoId)) return { aberto: false as const, motivo: 'fluxo_existente' as const, fluxoId };
        const handle = await DBOS.startWorkflow(workflow, { workflowID: fluxoId })(entrada);
        return { aberto: true as const, fluxoId, handle };
      }),
    acordar: (fluxoId) => DBOS.send(fluxoId, 1, TOPICO_ACORDAR),
    aprovar: (fluxoId, planoId, versao) => DBOS.send(fluxoId, { planoId, versao }, TOPICO_APROVACAO),
    async acordarPedido(workspace, pedidoId) {
      const ativos = await DBOS.listWorkflows({
        workflowName: NOME_FLUXO_CASO,
        workflow_id_prefix: `${workspace}:${pedidoId}:`,
        status: [...STATUS_ATIVOS],
      });
      for (const w of ativos) await DBOS.send(w.workflowID, 1, TOPICO_ACORDAR);
      return ativos.length;
    },
  };
}
