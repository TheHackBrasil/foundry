// Cenarios nomeados da contraparte simulada. Cada cenario monta um dominio
// (fato x conhecimento x declarado, + redespacho opcional) com agenda de
// eventos e uma persona; o mesmo dominio serve o adaptador de email e o de
// voz de teste. As verificacoes esperadas alimentam o relatorio exportavel.

import {
  type Declaracao,
  type DominioCarga,
  criarDominio,
  dataRelativaBr,
  DIA_MS,
  HORA_MS,
} from './dominio.js';
import type { RespostaComposta } from './mensagens.js';
import {
  type Persona,
  type TransportadoraSimulada,
  criarPersonaEntregaComRessalva,
  criarPersonaNotaDivergente,
  criarPersonaPromessaCascata,
  criarPersonaRespostaParcial,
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

// O que a execucao observou ao fechar: os livros do dominio e os .eml que o
// adaptador de e-mail compôs (voz nao e ligada no CLI; a checagem que
// depende dela sai como falha com o observado explicando — RF27 pede
// esperado e observado, nao nota cega).
export interface ObservacaoExecucao {
  dominio: DominioCarga;
  respostas: readonly RespostaComposta[];
}

export interface VerificacaoEsperada {
  esperado: string;
  avaliar(obs: ObservacaoExecucao): { ok: boolean; observado: string };
}

export interface Cenario {
  nome: string;
  descricao: string;
  transportadora: TransportadoraSimulada;
  /** Remetente (From) usado nos e-mails da contraparte. */
  remetente: string;
  /** Verificacoes esperadas, avaliadas sobre a execucao no encerramento. */
  esperado: { verificacoes: VerificacaoEsperada[] };
}

type Montador = (opcoes: OpcoesCenario) => Cenario;

const declaracoesEmail = (o: ObservacaoExecucao): Declaracao[] =>
  o.dominio.declarado.filter((d) => d.canal === 'email');

const curto = (s: string): string => (s.length <= 90 ? s : `${s.slice(0, 87)}...`);

function base(nome: string, descricao: string, opcoes: OpcoesCenario, remetente: string, verificacoes: VerificacaoEsperada[]): Cenario {
  return basePersona(persona(nome), nome, descricao, opcoes, remetente, verificacoes);
}

// Persona com estado (fabrica): o cenario guarda a instancia criada na hora,
// entao contadores de contato nao vazam entre cenarios da mesma rodada.
function basePersona(p: Persona, nome: string, descricao: string, opcoes: OpcoesCenario, remetente: string, verificacoes: VerificacaoEsperada[]): Cenario {
  const dominio = criarDominio({
    seed: opcoes.seed,
    namespace: opcoes.namespace,
    t0Iso: opcoes.t0Iso ?? new Date().toISOString(),
  });
  return {
    nome,
    descricao,
    transportadora: criarTransportadora(dominio, p),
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
        {
          esperado: 'primeira resposta por e-mail traz previsaoEntrega do livro de conhecimento',
          avaliar: (o) => {
            const d = declaracoesEmail(o)[0];
            const livro = o.dominio.conhecimento.previsaoIso;
            const dela = d?.campos['previsaoEntrega'];
            return {
              ok: dela !== undefined && dela === livro,
              observado: d
                ? `primeira declaracao com previsaoEntrega=${dela ?? 'ausente'} (livro: ${livro ?? 'vazio'})`
                : 'nenhuma resposta por e-mail nesta execucao',
            };
          },
        },
        {
          esperado: 'a declaracao sai no livro de declaracoes do dominio',
          avaliar: (o) => {
            const n = declaracoesEmail(o).length;
            return { ok: n > 0, observado: `${n} declaracao(oes) por e-mail no livro` };
          },
        },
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
        {
          esperado: 'primeira resposta nao traz previsaoEntrega: e promessa de retorno com prazo',
          avaliar: (o) => {
            const d = declaracoesEmail(o)[0];
            if (!d) return { ok: false, observado: 'nenhuma resposta por e-mail nesta execucao' };
            const promessa = /retorn\w* (com a posicao )?ate/.test(d.texto) && /\d{2}\/\d{2}\/\d{4}/.test(d.texto);
            return {
              ok: d.campos['previsaoEntrega'] === undefined && promessa,
              observado: `campos=[${Object.keys(d.campos).join(', ')}] texto="${curto(d.texto)}"`,
            };
          },
        },
        {
          esperado: 'apos evento de informacao, a resposta seguinte traz previsaoEntrega',
          avaliar: (o) => {
            const informada = o.dominio.historico.some((h) => h.evento.tipo === 'informacao');
            const comPrevisao = declaracoesEmail(o).filter((d) => d.campos['previsaoEntrega'] !== undefined);
            const livro = o.dominio.conhecimento.previsaoIso;
            return {
              ok: informada && livro !== null && comPrevisao.some((d) => d.campos['previsaoEntrega'] === livro),
              observado: informada
                ? `${comPrevisao.length} declaracao(oes) com previsaoEntrega [${comPrevisao.map((d) => d.campos['previsaoEntrega']).join(', ')}]; livro: ${livro ?? 'vazio'}`
                : 'nenhum evento de informacao aplicado nesta execucao (o relogio do dominio nao chegou na agenda)',
            };
          },
        },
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
        {
          esperado: 'nenhuma resposta por e-mail em nenhuma tentativa',
          avaliar: (o) => ({
            ok: o.respostas.length === 0 && declaracoesEmail(o).length === 0,
            observado: `${o.respostas.length} resposta(s) composta(s), ${declaracoesEmail(o).length} declaracao(oes) por e-mail`,
          }),
        },
        {
          esperado: 'na ligacao, declara a posicao que consta no conhecimento',
          avaliar: (o) => {
            const fala = o.dominio.declarado.find((d) => d.canal === 'ligacao');
            if (!fala) {
              return { ok: false, observado: 'nenhuma ligacao nesta execucao (o adaptador de voz nao e ligado no CLI)' };
            }
            const iso = o.dominio.conhecimento.previsaoIso;
            const br = iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : null;
            return {
              ok: br !== null && fala.texto.includes(br),
              observado: `fala "${curto(fala.texto)}" (previsao do livro: ${br ?? 'vazia'})`,
            };
          },
        },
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
        {
          esperado: 'o livro de declaracoes acumula duas previsaoEntrega diferentes',
          avaliar: (o) => {
            const previsoes = [
              ...new Set(
                o.dominio.declarado
                  .map((d) => d.campos['previsaoEntrega'])
                  .filter((v): v is string => typeof v === 'string'),
              ),
            ];
            return { ok: previsoes.length >= 2, observado: `previsaoEntrega declaradas: ${previsoes.join(', ') || 'nenhuma'}` };
          },
        },
        {
          esperado: 'a segunda declaracao contradiz a primeira',
          avaliar: (o) => {
            const ds = o.dominio.declarado.filter((d) => d.campos['previsaoEntrega'] !== undefined);
            const primeira = ds[0]?.campos['previsaoEntrega'];
            const ultima = ds[ds.length - 1]?.campos['previsaoEntrega'];
            return {
              ok: ds.length >= 2 && primeira !== ultima,
              observado: `${ds.length} declaracao(oes) com previsaoEntrega; primeira=${primeira ?? '-'}, ultima=${ultima ?? '-'}`,
            };
          },
        },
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
        {
          esperado: 'declara statusEntrega=entregue com data de entrega',
          avaliar: (o) => {
            const d = o.dominio.declarado.find((x) => x.campos['statusEntrega'] === 'entregue');
            return {
              ok: d !== undefined && typeof d.campos['entregueEm'] === 'string',
              observado: d
                ? `statusEntrega=${d.campos['statusEntrega']}, entregueEm=${d.campos['entregueEm'] ?? 'ausente'}`
                : 'nenhuma declaracao de entrega nesta execucao',
            };
          },
        },
        {
          esperado: 'fato.comprovanteEmitido permanece falso: nenhuma evidencia sai do dominio',
          avaliar: (o) => ({
            ok: o.dominio.fato.comprovanteEmitido === false,
            observado: `comprovanteEmitido=${o.dominio.fato.comprovanteEmitido}`,
          }),
        },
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

  // --- cenarios portados da bancada Gui (spec 0032) -----------------------------
  // O gabarito da bancada marca o desfecho esperado no produto:
  // resposta_parcial e promessa_cascata -> declaracao; nota_divergente ->
  // revisao; entrega_com_ressalva -> escalada. As verificacoes abaixo medem o
  // que ja e observavel nos livros do dominio; o desfecho de revisao/alerta
  // depende do parser de citacao e da classe alerta do gui-dominio.

  resposta_parcial: (op) => {
    const c = basePersona(
      criarPersonaRespostaParcial(),
      'resposta_parcial',
      'Gui resposta_parcial: silencia na primeira cobranca, responde na segunda',
      op,
      `Cargas Meio Dia <expedicao@${DOMINIO_TRANSP}>`,
      [
        {
          esperado: 'toda resposta por e-mail e a declaracao plena (o silencio dos impares nao vira livro)',
          avaliar: (o) => {
            const ds = declaracoesEmail(o);
            const livro = o.dominio.conhecimento.previsaoIso;
            return {
              ok: livro !== null && ds.every((d) => d.campos['previsaoEntrega'] === livro),
              observado: `${ds.length} declaracao(oes) por e-mail; todas com previsaoEntrega do livro: ${ds.every((d) => d.campos['previsaoEntrega'] === livro)}`,
            };
          },
        },
        {
          esperado: 'a resposta do contato par traz previsaoEntrega do livro de conhecimento',
          avaliar: (o) => {
            const d = declaracoesEmail(o)[0];
            const livro = o.dominio.conhecimento.previsaoIso;
            return {
              ok: d !== undefined && livro !== null && d.campos['previsaoEntrega'] === livro,
              observado: d
                ? `previsaoEntrega declarada=${d.campos['previsaoEntrega'] ?? 'ausente'} (livro: ${livro ?? 'vazio'})`
                : 'nenhuma resposta por e-mail nesta execucao',
            };
          },
        },
      ],
    );
    const d = c.transportadora.dominio;
    const previsao = em(d, 4);
    d.fato.previsaoIso = previsao;
    d.conhecimento.status = 'em_transito';
    d.conhecimento.local = 'Juiz de Fora-MG';
    d.conhecimento.previsaoIso = previsao;
    return c;
  },

  promessa_cascata: (op) => {
    const c = basePersona(
      criarPersonaPromessaCascata(),
      'promessa_cascata',
      'Gui atraso_cascata: duas promessas de retorno seguidas de declaracao',
      op,
      `Rota Serra Funda <expedicao@${DOMINIO_TRANSP}>`,
      [
        {
          esperado: 'os dois primeiros contatos sao promessa de retorno, sem previsaoEntrega',
          avaliar: (o) => {
            const ds = declaracoesEmail(o);
            const promessas = ds.filter(
              (d) => d.campos['previsaoEntrega'] === undefined && /retorn\w* (com a posicao )?ate/.test(d.texto),
            );
            return {
              ok: promessas.length >= Math.min(2, ds.length) && ds.slice(0, 2).every((d) => d.campos['previsaoEntrega'] === undefined),
              observado: `${ds.length} declaracao(oes), ${promessas.length} com marca de promessa`,
            };
          },
        },
        {
          esperado: 'a partir do terceiro contato a declaracao traz previsaoEntrega do livro',
          avaliar: (o) => {
            const comPrevisao = declaracoesEmail(o).filter((d) => d.campos['previsaoEntrega'] !== undefined);
            const livro = o.dominio.conhecimento.previsaoIso;
            return {
              ok: livro !== null && comPrevisao.some((d) => d.campos['previsaoEntrega'] === livro),
              observado: `${comPrevisao.length} declaracao(oes) com previsaoEntrega; livro: ${livro ?? 'vazio'}`,
            };
          },
        },
      ],
    );
    const d = c.transportadora.dominio;
    const previsao = em(d, 8);
    d.fato.previsaoIso = previsao;
    d.fato.motivoAtraso = 'fila de descarga no destino';
    d.conhecimento.status = 'em_transito';
    d.conhecimento.local = 'Barra Mansa-RJ';
    d.conhecimento.previsaoIso = previsao;
    d.conhecimento.motivo = 'fila de descarga no destino';
    return c;
  },

  nota_divergente: (op) => {
    const nfOutra = '35260211222333000181550010000099911000009991';
    const c = basePersona(
      criarPersonaNotaDivergente(nfOutra),
      'nota_divergente',
      'Gui sem_identificacao: responde na thread da cobranca citando outra NF',
      op,
      `Expedicao Duas Pontes <expedicao@${DOMINIO_TRANSP}>`,
      [
        {
          esperado: 'a declaracao cita uma NF diferente da do pedido cobrado',
          avaliar: (o) => {
            const d = declaracoesEmail(o)[0];
            return {
              ok: d !== undefined && d.campos['nfCitada'] === nfOutra && d.texto.includes(nfOutra),
              observado: d
                ? `nfCitada=${d.campos['nfCitada'] ?? 'ausente'} texto="${curto(d.texto)}"`
                : 'nenhuma resposta por e-mail nesta execucao',
            };
          },
        },
      ],
    );
    const d = c.transportadora.dominio;
    const previsao = em(d, 5);
    d.fato.previsaoIso = previsao;
    d.conhecimento.status = 'em_transito';
    d.conhecimento.previsaoIso = previsao;
    return c;
  },

  entrega_com_ressalva: (op) => {
    const c = basePersona(
      criarPersonaEntregaComRessalva(),
      'entrega_com_ressalva',
      'Gui entrega_com_ressalva: declara entrega com avaria registrada no canhoto',
      op,
      `Rapido Mata Sul <expedicao@${DOMINIO_TRANSP}>`,
      [
        {
          esperado: 'a declaracao traz statusEntrega=entregue com ressalva de avaria',
          avaliar: (o) => {
            const d = o.dominio.declarado.find((x) => x.campos['ressalva'] !== undefined);
            return {
              ok: d !== undefined && d.campos['statusEntrega'] === 'entregue' && d.campos['ressalva'] === 'avaria',
              observado: d
                ? `statusEntrega=${d.campos['statusEntrega']}, ressalva=${d.campos['ressalva']}, texto="${curto(d.texto)}"`
                : 'nenhuma declaracao com ressalva nesta execucao',
            };
          },
        },
        {
          esperado: 'o fato registra a ocorrencia de avaria (nao some com a ressalva)',
          avaliar: (o) => ({
            ok: o.dominio.historico.some((h) => h.evento.tipo === 'ocorrencia' && /avaria/i.test(h.evento.motivo)),
            observado: `ocorrencias no fato: ${o.dominio.historico.map((h) => (h.evento.tipo === 'ocorrencia' ? h.evento.motivo : null)).filter((m): m is string => m !== null).join('; ') || 'nenhuma'}`,
          }),
        },
      ],
    );
    const d = c.transportadora.dominio;
    const entrega = em(d, -1);
    d.fato.status = 'entregue';
    d.fato.entregue = true;
    d.fato.previsaoIso = entrega;
    d.fato.comprovanteEmitido = true;
    d.fato.motivoAtraso = 'avaria parcial em 2 volumes';
    d.conhecimento.status = 'entregue';
    d.conhecimento.previsaoIso = entrega;
    d.agendar(0, { tipo: 'ocorrencia', motivo: 'avaria parcial em 2 volumes' });
    d.avancar(0);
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
