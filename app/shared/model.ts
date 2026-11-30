// Modelo canonico (spec 0004, RF8): contrato unico server x web.

export type Parte = 'fornecedor' | 'transportadora' | 'cd' | 'fiscal' | 'financeiro';

export const PARTES: readonly Parte[] = [
  'fornecedor',
  'transportadora',
  'cd',
  'fiscal',
  'financeiro',
] as const;

// Origem do documento que entrou na camada (o que cada parceiro ja produz).
export type FonteDocumento =
  | 'nfe'
  | 'cte'
  | 'cce'
  | 'planilha'
  | 'pdf'
  | 'imap'
  | 'manual'
  | 'email_transportadora'
  | 'whatsapp_transportadora'
  | 'ligacao_transportadora'
  | 'portal_transportadora'
  | 'sms_transportadora';

export type TipoEvento =
  | 'nfe'
  | 'cte'
  | 'cce'
  | 'cancelamento'
  | 'planilha'
  | 'pdf'
  | 'status_declarado'
  | 'divergencia'
  | 'tarefa'
  | 'ancora'
  | 'revisao'
  | 'mandato'
  | 'sinal'
  | 'notificacao'
  | 'notificacao_intencao'
  | 'notificacao_revogada'
  | 'revisao_corrigida'
  | 'caso_atribuido'
  | 'caso_resolvido'
  | 'caso_reaberto'
  | 'caso_resposta_parceiro'
  | 'pendencia_aberta'
  | 'documento_vinculado'
  // Operador (spec 0017): gravados antes do efeito externo, com payload so
  // de ids, contatoId e hashes (RF24, RF25). Nao contam como documento.
  | 'operador_assumiu'
  | 'contato_planejado'
  | 'contato_aprovado'
  | 'contato_recusado'
  | 'contato_expirado'
  | 'contato_iniciado'
  | 'contato_aceito'
  | 'contato_incerto'
  | 'contato_falhou'
  | 'ligacao_concluida'
  // Spec 0027: fim da conversa no WhatsApp (resultado, contagens e hash).
  | 'conversa_concluida'
  | 'contato_optout'
  | 'cobranca_enviada'
  | 'cobranca_expirada'
  | 'operador_escalou'
  | 'operador_encerrou'
  // Costuras da operacao (spec 0019): recebimento e satisfacao da coleta
  // sao registros separados (RF2); retorno prometido vencido acorda o
  // fluxo (RF5); recorrencia nao abre excecao nova (RF12).
  | 'resposta_cobranca'
  | 'cobranca_respondida'
  | 'cobranca_cancelada'
  | 'retorno_vencido'
  | 'caso_recorrencia'
  // Operador autonomo e integracao Gui (specs 0019/0021 dela, 0032 daqui):
  // decisao registrada do fluxo, classe lida da resposta da transportadora
  // e leitura de comprovante por visao com confronto da declaracao
  // (RF3, RF6). Mesma regra de sigilo do operador: so ids, codigos e
  // hashes no payload. comprovante_revisado e o veredito humano sobre o
  // item de revisao do comprovante: registra a decisao com o hash da
  // evidencia — nunca promove leitura ausente nem fecha a entrega como
  // validada.
  | 'documento_lido'
  | 'entrega_conferida'
  | 'operador_decidiu'
  | 'resposta_classificada'
  | 'comprovante_revisado'
  // Valor operacional (spec 0020): decisoes, ciencia/conclusao de acoes e
  // evidencia documental entram na trilha append-only do caso.
  | 'decisao_registrada'
  | 'decisao_concluida'
  | 'decisao_cancelada'
  | 'acao_setor'
  | 'acao_ciencia'
  | 'acao_concluida'
  | 'comprovante_vinculado'
  | 'transportadora_vinculada'
  | 'viagem_criada'
  | 'carga_associada'
  | 'posicao_viagem_solicitada';

// Tipos que representam um documento recebido (o resto e evento derivado):
// usados para contar documentos por workspace e para ler o fold da projecao.
// mandato, sinal e notificacao sao derivados como divergencia e tarefa (RF6).
export const TIPOS_DOCUMENTO = ['nfe', 'cte', 'cce', 'cancelamento', 'planilha', 'pdf', 'status_declarado'] as const;

// Eventos do operador (spec 0017, RF24): o comprovante publico nunca mostra
// o payload deles (RF25), mesmo que ali so circulem ids e hashes.
export const TIPOS_OPERADOR = [
  'operador_assumiu',
  'contato_planejado',
  'contato_aprovado',
  'contato_recusado',
  'contato_expirado',
  'contato_iniciado',
  'contato_aceito',
  'contato_incerto',
  'contato_falhou',
  'ligacao_concluida',
  'conversa_concluida',
  'contato_optout',
  'cobranca_enviada',
  'cobranca_expirada',
  'operador_escalou',
  'operador_encerrou',
  // Costuras (spec 0019): mesma regra de sigilo do restante do operador —
  // so ids, chaves e hashes circulam no payload (RF25).
  'resposta_cobranca',
  'cobranca_respondida',
  'cobranca_cancelada',
  'retorno_vencido',
  // Operador autonomo e integracao Gui (specs 0019/0021 dela, 0032 daqui):
  // so ids, chaves e hashes circulam (RF25).
  'documento_lido',
  'entrega_conferida',
  'operador_decidiu',
  'resposta_classificada',
  'comprovante_revisado',
] as const satisfies readonly TipoEvento[];

// Todas as fontes que um pedido pode declarar ('manual' so aparece como
// fonteB de hipotese no simulate; 'email_transportadora' e o claim da
// resposta de cobranca, spec 0010; 'whatsapp_transportadora' e
// 'ligacao_transportadora' vem do operador e passam pela revisao, spec 0017
// RF18). Enum completo para validar ViewSpec.
export const FONTES_DOCUMENTO = [
  'nfe',
  'cte',
  'cce',
  'planilha',
  'pdf',
  'imap',
  'manual',
  'email_transportadora',
  'whatsapp_transportadora',
  'ligacao_transportadora',
  'portal_transportadora',
  'sms_transportadora',
] as const satisfies readonly FonteDocumento[];

// Campos que a camada vigia entre fontes (RF10). Ausente = a fonte nao declara.
export interface CamposObservados {
  previsaoEntrega?: string; // ISO 8601 (YYYY-MM-DD)
  pesoTotal?: number; // kg
  volumes?: number;
  status?: string; // 'emitida' | 'em_transito' | 'entregue' | 'atrasada' | 'cancelada'
}

export const CAMPOS_VIGIADOS = [
  'previsaoEntrega',
  'pesoTotal',
  'volumes',
  'status',
] as const;

export type CampoVigiado = (typeof CAMPOS_VIGIADOS)[number];

export interface ItemPedido {
  descricao: string;
  quantidade: number;
  unidade: string;
  codigo?: string;
}

export interface ContatoDoc {
  cnpj?: string;
  nome: string;
  // fone do enderEmit/enderDest quando o documento traz; alimenta o
  // bootstrap da agenda de contatos (spec 0007, RF7).
  fone?: string;
}

// Saida normalizada de qualquer parser: documento vira DocData antes de virar Evento.
export interface DocData {
  fonte: FonteDocumento;
  docTipo: TipoEvento;
  pedidoId: string; // chave de 44 digitos da NF-e ou chave referenciada
  campos: CamposObservados;
  dados: Record<string, unknown>; // payload parseado completo (vai para o ledger)
  confianca?: number; // 0..1, usado pela extracao por LLM (A7: rotulado na UI)
}

// Evento do ledger append-only. hash/prevHash preenchidos na gravacao (chain.ts).
export interface Evento {
  id?: number;
  pedidoId: string;
  seq?: number; // posicao na cadeia do pedido (1..n)
  tipo: TipoEvento;
  payload: Record<string, unknown>;
  ts: string; // ISO 8601
  prevHash: string;
  hash: string;
}

export interface Pedido {
  id: string; // chave de 44 digitos
  emitente: ContatoDoc;
  destinatario: ContatoDoc;
  itens: ItemPedido[];
  campos: CamposObservados; // estado consolidado das fontes
  partes: Parte[];
  criadoEm: string;
}

// Uma versao do pedido por documento recebido (linha do tempo, RF18).
export interface VersaoPedido {
  pedidoId: string;
  versao: number;
  fonte: FonteDocumento;
  campos: CamposObservados;
  geradaEm: string;
}

export interface Divergencia {
  campo: CampoVigiado;
  fonteA: FonteDocumento;
  fonteB: FonteDocumento;
  valorA: unknown;
  valorB: unknown;
  // spec 0011: 'contradicao' (default, fontes diferentes) ou 'mudanca'
  // (a mesma fonte mudou de versao; fonteA === fonteB nesse caso).
  tipo?: 'contradicao' | 'mudanca';
}

// Afirmacao com origem (spec 0011): cada campo vigiado declarado por um
// documento vira um claim em payload.claims — quem disse, o que e quando.
export interface Claim {
  campo: CampoVigiado;
  valor: unknown;
  fonte: FonteDocumento;
  afirmadoEm: string; // ISO 8601, ts do evento
}

// Caso de excecao (spec 0011): projecao de eventos, nunca estado mutavel.
// Abre com 'divergencia' ou 'pendencia_aberta' (id = pedidoId:seqDaOrigem);
// transicoes sao os eventos caso_*.
export type StatusCaso = 'aberto' | 'atribuido' | 'resolvido' | 'contestado';

export const STATUS_CASO = ['aberto', 'atribuido', 'resolvido', 'contestado'] as const;

export interface Caso {
  id: string;
  pedidoId: string;
  origem: 'divergencia' | 'pendencia';
  origemSeq: number;
  status: StatusCaso;
  divergencia?: Divergencia;
  pendencia?: { motivo: string; detalhe?: string };
  donoPapel?: Parte;
  abertoEm: string;
  assumidoEm?: string;
  resolvidoEm?: string;
  resolucao?: string;
  // Spec 0017, RF5: 'motor' quando o app fechou o caso pela regra
  // deterministica; ausente quando quem fechou foi o analista ou o parceiro.
  resolvidoPor?: 'motor';
  ciclos: number; // reaberturas
  // Inicio do ciclo corrente: ts da abertura ou da ultima reabertura que
  // contou ciclo (caso_reaberto, caso_recorrencia sobre resolvido). E o
  // marco que separa "a cobranca do episodio anterior" da do ciclo novo.
  cicloInicioEm?: string;
  // Spec 0019, RF12: vezes que a mesma excecao canonica voltou neste caso
  // (eventos caso_recorrencia), sem abrir caso novo.
  recorrencias?: number;
  ultimaRespostaParceiro?: { acao: 'confirmar' | 'contestar'; texto?: string; em: string };
  workspaceId?: string; // preenchido pela rota, nao vem do payload
}

// Cobranca de status (spec 0010): pendencia por tempo vira pedido de status
// a transportadora pelo canal que ela ja usa (e-mail). 'pendente' espera
// aprovacao humana; 'pendente_envio' marca SMTP ausente; 'expirada' fecha
// sem resposta em COBRANCA_EXPIRA_HORAS.
// 'cancelada' (spec 0019, RF7): o fechamento do caso cancela cobrancas
// pendentes; terminal como 'respondida' e 'erro_envio', nunca renasce.
export type StatusCobranca =
  | 'pendente'
  | 'pendente_envio'
  | 'enviada'
  | 'respondida'
  | 'expirada'
  | 'erro_envio'
  | 'cancelada';

export const STATUS_COBRANCA = [
  'pendente',
  'pendente_envio',
  'enviada',
  'respondida',
  'expirada',
  'erro_envio',
  'cancelada',
] as const;

// Nenhum destes volta a outro estado: resposta tardia registra recebimento
// (resposta_cobranca) mas nao satisfaz nem reabre a cobranca. 'expirada'
// fica de fora de proposito: a resposta que chega depois do prazo casa e
// satisfaz (spec 0017, RF27 — casa inclusive depois da expiracao).
export const STATUS_COBRANCA_TERMINAL: ReadonlySet<StatusCobranca> = new Set([
  'respondida',
  'erro_envio',
  'cancelada',
]);

export interface Cobranca {
  id: number;
  pedidoId: string;
  workspaceId: string;
  canal: 'email';
  contatoId: number | null;
  // Caso de pendencia que pediu a cobranca (spec 0017, T705); ausente nas
  // cobrancas anteriores a coluna caso_id.
  casoId?: string;
  destinatario?: string;
  status: StatusCobranca;
  messageId?: string;
  motivo?: string;
  criadaEm: string;
  enviadaEm?: string;
  respondidaEm?: string;
  expiraEm: string;
}

// Compromisso de retorno (spec 0019, RF4-RF5): a contraparte prometeu
// responder ate venceEm. Persiste evidencia, canal e o vinculo com a
// cobranca ou tentativa que pediu o retorno. So um compromisso aberto por
// caso: promessa mais nova substitui a anterior (encerradoEm marca).
// cumprido: chegou documento depois da promessa; vencido: o vencimento ja
// virou retorno_vencido; consumido: a escada ja escalou por ele. Os dois
// campos impedem evento duplicado e escalada repetida.
export interface Compromisso {
  id: number;
  pedidoId: string;
  workspaceId: string;
  cobrancaId?: number;
  casoId?: string;
  tentativaChave?: string;
  canal: string;
  evidenciaHash?: string;
  prometidoEm: string;
  venceEm: string;
  vencidoEm?: string;
  consumidoEm?: string;
  encerradoEm?: string;
  criadoEm: string;
}

// Resposta do parceiro pelo link opaco (spec 0011): sem login, quem tem o
// token do caso responde; o token viaja no payload da divergencia/pendencia
// de origem e so o hash fica no evento de resposta.
export interface RespostaParceiroBody {
  token: string;
  acao: 'confirmar' | 'contestar';
  texto?: string;
}

// Metricas da operacao (spec 0011): derivadas so de eventos.
// casosAbertos/Resolvidos contam ocorrencias (eventos de excecao no
// ledger); excecoes* contam identidades canonicas consolidadas (spec 0019,
// RF13): rotulos distintos porque medem coisas distintas.
export interface Metricas {
  totalPedidos: number;
  pedidosComExcecao: number;
  taxaExcecao: number; // 0..1
  casosAbertos: number;
  casosResolvidos: number;
  casosContestados: number;
  tempoMedioAteDonoMs: number | null;
  tempoMedioAteResolverMs: number | null;
  excecoesTotal?: number;
  excecoesAbertas?: number;
}

export interface Tarefa {
  parte: Parte;
  titulo: string;
  detalhe: string;
  divergencia: Divergencia;
}

// Canais que a agenda de contatos aceita; a Nvoip entrega nos tres
// primeiros, 'webhook' sai por POST direto na URL do destino (spec 0012),
// 'portal' guarda a URL do portal da transportadora para o agente de
// navegador (spec 0021).
export type CanalContato = 'whatsapp' | 'sms' | 'ligacao' | 'email' | 'webhook' | 'portal';

export const CANAIS_CONTATO = ['whatsapp', 'sms', 'ligacao', 'email', 'webhook', 'portal'] as const;

// Contato de uma parte num workspace (spec 0007, RF7). fonte: 'manual' (PUT),
// 'documento' (bootstrap por fone de NF-e/CT-e) ou 'seed' (ficticio da demo).
// A agenda guarda um contato por parte e canal (spec 0017, T705).
export interface Contato {
  parte: Parte;
  nome: string;
  canal: CanalContato;
  destino: string;
  fonte: 'manual' | 'documento' | 'seed';
  // true: a pessoa pediu para nao ser contatada pela IA (spec 0017, RF8).
  naoContatarIa?: boolean;
}

// Plano de contato do operador (spec 0017, RF7 e RF11): so WhatsApp e
// ligacao pedem plano, e nenhum sai sem o OK do analista na versao atual.
export type CanalPlanoContato = Extract<CanalContato, 'whatsapp' | 'ligacao'>;

export const ESTADOS_PLANO_CONTATO = [
  'proposto',
  'aprovado',
  'recusado',
  'expirado',
  'iniciado',
  'aceito',
  'incerto',
  'falhou',
] as const;

export type EstadoPlanoContato = (typeof ESTADOS_PLANO_CONTATO)[number];

// Projecao dos eventos contato_*: o roteiro preenchido e o telefone ficam em
// evidencias; aqui entram so o contatoId e o hash do roteiro (RF25).
export interface PlanoContato {
  planoId: string;
  versao: number; // ajustar o roteiro cria versao nova (RF11)
  canal: CanalPlanoContato;
  contatoId: number;
  hashRoteiro: string; // sha256 do roteiro preenchido
  prazo: string; // ISO 8601, limite da decisao do analista
  custoEstimadoBrl: number; // estimativa, nao custo medido (A7)
  estado: EstadoPlanoContato;
}

// Sinal consultivo lido de texto livre por LLM (RF3): trilha informativa,
// nunca declara campo vigiado nem vira divergencia (R-006).
export type TipoSinal = 'atraso_avisado' | 'reagendamento' | 'instrucao' | 'outro';

export const TIPOS_SINAL = ['atraso_avisado', 'reagendamento', 'instrucao', 'outro'] as const;

export interface Sinal {
  tipo: TipoSinal;
  resumo: string;
  confianca: number; // 0..1, declarada pela extracao (A7)
  fonte: FonteDocumento;
}

// Acoes do mandato (RF4): conjunto fechado; a execucao e so do motor
// deterministico. Texto gerado nunca vira regra nem campo vigiado.
export type AcaoMandato = 'propagar' | 'simular' | 'resumir' | 'notificar';

export const ACOES_MANDATO = ['propagar', 'simular', 'resumir', 'notificar'] as const;

export interface FiltrosMandato {
  pedidoId?: string;
  fornecedor?: string;
  parte?: Parte;
  campo?: CampoVigiado;
  valor?: string | number;
}

// Saida validada da traducao LLM do comando (schema fechado, RF4).
export interface MandatoParseado {
  acao: AcaoMandato;
  filtros: FiltrosMandato;
  alvo?: string;
}

export interface RespostaMandato {
  acao: AcaoMandato;
  alvos: string[];
  filtros?: FiltrosMandato;
  alvo?: string;
  resultado: Record<string, unknown>;
  viewSpec?: ViewSpecV2;
}

// Payload do evento 'notificacao' (RF8): o que saiu de verdade ou a falha
// registrada com motivo. canal/destino nulos quando nem houve tentativa;
// parte nula quando nem a parte foi determinada (motivo 'sem_parte').
export interface Notificacao {
  parte: Parte | null;
  canal: CanalContato | null;
  destino: string | null;
  mensagem: string;
  // Presente quando o disparo partiu de um card editavel; permite tratar
  // reenvio do mesmo ato humano como repeticao idempotente.
  operacaoId?: string;
  // Preenchido na projecao a partir do ts do evento; o payload gravado nao
  // duplica o relogio do ledger.
  em?: string;
  status: 'entregue' | 'nao_entregue';
  motivo?: 'desligado' | 'sem_parte' | 'sem_tarefa' | 'sem_contato' | 'canal_incompativel' | 'falha_envio';
}

// Ato humano duravel que autorizou o aviso editavel. Fica separado do
// resultado porque o transporte externo nao oferece exactly-once universal:
// uma queda entre intencao e recibo precisa ser visivel como pendente/incerta,
// nao sumir nem virar sucesso.
export interface IntencaoNotificacao {
  operacaoId: string;
  parte: Parte;
  campo?: CampoVigiado;
  mensagem: string;
  versaoObservada: number;
  estado: 'pendente' | 'executada' | 'revogada';
  em?: string;
}

export interface RevogacaoNotificacao {
  operacaoId: string;
  parte?: Parte;
  motivo?: string;
  em?: string;
}

// Contrato de interface generativa (RF9): o servidor valida contra o schema
// e os enums antes de devolver; o front renderiza com componentes existentes.
export interface ViewSpec {
  versao: 1;
  fontesVisiveis: FonteDocumento[];
  colunas: CampoVigiado[];
  lente: Parte;
  destacarDivergencias: boolean;
}

export const TIPOS_BLOCO_GENUI = [
  'resumo_citado',
  'domino_impacto',
  'comparador_conflito',
  'linha_tempo_causal',
  'simulador_interativo',
  'cartoes_despacho',
  'execucao_resultado',
  'matriz_focada',
  'checklist_papel',
] as const;

export type TipoBlocoGenUI = (typeof TIPOS_BLOCO_GENUI)[number];

export type AlvoFocoGenUI =
  | { tipo: 'celula'; campo: CampoVigiado; fonte: FonteDocumento }
  | { tipo: 'divergencia'; campo: CampoVigiado; fonteA: FonteDocumento; fonteB: FonteDocumento }
  | { tipo: 'parte'; parte: Parte }
  | { tipo: 'versao'; versao: number }
  | { tipo: 'sinal'; indice: number };

export interface CitacaoFactual {
  id: string;
  rotulo: string;
  alvo: AlvoFocoGenUI;
}

export type BlocoGenUI =
  | {
      id: string;
      tipo: 'resumo_citado';
      titulo: string;
      corpo: string;
      citacoes: CitacaoFactual[];
      severidade: 'info' | 'atencao' | 'critico';
      via: 'llm' | 'deterministico';
    }
  | {
      id: string;
      tipo: 'domino_impacto';
      titulo: string;
      camposFoco: CampoVigiado[];
      partesFoco: Parte[];
      modo: 'atual' | 'simulacao';
    }
  | {
      id: string;
      tipo: 'comparador_conflito';
      titulo: string;
      campo: CampoVigiado;
      fonteA: FonteDocumento;
      fonteB: FonteDocumento;
      notaRegra?: string;
    }
  | {
      id: string;
      tipo: 'linha_tempo_causal';
      titulo: string;
      campoFoco?: CampoVigiado;
      incluirSinais: boolean;
    }
  | {
      id: string;
      tipo: 'simulador_interativo';
      titulo: string;
      campoInicial: CampoVigiado;
      valorInicial?: string | number;
    }
  | {
      id: string;
      tipo: 'cartoes_despacho';
      titulo: string;
      partes: Parte[];
      rascunhos: Array<{
        parte: Parte;
        campo: CampoVigiado;
        mensagemSugerida: string;
        via: 'llm' | 'deterministico';
      }>;
      // Mensagens A2UI 1.0 produzidas no servidor/shared a partir deste
      // bloco. O renderer consome o envelope; não fabrica surface local.
      a2ui?: {
        catalogoId: string;
        superficies: Array<{
          surfaceId: string;
          parte: Parte;
          campo?: CampoVigiado;
          operacaoId: string;
          mensagens: Array<Record<string, unknown>>;
        }>;
      };
    }
  | {
      id: string;
      tipo: 'execucao_resultado';
      titulo: string;
      parte?: Parte;
    }
  | {
      id: string;
      tipo: 'matriz_focada';
      titulo: string;
      fontesVisiveis: FonteDocumento[];
      colunas: CampoVigiado[];
      celulasDestacadas: Array<{ campo: CampoVigiado; fonte: FonteDocumento }>;
      destacarDivergencias: boolean;
    }
  | {
      id: string;
      tipo: 'checklist_papel';
      titulo: string;
      parte: Parte;
      camposPrioritarios: CampoVigiado[];
    };

export interface FollowUpContextual {
  rotulo: string;
  comando: string;
  intencao: 'investigar' | 'simular' | 'agir' | 'mudar_lente';
}

export interface ViewSpecV2 {
  versao: 2;
  origem: 'llm' | 'deterministico';
  lente: Parte | 'operacao';
  layout: 'investigacao' | 'decisao_papel' | 'simulacao' | 'despacho';
  tituloVisao: string;
  justificativa: string;
  blocos: BlocoGenUI[];
  followUps: FollowUpContextual[];
  filtroMatriz: {
    fontesVisiveis: FonteDocumento[];
    colunas: CampoVigiado[];
    destacarDivergencias: boolean;
  };
}

// Turno da conversa multi-turn do assistente (spec 0009): viaja no corpo de
// POST /api/mandatos/stream; o servidor saneia e nunca persiste.
export interface TurnoConversa {
  papel: 'usuario' | 'assistente';
  texto: string;
}

export type StatusExecucaoTool = 'executando' | 'concluida' | 'erro';

// Registro da trilha visivel de ferramentas do agente: uma linha legivel por
// chamada, exibida no front enquanto a resposta nao chega.
export interface ToolExecutada {
  nome: string;
  resumo: string;
  status: 'concluida' | 'erro';
}

// Payload do evento 'fim' do agente (spec 0009): texto final em linguagem
// natural, trilha de ferramentas, pedido resolvido durante o loop, viewSpec
// composta quando tools visuais rodaram e dados estruturados da ultima tool
// relevante (simulacao, notificacao).
export interface ResultadoAgente {
  textoFinal: string;
  toolsExecutadas: ToolExecutada[];
  pedidoIdResolvido?: string;
  viewSpec?: ViewSpecV2;
  resultado?: Record<string, unknown>;
}

export type EventoStreamMandato =
  | { tipo: 'etapa'; id: string; rotulo: string; detalhe?: string }
  | { tipo: 'tool'; nome: string; resumo: string; status: StatusExecucaoTool }
  | { tipo: 'texto_delta'; delta: string }
  | { tipo: 'bloco'; bloco: BlocoGenUI }
  | { tipo: 'concluido'; resposta: RespostaMandato }
  | { tipo: 'fim'; resultado: ResultadoAgente }
  | { tipo: 'erro'; status: number; motivo?: string; mensagem: string };

export interface ResumoPedidoLista {
  pedidoId: string;
  totalEventos: number;
  criadoEm: string;
  ultimoEm: string;
  daSessao?: boolean;
  emitente?: string;
  destinatario?: string;
  status?: string;
  previsaoEntrega?: string;
  atrasoDias?: number | null;
  divergencias?: number;
  tarefas?: number;
  ancorado?: boolean;
}

// Proposta de mapeamento coluna -> campo canonico (RF11): a LLM propoe, a
// revisao aprova e o template fica por (workspace, remetente).
export interface PropostaMapeamento {
  mapeamento: Record<string, string>;
  confianca: number;
  motivo: string;
}

// Resultado de GET /api/pedidos/:id (projecao do ledger, T024).
export interface ProjecaoPedido {
  pedido: Pedido | null;
  versoes: VersaoPedido[];
  divergencias: Divergencia[];
  tarefas: Tarefa[];
  // Eventos derivados expostos em campos proprios (RF6): nao entram no
  // calculo de divergencias nem de tarefas.
  sinais: Sinal[];
  notificacoes: Notificacao[];
  intencoesNotificacao: IntencaoNotificacao[];
  revogacoesNotificacao: RevogacaoNotificacao[];
  totalEventos: number;
}

// Contratos de resposta da API (contrato unico server x web, RF8).

export interface ItemRevisao {
  id: number;
  origem: string;
  motivo: string;
  payload: Record<string, unknown>;
  status: 'pendente' | 'aprovado' | 'descartado';
  ts: string;
  // Presente quando o item carrega uma proposta de mapeamento (RF11):
  // a aprovacao executa o ingest com ela e guarda o template.
  proposta?: PropostaMapeamento;
}

export interface ResultadoIngest {
  pedidoId: string | null;
  docs: number;
  eventos: number;
  revisaoId: number | null;
  ok?: boolean;
}

export interface ResultadoAncora {
  ok: boolean;
  motivo?: string;
  root?: string;
  txHash?: string;
  url?: string;
}

export interface RespostaAuditoria {
  valida: boolean;
  total: number;
  indiceFalha: number | null;
  eventoFalha: Evento | null;
  hashEsperado: string | null;
  hashEncontrado: string | null;
  ancora: Record<string, unknown> | null;
  rootAtual: string;
  rootHistorico: string | null;
  rootConfere: boolean | null;
  eventosAncorados: number | null;
}

export interface RespostaSimulacao {
  divergencias: Divergencia[];
  tarefas: Tarefa[];
  simulacao: true;
}
