// Briefing do operador (spec 0032, RF5 — padrão "anticipation"): o resumo
// do dia vira uma sequência curta estilo stories — a capa, o que o
// operador fez enquanto a pessoa estava fora, o que voltou para ela, as
// decisões narradas, o que fechou e o convite ao assistente. Compositor
// determinístico sobre ResumoOperador, sem LLM, espelhando o padrão de
// insights.ts (spec 0016). Só abre por ação explícita — nunca sozinho.

import type { ResumoOperador } from './api.ts';
import { narrarDecisao, rotuloMotivoEscalada } from './operador.ts';

export type TipoSlide = 'capa' | 'atividade' | 'fila' | 'decisoes' | 'resolucao' | 'cta';

export interface LinhaBriefing {
  // Chave estável do item na lista (nunca o índice do array).
  chave: string;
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

// Mesmo helper local dos outros módulos (useTorre, mandato): sem "(s)".
const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

export const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const horaDe = (ts: string): string =>
  new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO });
const chaveCurta = (p: string): string => (p.length > 10 ? `…${p.slice(-6)}` : p);

// "sexta-feira, 28 de novembro": a data do briefing no fuso da operação.
export function dataLonga(d: Date): string {
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: FUSO });
}

// "há 3 h" / "há 25 min": a atualização do resumo no topo do slide, como o
// "updated 15 hours ago" do padrão. Menos de um minuto vira "agora".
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
      ajuda: plural(r.ligacoesAtendidas, 'atendida', 'atendidas'),
    },
    {
      rotulo: 'respostas lidas',
      valor: String(r.respostasLidas),
      ajuda: plural(r.declaracoesAutomaticas, 'gravada sem revisão', 'gravadas sem revisão'),
    },
    { rotulo: 'coletas concluídas', valor: String(r.coletasConcluidas) },
  ].filter((n) => n.valor !== '0' || n.rotulo === 'decisões tomadas');
  return {
    id: 'atividade',
    tipo: 'atividade',
    kicker: 'Enquanto você estava fora',
    titulo: `${plural(r.decisoes, 'decisão', 'decisões')} em ${plural(r.casosAssumidos, 'caso', 'casos')}`,
    numeros,
  };
}

function slideFila(r: ResumoOperador): SlideBriefing {
  const linhas: LinhaBriefing[] = r.escaladas.slice(0, 5).map((e) => ({
    chave: `${e.pedidoId}:${e.ts}`,
    texto: `Pedido ${chaveCurta(e.pedidoId)}: ${rotuloMotivoEscalada(e.motivo)}`,
    meta: horaDe(e.ts),
    ...(e.casoId ? { casoId: e.casoId } : {}),
  }));
  const extra = r.escaladas.length - linhas.length;
  return {
    id: 'fila',
    tipo: 'fila',
    kicker: 'Precisa de você',
    titulo: `${plural(r.escaladas.length, 'caso voltou', 'casos voltaram')} para o analista`,
    texto: extra > 0 ? `e mais ${extra} na fila da Operação.` : undefined,
    linhas,
  };
}

function slideDecisoes(r: ResumoOperador): SlideBriefing {
  const linhas: LinhaBriefing[] = r.ultimasDecisoes.slice(0, 4).map((d) => ({
    chave: `${d.casoId}:${d.acao}:${d.ts}`,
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

// O resumo conta resoluções, não prova ausência de intervenção: "casos
// resolvidos" é o que o dado diz. Custo desconhecido sai "indisponível"
// (nunca zero nem undefined); parcial sai rotulado; zero medido aparece
// como zero porque foi medido.
function custoDoDiaRotulo(r: ResumoOperador): string {
  if (r.custoEstimadoBrl === null) return 'custo do dia: indisponível';
  if (r.custoParcial) return `custo parcial do dia: ${brl(r.custoEstimadoBrl)}`;
  return `custo estimado do dia: ${brl(r.custoEstimadoBrl)}`;
}

function slideResolucao(r: ResumoOperador): SlideBriefing {
  const numeros: NumeroBriefing[] = [
    { rotulo: 'casos resolvidos', valor: String(r.resolucoes) },
    {
      rotulo: 'custo por resolução',
      valor: r.custoPorResolucaoBrl === null ? '—' : brl(r.custoPorResolucaoBrl),
      ajuda: custoDoDiaRotulo(r),
    },
  ];
  return {
    id: 'resolucao',
    tipo: 'resolucao',
    kicker: 'O que fechou',
    titulo: plural(r.resolucoes, 'caso resolvido', 'casos resolvidos'),
    numeros,
  };
}

// Fronteira declarada do resumo (contrato 0032): o servidor manda o
// `rotulo` pronto quando a cobertura é só a trilha legada — a tela exibe
// a frase dele na capa em vez de somar mundos que não mede. Sem o campo
// (servidor anterior ao contrato), nada é afirmado sobre cobertura.
export function rotuloEscopo(r: ResumoOperador): string | undefined {
  const rotulo = r.escopo?.rotulo?.trim();
  return rotulo ? rotulo : undefined;
}

// Ordem fixa da apresentação: capa sempre, atividade quando há trabalho,
// fila só quando há escalada, decisões quando há narrativa, resolução
// quando fechou algo, cta sempre por último. Dia zerado mostra a capa com
// estado honesto — quem abre por ação explícita merece resposta, não silêncio.
export function comporSlidesBriefing(r: ResumoOperador): SlideBriefing[] {
  const slides: SlideBriefing[] = [
    {
      id: 'capa',
      tipo: 'capa',
      titulo: 'Seu briefing do operador',
      ...(rotuloEscopo(r) ? { texto: rotuloEscopo(r)! } : {}),
    },
  ];
  const temTrabalho = r.decisoes > 0 || r.casosAssumidos > 0 || r.respostasLidas > 0;
  if (temTrabalho) slides.push(slideAtividade(r));
  if (r.escaladas.length > 0) slides.push(slideFila(r));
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

// O dia sem trabalho ainda conta algo (capa + convite); quem decidir por
// esconder o convite usa este predicado.
export function briefingTemConteudo(r: ResumoOperador): boolean {
  return r.decisoes > 0 || r.casosAssumidos > 0 || r.escaladas.length > 0 || r.resolucoes > 0 || r.respostasLidas > 0;
}
