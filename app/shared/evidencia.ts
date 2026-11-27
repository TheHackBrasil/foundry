// Resolucao probatoria de evidencias (spec 0020, revisao de aceite): um
// hash so vale como evidencia quando aponta para um documento que existe na
// cadeia do proprio pedido, no mesmo workspace. Hash arbitrario, documento
// de outro pedido ou evento derivado (ciencia, decisao, operador) nao sao
// evidencia. Para comprovante de entrega a regra aperta: declaracao nunca
// prova a si mesma — o documento precisa ser recebido (PDF de canhoto,
// planilha de entregas) e declarar status 'entregue'. Correcao fiscal,
// cancelamento, NF-e/CT-e e qualquer evento nao documental falham. O hash
// comprova integridade da trilha, nunca veracidade do conteudo.

import { TIPOS_DOCUMENTO, type CamposObservados, type Evento } from './model.js';

export const HASH_EVIDENCIA_RE = /^[0-9a-f]{64}$/;

export type ErroEvidencia = 'hash_invalido' | 'nao_encontrada' | 'nao_e_documento' | 'tipo_inadequado';

export type ResultadoEvidencia =
  | { ok: true; documento: Evento }
  | { ok: false; erro: ErroEvidencia };

const TIPOS_DOC = new Set<string>(TIPOS_DOCUMENTO);

export function eventoEDocumento(ev: Evento): boolean {
  return TIPOS_DOC.has(ev.tipo);
}

export function camposDoDocumento(ev: Evento): CamposObservados {
  return ((ev.payload as { campos?: CamposObservados }).campos ?? {}) as CamposObservados;
}

// Prova de entrega exige documento recebido que declare 'entregue'.
// 'status_declarado' fica de fora mesmo quando declara entrega: ele e a
// propria declaracao que o comprovante deve sustentar — a afirmacao nunca
// e a prova dela. NF-e, CT-e, carta de correcao e cancelamento tambem nao
// provam entrega: sao documentos fiscais, nao canhoto ou planilha de
// entregas recebida.
const TIPOS_PROVA_ENTREGA = new Set<Evento['tipo']>(['pdf', 'planilha']);

export function documentoComprovaEntrega(ev: Evento): boolean {
  if (!eventoEDocumento(ev) || !TIPOS_PROVA_ENTREGA.has(ev.tipo)) return false;
  return camposDoDocumento(ev).status === 'entregue';
}

// Resolve um hash de evidencia contra a trilha do pedido do caso. A trilha
// ja vem do workspace correto, entao hash de outro pedido ou workspace cai
// em 'nao_encontrada' — nao ha como atravessar fronteira por aqui.
export function resolverEvidencia(
  eventosDoPedido: readonly Evento[],
  hash: unknown,
  exigirProvaEntrega: boolean,
): ResultadoEvidencia {
  if (typeof hash !== 'string' || !HASH_EVIDENCIA_RE.test(hash)) return { ok: false, erro: 'hash_invalido' };
  const documento = eventosDoPedido.find((ev) => ev.hash === hash);
  if (!documento) return { ok: false, erro: 'nao_encontrada' };
  if (!eventoEDocumento(documento)) return { ok: false, erro: 'nao_e_documento' };
  if (exigirProvaEntrega && !documentoComprovaEntrega(documento)) return { ok: false, erro: 'tipo_inadequado' };
  return { ok: true, documento };
}

export function mensagemErroEvidencia(erro: ErroEvidencia): string {
  switch (erro) {
    case 'hash_invalido':
      return 'evidência inválida: informe a referência de um documento da operação';
    case 'nao_encontrada':
      return 'evidência não encontrada entre os documentos deste pedido';
    case 'nao_e_documento':
      return 'evidência não é um documento recebido; eventos internos não comprovam nada';
    case 'tipo_inadequado':
      return 'documento inadequado como comprovante de entrega: precisa ser documento recebido que declare a entrega';
  }
}

export interface DocumentoProbatorio {
  hash: string;
  seq: number;
  tipo: Evento['tipo'];
  fonte: string | null;
  ts: string;
  statusDeclarado: string | null;
  serveComprovanteEntrega: boolean;
}

// Visao de selecao da UI: nome/tipo/fonte/data, nunca os 64 caracteres como
// primeira superficie. O hash viaja porque e a referencia tecnica exata.
export function documentosProbatorios(eventosDoPedido: readonly Evento[]): DocumentoProbatorio[] {
  return eventosDoPedido.filter(eventoEDocumento).map((ev) => ({
    hash: ev.hash,
    seq: ev.seq ?? 0,
    tipo: ev.tipo,
    fonte: typeof (ev.payload as { fonte?: unknown }).fonte === 'string' ? String((ev.payload as { fonte?: unknown }).fonte) : null,
    ts: ev.ts,
    statusDeclarado: typeof camposDoDocumento(ev).status === 'string' ? String(camposDoDocumento(ev).status) : null,
    serveComprovanteEntrega: documentoComprovaEntrega(ev),
  }));
}
