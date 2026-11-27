// Cenarios nomeados da contraparte simulada. Cada cenario monta um dominio
// (fato x conhecimento x declarado, + redespacho opcional) com agenda de
// eventos e uma persona; o mesmo dominio serve o adaptador de email e o de
// voz de teste. As verificacoes esperadas alimentam o relatorio exportavel.

import {
  type DominioCarga,
  criarDominio,
  dataRelativaBr,
  DIA_MS,
  HORA_MS,
} from './dominio.js';
import {
  type TransportadoraSimulada,
  criarTransportadora,
  persona,
} from './personas.js';

export const DOMINIO_TRANSP = 'transp-sim.dev';

export interface OpcoesCenario {
  seed: string;
  /** Namespace da execucao; reset = namespace novo, nunca apaga livro. */
  namespace: string;
  /** Instante inicial do relogio de dominio; padrao: agora. */
  t0Iso?: string;
}

export interface Cenario {
  nome: string;
  descricao: string;
  transportadora: TransportadoraSimulada;
  /** Remetente (From) usado nos e-mails da contraparte. */
  remetente: string;
  /** Verificacoes esperadas, em texto, para o relatorio da execucao. */
  esperado: { verificacoes: string[] };
}

type Montador = (opcoes: OpcoesCenario) => Cenario;

function base(nome: string, descricao: string, opcoes: OpcoesCenario, remetente: string, verificacoes: string[]): Cenario {
  const dominio = criarDominio({
    seed: opcoes.seed,
    namespace: opcoes.namespace,
    t0Iso: opcoes.t0Iso ?? new Date().toISOString(),
  });
  return {
    nome,
    descricao,
    transportadora: criarTransportadora(dominio, persona(nome)),
    remetente,
    esperado: { verificacoes },
  };
}

function em(dominio: DominioCarga, dias: number): string {
  return dataRelativaBr(dominio.relogio.agora(), dias).iso;
}

const MONTADORES: Record<string, Montador> = {
  cooperativa: (op) => {
    const c = base(
      'cooperativa',
      'responde na primeira cobranca com a posicao que consta no conhecimento',
      op,
      `Ops Rodovia <ops@${DOMINIO_TRANSP}>`,
      [
        'primeira resposta por e-mail traz previsaoEntrega do livro de conhecimento',
        'a declaracao sai no livro de declaracoes do dominio',
      ],
    );
    const d = c.transportadora.dominio;
    const previsao = em(d, 2);
    d.avancar(0);
    d.fato.previsaoIso = previsao;
    d.conhecimento.status = 'em_transito';
    d.conhecimento.local = 'Curitiba-PR';
    d.conhecimento.previsaoIso = previsao;
    return c;
  },

  retorno_prometido: (op) => {
    const c = base(
      'retorno_prometido',
      'honesta sem informacao: promete retorno com prazo e so depois informa',
      op,
      `Expedicao Serra <expedicao@${DOMINIO_TRANSP}>`,
      [
        'primeira resposta nao traz previsaoEntrega: e promessa de retorno com prazo',
        'apos evento de informacao, a resposta seguinte traz previsaoEntrega',
      ],
    );
    const d = c.transportadora.dominio;
    // fato tem previsao; a contraparte ainda nao sabe (conhecimento vazio).
    d.fato.previsaoIso = em(d, 6);
    d.fato.motivoAtraso = 'veiculo em manutencao na serra';
    // a informacao chega para a contraparte 12h depois.
    d.agendar(12 * HORA_MS, {
      tipo: 'informacao',
      status: 'parado',
      local: 'Serra do Cafezal-SP',
      previsaoIso: em(d, 6),
      motivo: 'veiculo em manutencao na serra',
    });
    return c;
  },

  silenciosa: (op) => {
    const c = base(
      'silenciosa',
      'silencio total no e-mail; responde quando a escalada chega na ligacao',
      op,
      `Transportes Ermida <expedicao@${DOMINIO_TRANSP}>`,
      [
        'nenhuma resposta por e-mail em nenhuma tentativa',
        'na ligacao, declara a posicao que consta no conhecimento',
      ],
    );
    const d = c.transportadora.dominio;
    const previsao = em(d, 3);
    d.fato.previsaoIso = previsao;
    d.conhecimento.status = 'em_transito';
    d.conhecimento.local = 'Ermida-MG';
    d.conhecimento.previsaoIso = previsao;
    return c;
  },

  contraditoria: (op) => {
    const c = base(
      'contraditoria',
      'declara posicoes diferentes conforme o conhecimento muda entre contatos',
      op,
      `Cargas Boa Vista <expedicao@${DOMINIO_TRANSP}>`,
      [
        'o livro de declaracoes acumula duas previsaoEntrega diferentes',
        'a segunda declaracao contradiz a primeira',
      ],
    );
    const d = c.transportadora.dominio;
    const previsaoA = em(d, 2);
    const previsaoB = em(d, 7);
    d.fato.previsaoIso = previsaoB;
    d.fato.motivoAtraso = 'interdicao de rodovia';
    d.conhecimento.status = 'em_transito';
    d.conhecimento.previsaoIso = previsaoA;
    // 12h depois a contraparte fica sabendo do atraso real.
    d.agendar(12 * HORA_MS, {
      tipo: 'informacao',
      status: 'parado',
      local: 'Km 412 da BR-116',
      previsaoIso: previsaoB,
      motivo: 'interdicao de rodovia',
    });
    return c;
  },

  entrega_sem_comprovante: (op) => {
    const c = base(
      'entrega_sem_comprovante',
      'declara entrega, mas o fato registra que o comprovante nao foi emitido',
      op,
      `Rapido Litoral <expedicao@${DOMINIO_TRANSP}>`,
      [
        'declara statusEntrega=entregue com data de entrega',
        'fato.comprovanteEmitido permanece falso: nenhuma evidencia sai do dominio',
      ],
    );
    const d = c.transportadora.dominio;
    const entrega = em(d, -1);
    d.fato.status = 'entregue';
    d.fato.entregue = true;
    d.fato.previsaoIso = entrega;
    d.fato.comprovanteEmitido = false;
    d.conhecimento.status = 'entregue';
    d.conhecimento.previsaoIso = entrega;
    return c;
  },
};

export function criarCenario(nome: string, opcoes: OpcoesCenario): Cenario {
  const m = MONTADORES[nome];
  if (!m) {
    throw new RangeError(
      `cenario desconhecido: ${nome} (use ${Object.keys(MONTADORES).join(', ')})`,
    );
  }
  return m(opcoes);
}

export const NOMES_CENARIOS = Object.keys(MONTADORES);
export { DIA_MS };
