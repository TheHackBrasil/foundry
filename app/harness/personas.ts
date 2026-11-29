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
