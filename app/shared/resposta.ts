// Taxonomia da resposta da contraparte (spec 0019, RF1-RF4): a chegada de
// bytes nao decide nada. A resposta e classificada num conjunto fechado e so
// a classe, junto da confianca do canal, diz o que muda na coleta — receber
// nao e satisfazer, satisfazer nao e resolver a excecao.
//
// Puro: nenhuma leitura de banco, relogio ou env entra aqui. Quem chama
// passa o que a extracao leu e o que o canal autenticou.

import type { CamposObservados } from './model.js';

export const CLASSES_RESPOSTA = [
  'status_informado',
  'retorno_prometido',
  'pergunta_sem_informacao',
  'automatica',
  'nao_relacionada',
] as const;

export type ClasseResposta = (typeof CLASSES_RESPOSTA)[number];

// Leitura tipada que a extracao devolve junto dos campos: 'declaracao' e o
// default quando o extrator nao classifica; 'sem_relacao' marca texto que
// veio na thread mas nao trata da coleta; 'promessa' carrega o retorno
// prometido, quando houver data.
export type TipoLeitura = 'declaracao' | 'promessa' | 'pergunta' | 'sem_relacao';

export const TIPOS_LEITURA = ['declaracao', 'promessa', 'pergunta', 'sem_relacao'] as const;

export interface LeituraResposta {
  tipo?: TipoLeitura;
  // Data ou data-hora do retorno prometido; a validacao de prazo e
  // prazoRetornoValido, nunca a string crua.
  retornoAte?: string | null;
}

export interface EntradaClassificacao {
  // Resposta automatica detectada pelos cabecalhos (out-of-office, bounce):
  // classe propria, independente do que a extracao ler do corpo.
  automatica?: boolean;
  // Casou uma cobranca ou thread conhecida (In-Reply-To, chave no assunto).
  relacionada: boolean;
  campos: CamposObservados;
  leitura?: LeituraResposta | null;
}

// Ordem da decisao: cabecalho automatico, sem casamento, extracao dizendo
// que nao trata da coleta, conteudo util, promessa de retorno e, por ultimo,
// a pergunta que nao trouxe nada. "Vou verificar" nao e status nem
// resolucao — cai na ultima faixa.
export function classificarResposta(e: EntradaClassificacao): ClasseResposta {
  if (e.automatica) return 'automatica';
  if (!e.relacionada) return 'nao_relacionada';
  if (e.leitura?.tipo === 'sem_relacao') return 'nao_relacionada';
  if (Object.values(e.campos).some((v) => v !== undefined && v !== null)) return 'status_informado';
  if (e.leitura?.tipo === 'declaracao') return 'status_informado';
  if (e.leitura?.tipo === 'promessa' || (e.leitura?.retornoAte ?? null) !== null) return 'retorno_prometido';
  return 'pergunta_sem_informacao';
}

const RE_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const RE_DATA_HORA_ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

// Prazo valido e inequivoco (RF4): so entra data pura (vale o fim do dia
// UTC) ou data-hora ISO com fuso explicito. Texto como "amanha cedo" nao
// tem traducao inequivoca e prazo no passado nao e compromisso. Devolve o
// instante do vencimento em ISO, ou null quando o prazo nao vale — nunca
// inventa data ausente nem ambigua.
export function prazoRetornoValido(retornoAte: unknown, agoraMs: number): string | null {
  if (typeof retornoAte !== 'string') return null;
  const s = retornoAte.trim();
  let venceMs: number;
  if (RE_DATA_ISO.test(s)) {
    venceMs = Date.parse(`${s}T23:59:59.999Z`);
  } else if (RE_DATA_HORA_ISO.test(s)) {
    venceMs = Date.parse(s.replace(' ', 'T'));
  } else {
    return null;
  }
  if (!Number.isFinite(venceMs) || venceMs <= agoraMs) return null;
  return new Date(venceMs).toISOString();
}

// Efeito da resposta sobre a coleta, dado o aceite do canal (assinatura
// verificada, confianca acima do minimo) e o prazo ja validado:
// - 'registrar': recebimento fica registrado; cobranca e escada nao mudam;
// - 'satisfacao': declaracao aceita direto satisfaz o objetivo de coleta;
// - 'revisao': declaracao sem aceite direto vai a revisao (pausa a escada);
// - 'compromisso': promessa com prazo valido e canal autenticado vira
//   compromisso da contraparte com vencimento;
// - 'revisao_compromisso': promessa com prazo valido em canal nao
//   autenticado vai a revisao; aprovada, vira compromisso.
export type DestinoResposta = 'registrar' | 'satisfacao' | 'revisao' | 'compromisso' | 'revisao_compromisso';

export function destinoDaResposta(
  classe: ClasseResposta,
  ctx: { canalAutenticado: boolean; confiancaOk: boolean; prazo: string | null },
): DestinoResposta {
  switch (classe) {
    case 'status_informado':
      return ctx.canalAutenticado && ctx.confiancaOk ? 'satisfacao' : 'revisao';
    case 'retorno_prometido':
      if (ctx.prazo === null) return 'registrar'; // sem prazo valido, nada muda (RF4)
      return ctx.canalAutenticado ? 'compromisso' : 'revisao_compromisso';
    case 'automatica':
    case 'nao_relacionada':
    case 'pergunta_sem_informacao':
      return 'registrar';
  }
}
