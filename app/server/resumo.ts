// Resumo do dia do operador e aviso de exceção (spec 0019 RF11; spec 0020
// RF4, RF5 e RF7). O cálculo é uma projeção pura do ledger do workspace:
// alimenta o painel da página Operação, o e-mail diário ao analista e o
// aviso quando o operador escala. Nenhum texto de terceiro sai daqui: só
// contagens, códigos de motivo e o motivo curto que o próprio operador
// registrou (já sem e-mail ou telefone, `racionalSeguro`).

import type { Evento } from '../shared/model.js';
import { rotuloMotivoEscalada } from '../shared/rotulos-operador.js';

export { rotuloMotivoEscalada };

export const TIPOS_RESUMO = [
  'operador_assumiu',
  'operador_decidiu',
  'operador_encerrou',
  'contato_iniciado',
  'cobranca_enviada',
  'ligacao_concluida',
  'resposta_classificada',
  'status_declarado',
] as const;

// Motivos de encerramento que devolvem o caso ao analista.
export const MOTIVOS_ESCALADA: ReadonlySet<string> = new Set([
  'escalado_pelo_operador',
  'escada_esgotada',
  'politica',
  'contato_incerto',
  'contato_falhou',
  'sem_aprovacao',
  'optout',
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

export interface ResumoOperador {
  desde: string;
  casosAssumidos: number;
  decisoes: number;
  emails: number;
  ligacoes: number;
  ligacoesAtendidas: number;
  respostasLidas: number;
  declaracoesAutomaticas: number;
  coletasConcluidas: number;
  // Spec 0021 (RF8): casos que o operador fechou sozinho (coleta concluída
  // ou caso fechado pela fonte) — a base do custo por resolução.
  resolucoes: number;
  custoPorResolucaoBrl: number | null; // null quando nada foi resolvido
  escaladas: EscaladaResumo[];
  custoEstimadoBrl: number; // estimativa (A7): contato + IA
  ultimasDecisoes: DecisaoResumo[];
}

const texto = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : undefined);
const numero = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function calcularResumo(eventos: readonly Evento[], desde: string): ResumoOperador {
  const r: ResumoOperador = {
    desde,
    casosAssumidos: 0,
    decisoes: 0,
    emails: 0,
    ligacoes: 0,
    ligacoesAtendidas: 0,
    respostasLidas: 0,
    declaracoesAutomaticas: 0,
    coletasConcluidas: 0,
    resolucoes: 0,
    custoPorResolucaoBrl: null,
    escaladas: [],
    custoEstimadoBrl: 0,
    ultimasDecisoes: [],
  };
  for (const ev of eventos) {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    switch (ev.tipo) {
      case 'operador_assumiu':
        r.casosAssumidos += 1;
        break;
      case 'operador_decidiu':
        r.decisoes += 1;
        r.custoEstimadoBrl += numero(p['custoEstimadoBrl']);
        r.ultimasDecisoes.push({
          casoId: String(p['casoId'] ?? ''),
          acao: String(p['acao'] ?? ''),
          ...(texto(p['canal']) ? { canal: texto(p['canal'])! } : {}),
          ...(texto(p['racional']) ? { racional: texto(p['racional'])! } : {}),
          ts: ev.ts,
        });
        break;
      case 'contato_iniciado':
        r.custoEstimadoBrl += numero(p['custoEstimadoBrl']);
        if (p['canal'] === 'ligacao') r.ligacoes += 1;
        break;
      case 'cobranca_enviada':
        r.emails += 1;
        break;
      case 'ligacao_concluida':
        if (p['resultado'] === 'user_hangup' || p['resultado'] === 'agent_hangup') r.ligacoesAtendidas += 1;
        break;
      case 'resposta_classificada':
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
        else if (MOTIVOS_ESCALADA.has(motivo)) r.escaladas.push({ casoId: String(p['casoId'] ?? ''), pedidoId: ev.pedidoId, motivo, ts: ev.ts });
        // Resolução do operador (spec 0021, RF8): coleta fechada pela
        // escada ou o caso resolvido pela fonte enquanto ele trabalhava.
        // O que volta ao analista (MOTIVOS_ESCALADA) não é resolução.
        if (motivo === 'coleta_concluida' || motivo === 'caso_fechado') r.resolucoes += 1;
        break;
      }
    }
  }
  r.custoEstimadoBrl = Math.round(r.custoEstimadoBrl * 100) / 100;
  r.custoPorResolucaoBrl = r.resolucoes > 0 ? Math.round((r.custoEstimadoBrl / r.resolucoes) * 100) / 100 : null;
  r.ultimasDecisoes = r.ultimasDecisoes.slice(-10).reverse();
  return r;
}

// Meia-noite de hoje em São Paulo, em ISO.
export function inicioDoDiaSaoPaulo(agoraMs: number = Date.now()): string {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(agoraMs));
  return new Date(`${dia}T00:00:00-03:00`).toISOString();
}

const chaveCurta = (pedidoId: string): string => (pedidoId.length > 10 ? `${pedidoId.slice(0, 4)}…${pedidoId.slice(-6)}` : pedidoId);

export function textoResumoDiario(r: ResumoOperador, link: string): { assunto: string; corpo: string } {
  const linhas = [
    'Resumo do dia do operador do Forseti.',
    '',
    `Casos assumidos: ${r.casosAssumidos}`,
    `Decisões tomadas: ${r.decisoes}`,
    `E-mails de cobrança: ${r.emails} · Ligações: ${r.ligacoes} (atendidas: ${r.ligacoesAtendidas})`,
    `Respostas lidas: ${r.respostasLidas} · Declarações gravadas sem revisão: ${r.declaracoesAutomaticas}`,
    `Coletas concluídas: ${r.coletasConcluidas}`,
    `Custo estimado (contato e IA): R$ ${r.custoEstimadoBrl.toFixed(2)}`,
    ...(r.resolucoes > 0 ? [`Resoluções do operador: ${r.resolucoes} · Custo por resolução: R$ ${(r.custoPorResolucaoBrl ?? 0).toFixed(2)}`] : []),
    '',
    r.escaladas.length === 0 ? 'Nenhum caso precisou de você.' : `Precisam de você (${r.escaladas.length}):`,
    ...r.escaladas.map((e) => `- Pedido ${chaveCurta(e.pedidoId)}: ${rotuloMotivoEscalada(e.motivo)}`),
    '',
    `Abrir a Operação: ${link}`,
  ];
  return { assunto: `Forseti: resumo do operador (${r.escaladas.length} para você)`, corpo: linhas.join('\n') };
}

export interface AvisoExcecao {
  workspaceId: string;
  pedidoId: string;
  casoId?: string;
  motivo: string; // código: motivo de encerramento ou classe da resposta
}

export function textoAvisoExcecao(a: AvisoExcecao, link: string): { assunto: string; corpo: string } {
  return {
    assunto: `Forseti: o operador precisa de você no pedido ${chaveCurta(a.pedidoId)}`,
    corpo: [
      `O operador devolveu um caso para você: ${rotuloMotivoEscalada(a.motivo)}.`,
      '',
      `Pedido: ${chaveCurta(a.pedidoId)}`,
      ...(a.casoId ? [`Caso: ${a.casoId.split(':').pop()}`] : []),
      '',
      `Abrir a Operação: ${link}`,
    ].join('\n'),
  };
}

// Ponto único para emitir exceção (o pipeline e o fluxo chamam; o servidor
// registra quem envia o e-mail). Ouvinte que lança não derruba quem emitiu.
const ouvintes = new Set<(a: AvisoExcecao) => void>();

export function ouvirExcecoes(fn: (a: AvisoExcecao) => void): () => void {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

export function emitirExcecao(a: AvisoExcecao): void {
  for (const fn of ouvintes) {
    try {
      fn(a);
    } catch {
      // o caso já está escalado no ledger; o aviso é só conveniência
    }
  }
}
