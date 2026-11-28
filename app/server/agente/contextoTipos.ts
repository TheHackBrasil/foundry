// Tipos do contrato forseti-agente-memoria@1 e da composicao estruturada
// de contexto. O objeto de memoria e derivado da conversa autorizada; ele
// nunca substitui ledger, permissoes nem a politica atual do sistema.

import type { TurnoConversa } from '../../shared/model.js';
import type { DefinicaoToolLlm, MensagemAgenteLlm } from '../llm.js';

export type FonteMemoria = 'usuario' | 'assistente' | 'ledger' | 'tool' | 'evidencia_citada';
export type PapelMemoria = 'usuario' | 'assistente' | 'tool' | 'sistema';

export interface ItemMemoria {
  id: string;
  texto: string;
  fonte: FonteMemoria;
  papel: PapelMemoria;
  referencia: string;
  // TurnoConversa nao traz timestamp real. Este campo usa um relogio logico
  // estavel ("turno:N") para nao inventar data nem tornar a compactacao
  // deterministicamente igual dependente de relogio de parede.
  atualizadoEm: string;
  estado?: string;
}

export interface MemoriaAgente {
  formato: 'forseti-agente-memoria@1';
  workspace: string;
  caso: string;
  conversaId: string;
  objetivos: ItemMemoria[];
  restricoes: ItemMemoria[];
  pendencias: ItemMemoria[];
  promessasPrazos: ItemMemoria[];
  contradicoes: ItemMemoria[];
  referencias: ItemMemoria[];
  ultimasInteracoes: ItemMemoria[];
  completa: boolean;
  lacunas?: string[];
  aviso?: string;
}

export interface EscopoMemoria {
  workspace: string;
  caso: string;
  conversaId: string;
}

export interface TurnoIndexadoConversa {
  indice: number;
  papel: 'usuario' | 'assistente';
  texto: string;
  referencia: string;
  hash: string;
}

export type LeituraReferenciaConversa =
  | {
      ok: true;
      referencia: string;
      indice: number;
      papel: 'usuario' | 'assistente';
      texto: string;
    }
  | { ok: false; erro: 'referencia_nao_encontrada' | 'fora_do_escopo' };

// Orcamento em caracteres, nao em tokens: sem tokenizer do provedor no
// servidor, contar caracteres e a aproximacao honesta e reproduzivel. As
// reservas deixam espaco para a saida da LLM, resultados futuros de tools e
// releituras autorizadas antes de montar memoria + historico recente.
export interface OrcamentoContextoCaracteres {
  totalCaracteres: number;
  reservaSaidaCaracteres: number;
  reservaResultadosCaracteres: number;
  reservaReleiturasCaracteres: number;
  maxTurnosRecentes: number;
}

export interface UsoOrcamentoContexto {
  totalCaracteres: number;
  fixosCaracteres: number;
  disponivelCaracteres: number;
  memoriaCaracteres: number;
  recentesCaracteres: number;
  totalPrevistoCaracteres: number;
  // Positivo quando nem o aviso minimo cabe depois dos custos fixos. O
  // overflow fica numerico para o runner em vez de virar silencio ou sucesso.
  excedenteCaracteres: number;
}

export interface EntradaComposicaoContexto {
  escopo: EscopoMemoria;
  historico?: TurnoConversa[];
  pergunta: string;
  systemPrompt: string;
  schemas: DefinicaoToolLlm[];
  orcamento?: Partial<OrcamentoContextoCaracteres>;
}

export interface ComposicaoContextoEstruturado {
  escopo: EscopoMemoria;
  memoria: MemoriaAgente;
  // Mensagens posteriores ao system: bloco de memoria/aviso, ultimos turnos
  // completos selecionados e a pergunta atual. Os pares assistant/tool_calls
  // + role:tool do loop ReAct sao acrescentados pelo motor depois disso.
  mensagens: MensagemAgenteLlm[];
  turnosCompactados: number;
  turnosRecentesIncluidos: number;
  turnosRecentesOmitidos: number;
  uso: UsoOrcamentoContexto;
  // Leitura snapshot da composicao que entrou no loop. O cache incremental
  // pode ser recompactado por outra requisicao concorrente; esta funcao nao
  // amplia escopo, apenas preserva os originais ja autorizados desta montagem.
  lerReferencia: (referencia: string) => LeituraReferenciaConversa;
}

export interface MemoriaPreparada {
  escopo: EscopoMemoria;
  memoria: MemoriaAgente;
  turnosRecentes: TurnoIndexadoConversa[];
  turnosCompactados: number;
  // Mapa imutavel por convencao interna: os objetos sao os turnos indexados
  // desta preparacao, compartilhados sem copiar texto. Ele existe para a
  // releitura sobreviver a recompactacao ou evicao do cache incremental.
  referenciasOriginais: ReadonlyMap<string, TurnoIndexadoConversa>;
  falhaCompactacao?: string;
}

export type ModoContextoAgente = 'truncamento' | 'estruturado';
