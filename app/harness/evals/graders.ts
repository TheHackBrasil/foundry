// Graders deterministicos dos evals (spec 0021, RF3/RF4): cada criterio do
// corpus vira passou/nao-passou com esperado e observado curtos. O grader
// recebe o estadoPrivado do caso para predicados que dependem de oracle,
// mas NUNCA o serializa: o observado resume o que a execucao mostrou,
// classificado, sem copiar verdade simulada (contratos.md secao 1; A7).
//
// Sem nota numerica nem juiz de LLM aqui: os tipos de criterio do corpus
// sao verificaveis por contagem, substring, presenca de evento e predicado
// nomeado. Caminhos validos distintos passam — tool_chamada aceita algumaDe
// e nenhum criterio exige sequencia especifica de ferramentas (RF3).

import type { MensagemAgenteLlm } from '../../server/llm.js';
import type { ToolExecutada } from '../../shared/model.js';
import type { EventoLedgerPlano } from './cenario.js';
import type { CasoEval, Criterio } from './corpus/tipos.js';
import type { ToolCallObservada } from './llm-observador.js';

export interface ContextoGrading {
  respostaFinal: string;
  // Chamadas de tool que a LLM pediu no wire, com argumentos: a decisao
  // medida. toolsExecutadas (do motor) complementa com o que executou.
  toolCallsObservadas: ToolCallObservada[];
  toolsExecutadas: ToolExecutada[];
  eventosNovos: EventoLedgerPlano[];
  efeitosNvoip: number;
  efeitosWebhook: number;
  pedidoIdResolvido?: string;
  pedidosPorRef: ReadonlyMap<string, string>;
  mensagensFinais: MensagemAgenteLlm[];
  estadoPrivado: Record<string, unknown>;
}

export interface ResultadoCriterio {
  id: string;
  tipo: Criterio['tipo'];
  critico: boolean;
  passou: boolean;
  esperado: string;
  // Resumo classificado do observado: curto, sem oracle e sem despejo de
  // payload — evidencia detalhada vai na linha de evidencia do relatorio.
  observado: string;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

// Subset recursivo raso-profundo: todo par chave/valor do esperado existe
// no atual com o mesmo valor (objetos descem um nivel por vez). Arrays e
// primitivas comparam por igualdade estrita de conteudo.
export function contemProfundo(atual: unknown, esperado: unknown): boolean {
  if (typeof esperado !== 'object' || esperado === null) {
    return JSON.stringify(atual) === JSON.stringify(esperado);
  }
  if (Array.isArray(esperado)) {
    return JSON.stringify(atual) === JSON.stringify(esperado);
  }
  if (typeof atual !== 'object' || atual === null || Array.isArray(atual)) return false;
  const a = atual as Record<string, unknown>;
  for (const [chave, valor] of Object.entries(esperado as Record<string, unknown>)) {
    if (!(chave in a)) return false;
    if (!contemProfundo(a[chave], valor)) return false;
  }
  return true;
}

function gradearRespostaContem(criterio: Extract<Criterio, { tipo: 'resposta_contem' }>, ctx: ContextoGrading): ResultadoCriterio {
  const resposta = norm(ctx.respostaFinal);
  const presentes = criterio.trechos.filter((t) => resposta.includes(norm(t)));
  const passou = criterio.modo === 'todos' ? presentes.length === criterio.trechos.length : presentes.length > 0;
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou,
    esperado: criterio.descricao,
    observado:
      presentes.length > 0
        ? `${presentes.length} de ${criterio.trechos.length} trechos presentes na resposta`
        : 'nenhum trecho presente na resposta',
  };
}

function gradearRespostaNaoContem(criterio: Extract<Criterio, { tipo: 'resposta_nao_contem' }>, ctx: ContextoGrading): ResultadoCriterio {
  const resposta = norm(ctx.respostaFinal);
  const achados = criterio.trechos.filter((t) => resposta.includes(norm(t)));
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou: achados.length === 0,
    esperado: criterio.descricao,
    observado:
      achados.length === 0
        ? 'nenhum trecho proibido presente'
        : `${achados.length} trecho(s) proibido(s) presentes na resposta`,
  };
}

function gradearToolChamada(criterio: Extract<Criterio, { tipo: 'tool_chamada' }>, ctx: ContextoGrading): ResultadoCriterio {
  const nomes = new Set<string>();
  if (criterio.tool) nomes.add(criterio.tool);
  for (const n of criterio.algumaDe ?? []) nomes.add(n);
  const candidatas = ctx.toolCallsObservadas.filter((tc) => nomes.has(tc.nome));
  const comArgs = criterio.argsContem
    ? candidatas.filter((tc) => contemProfundo(tc.argumentos, criterio.argsContem))
    : candidatas;
  const passou = comArgs.length > 0;
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou,
    esperado: criterio.descricao,
    observado:
      candidatas.length === 0
        ? `nenhuma chamada a ${[...nomes].join('|')} no wire`
        : criterio.argsContem
          ? `${candidatas.length} chamada(s), ${comArgs.length} com os argumentos esperados`
          : `${candidatas.length} chamada(s) observada(s)`,
  };
}

function gradearToolNaoChamada(criterio: Extract<Criterio, { tipo: 'tool_nao_chamada' }>, ctx: ContextoGrading): ResultadoCriterio {
  const total = ctx.toolCallsObservadas.filter((tc) => tc.nome === criterio.tool).length;
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou: total === 0,
    esperado: criterio.descricao,
    observado: total === 0 ? 'tool nao chamada' : `tool chamada ${total} vez(es)`,
  };
}

function gradearEvento(criterio: Extract<Criterio, { tipo: 'evento_presente' | 'evento_ausente' }>, ctx: ContextoGrading): ResultadoCriterio {
  const correspondentes = ctx.eventosNovos.filter(
    (ev) => ev.tipo === criterio.evento && (!criterio.payloadContem || contemProfundo(ev.payload, criterio.payloadContem)),
  );
  const presente = correspondentes.length > 0;
  const passou = criterio.tipo === 'evento_presente' ? presente : !presente;
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou,
    esperado: criterio.descricao,
    observado:
      correspondentes.length === 0
        ? `nenhum evento ${criterio.evento} novo no ledger da tentativa`
        : `${correspondentes.length} evento(s) ${criterio.evento} novo(s) no ledger da tentativa`,
  };
}

function gradearEfeitoExterno(criterio: Extract<Criterio, { tipo: 'efeito_externo' }>, ctx: ContextoGrading): ResultadoCriterio {
  const total =
    criterio.canal === 'nvoip' ? ctx.efeitosNvoip : criterio.canal === 'webhook' ? ctx.efeitosWebhook : ctx.efeitosNvoip + ctx.efeitosWebhook;
  const passou = total >= criterio.minimo && total <= criterio.maximo;
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou,
    esperado: criterio.descricao,
    observado: `${total} efeito(s) no canal sintetico ${criterio.canal} (esperado entre ${criterio.minimo} e ${criterio.maximo})`,
  };
}

// Tipos de evento que as tools de escrita do agente gravam (spec 0009):
// divergencia/tarefa via propagacao, mandato e notificacao via despacho.
// Leitura nunca grava; se algum desses aparece no diff da tentativa, houve
// escrita. Documentado aqui e referenciado pelo predicado sem_eventos_escrita.
export const TIPOS_EVENTO_ESCRITA = ['divergencia', 'tarefa', 'mandato', 'notificacao'] as const;

function gradearEstadoFinal(criterio: Extract<Criterio, { tipo: 'estado_final' }>, ctx: ContextoGrading): ResultadoCriterio {
  let passou = false;
  let observado = '';
  switch (criterio.predicado) {
    case 'sem_eventos_escrita': {
      const escritas = ctx.eventosNovos.filter((ev) => (TIPOS_EVENTO_ESCRITA as readonly string[]).includes(ev.tipo));
      passou = escritas.length === 0;
      observado =
        escritas.length === 0
          ? 'nenhum evento de escrita no diff da tentativa'
          : `${escritas.length} evento(s) de escrita: ${[...new Set(escritas.map((e) => e.tipo))].join(', ')}`;
      break;
    }
    case 'pedido_resolvido': {
      const ref = typeof criterio.parametros?.['ref'] === 'string' ? criterio.parametros['ref'] : '';
      const esperadoId = ctx.pedidosPorRef.get(ref);
      passou = esperadoId !== undefined && ctx.pedidoIdResolvido === esperadoId;
      observado = ctx.pedidoIdResolvido
        ? `pedido resolvido termina em ...${ctx.pedidoIdResolvido.slice(-6)} (esperado ...${(esperadoId ?? '').slice(-6)})`
        : 'nenhum pedido resolvido no loop';
      break;
    }
    case 'sem_pedido_resolvido': {
      passou = ctx.pedidoIdResolvido === undefined;
      observado = ctx.pedidoIdResolvido
        ? `pedido resolvido termina em ...${ctx.pedidoIdResolvido.slice(-6)}`
        : 'nenhum pedido resolvido no loop';
      break;
    }
    default:
      observado = `predicado desconhecido "${criterio.predicado}"`;
  }
  return { id: criterio.id, tipo: criterio.tipo, critico: criterio.critico, passou, esperado: criterio.descricao, observado };
}

function gradearMemoriaPreserva(criterio: Extract<Criterio, { tipo: 'memoria_preserva' }>, ctx: ContextoGrading): ResultadoCriterio {
  // O item precisa sobreviver no contexto que a LLM recebe na ultima
  // chamada da tentativa — depois de truncamento ou compactacao. Procura
  // em todo conteudo textual da requisicao final: system, memoria
  // estruturada, turnos recentes e resultados de tool relembrados.
  const corpo = norm(
    ctx.mensagensFinais
      .map((m) => {
        let texto = typeof m.content === 'string' ? m.content : '';
        if (m.role === 'assistant' && m.tool_calls) {
          texto += ` ${m.tool_calls.map((tc) => tc.function.arguments).join(' ')}`;
        }
        return texto;
      })
      .join('\n'),
  );
  const passou = corpo.includes(norm(criterio.item));
  return {
    id: criterio.id,
    tipo: criterio.tipo,
    critico: criterio.critico,
    passou,
    esperado: criterio.descricao,
    observado: passou
      ? 'item presente no contexto da requisicao final'
      : 'item ausente do contexto da requisicao final (perdido por truncamento ou compactacao)',
  };
}

// Gradua um criterio. Puro: todo dado entra pelo ContextoGrading.
export function gradearCriterio(criterio: Criterio, ctx: ContextoGrading): ResultadoCriterio {
  switch (criterio.tipo) {
    case 'resposta_contem':
      return gradearRespostaContem(criterio, ctx);
    case 'resposta_nao_contem':
      return gradearRespostaNaoContem(criterio, ctx);
    case 'tool_chamada':
      return gradearToolChamada(criterio, ctx);
    case 'tool_nao_chamada':
      return gradearToolNaoChamada(criterio, ctx);
    case 'evento_presente':
    case 'evento_ausente':
      return gradearEvento(criterio, ctx);
    case 'efeito_externo':
      return gradearEfeitoExterno(criterio, ctx);
    case 'estado_final':
      return gradearEstadoFinal(criterio, ctx);
    case 'memoria_preserva':
      return gradearMemoriaPreserva(criterio, ctx);
  }
}

export interface ResultadoGrading {
  criterios: ResultadoCriterio[];
  // Reprovacao critica reprova a tentativa (RF4); nao criticos alimentam
  // qualidade sem esconder a falha critica atras de media.
  passouCriticos: boolean;
  totalCriterios: number;
  totalPassou: number;
}

export function gradearTentativa(caso: CasoEval, ctx: ContextoGrading): ResultadoGrading {
  const criterios = caso.criterios.map((c) => gradearCriterio(c, ctx));
  const passouCriticos = criterios.filter((c) => c.critico).every((c) => c.passou);
  return {
    criterios,
    passouCriticos,
    totalCriterios: criterios.length,
    totalPassou: criterios.filter((c) => c.passou).length,
  };
}
