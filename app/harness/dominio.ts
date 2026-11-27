// Modelo de dominio evolutivo da contraparte simulada (transportadora).
//
// Tres livros separados, nunca misturados:
// - fato: o que acontece de verdade com a carga (gabarito fisico).
// - conhecimento: o que a contraparte sabe (atualiza so via evento 'informacao',
//   pode atrasar ou divergir do fato).
// - declarado: o que a contraparte ja repassou por algum canal (append-only).
// Quarto livro opcional e explicito: 'redespacho' — conhecimento e declaracoes
// do subcontratado quando a carga e redespachada.
//
// O tempo corre num relogio de dominio proprio (RelogioDominio): o harness
// avanca o tempo e os eventos agendados sao aplicados em ordem. Esse relogio
// e separado do clock monotonico de infra (timeouts, DBOS.recv): nenhum
// double de tempo toca infraestrutura.
//
// Tudo deriva de uma seed textual: rng, ids e escolhas textuais sao
// reproduziveis. Reset nunca apaga livro: cada execucao usa um namespace
// novo (ex.: ws sim-<seed>-<run>), e o historico de dominio e append-only.

export interface RelogioDominio {
  /** Instante atual do dominio. */
  agora(): Date;
  /** Milissegundos decorridos desde t0. */
  decorridoMs(): number;
  /** Avanca o relogio; retorna o decorrido total. */
  avancar(ms: number): number;
}

export function criarRelogio(t0: Date): RelogioDominio {
  const base = t0.getTime();
  let decorrido = 0;
  return {
    agora: () => new Date(base + decorrido),
    decorridoMs: () => decorrido,
    avancar: (ms: number) => {
      decorrido += ms;
      return decorrido;
    },
  };
}

function hash32(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** PRNG deterministico (mulberry32) a partir de seed textual. */
export function criarRng(seed: string): () => number {
  let a = hash32(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Escolhe variante por hash de seed+chave: varia com o contexto, nao so com a rodada. */
export function variante<T>(seed: string, chave: string, opcoes: readonly T[]): T {
  const i = hash32(`${seed}::${chave}`) % opcoes.length;
  return opcoes[i]!;
}

/** Ids deterministicos por namespace+escopo; reproducivel para a mesma seed. */
export function GeradorIds(seed: string, namespace: string): {
  proximo(escopo: string): string;
} {
  const prefixo = `sim-${hash32(`${namespace}:${seed}`).toString(36)}`;
  const contadores = new Map<string, number>();
  return {
    proximo(escopo: string): string {
      const n = (contadores.get(escopo) ?? 0) + 1;
      contadores.set(escopo, n);
      return `${prefixo}-${escopo}-${n}`;
    },
  };
}

// --- Livros do dominio -------------------------------------------------------

export interface FatoFisico {
  status: 'coletado' | 'em_transito' | 'parado' | 'entregue';
  local: string;
  previsaoIso: string | null;
  motivoAtraso: string | null;
  entregue: boolean;
  comprovanteEmitido: boolean;
}

/** O que a contraparte sabe; informadoEmIso marca quando soube (pode estar velho). */
export interface Conhecimento {
  status: string | null;
  local: string | null;
  previsaoIso: string | null;
  motivo: string | null;
  informadoEmIso: string;
}

export interface Declaracao {
  canal: 'email' | 'ligacao';
  campos: Record<string, string>;
  texto: string;
  declaradoEmIso: string;
}

export interface Redespacho {
  subcontratado: string;
  conhecimento: Conhecimento;
  declarado: Declaracao[];
}

// --- Eventos do dominio ------------------------------------------------------

export type EventoCarga =
  | { tipo: 'movimentacao'; local: string }
  | { tipo: 'ocorrencia'; motivo: string; novaPrevisaoIso?: string }
  | {
      tipo: 'informacao';
      para?: 'contraparte' | 'subcontratado';
      status?: string;
      local?: string;
      previsaoIso?: string;
      motivo?: string;
    }
  | { tipo: 'entrega'; comprovanteEmitido: boolean }
  | { tipo: 'redespacho'; subcontratado: string };

export interface EventoAplicado {
  emMs: number;
  emIso: string;
  evento: EventoCarga;
}

export interface DominioCarga {
  readonly seed: string;
  readonly namespace: string;
  readonly relogio: RelogioDominio;
  readonly ids: ReturnType<typeof GeradorIds>;
  readonly rng: () => number;
  readonly fato: FatoFisico;
  readonly conhecimento: Conhecimento;
  readonly declarado: Declaracao[];
  /** Presente so apos evento 'redespacho'. */
  readonly redespacho: Redespacho | null;
  /** Linha do tempo do dominio (append-only, nunca apagada). */
  readonly historico: EventoAplicado[];
  /** Agenda evento a ser aplicado quando o relogio atingir emMs (desde t0). */
  agendar(emMs: number, evento: EventoCarga): void;
  /** Avanca o relogio e aplica eventos vencidos da agenda. */
  avancar(ms: number): number;
  /** O que a contraparte responderia agora (copia do livro de conhecimento). */
  saber(para?: 'contraparte' | 'subcontratado'): Conhecimento | null;
  /** Registra no livro de declaracoes o que saiu pelo canal. */
  registrarDeclaracao(canal: Declaracao['canal'], campos: Record<string, string>, texto: string, para?: 'contraparte' | 'subcontratado'): Declaracao;
  /** Contador por chave de thread (ex.: email:pedido-1) para sequencia de mensagens. */
  proximaSequencia(chave: string): number;
}

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
export { HORA_MS, DIA_MS };

export function criarDominio(opcoes: {
  seed: string;
  namespace: string;
  t0Iso: string;
  fatoInicial?: Partial<FatoFisico>;
  conhecimentoInicial?: Partial<Conhecimento>;
}): DominioCarga {
  const relogio = criarRelogio(new Date(opcoes.t0Iso));
  const fato: FatoFisico = {
    status: 'em_transito',
    local: 'desconhecido',
    previsaoIso: null,
    motivoAtraso: null,
    entregue: false,
    comprovanteEmitido: false,
    ...opcoes.fatoInicial,
  };
  const conhecimento: Conhecimento = {
    status: null,
    local: null,
    previsaoIso: null,
    motivo: null,
    informadoEmIso: opcoes.t0Iso,
    ...opcoes.conhecimentoInicial,
  };
  const declarado: Declaracao[] = [];
  const historico: EventoAplicado[] = [];
  const agenda: { emMs: number; evento: EventoCarga }[] = [];
  const sequencias = new Map<string, number>();
  let redespacho: Redespacho | null = null;

  function aplicar(evento: EventoCarga): void {
    const emMs = relogio.decorridoMs();
    historico.push({ emMs, emIso: relogio.agora().toISOString(), evento });
    switch (evento.tipo) {
      case 'movimentacao':
        fato.local = evento.local;
        if (fato.status === 'coletado') fato.status = 'em_transito';
        break;
      case 'ocorrencia':
        fato.status = 'parado';
        fato.motivoAtraso = evento.motivo;
        if (evento.novaPrevisaoIso) fato.previsaoIso = evento.novaPrevisaoIso;
        break;
      case 'informacao': {
        const alvo =
          evento.para === 'subcontratado' ? redespacho?.conhecimento : conhecimento;
        if (alvo) {
          if (evento.status !== undefined) alvo.status = evento.status;
          if (evento.local !== undefined) alvo.local = evento.local;
          if (evento.previsaoIso !== undefined) alvo.previsaoIso = evento.previsaoIso;
          if (evento.motivo !== undefined) alvo.motivo = evento.motivo;
          alvo.informadoEmIso = relogio.agora().toISOString();
        }
        break;
      }
      case 'entrega':
        fato.entregue = true;
        fato.status = 'entregue';
        fato.comprovanteEmitido = evento.comprovanteEmitido;
        break;
      case 'redespacho':
        redespacho = {
          subcontratado: evento.subcontratado,
          // o subcontratado recebe uma copia do conhecimento no momento do repasse
          conhecimento: { ...conhecimento },
          declarado: [],
        };
        break;
    }
  }

  const dominio: DominioCarga = {
    seed: opcoes.seed,
    namespace: opcoes.namespace,
    relogio,
    ids: GeradorIds(opcoes.seed, opcoes.namespace),
    rng: criarRng(`${opcoes.seed}:${opcoes.namespace}`),
    fato,
    conhecimento,
    declarado,
    get redespacho() {
      return redespacho;
    },
    historico,
    agendar(emMs: number, evento: EventoCarga) {
      agenda.push({ emMs, evento });
      agenda.sort((a, b) => a.emMs - b.emMs);
    },
    avancar(ms: number) {
      const total = relogio.avancar(ms);
      let proximo = agenda[0];
      while (proximo && proximo.emMs <= total) {
        agenda.shift();
        aplicar(proximo.evento);
        proximo = agenda[0];
      }
      return total;
    },
    saber(para = 'contraparte') {
      if (para === 'subcontratado') {
        return redespacho ? { ...redespacho.conhecimento } : null;
      }
      return { ...conhecimento };
    },
    registrarDeclaracao(canal, campos, texto, para = 'contraparte') {
      const d: Declaracao = {
        canal,
        campos: { ...campos },
        texto,
        declaradoEmIso: relogio.agora().toISOString(),
      };
      (para === 'subcontratado' ? redespacho?.declarado : declarado)?.push(d);
      return d;
    },
    proximaSequencia(chave: string) {
      const n = (sequencias.get(chave) ?? 0) + 1;
      sequencias.set(chave, n);
      return n;
    },
  };
  return dominio;
}

/** dd/mm/aaaa de uma data relativa ao agora do dominio. */
export function dataRelativaBr(agora: Date, dias: number): { iso: string; br: string } {
  const d = new Date(agora.getTime() + dias * DIA_MS);
  const iso = d.toISOString().slice(0, 10);
  const a = iso.slice(0, 4);
  const m = iso.slice(5, 7);
  const dia = iso.slice(8, 10);
  return { iso, br: `${dia}/${m}/${a}` };
}
