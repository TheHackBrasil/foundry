// Parser deterministico da resposta da transportadora (spec 0032, RF6;
// origem Gui operador/agente/parser-resposta.ts, RF7 da spec 0019 dela).
// Le por regra o que da para ler sem IA: status, data prevista (absoluta
// e relativa), peso e volumes. Serve de segunda opiniao para a extracao
// da LLM: no caminho de satisfacao, cada campo promovido precisa ser
// corroborado aqui. Funcao pura, sem relogio proprio: a data de
// referencia vem do chamador. Texto citado da mensagem original (linhas
// com ">" ou depois de "Em ... escreveu:") fica fora, para nao ler a
// pergunta como resposta.

import type { CamposObservados, CampoVigiado } from '../../shared/model.js';
import { CAMPOS_VIGIADOS } from '../../shared/model.js';

export interface LeituraRespostaParser {
  campos: CamposObservados; // status, previsaoEntrega, pesoTotal e volumes no formato do pedido
  // Espelho do que a spec 0019 lia fora de `campos`: pesoKg e volumes no
  // topo, para os consumidores que nao conhecem CamposObservados.
  pesoKg?: number;
  volumes?: number;
  // Hora prometida ("retorno ate as 15h"), HH:MM, quando houver.
  horaPrometida?: string;
}

// Nome da spec 0019 da mesma leitura (alias do merge).
export type LeituraResposta = LeituraRespostaParser;

const DIAS_SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

export function normalizarTexto(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Corta o texto citado do e-mail original.
export function semCitacao(texto: string): string {
  const linhas: string[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    if (/^\s*>/.test(linha)) continue;
    if (/^\s*(em|on)\s.+(escreveu|wrote)\s*:\s*$/i.test(linha)) break;
    if (/^-{2,}\s*(mensagem original|original message)/i.test(linha)) break;
    linhas.push(linha);
  }
  return linhas.join('\n');
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function somarDias(base: Date, dias: number): Date {
  const d = new Date(base.getTime());
  d.setUTCDate(d.getUTCDate() + dias);
  return d;
}

function somarDiasUteis(base: Date, dias: number): Date {
  let d = new Date(base.getTime());
  let restam = dias;
  while (restam > 0) {
    d = somarDias(d, 1);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6) restam -= 1;
  }
  return d;
}

// Data prevista: dd/mm/aaaa, dd/mm (ano da referencia ou o seguinte, se ja
// passou), "dia 25", "amanha", "depois de amanha", "hoje", "em N dias
// (uteis)" e dia da semana. Sem data clara, undefined.
export function lerData(textoNorm: string, hoje: string): string | undefined {
  const base = new Date(`${hoje}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) return undefined;
  const completa = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(textoNorm);
  if (completa) {
    const ano = completa[3]!.length === 2 ? 2000 + Number(completa[3]) : Number(completa[3]);
    const mes = Number(completa[2]);
    const dia = Number(completa[1]);
    const d = new Date(Date.UTC(ano, mes - 1, dia, 12));
    // Date.UTC rola mes e ano quando um componente passa do limite
    // (01/13/2026 -> jan/2027): dia, mes e ano voltam a conferir juntos.
    if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return undefined;
    return iso(d);
  }
  const diaMes = /\b(\d{1,2})\/(\d{1,2})\b/.exec(textoNorm);
  if (diaMes) {
    const mes = Number(diaMes[2]);
    const dia = Number(diaMes[1]);
    let d = new Date(Date.UTC(base.getUTCFullYear(), mes - 1, dia, 12));
    // Mesma conferencia: 31/02 e 01/13 nao corroboram nada.
    if (d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return undefined;
    if (d.getTime() < somarDias(base, -1).getTime()) d = new Date(Date.UTC(base.getUTCFullYear() + 1, mes - 1, dia, 12));
    return iso(d);
  }
  if (/\bdepois de amanha\b/.test(textoNorm)) return iso(somarDias(base, 2));
  if (/\bamanha\b/.test(textoNorm)) return iso(somarDias(base, 1));
  const emDias = /\b(?:em|proximos?|dentro de)\s+(\d{1,2}|um|dois|tres|quatro|cinco)\s+dias?\s*(uteis)?/.exec(textoNorm);
  if (emDias) {
    const extenso: Record<string, number> = { um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5 };
    const n = extenso[emDias[1]!] ?? Number(emDias[1]);
    return iso(emDias[2] ? somarDiasUteis(base, n) : somarDias(base, n));
  }
  const semana = new RegExp(`\\b(${DIAS_SEMANA.join('|')})(?:-feira)?\\b`).exec(textoNorm);
  if (semana) {
    const alvo = DIAS_SEMANA.indexOf(semana[1]!);
    let delta = (alvo - base.getUTCDay() + 7) % 7;
    if (delta === 0) delta = 7;
    return iso(somarDias(base, delta));
  }
  const soDia = /\bdia\s+(\d{1,2})\b/.exec(textoNorm);
  if (soDia) {
    const dia = Number(soDia[1]);
    let d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), dia, 12));
    if (d.getUTCDate() !== dia) return undefined;
    if (dia < base.getUTCDate()) d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, dia, 12));
    return iso(d);
  }
  if (/\bhoje\b/.test(textoNorm)) return iso(base);
  return undefined;
}

// Status declarado por palavra-chave. "entregue" so vale como fato
// realizado: futuro, condicional e hipotese ("sera entregue", "quando for
// entregue", "a ser entregue") e negacao ("nao foi entregue", "ainda nao
// entregou") nao corroboram entrega feita — a leitura fica sem status e a
// extracao da LLM vai a revisao se declarar entregue sozinha.
export function lerStatus(textoNorm: string): string | undefined {
  if (/\bcancelad[oa]s?\b/.test(textoNorm)) return 'cancelada';
  const entregue = /\b(foi entregue|entregue|entregamos|entrega (foi )?realizada|ja entregou)\b/.test(textoNorm);
  const hipotese =
    /\b(sera|ser|for|fora|seria)\s+entregue\b/.test(textoNorm) ||
    /\b(vai|vao|ira|deve|pode|podera|deveria|poderia)\s+(ser\s+)?entregue\b/.test(textoNorm) ||
    /\b(quando|se|caso|assim que)\s+(for\s+|estiver\s+)?entregue\b/.test(textoNorm);
  const negado = /\b(nao|ainda nao|nunca|jamais)\s+(foi\s+|esta\s+|estava\s+|ja\s+)?(entregue|entregamos|entregou)\b/.test(textoNorm);
  if (entregue && !hipotese && !negado) return 'entregue';
  if (/\b(atrasad[oa]s?|atraso|atrasou)\b/.test(textoNorm)) return 'atrasada';
  if (/\b(em transito|a caminho|em rota|saiu para entrega|em viagem|na estrada|seguindo viagem|carregad[oa])\b/.test(textoNorm)) return 'em_transito';
  return undefined;
}

// No Gui peso e volumes saiam fora de campos; na base CamposObservados ja
// tem pesoTotal e volumes, entao a corroboracao cobre os quatro vigiados.
// Os dois formatos saem na leitura: campos (formato do pedido) e os
// espelhos pesoKg/volumes no topo (contrato da spec 0019).
export function lerRespostaTransportadora(texto: string, hoje: string): LeituraRespostaParser {
  const n = normalizarTexto(semCitacao(texto));
  const campos: CamposObservados = {};
  const status = lerStatus(n);
  if (status) campos.status = status;
  const data = lerData(n, hoje);
  if (data) campos.previsaoEntrega = data;
  const leitura: LeituraRespostaParser = { campos };
  const peso = /\b(\d{1,6}(?:[.,]\d{1,3})?)\s*(kg|quilos?|kilos?)\b/.exec(n);
  if (peso) {
    campos.pesoTotal = Number(peso[1]!.replace(',', '.'));
    leitura.pesoKg = campos.pesoTotal;
  }
  const vol = /\b(\d{1,5})\s*(volumes?|vol\.?|caixas?|pacotes?)\b/.exec(n);
  if (vol) {
    campos.volumes = Number(vol[1]);
    leitura.volumes = campos.volumes;
  }
  const hora = /\b(?:ate|as|a partir das?)\s*(?:as\s*)?(\d{1,2})(?::|h)(\d{2})?\s*(?:h|hs|horas)?\b/.exec(n);
  if (hora && Number(hora[1]) <= 23) leitura.horaPrometida = `${hora[1]!.padStart(2, '0')}:${hora[2] ?? '00'}`;
  return leitura;
}

// --- Corroboracao por campo -------------------------------------------------
// Corrige o `concordam` do Gui, que comparava so a intersecao de chaves:
// aqui cada campo vigiado da extracao recebe um veredito proprio, e a
// promocao leva somente os corroborados.

export type VereditoCampo = 'corroborado' | 'divergente' | 'nao_corroborado';

export interface CorroboracaoCampos {
  porCampo: Partial<Record<CampoVigiado, VereditoCampo>>;
  // Campos da extracao que o parser leu com o mesmo valor.
  promovidos: CamposObservados;
  houveDivergencia: boolean;
  // Quantos campos da extracao o parser confirmou; 0 quando ele nao leu
  // nada do que a extracao afirma.
  corroborados: number;
}

// Um valor extraido so promove quando o parser leu o mesmo campo com o
// mesmo valor. Campo que o parser nao leu fica fora da promocao; campo
// que ele leu diferente marca divergencia e a resposta vai para revisao.
export function corroborarCampos(parser: CamposObservados, extraido: CamposObservados): CorroboracaoCampos {
  const porCampo: CorroboracaoCampos['porCampo'] = {};
  const promovidos: CamposObservados = {};
  let houveDivergencia = false;
  let corroborados = 0;
  for (const campo of CAMPOS_VIGIADOS) {
    const ex = extraido[campo];
    if (ex === undefined || ex === null) continue;
    const leitura = parser[campo];
    if (leitura === undefined || leitura === null) {
      porCampo[campo] = 'nao_corroborado';
      continue;
    }
    if (String(leitura) === String(ex)) {
      porCampo[campo] = 'corroborado';
      corroborados += 1;
      if (campo === 'pesoTotal' || campo === 'volumes') promovidos[campo] = Number(ex);
      else promovidos[campo] = String(ex);
      continue;
    }
    porCampo[campo] = 'divergente';
    houveDivergencia = true;
  }
  return { porCampo, promovidos, houveDivergencia, corroborados };
}

// Compatibilidade com a regra do Gui, mantida como predicado: parser e
// extracao concordam quando ao menos um campo em comum tem valor igual e
// nenhum campo em comum diverge.
export function concordam(parser: CamposObservados, extraido: CamposObservados): boolean {
  const comuns = (Object.keys(parser) as Array<keyof CamposObservados>).filter((k) => extraido[k] !== undefined && extraido[k] !== null);
  if (comuns.length === 0) return false;
  return comuns.every((k) => String(parser[k]) === String(extraido[k]));
}

// --- Notas citadas ----------------------------------------------------------

// Notas citadas no texto, fora da citacao: chaves de 44 digitos e numeros
// de nota ("NF 4821", "NF-e no 000004821", "nota fiscal 4821"), sem zeros
// a esquerda. Serve ao e-mail espontaneo (spec 0020, RF3) e a conferencia
// de que a resposta fala do pedido certo (bancada da 0019).
const RE_CHAVE_44 = /\b\d{44}\b/g;
const RE_NUMERO_NOTA = /\b(?:nf-?e?|nota(?:\s+fiscal)?)\s*(?:n[º°o.]*\s*)?(\d{1,9})\b/gi;

export function notasCitadas(texto: string): { chaves: Set<string>; numeros: Set<string> } {
  const limpo = semCitacao(texto);
  const chaves = new Set(limpo.match(RE_CHAVE_44) ?? []);
  // Chave inteira nao conta como numero de nota solto.
  const semChaves = limpo.replace(RE_CHAVE_44, ' ');
  const numeros = new Set([...semChaves.matchAll(RE_NUMERO_NOTA)].map((m) => String(Number(m[1]))));
  return { chaves, numeros };
}

// A resposta cita uma nota que nao e a do pedido: fala de outra carga, ou
// pode falar, e nao entra sem revisao.
export function citaOutraNota(texto: string, pedidoId: string): boolean {
  const { chaves, numeros } = notasCitadas(texto);
  if ([...chaves].some((c) => c !== pedidoId)) return true;
  if (!/^\d{44}$/.test(pedidoId)) return numeros.size > 0;
  const numero = String(Number(pedidoId.slice(25, 34)));
  return [...numeros].some((n) => n !== numero);
}
