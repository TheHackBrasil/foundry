// Resumo do operador (spec 0032, RF5; origem Gui server/resumo.ts). Projecao
// pura do ledger do workspace alimenta o endpoint tipado; nenhum texto de
// terceiro sai daqui: so contagens, codigos de motivo e o motivo curto que
// o proprio operador registrou. Custo ausente nunca vira zero: sem nenhum
// evento com custo, custoEstimadoBrl e null e custoPorResolucaoBrl e null
// quando nada foi resolvido.

import type { Evento } from '../shared/model.js';

export const TIPOS_RESUMO = [
  'operador_assumiu',
  'operador_decidiu',
  'operador_encerrou',
  'contato_iniciado',
  'cobranca_enviada',
  'ligacao_concluida',
  'resposta_cobranca',
  'status_declarado',
] as const;

// Motivos de encerramento que devolvem o caso ao analista (taxonomia da
// escada da base). caso_fechado e resolucao, nao escalada.
export const MOTIVOS_ESCALADA: ReadonlySet<string> = new Set([
  'escada_esgotada',
  'politica',
  'contato_incerto',
  'contato_falhou',
  'sem_aprovacao',
  'optout',
  'plano_ausente',
  'plano_recusado',
]);

export interface DecisaoResumo {
  casoId: string;
  acao: string;
  canal?: string;
  racional?: string;
  ts: string;
}

export interface EscaladaResumo {
  casoId: string;
  pedidoId: string;
  motivo: string;
  ts: string;
}

// Fronteira declarada da projecao (contrato secao 7): o resumo cobre so a
// trilha do operador legado — os TIPOS_RESUMO do ledger de pedidos. Os
// efeitos dos mandatos autonomos (spec 0024) vivem no MandateStore, fora
// deste ledger, e nao entram nestas contagens. A UI rotula a fronteira
// com `rotulo` em vez de somar os dois mundos ou fingir cobertura total.
export interface EscopoResumo {
  cobertura: 'trilha_operador_legada';
  excluidos: readonly ['mandatos'];
  rotulo: string;
}

export const ESCOPO_RESUMO: EscopoResumo = {
  cobertura: 'trilha_operador_legada',
  excluidos: ['mandatos'],
  rotulo: 'Cobrança tradicional do período; decisões e efeitos de mandato ficam fora destas contagens.',
};

export interface ResumoOperador {
  desde: string;
  escopo: EscopoResumo;
  casosAssumidos: number;
  decisoes: number;
  emails: number;
  ligacoes: number;
  ligacoesAtendidas: number;
  respostasLidas: number;
  declaracoesAutomaticas: number;
  // Casos encerrados por coleta_concluida: o objetivo da escada foi
  // cumprido. caso_fechado conta em resolucoes, nao aqui.
  coletasConcluidas: number;
  // Casos que o operador fechou sozinho (coleta concluida ou caso fechado
  // pela fonte) — a base do custo por resolucao.
  resolucoes: number;
  custoEstimadoBrl: number | null; // null quando nenhum evento trouxe custo
  custoParcial: boolean; // parte dos eventos com custo, parte sem
  custoPorResolucaoBrl: number | null; // null quando nada foi resolvido
  escaladas: EscaladaResumo[];
  ultimasDecisoes: DecisaoResumo[];
}

const texto = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : undefined);
const numero = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function calcularResumo(eventos: readonly Evento[], desde: string): ResumoOperador {
  const r: ResumoOperador = {
    desde,
    escopo: ESCOPO_RESUMO,
    casosAssumidos: 0,
    decisoes: 0,
    emails: 0,
    ligacoes: 0,
    ligacoesAtendidas: 0,
    respostasLidas: 0,
    declaracoesAutomaticas: 0,
    coletasConcluidas: 0,
    resolucoes: 0,
    custoEstimadoBrl: null,
    custoParcial: false,
    custoPorResolucaoBrl: null,
    escaladas: [],
    ultimasDecisoes: [],
  };
  // Custo: conta eventos que trazem custoEstimadoBrl finito e os que nao
  // trazem. Mistura marca custoParcial; sem nenhum, o total fica null.
  let soma = 0;
  let comCusto = 0;
  let semCusto = 0;
  const acumularCusto = (v: unknown): void => {
    const n = numero(v);
    if (n === undefined) semCusto += 1;
    else {
      comCusto += 1;
      soma += n;
    }
  };
  for (const ev of eventos) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    // Efeito mandatado gravado no ledger carrega mandatoId/versaoMandato.
    // Ele pertence a projecao do MandateStore, nao a trilha legada coberta
    // por este resumo; contar aqui inflaria custo parcial e contadores.
    if (typeof p['mandatoId'] === 'string' && p['mandatoId'] !== '') continue;
    switch (ev.tipo) {
      case 'operador_assumiu':
        r.casosAssumidos += 1;
        break;
      case 'operador_decidiu':
        r.decisoes += 1;
        acumularCusto(p['custoEstimadoBrl']);
        r.ultimasDecisoes.push({
          casoId: String(p['casoId'] ?? ''),
          acao: String(p['acao'] ?? ''),
          ...(texto(p['canal']) ? { canal: texto(p['canal'])! } : {}),
          ...(texto(p['racional']) ? { racional: texto(p['racional'])! } : {}),
          ts: ev.ts,
        });
        break;
      case 'contato_iniciado':
        acumularCusto(p['custoEstimadoBrl']);
        if (p['canal'] === 'ligacao') r.ligacoes += 1;
        break;
      case 'cobranca_enviada':
        r.emails += 1;
        break;
      case 'ligacao_concluida':
        if (p['resultado'] === 'user_hangup' || p['resultado'] === 'agent_hangup') r.ligacoesAtendidas += 1;
        break;
      case 'resposta_cobranca':
        r.respostasLidas += 1;
        break;
      case 'status_declarado': {
        const dados = (p['dados'] ?? {}) as Record<string, unknown>;
        if (dados['confiancaComposta'] === 'forte') r.declaracoesAutomaticas += 1;
        break;
      }
      case 'operador_encerrou': {
        const motivo = String(p['motivo'] ?? '');
        if (motivo === 'coleta_concluida') r.coletasConcluidas += 1;
        if (MOTIVOS_ESCALADA.has(motivo)) {
          r.escaladas.push({ casoId: String(p['casoId'] ?? ''), pedidoId: ev.pedidoId, motivo, ts: ev.ts });
        }
        // Resolucao do operador: coleta fechada pela escada ou o caso
        // resolvido pela fonte enquanto ele trabalhava.
        if (motivo === 'coleta_concluida' || motivo === 'caso_fechado') r.resolucoes += 1;
        break;
      }
    }
  }
  if (comCusto > 0) r.custoEstimadoBrl = Math.round(soma * 100) / 100;
  r.custoParcial = comCusto > 0 && semCusto > 0;
  r.custoPorResolucaoBrl = r.resolucoes > 0 && r.custoEstimadoBrl !== null ? Math.round((r.custoEstimadoBrl / r.resolucoes) * 100) / 100 : null;
  r.ultimasDecisoes = r.ultimasDecisoes.slice(-10).reverse();
  return r;
}

// Meia-noite de hoje em Sao Paulo, em ISO.
export function inicioDoDiaSaoPaulo(agoraMs: number = Date.now()): string {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(agoraMs));
  return new Date(`${dia}T00:00:00-03:00`).toISOString();
}
