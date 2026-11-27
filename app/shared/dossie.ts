// Dossie legivel do caso (spec 0020, RF37-RF41): separa narrativa humana,
// integridade da cadeia e estado probatorio da entrega. Compartilhamento e
// somente leitura; token e dado sensivel nunca atravessam a fronteira.

import type { AcaoSetor, DecisaoOperacional } from './decisao.js';
import { verificarCadeia, type VerificacaoCadeia } from './chain.js';
import { estadoEntrega, type EstadoEntrega } from './entrega.js';
import { payloadPublico } from './comprovante.js';
import type { Caso, Evento } from './model.js';

export interface EventoDossie {
  seq: number;
  tipo: string;
  ts: string;
  hash: string;
  prevHash: string;
  resumo: string;
  payload?: Record<string, unknown>;
  payloadOmitido?: true;
}

export interface DossieCaso {
  caso: Caso;
  narrativa: string[];
  entrega: EstadoEntrega;
  integridade: {
    cadeia: VerificacaoCadeia;
    veracidade: 'nao_comprovada_pela_integridade';
    explicacao: string;
  };
  decisoes: DecisaoOperacional[];
  acoes: AcaoSetor[];
  trilha: EventoDossie[];
}

function contemChaveSensivel(valor: unknown): boolean {
  if (Array.isArray(valor)) return valor.some(contemChaveSensivel);
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>).some(([k, v]) => {
      const chave = k.toLowerCase();
      return ['token', 'segredo', 'senha', 'authorization'].some((sensivel) => chave.includes(sensivel)) || contemChaveSensivel(v);
    });
  }
  return false;
}

// Redacao estrutural: remove chaves secretas e reusa o filtro de contato do
// comprovante. Quando resta qualquer segredo, o payload inteiro e omitido —
// redacao parcial de hash não autoriza escrita e ainda vaza contexto.
export function payloadCompartilhavel(ev: Pick<Evento, 'tipo' | 'payload'>): Record<string, unknown> | null {
  if (!payloadPublico(ev) || contemChaveSensivel(ev.payload)) return null;
  return ev.payload;
}

function resumoEvento(ev: Evento): string {
  const p = ev.payload as { casoId?: unknown; motivo?: unknown; campo?: unknown; setor?: unknown };
  switch (ev.tipo) {
    case 'divergencia': return `Divergência registrada em ${String(p.campo ?? 'campo desconhecido')}.`;
    case 'pendencia_aberta': return `Pendência aberta: ${String(p.motivo ?? 'motivo desconhecido')}.`;
    case 'caso_atribuido': return 'Caso atribuído a um responsável.';
    case 'caso_resolvido': return 'Caso concluído.';
    case 'caso_reaberto': return 'Caso reaberto.';
    case 'caso_resposta_parceiro': return 'Resposta do parceiro registrada.';
    case 'decisao_registrada': return `Decisão humana registrada para ${String(p.setor ?? 'setor desconhecido')}.`;
    case 'acao_setor': return `Ação operacional criada para ${String(p.setor ?? 'setor desconhecido')}.`;
    case 'acao_ciencia': return 'Ciência da ação registrada.';
    case 'acao_concluida': return 'Ação concluída com evidência registrada quando exigida.';
    case 'comprovante_vinculado': return 'Comprovante válido vinculado ao caso.';
    default: return `Evento ${ev.tipo} registrado.`;
  }
}

export function montarDossie(input: {
  caso: Caso;
  eventos: Evento[];
  decisoes: DecisaoOperacional[];
  acoes: AcaoSetor[];
  compartilhado?: boolean;
}): DossieCaso {
  const trilha = input.eventos.map((ev) => {
    const payload = input.compartilhado ? payloadCompartilhavel(ev) : ev.payload;
    return {
      seq: ev.seq ?? 0,
      tipo: ev.tipo,
      ts: ev.ts,
      hash: ev.hash,
      prevHash: ev.prevHash,
      resumo: resumoEvento(ev),
      ...(payload ? { payload } : { payloadOmitido: true as const }),
    };
  });
  return {
    caso: input.caso,
    narrativa: trilha.filter((e) => ['divergencia', 'pendencia_aberta', 'caso_atribuido', 'caso_resolvido', 'caso_reaberto', 'decisao_registrada', 'acao_concluida', 'comprovante_vinculado'].includes(e.tipo)).map((e) => `${e.ts}: ${e.resumo}`),
    entrega: estadoEntrega(input.eventos, input.caso.id),
    integridade: {
      cadeia: verificarCadeia(input.eventos),
      veracidade: 'nao_comprovada_pela_integridade',
      explicacao: 'Hash e âncora comprovam que a trilha não foi alterada; não comprovam que a declaração era verdadeira.',
    },
    decisoes: input.decisoes,
    acoes: input.acoes,
    trilha,
  };
}
