// Roteiros nomeados da transportadora simulada (frente harness-transp):
// arquetipos correlacionados, nao eixos ortogonais. Cada um junta persona,
// identidade SMTP e os dois livros (verdade x declarado) com datas relativas
// a hoje, para a demo nunca vencer.

import { dataRelativa, decidir, type NomePersona, type RoteiroPersona } from './personas.js';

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
];
