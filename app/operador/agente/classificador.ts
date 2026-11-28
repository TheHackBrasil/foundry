// Classe da resposta da transportadora (spec 0019, RF5 e RF8). Regra antes
// de tudo: alerta, pedido de compromisso e resposta automática não podem
// depender do modelo. Depois a leitura do parser e da extração decide entre
// status, promessa com prazo, pergunta e sem conteúdo. Função pura; a
// extração (Claude Haiku) chega pronta do chamador.

import type { CamposObservados } from '../../shared/model.js';
import { normalizarTexto, semCitacao, type LeituraResposta } from './parser-resposta.js';

export const CLASSES_RESPOSTA = [
  'status',
  'promessa_com_prazo',
  'pergunta',
  'sem_conteudo',
  'pedido_de_compromisso',
  'alerta',
  'automatica',
] as const;

export type ClasseResposta = (typeof CLASSES_RESPOSTA)[number];

// Escalam na hora, em qualquer nível de autonomia (RF8).
export const CLASSES_QUE_ESCALAM: ReadonlySet<ClasseResposta> = new Set(['alerta', 'pedido_de_compromisso']);

const RE_ALERTA =
  /\b(sinistr\w*|avari\w*|danific\w*|roub\w*|furt\w*|acident\w*|tombou|tombamento|recus\w*|devolvid\w*|retid\w*|apreendid\w*|bloquead\w* na (fiscalizacao|sefaz|alfandega|receita)|extravi\w*|nao (recebeu|recebemos)|negou o recebimento|nega o recebimento)\b/;
const RE_COMPROMISSO =
  /\b(multa|desconto|reembols\w*|indeniz\w*|ressarc\w*|abatimento|pagamento|pagar o frete|cobrar (o|a) (frete|diaria|estadia)|diaria|estadia|prorrog\w*)\b/;
const RE_PROMESSA =
  /\b(vou verificar|vamos verificar|vou checar|vamos checar|verificando|vou confirmar|vamos confirmar|te retorno|retorno (ate|em|assim)|retornamos (ate|em)|aguarde|um momento|assim que (souber|tiver)|vou ver com)\b/;

export interface EntradaClassificacao {
  texto: string;
  automatica?: boolean; // cabeçalho de resposta automática (eml.ts)
  leitura: LeituraResposta; // parser determinístico
  extraido?: CamposObservados; // extração da IA, quando houve
}

export interface Classificacao {
  classe: ClasseResposta;
  motivo: string; // código curto, sem texto de terceiro
}

export function classificarResposta(e: EntradaClassificacao): Classificacao {
  if (e.automatica) return { classe: 'automatica', motivo: 'cabecalho_automatico' };
  const n = normalizarTexto(semCitacao(e.texto));
  if (RE_ALERTA.test(n)) return { classe: 'alerta', motivo: 'palavra_de_alerta' };
  if (RE_COMPROMISSO.test(n)) return { classe: 'pedido_de_compromisso', motivo: 'pede_compromisso' };
  const temCampo = Object.keys(e.leitura.campos).length > 0 || Object.keys(e.extraido ?? {}).length > 0;
  if (RE_PROMESSA.test(n) && !e.leitura.campos.status) return { classe: 'promessa_com_prazo', motivo: 'promete_retorno' };
  if (temCampo) return { classe: 'status', motivo: 'declara_campo' };
  if (/\?/.test(n)) return { classe: 'pergunta', motivo: 'pergunta_da_transportadora' };
  return { classe: 'sem_conteudo', motivo: 'sem_campo_declarado' };
}
