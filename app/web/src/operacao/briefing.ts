// Briefing do operador (padrao "anticipation"): o resumo do dia vira uma
// sequencia curta estilo stories — a capa, o que o operador fez enquanto a
// pessoa estava fora, o que voltou para ela, o que ele resolveu e o convite
// para perguntar ao assistente. Compositor deterministico sobre
// ResumoOperador, sem LLM, espelhando o padrao de insights.ts (spec 0016).

import type { ResumoOperador } from './api.ts';
import { narrarDecisao } from './operador.ts';
import { rotuloMotivoEscalada } from '../../../shared/rotulos-operador.ts';

export type TipoSlide = 'capa' | 'atividade' | 'para_voce' | 'decisoes' | 'resolucao' | 'cta';

export interface LinhaBriefing {
  texto: string;
  meta?: string;
  casoId?: string;
}

export interface NumeroBriefing {
  rotulo: string;
  valor: string;
  ajuda?: string;
}

export interface SlideBriefing {
  id: string;
  tipo: TipoSlide;
  kicker?: string;
  titulo: string;
  texto?: string;
  linhas?: LinhaBriefing[];
  numeros?: NumeroBriefing[];
}

const FUSO = 'America/Sao_Paulo';

export const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const horaDe = (ts: string): string =>
  new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO });
const chaveCurta = (p: string): string => (p.length > 10 ? `…${p.slice(-6)}` : p);

// "sexta-feira, 28 de novembro": a data do briefing no fuso da operacao.
export function dataLonga(d: Date): string {
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: FUSO });
}

// "ha 3 h" / "ha 25 min": a atualizacao do resumo no topo do slide, como o
// "updated 15 hours ago" do padrao. Menos de um minuto vira "agora".
export function haQuanto(ts: string, agora: Date): string {
  const ms = Math.max(0, agora.getTime() - new Date(ts).getTime());
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

function slideAtividade(r: ResumoOperador): SlideBriefing {
  const numeros: NumeroBriefing[] = [
    { rotulo: 'casos assumidos', valor: String(r.casosAssumidos) },
    { rotulo: 'decisões tomadas', valor: String(r.decisoes) },
    { rotulo: 'e-mails enviados', valor: String(r.emails) },
    {
      rotulo: 'ligações feitas',
      valor: String(r.ligacoes),
      ajuda: `${r.ligacoesAtendidas} atendida(s)`,
    },
    {
      rotulo: 'respostas lidas',
      valor: String(r.respostasLidas),
      ajuda: `${r.declaracoesAutomaticas} gravada(s) sem revisão`,
    },
    { rotulo: 'coletas concluídas', valor: String(r.coletasConcluidas) },
  ].filter((n) => n.valor !== '0' || n.rotulo === 'decisões tomadas');
  return {
    id: 'atividade',
    tipo: 'atividade',
    kicker: 'Enquanto você estava fora',
    titulo: `${r.decisoes} decisão(ões) em ${r.casosAssumidos} caso(s)`,
    numeros,
  };
}

function slideParaVoce(r: ResumoOperador): SlideBriefing {
  const linhas: LinhaBriefing[] = r.escaladas.slice(0, 5).map((e) => ({
    texto: `Pedido ${chaveCurta(e.pedidoId)}: ${rotuloMotivoEscalada(e.motivo)}`,
    meta: horaDe(e.ts),
    ...(e.casoId ? { casoId: e.casoId } : {}),
  }));
  const extra = r.escaladas.length - linhas.length;
  return {
    id: 'para_voce',
    tipo: 'para_voce',
    kicker: 'Precisa de você',
    titulo: `${r.escaladas.length} caso(s) voltaram para o analista`,
    texto: extra > 0 ? `e mais ${extra} na fila da Operação.` : undefined,
    linhas,
  };
}

function slideDecisoes(r: ResumoOperador): SlideBriefing {
  const linhas: LinhaBriefing[] = r.ultimasDecisoes.slice(0, 4).map((d) => ({
    texto: narrarDecisao({ acao: d.acao, canal: d.canal, racional: d.racional }),
    meta: horaDe(d.ts),
    ...(d.casoId ? { casoId: d.casoId } : {}),
  }));
  return {
    id: 'decisoes',
    tipo: 'decisoes',
    kicker: 'Como eu decidi',
    titulo: 'Cada passo saiu com o motivo',
    linhas,
  };
}

function slideResolucao(r: ResumoOperador): SlideBriefing {
  const numeros: NumeroBriefing[] = [
    { rotulo: 'casos resolvidos sem pessoa', valor: String(r.resolucoes) },
    {
      rotulo: 'custo por resolução',
      valor: r.custoPorResolucaoBrl === null ? '—' : brl(r.custoPorResolucaoBrl),
      ajuda: `custo estimado do dia: ${brl(r.custoEstimadoBrl)}`,
    },
  ];
  return {
    id: 'resolucao',
    tipo: 'resolucao',
    kicker: 'O que fechou',
    titulo: `${r.resolucoes} caso(s) resolvidos sozinho`,
    numeros,
  };
}

// Ordem fixa da apresentacao: capa sempre, atividade quando ha trabalho,
// para_voce so quando ha escalada, decisoes quando ha narrativa, resolucao
// quando fechou algo, cta sempre por ultimo. Sem atividade nenhuma, o
// briefing nem abre (quem chama decide pelo tamanho da sequencia).
export function comporSlidesBriefing(r: ResumoOperador): SlideBriefing[] {
  const slides: SlideBriefing[] = [
    { id: 'capa', tipo: 'capa', titulo: 'Seu briefing do operador' },
  ];
  const temTrabalho = r.decisoes > 0 || r.casosAssumidos > 0 || r.respostasLidas > 0;
  if (temTrabalho) slides.push(slideAtividade(r));
  if (r.escaladas.length > 0) slides.push(slideParaVoce(r));
  if (r.ultimasDecisoes.length > 0) slides.push(slideDecisoes(r));
  if (r.resolucoes > 0) slides.push(slideResolucao(r));
  slides.push({
    id: 'cta',
    tipo: 'cta',
    titulo: 'Quer saber mais?',
    texto: 'Pergunte ao assistente o que o operador fez, por que decidiu assim e o que falta.',
  });
  return slides;
}

// O briefing so vale abrir quando ha o que contar: trabalho do dia ou algo
// voltando para a pessoa. Resumo zerado = sem overlay.
export function briefingTemConteudo(r: ResumoOperador): boolean {
  return r.decisoes > 0 || r.casosAssumidos > 0 || r.escaladas.length > 0 || r.resolucoes > 0 || r.respostasLidas > 0;
}
