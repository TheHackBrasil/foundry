// Filtro de compromisso (spec 0019, RF9). Antes de qualquer texto do agente
// sair (e-mail, WhatsApp ou roteiro de voz), a regra procura promessa de
// prazo, valor, pagamento, desconto, multa ou retorno. Achou, barra: o
// agente só coleta e reconcilia, quem promete é o analista. Regra e não IA,
// porque a trava não pode depender do mesmo modelo que escreveu o texto.

import { normalizarTexto } from './parser-resposta.js';

export const PADROES_COMPROMISSO: ReadonlyArray<{ motivo: string; re: RegExp }> = [
  { motivo: 'promessa', re: /\b(garanto|garantimos|prometo|prometemos|nos comprometemos|me comprometo|asseguro)\b/ },
  { motivo: 'pagamento', re: /\b(pagaremos|vamos pagar|faremos o pagamento|reembols\w*|ressarc\w*|indeniz\w*|estorn\w*)\b/ },
  { motivo: 'desconto', re: /\b(desconto|abatimento|bonifica\w*|credito de)\b/ },
  { motivo: 'multa', re: /\b(isent\w* d[ae] multa|retiramos a multa|perdoamos|nao cobraremos|nao vamos cobrar)\b/ },
  { motivo: 'prazo', re: /\b(novo prazo (e|sera)|prazo fica (para|ate)|prorroga\w*|estend\w* o prazo)\b/ },
  { motivo: 'retorno', re: /\b(retornaremos|ligaremos de volta|vamos retornar|entraremos em contato ate|um analista (retorna|vai retornar|ligara))\b/ },
];

export type ResultadoFiltro = { ok: true } | { ok: false; motivo: string };

export function filtrarCompromisso(texto: string): ResultadoFiltro {
  const n = normalizarTexto(texto);
  for (const p of PADROES_COMPROMISSO) {
    if (p.re.test(n)) return { ok: false, motivo: p.motivo };
  }
  return { ok: true };
}
