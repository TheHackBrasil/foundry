// Domínio puro da página de mandatos autônomos (spec 0025, RF8 e RF13):
// rótulos pt-BR, transições habilitadas por estado e resolução de nomes
// legíveis a partir das listas reais de pedidos, casos e contatos. Nenhuma
// função chama rede ou DOM: os dados entram prontos e a saída é texto ou
// estrutura simples, testável sem renderizar.

import type { Contato } from '../../shared/model.ts';
import type { PedidoResumo } from './api.ts';
import { chaveCurta } from './format.ts';
import type { CasoLista } from './operacao/dominio.ts';
import { tituloCaso } from './operacao/dominio.ts';

export type EstadoMandato = 'proposto' | 'ativo' | 'pausado' | 'revogado' | 'expirado' | 'concluido';

export type EstadoIntencao =
  | 'aguardando'
  | 'reservada'
  | 'despachando'
  | 'aceito'
  | 'falhou'
  | 'incerto'
  | 'bloqueado'
  | 'cancelado';

// Transições que a UI pode pedir; criar, expirar e concluir não são botões.
export type TransicaoMandato = 'aprovar' | 'pausar' | 'retomar' | 'revogar';

export type ModoExecucao = 'duravel' | 'local_degradado' | 'sem_executor';

export interface AlvoMandato {
  pedidoId: string;
  casoId: string;
  destinatario: string;
}

// Mesma forma do detalhe de GET /api/autonomia/mandatos: o servidor devolve
// as linhas completas e a página só escolhe o que exibir.
export interface IntencaoMandato {
  operacaoId: string;
  efeitoKey: string;
  acao: string;
  canal: string;
  pedidoId: string;
  casoId: string;
  destinatario: string;
  conteudo: Record<string, unknown>;
  payloadHash: string;
  custoEstimadoBrl: number;
  tentativa: number;
  estado: EstadoIntencao;
  motivo: string | null;
  retomarEm: string | null;
  idExterno: string | null;
  recibo: Record<string, unknown> | null;
  criadoEm: string;
  atualizadoEm: string;
  despachadoEm: string | null;
  finalizadoEm: string | null;
}

export interface VinculoEfeito {
  operacaoId: string;
  efeitoKey: string;
  operacaoOrigem: string;
  mandatoOrigem: string;
  estadoOrigem: EstadoIntencao | null;
  criadoEm: string;
}

export interface DecisaoRegistrada {
  id: number;
  tipo: string;
  motivos: string[];
  operacaoId: string | null;
  criadoEm: string;
}

export interface TransicaoRegistrada {
  id: number;
  transicao: string;
  estadoAnterior: string;
  estadoNovo: string;
  ator: string;
  motivo: string | null;
  criadoEm: string;
}

export interface EfeitoCapturado {
  efeitoKey: string;
  operacaoId: string;
  destinatario: string;
  assunto: string;
  corpo: string;
  payload: Record<string, unknown>;
  capturadoEm: string;
}

export interface MandatoDetalhe {
  mandato: {
    mandatoId: string;
    versao: number;
    estado: EstadoMandato;
    hash: string;
    criadoEm: string;
    atualizadoEm: string;
    definicao: {
      objetivo: string;
      escopo: { pedidos: string[]; casos: string[]; destinatarios: string[]; alvos: AlvoMandato[] };
      acoes: string[];
      canais: string[];
      vigencia: { iniciaEm: string; expiraEm: string };
      limites: { maxEfeitos: number; maxTentativasPorEfeito: number; tetoCustoBrl: number };
    };
  };
  uso: { efeitosReservadosOuIniciados: number; custoReservadoBrl: number };
  intencoes: IntencaoMandato[];
  decisoes: DecisaoRegistrada[];
  transicoes: TransicaoRegistrada[];
  efeitos: EfeitoCapturado[];
  vinculos?: VinculoEfeito[];
  modoExecucao?: ModoExecucao;
  intervencoesHumanas: number;
  intervencoesPosAprovacao: number;
}

// Snake_case legítimo (palavra_palavra) vira espaço, como textoCru em
// format.ts; qualquer outra forma passa como veio, nunca como erro de leitura.
const textoCru = (valor: string): string =>
  /^[A-Za-z0-9]+(_[A-Za-z0-9]+)+$/.test(valor) ? valor.replaceAll('_', ' ') : valor;

const ROTULO_ESTADO_MANDATO: Record<string, string> = {
  proposto: 'Proposto',
  ativo: 'Ativo',
  pausado: 'Pausado',
  revogado: 'Revogado',
  expirado: 'Expirado',
  concluido: 'Concluído',
};

export const rotuloEstadoMandato = (estado: string): string => ROTULO_ESTADO_MANDATO[estado] ?? textoCru(estado);

// RF13: cada estado diz o que é verdade sobre o efeito, sem confundir
// captura local com entrega real nem aceite do adaptador com problema
// resolvido. O transporte desta página é sempre o loopback persistido.
const ROTULO_ESTADO_INTENCAO: Record<string, string> = {
  aguardando: 'Em espera',
  reservada: 'Reservado',
  despachando: 'Enviando ao transporte simulado',
  aceito: 'Aceito no transporte simulado',
  falhou: 'Falhou sem efeito',
  incerto: 'Resultado incerto',
  bloqueado: 'Bloqueado pela regra',
  cancelado: 'Cancelado antes do efeito',
};

export const rotuloEstadoIntencao = (estado: string): string => ROTULO_ESTADO_INTENCAO[estado] ?? textoCru(estado);

// Estado vira pílula semântica da casa (styles.css): cor nunca é o único
// sinal, o texto da pílula carrega o significado.
export function classeEstadoMandato(estado: string): string {
  switch (estado) {
    case 'ativo':
      return 'pilula-ok';
    case 'proposto':
      return 'pilula-coord';
    case 'pausado':
      return 'pilula-warn';
    case 'revogado':
      return 'pilula-erro';
    case 'concluido':
      return 'pilula-neutra';
    default:
      return 'pilula-sutil';
  }
}

export function classeEstadoIntencao(estado: string): string {
  switch (estado) {
    case 'aceito':
      return 'pilula-ok';
    case 'aguardando':
    case 'incerto':
      return 'pilula-warn';
    case 'reservada':
    case 'despachando':
      return 'pilula-coord';
    case 'falhou':
    case 'bloqueado':
      return 'pilula-erro';
    default:
      return 'pilula-sutil';
  }
}

const ROTULO_TIPO_DECISAO: Record<string, string> = {
  permitir: 'Permitida',
  aguardar: 'Em espera',
  bloquear: 'Bloqueada',
  propor_ampliacao: 'Ampliação proposta',
};

export const rotuloTipoDecisao = (tipo: string): string => ROTULO_TIPO_DECISAO[tipo] ?? textoCru(tipo);

export function classeTipoDecisao(tipo: string): string {
  switch (tipo) {
    case 'permitir':
      return 'pilula-ok';
    case 'aguardar':
      return 'pilula-warn';
    case 'bloquear':
      return 'pilula-erro';
    case 'propor_ampliacao':
      return 'pilula-coord';
    default:
      return 'pilula-sutil';
  }
}

// Motivos gravados pela política (shared/mandatePolicy.ts) e pelo executor.
// Motivo interno fica legível aqui; o código bruto segue acessível nos
// detalhes técnicos quando precisa de auditoria.
const ROTULO_MOTIVO: Record<string, string> = {
  mandato_inexistente: 'mandato inexistente',
  mandato_proposto: 'mandato ainda não aprovado',
  mandato_pausado: 'mandato pausado',
  mandato_revogado: 'mandato revogado',
  mandato_expirado: 'mandato expirado',
  mandato_concluido: 'mandato concluído',
  vigencia_nao_iniciada: 'vigência ainda não iniciada',
  acao_fora_do_mandato: 'ação fora do mandato',
  canal_fora_do_mandato: 'canal fora do mandato',
  pedido_fora_do_escopo: 'pedido fora do escopo',
  caso_fora_do_escopo: 'caso fora do escopo',
  destinatario_fora_da_regra: 'destinatário fora da regra',
  combinacao_fora_do_escopo: 'combinação fora do escopo aprovado',
  limite_efeitos: 'teto de efeitos atingido',
  limite_custo: 'teto de custo atingido',
  fora_da_janela: 'fora da janela autorizada',
  ordem_invalida: 'ordem inválida',
  kill_switch_global: 'interruptor geral acionado',
  kill_switch_workspace: 'interruptor do workspace acionado',
  escopo_coberto: 'escopo coberto',
  decisao_humana: 'decisão humana',
  versao_antiga: 'versão antiga',
  transicao_invalida: 'transição inválida',
  credencial_invalida: 'credencial inválida',
  custo_divergente: 'custo divergente',
  conflito_payload_operacao: 'conflito de payload da operação',
  corrida_terminal_sem_efeito: 'corrida terminada sem efeito',
  adaptador_indisponivel: 'adaptador indisponível',
  ausente_no_transporte_controlado: 'ausente no transporte simulado',
  consulta_inconclusiva: 'consulta inconclusiva',
  intencao_inexistente: 'intenção inexistente',
  sem_executor: 'sem executor disponível',
  seed_somente_leitura: 'workspace de exemplo é somente leitura',
};

export const rotuloMotivoDecisao = (motivo: string): string => ROTULO_MOTIVO[motivo] ?? textoCru(motivo);

// O servidor grava motivos como lista separada por vírgula; cada código
// recebe o rótulo próprio e a junção mantém a ordem decidida.
export function rotuloMotivos(motivo: string | null | undefined): string {
  if (!motivo) return '';
  return motivo
    .split(',')
    .map((m) => rotuloMotivoDecisao(m.trim()))
    .join(', ');
}

const ROTULO_TRANSICAO: Record<string, string> = {
  criar: 'Criação',
  aprovar: 'Aprovação',
  pausar: 'Pausa',
  retomar: 'Retomada',
  revogar: 'Revogação',
  expirar: 'Expiração',
  concluir: 'Conclusão',
};

export const rotuloTransicao = (transicao: string): string => ROTULO_TRANSICAO[transicao] ?? textoCru(transicao);

const ROTULO_ATOR: Record<string, string> = {
  aprovador: 'aprovador',
  solicitante_workspace: 'proposta do workspace',
  executor_mandato: 'executor do mandato',
};

export const rotuloAtor = (ator: string): string => ROTULO_ATOR[ator] ?? textoCru(ator);

// Ação e canal do primeiro recorte executável: nomes operacionais, sem
// chamar transporte simulado de e-mail real.
export const rotuloAcaoCoberta = (acao: string): string =>
  acao === 'solicitar_status' ? 'pedido de status' : textoCru(acao);

export const rotuloCanalMandato = (canal: string): string =>
  canal === 'email_loopback' ? 'e-mail simulado (loopback)' : textoCru(canal);

// Espelha a máquina de shared/mandate.ts apenas para habilitar controles;
// a decisão e a versão são sempre revalidadas no servidor.
const TRANSICOES_POR_ESTADO: Record<EstadoMandato, readonly TransicaoMandato[]> = {
  proposto: ['aprovar', 'revogar'],
  ativo: ['pausar', 'revogar'],
  pausado: ['retomar', 'revogar'],
  revogado: [],
  expirado: [],
  concluido: [],
};

export const transicoesDisponiveis = (estado: string): readonly TransicaoMandato[] =>
  TRANSICOES_POR_ESTADO[estado as EstadoMandato] ?? [];

// Modo degradado aparece sem maquiagem (aditamento, item 9).
export function avisoModoExecucao(modo: ModoExecucao | undefined): string | null {
  if (modo === 'local_degradado') {
    return 'Execução em modo degradado: fallback local de desenvolvimento, fora do workflow durável. Não use como garantia de produção.';
  }
  if (modo === 'sem_executor') {
    return 'Sem executor disponível nesta instância: nenhum efeito sai até existir líder durável ou fallback explicitamente configurado.';
  }
  return null;
}

// --- Resolução de nomes legíveis ---

export interface ResolucaoNomes {
  pedidos: ReadonlyMap<string, string>;
  casos: ReadonlyMap<string, string>;
  contatos: ReadonlyMap<string, string>;
}

export const RESOLUCAO_VAZIA: ResolucaoNomes = {
  pedidos: new Map(),
  casos: new Map(),
  contatos: new Map(),
};

// Monta os três mapas de nomes a partir das listas reais das APIs. Nenhum
// apelido é inventado no cliente: sem nome conhecido, o fallback curto usa
// a chave do próprio identificador.
export function montarResolucaoNomes(
  pedidos: readonly PedidoResumo[],
  casos: readonly CasoLista[],
  contatos: readonly Contato[],
): ResolucaoNomes {
  const mapaPedidos = new Map<string, string>();
  for (const p of pedidos) {
    const nome = p.emitente?.trim();
    if (nome && !mapaPedidos.has(p.pedidoId)) mapaPedidos.set(p.pedidoId, nome);
  }
  const mapaCasos = new Map<string, string>();
  for (const c of casos) {
    if (!mapaCasos.has(c.id)) mapaCasos.set(c.id, tituloCaso(c));
  }
  const mapaContatos = new Map<string, string>();
  for (const c of contatos) {
    const chave = c.destino.trim().toLowerCase();
    const nome = c.nome.trim();
    if (chave && nome && !mapaContatos.has(chave)) mapaContatos.set(chave, nome);
  }
  return { pedidos: mapaPedidos, casos: mapaCasos, contatos: mapaContatos };
}

export function nomePedido(res: ResolucaoNomes, pedidoId: string): string {
  return res.pedidos.get(pedidoId) ?? `Pedido ${chaveCurta(pedidoId)}`;
}

export function tituloCasoResolvido(res: ResolucaoNomes, casoId: string): string {
  return res.casos.get(casoId) ?? `Caso ${chaveCurta(casoId)}`;
}

// O endereço já é o identificador honesto do destinatário; o nome só aparece
// quando a agenda o conhece.
export function contatoResolvido(
  res: ResolucaoNomes,
  destinatario: string,
): { nome: string | null; endereco: string } {
  const endereco = destinatario.trim();
  return { nome: res.contatos.get(endereco.toLowerCase()) ?? null, endereco };
}

// Mesmo domínio controlado do validador do servidor
// (destinatarioLocalControlado em shared/mandate.ts): o transporte simulado
// não aceita endereço real.
export function destinatarioDeDemonstracao(destino: string): boolean {
  const dominio = destino.split('@')[1]?.toLowerCase() ?? '';
  return (
    dominio === 'loopback.test' ||
    dominio.endsWith('.loopback.test') ||
    dominio === 'example.test' ||
    dominio.endsWith('.example.test')
  );
}

// Sugestão de alvos a partir das listas reais: primeiro pedido com dois
// casos (a sessão do visitante primeiro) e destinatários de demonstração da
// agenda. Só serve de preenchimento inicial; o rascunho digitado manda.
export function sugerirAlvos(
  casos: readonly CasoLista[],
  contatos: readonly Contato[],
): AlvoMandato[] | null {
  const destinatarios = [
    ...new Set(
      contatos
        .filter((c) => c.canal === 'email' && c.naoContatarIa !== true && destinatarioDeDemonstracao(c.destino))
        .map((c) => c.destino.trim().toLowerCase()),
    ),
  ];
  if (destinatarios.length === 0) return null;

  const ordenados = [...casos].sort((a, b) => Number(b.daSessao === true) - Number(a.daSessao === true));
  const porPedido = new Map<string, CasoLista[]>();
  for (const c of ordenados) {
    if (c.status === 'resolvido') continue;
    const grupo = porPedido.get(c.pedidoId) ?? [];
    grupo.push(c);
    porPedido.set(c.pedidoId, grupo);
  }
  for (const [pedidoId, grupo] of porPedido) {
    if (grupo.length >= 2) {
      return grupo.slice(0, 2).map((c, i) => ({
        pedidoId,
        casoId: c.id,
        destinatario: destinatarios[i] ?? destinatarios[0]!,
      }));
    }
  }
  return null;
}
