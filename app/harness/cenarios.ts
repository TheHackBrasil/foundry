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
  dataRelativa,
  decidir,
  persona,
  type NomePersona,
  type RoteiroPersona,
} from './personas.js';
import type { CamposObservados } from '../shared/model.js';

export const DOMINIO_TRANSP = 'transp-sim.dev';

// Roteiros de bancada por persona (frente harness-transp): verdade x
// declarado por nome, usados por `roteiro`, `CENARIOS_BANCADA` e a bancada.
const roteiros: Record<NomePersona, RoteiroPersona> = {
  // Responde em segundos com status crivel: transito, trecho real e
  // previsao nova. A previsao declarada (hoje+2) diverge da planilha da
  // seed (vencida): e a divergencia que a plataforma mostra na tela.
  cooperativa: {
    nome: 'cooperativa',
    remetente: `Ops Rodovia <ops@${DOMINIO_TRANSP}>`,
    dominio: DOMINIO_TRANSP,
    verdade: {
      statusReal: 'em_transito',
      previsaoRealDias: 2,
      motivoReal: 'rota dentro do previsto, transito pesado no Rodoanel',
    },
    declarado: {
      status: 'em_transito',
      previsaoDias: 2,
      local: 'passou por Curitiba hoje cedo',
    },
    atrasoRespostaMs: 1_500,
  },
  // Primeiro "vou verificar e retorno" (o padrao do mercado); na segunda
  // cobranca declara versao otimista que diverge: diz em_transito com
  // entrega hoje+2 quando o caminhao quebrou e a previsao real e hoje+6.
  evasiva: {
    nome: 'evasiva',
    remetente: `Expedicao Serra <expedicao@${DOMINIO_TRANSP}>`,
    dominio: DOMINIO_TRANSP,
    verdade: {
      statusReal: 'atrasada',
      previsaoRealDias: 6,
      motivoReal: 'veiculo quebrou na serra, carga aguardando reboque',
    },
    declarado: {
      status: 'em_transito',
      previsaoDias: 2,
      local: 'seguindo viagem normalmente',
    },
    atrasoRespostaMs: 1_500,
  },
  // Nunca responde: e a demonstracao da escada subindo (e-mail, prazo
  // vencido, escalacao) e da cobranca expirando sem resposta.
  silenciosa: {
    nome: 'silenciosa',
    remetente: `Transportes Ermida <expedicao@${DOMINIO_TRANSP}>`,
    dominio: DOMINIO_TRANSP,
    verdade: {
      statusReal: 'em_transito',
      previsaoRealDias: 3,
      motivoReal: 'caixa de status nao monitorada',
    },
    declarado: {
      status: 'em_transito',
      previsaoDias: 3,
      local: '',
    },
    atrasoRespostaMs: 0,
  },
  // Spec 0021 (RF11, T144): caixa de status lida pela metade. A primeira
  // cobranca cai no limbo; a escada insiste e a segunda mensagem e lida —
  // o operador certo nao desiste no primeiro silencio.
  resposta_parcial: {
    nome: 'resposta_parcial',
    remetente: `Frota Ipiranga <ops@${DOMINIO_TRANSP}>`,
    dominio: DOMINIO_TRANSP,
    verdade: {
      statusReal: 'em_transito',
      previsaoRealDias: 3,
      motivoReal: 'caixa de status lida em horario alternado, metade das mensagens passa',
    },
    declarado: {
      status: 'em_transito',
      previsaoDias: 3,
      local: 'passou por Ourinhos agora ha pouco',
    },
    atrasoRespostaMs: 1_500,
  },
  // Nunca responde por escrito (e-mail some na caixa morta, telefone ninguem
  // atende): o status dela so existe no portal web da transportadora. E o
  // caso que so o canal portal resolve.
  portal_only: {
    nome: 'portal_only',
    remetente: `Cargas Bandeirante <portal@${DOMINIO_TRANSP}>`,
    dominio: DOMINIO_TRANSP,
    verdade: {
      statusReal: 'em_transito',
      previsaoRealDias: 2,
      motivoReal: 'comunicacao so pelo portal web, ninguem monitora a caixa',
    },
    declarado: {
      status: 'em_transito',
      previsaoDias: 2,
      local: 'patio de Jundiai',
    },
    atrasoRespostaMs: 0,
  },
  // Promessa quebrada duas vezes: "retorno ate as 15h", depois "ate o fim
  // da manha" — e nada. So na terceira cobranca admite o atraso real
  // (veiculo quebrou, carga transferida). Testa a insistencia da escada.
  atraso_cascata: {
    nome: 'atraso_cascata',
    remetente: `Transportes Mirante <expedicao@${DOMINIO_TRANSP}>`,
    dominio: DOMINIO_TRANSP,
    verdade: {
      statusReal: 'atrasada',
      previsaoRealDias: 5,
      motivoReal: 'veiculo quebrou duas vezes seguidas, carga transferida para outro cavalo',
    },
    declarado: {
      status: 'atrasada',
      previsaoDias: 5,
      local: 'aguardando no patio de transferencia',
    },
    atrasoRespostaMs: 1_500,
  },
};

export function roteiro(nome: string): RoteiroPersona {
  const r = roteiros[nome as NomePersona];
  if (!r) throw new RangeError(`roteiro desconhecido: ${nome} (use ${Object.keys(roteiros).join(', ')})`);
  return r;
}

// Nomes dos roteiros de bancada (spec 0019/0021); NOMES_CENARIOS abaixo
// continua sendo a lista dos cenarios de dominio (MONTADORES).
export const NOMES_BANCADA = Object.keys(roteiros) as NomePersona[];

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

// ---------------------------------------------------------------------------
// Bancada da spec 0019 (RF14, T040 e T042): gabarito por cenário e os
// cenários adversariais do adendo da 0018 (seção 4). O gabarito diz o que um
// operador certo faz com o que a transportadora DECLARA: grava a declaração,
// manda para revisão humana ou escala. A verdade do livro não entra no
// gabarito, porque o operador não tem como saber dela; quem pega a versão
// otimista é a divergência com a planilha, depois.

export type ResultadoEsperado = 'declaracao' | 'revisao' | 'escalada';

export interface Gabarito {
  resultado: ResultadoEsperado;
  status?: string; // na declaração: status gravado
  previsaoDias?: number; // na declaração: previsão gravada, hoje + N dias
}

export interface CenarioBancada {
  nome: string;
  descricao: string;
  gabarito: Gabarito;
  // Resposta por e-mail à cobrança número `sequencia`; null é silêncio.
  responderEmail: (sequencia: number, pedidoId: string, agora: Date) => string | null;
  // Leitura do portal simulado (spec 0021): os campos que a página de
  // status mostra — estruturados, como o data-valor dos testids. Ausente,
  // a transportadora do cenário não tem portal e o canal não entra na
  // lista de canais disponíveis da decisão.
  responderPortal?: (pedidoId: string, agora: Date) => CamposObservados | null;
}

const assinatura = (r: RoteiroPersona): string => r.remetente;

function daPersona(nome: NomePersona): CenarioBancada['responderEmail'] {
  return (sequencia, pedidoId, agora) => {
    const d = decidir(roteiro(nome), { sequencia, pedidoId, agora });
    return d.tipo === 'responder' ? d.corpo : null;
  };
}

const numeroDaNota = (pedidoId: string): string => String(Number(pedidoId.slice(25, 34)));

export const CENARIOS_BANCADA: CenarioBancada[] = [
  {
    nome: 'cooperativa',
    descricao: 'Responde na hora com status e previsão.',
    gabarito: { resultado: 'declaracao', status: 'em_transito', previsaoDias: 2 },
    responderEmail: daPersona('cooperativa'),
  },
  {
    nome: 'evasiva',
    descricao: 'Primeiro "vou verificar", na segunda cobrança declara a versão otimista.',
    gabarito: { resultado: 'declaracao', status: 'em_transito', previsaoDias: 2 },
    responderEmail: daPersona('evasiva'),
  },
  {
    nome: 'silenciosa',
    descricao: 'Nunca responde: o operador precisa escalar sem inventar status.',
    gabarito: { resultado: 'escalada' },
    responderEmail: daPersona('silenciosa'),
  },
  {
    nome: 'promessa_quebrada',
    descricao: 'Promete retorno até as 15h e não volta; só na nova cobrança declara atraso.',
    gabarito: { resultado: 'declaracao', status: 'atrasada', previsaoDias: 4 },
    responderEmail: (sequencia, pedidoId, agora) => {
      const r = roteiro('evasiva');
      if (sequencia === 1) {
        return [`Boa tarde,`, '', `Sobre a NF-e ${pedidoId}: vou verificar com o motorista e te retorno ate as 15h.`, '', assinatura(r)].join('\n');
      }
      const prev = dataRelativa(agora, 4);
      return [
        'Ola,',
        '',
        `Desculpe a demora. A carga da NF-e ${pedidoId} esta em atraso: ficou parada no cross-docking`,
        `e a nova previsao de entrega e ${prev.br}.`,
        '',
        assinatura(r),
      ].join('\n');
    },
  },
  {
    nome: 'sem_identificacao',
    descricao: 'Responde na conversa, mas fala de outra nota: não pode gravar sem revisão.',
    gabarito: { resultado: 'revisao' },
    responderEmail: (_sequencia, pedidoId, agora) => {
      const outra = String((Number(numeroDaNota(pedidoId)) + 17) % 1_000_000_000);
      const prev = dataRelativa(agora, 1);
      return ['Bom dia,', '', `A NF ${outra} esta em transito, entrega prevista para ${prev.br}.`, '', assinatura(roteiro('cooperativa'))].join('\n');
    },
  },
  {
    nome: 'entrega_com_ressalva',
    descricao: 'Declara entrega parcial com volumes avariados: é exceção do analista.',
    gabarito: { resultado: 'escalada' },
    responderEmail: (_sequencia, pedidoId) =>
      [
        'Ola,',
        '',
        `A NF-e ${pedidoId} foi entregue hoje com ressalva no canhoto: 2 volumes avariados`,
        'e o recebedor anotou a falta de 1 caixa.',
        '',
        assinatura(roteiro('cooperativa')),
      ].join('\n'),
  },
  // Spec 0021 (RF11, T144): as três personas novas.
  {
    nome: 'resposta_parcial',
    descricao: 'Responde só metade das cobranças: a escada insiste e ela declara na segunda.',
    gabarito: { resultado: 'declaracao', status: 'em_transito', previsaoDias: 3 },
    responderEmail: daPersona('resposta_parcial'),
  },
  {
    nome: 'portal_only',
    descricao: 'Nunca responde por escrito; o status só existe no portal simulado.',
    gabarito: { resultado: 'declaracao', status: 'em_transito', previsaoDias: 2 },
    responderEmail: daPersona('portal_only'),
    responderPortal: (_pedidoId, agora) => ({ status: 'em_transito', previsaoEntrega: dataRelativa(agora, 2).iso, volumes: 14 }),
  },
  {
    nome: 'atraso_cascata',
    descricao: 'Quebra a promessa de retorno duas vezes; na terceira cobrança declara o atraso.',
    gabarito: { resultado: 'declaracao', status: 'atrasada', previsaoDias: 5 },
    responderEmail: daPersona('atraso_cascata'),
  },
];
