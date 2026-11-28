// Parser determinístico da resposta da transportadora (spec 0019, RF7; P0.3
// do adendo da 0018). Lê por regra o que dá para ler sem IA: status, data
// prevista (absoluta e relativa), peso e volumes. Serve de segunda opinião
// para a extração do Claude: a declaração só é forte quando os dois
// concordam. Função pura, sem relógio próprio: a data de referência vem do
// chamador. Texto citado da mensagem original (linhas com ">" ou depois de
// "Em ... escreveu:") fica fora, para não ler a pergunta como resposta.

import type { CamposObservados } from '../../shared/model.js';

export interface LeituraResposta {
  campos: CamposObservados; // status e previsaoEntrega, no formato do pedido
  pesoKg?: number;
  volumes?: number;
  // Hora prometida ("retorno até as 15h"), HH:MM, quando houver.
  horaPrometida?: string;
}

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

// Data prevista: dd/mm/aaaa, dd/mm (ano da referência ou o seguinte, se já
// passou), "dia 25", "amanhã", "depois de amanhã", "hoje", "em N dias
// (úteis)" e dia da semana. Sem data clara, undefined.
export function lerData(textoNorm: string, hoje: string): string | undefined {
  const base = new Date(`${hoje}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) return undefined;
  const completa = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(textoNorm);
  if (completa) {
    const ano = completa[3]!.length === 2 ? 2000 + Number(completa[3]) : Number(completa[3]);
    const d = new Date(Date.UTC(ano, Number(completa[2]) - 1, Number(completa[1]), 12));
    return d.getUTCDate() === Number(completa[1]) ? iso(d) : undefined;
  }
  const diaMes = /\b(\d{1,2})\/(\d{1,2})\b/.exec(textoNorm);
  if (diaMes) {
    let d = new Date(Date.UTC(base.getUTCFullYear(), Number(diaMes[2]) - 1, Number(diaMes[1]), 12));
    if (d.getUTCDate() !== Number(diaMes[1])) return undefined;
    if (d.getTime() < somarDias(base, -1).getTime()) d = new Date(Date.UTC(base.getUTCFullYear() + 1, Number(diaMes[2]) - 1, Number(diaMes[1]), 12));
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

// Status declarado por palavra-chave. Negação simples ("não foi entregue")
// derruba "entregue".
export function lerStatus(textoNorm: string): string | undefined {
  if (/\bcancelad[oa]s?\b/.test(textoNorm)) return 'cancelada';
  const entregue = /\b(foi entregue|entregue|entregamos|entrega (foi )?realizada|ja entregou)\b/.test(textoNorm);
  const negado = /\b(nao|ainda nao)\s+(foi\s+)?(entregue|entregamos|entregou)\b/.test(textoNorm);
  if (entregue && !negado) return 'entregue';
  if (/\b(atrasad[oa]s?|atraso|atrasou)\b/.test(textoNorm)) return 'atrasada';
  if (/\b(em transito|a caminho|em rota|saiu para entrega|em viagem|na estrada|seguindo viagem|carregad[oa])\b/.test(textoNorm)) return 'em_transito';
  return undefined;
}

export function lerRespostaTransportadora(texto: string, hoje: string): LeituraResposta {
  const n = normalizarTexto(semCitacao(texto));
  const campos: CamposObservados = {};
  const status = lerStatus(n);
  if (status) campos.status = status;
  const data = lerData(n, hoje);
  if (data) campos.previsaoEntrega = data;
  const leitura: LeituraResposta = { campos };
  const peso = /\b(\d{1,6}(?:[.,]\d{1,3})?)\s*(kg|quilos?|kilos?)\b/.exec(n);
  if (peso) leitura.pesoKg = Number(peso[1]!.replace(',', '.'));
  const vol = /\b(\d{1,5})\s*(volumes?|vol\.?|caixas?|pacotes?)\b/.exec(n);
  if (vol) leitura.volumes = Number(vol[1]);
  const hora = /\b(?:ate|as|a partir das?)\s*(?:as\s*)?(\d{1,2})(?::|h)(\d{2})?\s*(?:h|hs|horas)?\b/.exec(n);
  if (hora && Number(hora[1]) <= 23) leitura.horaPrometida = `${hora[1]!.padStart(2, '0')}:${hora[2] ?? '00'}`;
  return leitura;
}

// Parser e extração concordam quando têm ao menos um campo em comum e
// nenhum campo em comum com valor diferente.
export function concordam(parser: CamposObservados, extraido: CamposObservados): boolean {
  const comuns = (Object.keys(parser) as Array<keyof CamposObservados>).filter((k) => extraido[k] !== undefined);
  if (comuns.length === 0) return false;
  return comuns.every((k) => String(parser[k]) === String(extraido[k]));
}

// Notas citadas no texto, fora da citação: chaves de 44 dígitos e números de
// nota ("NF 4821", "NF-e nº 000004821", "nota fiscal 4821"), sem zeros à
// esquerda. Serve ao e-mail espontâneo (spec 0020, RF3) e à conferência de
// que a resposta fala do pedido certo (bancada da 0019).
const RE_CHAVE = /\b\d{44}\b/g;
const RE_NUMERO_NOTA = /\b(?:nf-?e?|nota(?:\s+fiscal)?)\s*(?:n[º°o.]*\s*)?(\d{1,9})\b/gi;

export function notasCitadas(texto: string): { chaves: Set<string>; numeros: Set<string> } {
  const limpo = semCitacao(texto);
  const chaves = new Set(limpo.match(RE_CHAVE) ?? []);
  // Chave inteira não conta como número de nota solto.
  const semChaves = limpo.replace(RE_CHAVE, ' ');
  const numeros = new Set([...semChaves.matchAll(RE_NUMERO_NOTA)].map((m) => String(Number(m[1]))));
  return { chaves, numeros };
}

// A resposta cita uma nota que não é a do pedido: fala de outra carga, ou
// pode falar, e não entra sem revisão.
export function citaOutraNota(texto: string, pedidoId: string): boolean {
  const { chaves, numeros } = notasCitadas(texto);
  if ([...chaves].some((c) => c !== pedidoId)) return true;
  if (!/^\d{44}$/.test(pedidoId)) return numeros.size > 0;
  const numero = String(Number(pedidoId.slice(25, 34)));
  return [...numeros].some((n) => n !== numero);
}
