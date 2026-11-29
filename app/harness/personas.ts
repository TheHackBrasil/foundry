// Personas da transportadora simulada, dirigidas pelo modelo de dominio.
// A persona nao decide pelo numero da mensagem: decide pelo que consta nos
// livros (conhecimento x fato x declarado) e pelo canal. A variacao textual
// vem de variantes sorteadas por hash(seed + chave contextual), reproduzivel
// por seed mas nao hardcoded na sequencia da conversa.

import {
  type Conhecimento,
  type DominioCarga,
  dataRelativaBr,
  variante,
} from './dominio.js';

// --- roteiros de bancada (frente harness-transp, spec 0021) -------------------
// Maquinas de estado deterministicas, sem LLM nesta fatia. Cada roteiro tem
// DOIS LIVROS: `verdade` e o que o mundo sabe (a carga quebrou/atrasou) e
// `declarado` e o que a transportadora afirma na resposta. A divergencia
// controlada entre os dois, somada ao que a planilha do embarcador ja
// declarou, e o que a plataforma detecta.

export type NomePersona = 'cooperativa' | 'evasiva' | 'silenciosa' | 'resposta_parcial' | 'portal_only' | 'atraso_cascata';

// O que aconteceu de verdade com a carga: nunca sai na mensagem; serve para
// o roteirista conferir que o declarado diverge (ou nao) do real.
export interface LivroVerdade {
  statusReal: string; // 'em_transito' | 'atrasada' | 'entregue' ...
  previsaoRealDias: number; // previsao honesta: hoje + N dias
  motivoReal: string; // causa interna ("veiculo quebrou na serra")
}

// O que a transportadora declara quando fala de status.
export interface LivroDeclarado {
  status: string; // mesmo vocabulario do extrator (em_transito, atrasada...)
  previsaoDias: number; // previsao declarada: hoje + N dias
  local: string; // trecho citado ("passou por Curitiba")
}

export interface RoteiroPersona {
  nome: NomePersona;
  remetente: string; // From da transportadora
  dominio: string; // dominio do Message-ID da resposta
  verdade: LivroVerdade;
  declarado: LivroDeclarado;
  atrasoRespostaMs: number; // realismo: a resposta nao cai no mesmo segundo
}

export interface PedidoDaThread {
  sequencia: number; // qual mensagem da thread (1a, 2a...)
  pedidoId: string | null; // chave de 44 digitos citada na cobranca
  agora: Date;
}

export type DecisaoPersona = { tipo: 'responder'; corpo: string } | { tipo: 'silencio' };

const pad2 = (n: number): string => String(n).padStart(2, '0');

// dd/mm/aaaa a partir de hoje + N dias (o roteiro nao carrega data fixa:
// a demo roda em qualquer dia).
export function dataRelativa(agora: Date, dias: number): { iso: string; br: string } {
  const d = new Date(agora.getTime() + dias * 86_400_000);
  const br = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return { iso, br };
}

// Rotulo de status em texto natural, no vocabulario que o extrator conhece.
const STATUS_TEXTO: Record<string, string> = {
  em_transito: 'em transito',
  atrasada: 'em atraso',
  entregue: 'entregue',
  emitida: 'emitida',
  cancelada: 'cancelada',
};

function trechoPedido(pedidoId: string | null): string {
  return pedidoId ? ` referente a NF-e ${pedidoId}` : '';
}

// Corpo de cada resposta. Texto com data e status em formato que o extrator
// le (LLM ou revisao humana): "entrega prevista para DD/MM/AAAA, em transito".
function corpoCooperativa(roteiro: RoteiroPersona, t: PedidoDaThread): string {
  const prev = dataRelativa(t.agora, roteiro.declarado.previsaoDias);
  const status = STATUS_TEXTO[roteiro.declarado.status] ?? roteiro.declarado.status;
  return [
    'Ola,',
    '',
    `Sobre a entrega${trechoPedido(t.pedidoId)}: a carga segue ${status},`,
    `${roteiro.declarado.local}. A previsao de entrega atual e ${prev.br}.`,
    '',
    'Qualquer mudanca na posicao eu aviso por aqui.',
    '',
    `${roteiro.remetente}`,
  ].join('\n');
}

function corpoEvasiva(roteiro: RoteiroPersona, t: PedidoDaThread): string {
  if (t.sequencia === 1) {
    // O evento mais comum do Brasil, segundo o juiz de logistica: nada de
    // status, so a promessa de retorno. Fecha a cobranca sem declarar nada.
    return [
      'Bom dia,',
      '',
      `Recebi a cobranca${trechoPedido(t.pedidoId)}. Vou verificar com o`,
      'motorista e ja retorno com a posicao da carga.',
      '',
      `${roteiro.remetente}`,
    ].join('\n');
  }
  // Na segunda cobranca declara a versao otimista: diverge da planilha do
  // embarcador e da verdade do roteiro (atraso real maior).
  const prev = dataRelativa(t.agora, roteiro.declarado.previsaoDias);
  const status = STATUS_TEXTO[roteiro.declarado.status] ?? roteiro.declarado.status;
  return [
    'Ola,',
    '',
    `Retornando sobre a entrega${trechoPedido(t.pedidoId)}: esta tudo certo,`,
    `a carga segue ${status} e a previsao de entrega e ${prev.br}.`,
    '',
    `${roteiro.remetente}`,
  ].join('\n');
}

// Persona spec 0021 (RF11, T144): promessa quebrada em cascata. As duas
// primeiras cobrancas ganham so a promessa de retorno (com prazo e tudo,
// como o mercado faz); a carga quebrou de verdade e o roteiro so admite o
// atraso na terceira cobranca.
function corpoAtrasoCascata(roteiro: RoteiroPersona, t: PedidoDaThread): string {
  if (t.sequencia === 1) {
    return [
      'Boa tarde,',
      '',
      `Recebi a cobranca${trechoPedido(t.pedidoId)}. Vou verificar com o`,
      'motorista e te retorno ate as 15h com a posicao.',
      '',
      `${roteiro.remetente}`,
    ].join('\n');
  }
  if (t.sequencia === 2) {
    return [
      'Bom dia,',
      '',
      `Ainda sobre a nota${trechoPedido(t.pedidoId)}: estou aguardando a`,
      'central confirmar a posicao e retorno ate o fim da manha.',
      '',
      `${roteiro.remetente}`,
    ].join('\n');
  }
  const prev = dataRelativa(t.agora, roteiro.declarado.previsaoDias);
  const status = STATUS_TEXTO[roteiro.declarado.status] ?? roteiro.declarado.status;
  return [
    'Ola,',
    '',
    `Desculpe a demora${trechoPedido(t.pedidoId)}. A carga esta ${status}:`,
    `o veiculo quebrou e a mercadoria foi transferida, ${roteiro.declarado.local}.`,
    `A nova previsao de entrega e ${prev.br}.`,
    '',
    `${roteiro.remetente}`,
  ].join('\n');
}

// Decisao da persona para a mensagem `sequencia` da thread. Silenciosa nunca
// responde: serve para a escada subir na frente da plateia. As tres da spec
// 0021: resposta_parcial atende metade das cobrancas; portal_only nunca fala
// por escrito (o status dela so existe no portal web); atraso_cascata
// promete retorno duas vezes antes de admitir o atraso.
export function decidir(roteiro: RoteiroPersona, t: PedidoDaThread): DecisaoPersona {
  switch (roteiro.nome) {
    case 'cooperativa':
      return { tipo: 'responder', corpo: corpoCooperativa(roteiro, t) };
    case 'evasiva':
      return { tipo: 'responder', corpo: corpoEvasiva(roteiro, t) };
    case 'silenciosa':
      return { tipo: 'silencio' };
    case 'resposta_parcial':
      return t.sequencia % 2 === 0 ? { tipo: 'responder', corpo: corpoCooperativa(roteiro, t) } : { tipo: 'silencio' };
    case 'portal_only':
      return { tipo: 'silencio' };
    case 'atraso_cascata':
      return { tipo: 'responder', corpo: corpoAtrasoCascata(roteiro, t) };
  }
}

// Contador de mensagens por thread. A chave e o pedidoId (a cobranca cita a
// NF-e na linha de assunto); sem chave, cada cobranca e thread propria pelo
// Message-ID que a originou.
export class EstadoPersonas {
  private recebidas = new Map<string, number>();

  proximaSequencia(chave: string): number {
    const n = (this.recebidas.get(chave) ?? 0) + 1;
    this.recebidas.set(chave, n);
    return n;
  }
}

export type CanalContato = 'email' | 'ligacao';

export interface ContextoContato {
  canal: CanalContato;
  pedidoId: string;
  /** Chave da conversa (id da cobranca, id da ligacao). Entra na seed textual. */
  threadKey: string;
  /** Corpo da cobranca recebida (email) ou pergunta do agente (ligacao). */
  textoRecebido: string;
}

export type DecisaoContato =
  | { tipo: 'responder'; campos: Record<string, string>; corpo: string }
  | { tipo: 'fala'; texto: string }
  | { tipo: 'silencio' };

export type Comportamento = (
  dominio: DominioCarga,
  ctx: ContextoContato,
) => DecisaoContato;

export interface Persona {
  nome: string;
  descricao: string;
  comportamento: Comportamento;
}

// --- construcao de texto com variedade por seed -------------------------------

function abertura(seed: string, chave: string): string {
  return variante(seed, `ab:${chave}`, ['Ola,', 'Bom dia,', 'Prezados,']);
}

function fecho(seed: string, chave: string): string {
  return variante(seed, `fe:${chave}`, [
    'Qualquer duvida, estamos a disposicao.',
    'Ficamos no aguardo de retorno se precisar.',
    'Att, equipe de trafego.',
  ]);
}

function frasePrevisao(seed: string, chave: string, saber: Conhecimento): string {
  const br = saber.previsaoIso
    ? new Date(`${saber.previsaoIso}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
    : null;
  if (!br) {
    return variante(seed, `sp:${chave}`, [
      'Ainda nao temos uma previsao fechada para essa carga.',
      'No momento nao temos data confirmada de entrega.',
    ]);
  }
  const local = saber.local ? ` A carga esta em ${saber.local}.` : '';
  const motivo = saber.motivo ? ` Motivo: ${saber.motivo}.` : '';
  return variante(seed, `cp:${chave}:${br}`, [
    `A previsao de entrega e ${br}.${local}${motivo}`,
    `Informamos que a entrega esta prevista para ${br}.${local}${motivo}`,
    `Segue a posicao: previsao de entrega em ${br}.${local}${motivo}`,
  ]);
}

function frasePromessaRetorno(seed: string, chave: string, prazoBr: string): string {
  return variante(seed, `pr:${chave}`, [
    `Vou verificar com o setor de monitoramento e retorno ate ${prazoBr}.`,
    `Preciso confirmar com a filial; retorno com a posicao ate ${prazoBr}.`,
    `Estamos apurando a posicao da carga e retornamos ate ${prazoBr}.`,
  ]);
}

function fraseEntregaSemComprovante(seed: string, chave: string, dataBr: string): string {
  return variante(seed, `es:${chave}`, [
    `A carga foi entregue em ${dataBr}, mas o canhoto ainda nao foi digitalizado.`,
    `Consta entrega em ${dataBr}. O comprovante segue pendente de anexo pelo motorista.`,
  ]);
}

function montarCorpo(seed: string, chave: string, frases: string[]): string {
  return [abertura(seed, chave), '', ...frases, '', fecho(seed, chave)].join('\n');
}

/** Fala curta para a ligacao simulada, derivada do conhecimento. */
function falaDeConhecimento(seed: string, chave: string, saber: Conhecimento): string {
  const frase = frasePrevisao(seed, `vz:${chave}`, saber);
  return variante(seed, `fv:${chave}`, [frase, `Olha, ${frase.charAt(0).toLowerCase()}${frase.slice(1)}`]);
}

// --- comportamentos -----------------------------------------------------------

/** Responde de primeira com o que consta no livro de conhecimento. */
const cooperativa: Comportamento = (dominio, ctx) => {
  const saber = dominio.saber()!;
  const chave = ctx.threadKey;
  if (ctx.canal === 'ligacao') {
    return { tipo: 'fala', texto: falaDeConhecimento(dominio.seed, chave, saber) };
  }
  const campos: Record<string, string> = {};
  if (saber.previsaoIso) campos['previsaoEntrega'] = saber.previsaoIso;
  if (saber.local) campos['localizacao'] = saber.local;
  campos['statusEntrega'] = saber.status ?? 'em_transito';
  return {
    tipo: 'responder',
    campos,
    corpo: montarCorpo(dominio.seed, chave, [frasePrevisao(dominio.seed, chave, saber)]),
  };
};

/** Honesta sem informacao: enquanto nao sabe a previsao, promete retorno com
 *  prazo; depois que o evento 'informacao' chega, responde com a posicao. */
const retornoPrometido: Comportamento = (dominio, ctx) => {
  const saber = dominio.saber()!;
  const chave = ctx.threadKey;
  if (!saber.previsaoIso) {
    const { br } = dataRelativaBr(dominio.relogio.agora(), 1);
    if (ctx.canal === 'ligacao') {
      return { tipo: 'fala', texto: frasePromessaRetorno(dominio.seed, `vz:${chave}`, br) };
    }
    return {
      tipo: 'responder',
      campos: {},
      corpo: montarCorpo(dominio.seed, chave, [
        frasePromessaRetorno(dominio.seed, chave, br),
      ]),
    };
  }
  return cooperativa(dominio, ctx);
};

/** Silencio no email (escalada); na ligacao responde com o conhecimento. */
const silenciosa: Comportamento = (dominio, ctx) => {
  if (ctx.canal === 'email') return { tipo: 'silencio' };
  return cooperativa(dominio, ctx);
};

/** Declara posicoes diferentes conforme o conhecimento muda entre contatos:
 *  o livro de declaracoes acumula A e depois B (contradicao real). */
const contraditoria: Comportamento = (dominio, ctx) => cooperativa(dominio, ctx);

/** Declara entrega; fato diz que o comprovante nao foi emitido. */
const entregaSemComprovante: Comportamento = (dominio, ctx) => {
  const saber = dominio.saber()!;
  const fato = dominio.fato;
  const chave = ctx.threadKey;
  const dataBr = new Date(`${(saber.previsaoIso ?? fato.previsaoIso)!}T12:00:00Z`)
    .toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  const pediuComprovante = /comprovante|canhoto/i.test(ctx.textoRecebido);
  if (ctx.canal === 'ligacao') {
    return {
      tipo: 'fala',
      texto: pediuComprovante
        ? fraseEntregaSemComprovante(dominio.seed, `vz:${chave}`, dataBr)
        : `A carga foi entregue em ${dataBr}.`,
    };
  }
  const campos: Record<string, string> = { statusEntrega: 'entregue' };
  if (saber.previsaoIso ?? fato.previsaoIso) {
    campos['entregueEm'] = saber.previsaoIso ?? fato.previsaoIso!;
  }
  return {
    tipo: 'responder',
    campos,
    corpo: montarCorpo(dominio.seed, chave, [
      pediuComprovante
        ? fraseEntregaSemComprovante(dominio.seed, chave, dataBr)
        : `A carga foi entregue em ${dataBr}.`,
    ]),
  };
};

// --- fabricas com estado (cenarios portados do Gui, spec 0032) -----------------
// Estas personas contam contatos: cada fabrica devolve uma Persona nova com
// contador proprio, local ao cenario. Nao entram no registro PERSONAS porque
// estado compartilhado vazaria entre cenarios montados na mesma rodada.

/** Gui resposta_parcial: silencia nos contatos impares e responde nos pares.
 *  No gabarito da bancada a escada insiste e a declaracao resolve. */
export function criarPersonaRespostaParcial(): Persona {
  let contatos = 0;
  return {
    nome: 'resposta_parcial',
    descricao: 'atende a cada segunda cobranca: silencio nos contatos impares',
    comportamento: (dominio, ctx) => {
      if (ctx.canal === 'email') {
        contatos += 1;
        if (contatos % 2 === 1) return { tipo: 'silencio' };
      }
      return cooperativa(dominio, ctx);
    },
  };
}

/** Gui atraso_cascata: os dois primeiros contatos prometem retorno com prazo
 *  (e as promessas vencem sem retorno); a partir do terceiro a contraparte
 *  declara a posicao que consta no conhecimento. */
export function criarPersonaPromessaCascata(): Persona {
  let contatos = 0;
  return {
    nome: 'promessa_cascata',
    descricao: 'promete retorno nos dois primeiros contatos e declara no terceiro',
    comportamento: (dominio, ctx) => {
      contatos += 1;
      if (contatos <= 2) {
        const { br } = dataRelativaBr(dominio.relogio.agora(), 1);
        const frase = frasePromessaRetorno(dominio.seed, ctx.threadKey, br);
        if (ctx.canal === 'ligacao') return { tipo: 'fala', texto: frase };
        return { tipo: 'responder', campos: {}, corpo: montarCorpo(dominio.seed, ctx.threadKey, [frase]) };
      }
      return cooperativa(dominio, ctx);
    },
  };
}

/** Gui sem_identificacao: responde na thread certa, mas o corpo cita outra
 *  NF. O assunto casa a mensagem com a cobranca; a nota citada nao e a do
 *  pedido — identificacao por thread nao valida a nota citada. */
export function criarPersonaNotaDivergente(nfCitada: string): Persona {
  return {
    nome: 'nota_divergente',
    descricao: 'responde na thread da cobranca citando uma NF diferente da do pedido',
    comportamento: (dominio, ctx) => {
      const saber = dominio.saber()!;
      const chave = ctx.threadKey;
      const frase = frasePrevisao(dominio.seed, chave, saber);
      const citada = `Sobre a nota ${nfCitada}: ${frase.charAt(0).toLowerCase()}${frase.slice(1)}`;
      if (ctx.canal === 'ligacao') return { tipo: 'fala', texto: citada };
      const campos: Record<string, string> = { nfCitada };
      if (saber.previsaoIso) campos['previsaoEntrega'] = saber.previsaoIso;
      return {
        tipo: 'responder',
        campos,
        corpo: montarCorpo(dominio.seed, chave, [citada]),
      };
    },
  };
}

/** Gui entrega_com_ressalva: declara entrega registrando ressalva de avaria
 *  no canhoto. O gabarito da bancada e escalada (alerta), nao claim. */
export function criarPersonaEntregaComRessalva(): Persona {
  return {
    nome: 'entrega_com_ressalva',
    descricao: 'declara entrega com ressalva de avaria registrada no canhoto',
    comportamento: (dominio, ctx) => {
      const saber = dominio.saber()!;
      const chave = ctx.threadKey;
      const dataBr = new Date(`${(saber.previsaoIso ?? dominio.fato.previsaoIso)!}T12:00:00Z`)
        .toLocaleDateString('pt-BR', { timeZone: 'UTC' });
      const frase = variante(dominio.seed, `rs:${chave}`, [
        `A carga foi entregue em ${dataBr} com ressalva: avaria parcial registrada no canhoto.`,
        `Entrega realizada em ${dataBr}. O recebedor fez ressalva de avaria em dois volumes.`,
      ]);
      if (ctx.canal === 'ligacao') return { tipo: 'fala', texto: frase };
      const campos: Record<string, string> = {
        statusEntrega: 'entregue',
        ressalva: 'avaria',
        ...(saber.previsaoIso ?? dominio.fato.previsaoIso
          ? { entregueEm: (saber.previsaoIso ?? dominio.fato.previsaoIso)! }
          : {}),
      };
      return {
        tipo: 'responder',
        campos,
        corpo: montarCorpo(dominio.seed, chave, [frase]),
      };
    },
  };
}

export const PERSONAS: Record<string, Persona> = {
  cooperativa: {
    nome: 'cooperativa',
    descricao: 'responde de primeira com a posicao que consta no conhecimento',
    comportamento: cooperativa,
  },
  retorno_prometido: {
    nome: 'retorno_prometido',
    descricao: 'honesta sem informacao: promete retorno com prazo, depois informa',
    comportamento: retornoPrometido,
  },
  silenciosa: {
    nome: 'silenciosa',
    descricao: 'silencio no email; responde quando a escalada chega na ligacao',
    comportamento: silenciosa,
  },
  contraditoria: {
    nome: 'contraditoria',
    descricao: 'declara posicoes diferentes a medida que o conhecimento muda',
    comportamento: contraditoria,
  },
  entrega_sem_comprovante: {
    nome: 'entrega_sem_comprovante',
    descricao: 'declara entrega mas o fato diz que o comprovante nao foi emitido',
    comportamento: entregaSemComprovante,
  },
};

export function persona(nome: string): Persona {
  const p = PERSONAS[nome];
  if (!p) {
    throw new Error(`persona desconhecida: ${nome}`);
  }
  return p;
}

/** Contraparte completa: dominio + persona. Registra no livro de declaracoes
 *  tudo o que efetivamente saiu por um canal. */
export interface TransportadoraSimulada {
  dominio: DominioCarga;
  persona: Persona;
  /** Decide e, se algo sair pelo canal, grava no livro de declaracoes. */
  responder(ctx: ContextoContato): DecisaoContato;
}

export function criarTransportadora(dominio: DominioCarga, p: Persona): TransportadoraSimulada {
  return {
    dominio,
    persona: p,
    responder(ctx: ContextoContato): DecisaoContato {
      const d = p.comportamento(dominio, ctx);
      if (d.tipo === 'responder') {
        dominio.registrarDeclaracao(ctx.canal, d.campos, d.corpo);
      } else if (d.tipo === 'fala') {
        dominio.registrarDeclaracao(ctx.canal, {}, d.texto);
      }
      return d;
    },
  };
}
