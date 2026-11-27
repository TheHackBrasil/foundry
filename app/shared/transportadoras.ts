// Transportadoras e viagens (spec 0020, RF29-RF36). Identidade forte usa
// identificador documental valido ou confirmacao humana; nome parecido nunca
// infere transportadora.

import type { CanalContato } from './model.js';

export interface Transportadora {
  id: string;
  workspaceId: string;
  nome: string;
  cnpj: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface ContatoTransportadora {
  id: number;
  transportadoraId: string;
  nome: string;
  canal: CanalContato;
  destino: string;
  fonte: 'manual' | 'documento' | 'seed';
  naoContatarIa: boolean;
}

export interface Viagem {
  id: string;
  workspaceId: string;
  transportadoraId: string;
  codigo: string;
  tipo: 'viagem' | 'romaneio';
  criadoEm: string;
}

// Solicitacao de posicao por viagem (spec 0020, RF33): uma mensagem logica
// cobre varias cargas da mesma viagem. Cada carga mantem cobranca propria;
// esta linha ancora a thread (message_id) e a tentativa do envio agrupado.
// 'encerrada' e terminal: toda carga ligada fechou e a viagem pode receber
// solicitacao nova. 'pendente_envio' cobre tanto SMTP ausente quanto falha
// de envio: o operador decide o reenvio, nunca retry cego.
export type StatusSolicitacaoViagem = 'pendente' | 'pendente_envio' | 'enviada' | 'erro_envio' | 'encerrada';

export interface SolicitacaoViagem {
  id: number;
  workspaceId: string;
  viagemId: string;
  status: StatusSolicitacaoViagem;
  messageId?: string;
  motivo?: string;
  // Envios confirmados: a proxima tentativa e tentativas + 1, derivacao que
  // torna o Message-ID deterministico para a mesma tentativa (anti-duplicata
  // no servidor de destino quando um envio cai no meio).
  tentativas: number;
  criadaEm: string;
  enviadaEm?: string;
}

export type ResultadoIdentidadeTransportadora =
  | { destino: 'vincular'; transportadoraId: string; motivo: 'cnpj_forte' | 'vinculo_confirmado' }
  | { destino: 'revisao'; motivo: 'identificador_ausente' | 'cnpj_invalido' | 'cnpj_ambiguo' | 'sem_candidato' }
  | { destino: 'criar_pendente'; motivo: 'cnpj_novo' };

export function normalizarCnpj(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const d = v.replace(/\D/g, '');
  return d.length === 14 ? d : null;
}

// Validacao completa de CNPJ, inclusive digitos verificadores.
export function cnpjValido(v: unknown): boolean {
  const cnpj = normalizarCnpj(v);
  if (!cnpj || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digito = (base: string, pesos: number[]): number => {
    const soma = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return (
    digito(cnpj, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(cnpj[12]) &&
    digito(cnpj, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(cnpj[13])
  );
}

// Decide o que fazer com o identificador do CT-e sem confundir emitente de
// NF-e com transportadora. A entrada ja deve vir de dados.transportadora.
export function decidirIdentidadeTransportadora(input: {
  cnpj: unknown;
  existentesPorCnpj: readonly Transportadora[];
  vinculoConfirmadoId?: string | null;
}): ResultadoIdentidadeTransportadora {
  if (input.vinculoConfirmadoId) {
    return { destino: 'vincular', transportadoraId: input.vinculoConfirmadoId, motivo: 'vinculo_confirmado' };
  }
  const bruto = normalizarCnpj(input.cnpj);
  if (!bruto) return { destino: 'revisao', motivo: input.cnpj ? 'cnpj_invalido' : 'identificador_ausente' };
  if (!cnpjValido(bruto)) return { destino: 'revisao', motivo: 'cnpj_invalido' };
  if (input.existentesPorCnpj.length > 1) return { destino: 'revisao', motivo: 'cnpj_ambiguo' };
  if (input.existentesPorCnpj.length === 1) {
    return { destino: 'vincular', transportadoraId: input.existentesPorCnpj[0]!.id, motivo: 'cnpj_forte' };
  }
  return { destino: 'criar_pendente', motivo: 'cnpj_novo' };
}

export type ResultadoMatchingResposta =
  | { destino: 'aplicar'; pedidoId: string; viagemId: string | null; referencia: string }
  | { destino: 'revisao'; motivo: 'sem_referencia_forte' | 'referencia_ambigua' | 'fora_do_workspace' };

// Matching forte: cada referencia precisa apontar para exatamente uma carga
// do mesmo workspace. Uma referencia que casa duas cargas nunca e aplicada.
export function casarRespostaTransportadora(input: {
  workspaceId: string;
  referencias: readonly string[];
  cargas: readonly { referencia: string; pedidoId: string; viagemId: string | null; workspaceId: string }[];
}): ResultadoMatchingResposta {
  const fortes = input.referencias.filter((r) => r.startsWith('msgid:') || r.startsWith('chave:') || r.startsWith('viagem:'));
  if (fortes.length === 0) return { destino: 'revisao', motivo: 'sem_referencia_forte' };
  const encontradas = new Map<string, { pedidoId: string; viagemId: string | null }>();
  for (const ref of fortes) {
    const alvos = input.cargas.filter((c) => c.referencia === ref);
    if (alvos.some((c) => c.workspaceId !== input.workspaceId)) return { destino: 'revisao', motivo: 'fora_do_workspace' };
    if (alvos.length !== 1) return { destino: 'revisao', motivo: 'referencia_ambigua' };
    const alvo = alvos[0]!;
    const chave = `${alvo.pedidoId}\n${alvo.viagemId ?? ''}`;
    if (!encontradas.has(chave)) encontradas.set(chave, { pedidoId: alvo.pedidoId, viagemId: alvo.viagemId });
  }
  if (encontradas.size !== 1) return { destino: 'revisao', motivo: 'referencia_ambigua' };
  const alvo = [...encontradas.values()][0];
  if (!alvo) return { destino: 'revisao', motivo: 'referencia_ambigua' };
  return { destino: 'aplicar', pedidoId: alvo.pedidoId, viagemId: alvo.viagemId, referencia: fortes[0]! };
}
