// Classe da resposta da transportadora (spec 0032, RF6; origem Gui
// operador/agente/classificador.ts, RF5 e RF8 da spec 0019 dela). Regra
// antes de tudo: alerta, pedido de compromisso e resposta automatica nao
// podem depender do modelo. Depois a leitura do parser e da extracao
// decide entre status, promessa com prazo, pergunta e sem conteudo.
// Funcao pura; a extracao chega pronta do chamador. A taxonomia aqui
// convive com a de shared/resposta.ts: os nomes Gui so aparecem no
// payload de deteccao e no motivo da revisao, nunca no campo `classe`
// do evento resposta_cobranca, que continua na taxonomia da base.
//
// Os nomes da origem (classificarResposta, ClasseResposta e amigos)
// seguem exportados como aliases no fim do arquivo: os consumidores da
// spec 0019 usam eles; os do Gui usam os nomes com sufixo.

import type { CamposObservados } from '../../shared/model.js';
import { normalizarTexto, semCitacao, type LeituraRespostaParser } from './parser-resposta.js';

export const CLASSES_RESPOSTA_GUI = [
  'status',
  'promessa_com_prazo',
  'pergunta',
  'sem_conteudo',
  'pedido_de_compromisso',
  'alerta',
  'automatica',
] as const;

export type ClasseRespostaGui = (typeof CLASSES_RESPOSTA_GUI)[number];

// Escalam na hora, em qualquer caminho: a resposta registra-se e vai
// direto para a revisao, sem destino automatico.
export const CLASSES_QUE_ESCALAM: ReadonlySet<ClasseRespostaGui> = new Set(['alerta', 'pedido_de_compromisso']);

const RE_ALERTA =
  /\b(sinistr\w*|avari\w*|danific\w*|roub\w*|furt\w*|acident\w*|tombou|tombamento|recus\w*|devolvid\w*|retid\w*|apreendid\w*|bloquead\w* na (fiscalizacao|sefaz|alfandega|receita)|extravi\w*|nao (recebeu|recebemos)|negou o recebimento|nega o recebimento)\b/;
const RE_COMPROMISSO =
  /\b(multa|desconto|reembols\w*|indeniz\w*|ressarc\w*|abatimento|pagamento|pagar o frete|cobrar (o|a) (frete|diaria|estadia)|diaria|estadia|prorrog\w*)\b/;
const RE_PROMESSA =
  /\b(vou verificar|vamos verificar|vou checar|vamos checar|verificando|vou confirmar|vamos confirmar|te retorno|retorno (ate|em|assim)|retornamos (ate|em)|aguarde|um momento|assim que (souber|tiver)|vou ver com)\b/;

export interface EntradaClassificacaoGui {
  texto: string;
  automatica?: boolean; // cabecalho de resposta automatica (eml.ts)
  leitura: LeituraRespostaParser; // parser deterministico
  extraido?: CamposObservados; // extracao da IA, quando houve
}

export interface ClassificacaoGui {
  classe: ClasseRespostaGui;
  motivo: string; // codigo curto, sem texto de terceiro
}

export function classificarRespostaGui(e: EntradaClassificacaoGui): ClassificacaoGui {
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

// Aliases dos nomes da spec 0019 (consumidores: rotas-webhooks, pipeline e
// a bancada autonoma). Os nomes Gui sao os canonicos do merge.
export const CLASSES_RESPOSTA = CLASSES_RESPOSTA_GUI;
export type ClasseResposta = ClasseRespostaGui;
export type EntradaClassificacao = EntradaClassificacaoGui;
export type Classificacao = ClassificacaoGui;
export const classificarResposta = classificarRespostaGui;
