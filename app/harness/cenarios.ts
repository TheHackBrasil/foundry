// Roteiros nomeados da transportadora simulada (frente harness-transp):
// arquetipos correlacionados, nao eixos ortogonais. Cada um junta persona,
// identidade SMTP e os dois livros (verdade x declarado) com datas relativas
// a hoje, para a demo nunca vencer.

import { dataRelativa, decidir, type NomePersona, type RoteiroPersona } from './personas.js';
import type { CamposObservados } from '../shared/model.js';

export const DOMINIO_TRANSP = 'transp-sim.dev';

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

export const NOMES_CENARIOS = Object.keys(roteiros) as NomePersona[];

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
