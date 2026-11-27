// Fila operacional priorizada (spec 0020, RF1-RF5). Pura e deterministica:
// o mesmo recorte e o mesmo relogio produzem a mesma ordem. Campo ausente e
// desconhecido, nunca urgencia inventada.

export type EstadoJanelaOperacional = 'desconhecida' | 'futura' | 'aberta' | 'proxima' | 'vencida';

export interface EntradaPrioridade {
  id: string;
  casoId: string | null;
  pedidoId: string;
  identificador: string;
  empresa: string | null;
  destino: string | null;
  problema: string;
  prazo: string | null;
  responsavel: string | null;
  ultimaAcao: string | null;
  decisaoHumanaPendente: boolean | null;
  janelaOperacional: {
    inicio: string | null;
    fim: string | null;
  } | null;
  cta: string;
  fontesIncompletas: string[];
}

export interface FatorPrioridade {
  codigo:
    | 'decisao_humana_pendente'
    | 'prazo_vencido'
    | 'prazo_proximo'
    | 'janela_vencida'
    | 'janela_proxima'
    | 'janela_desconhecida'
    | 'prazo_desconhecido'
    | 'rotina';
  descricao: string;
}

export interface PrioridadeCalculada {
  pontuacao: number;
  motivoPrioridade: string[];
  fatores: FatorPrioridade[];
  prazoEstado: 'desconhecido' | 'futuro' | 'proximo' | 'vencido';
  janelaEstado: EstadoJanelaOperacional;
}

export interface ItemFilaOperacional extends EntradaPrioridade {
  motivoPrioridade: string[];
  prioridade: PrioridadeCalculada;
}

export interface AvisoConfiguracaoConsolidado {
  codigo: string;
  titulo: string;
  detalhe: string;
  destinoCorrecao: string;
  pedidosAfetados: string[];
  ocorrencias: number;
}

const HORA_MS = 3_600_000;
const PRAZO_PROXIMO_MS = 24 * HORA_MS;
const JANELA_PROXIMA_MS = 2 * HORA_MS;

function msIso(valor: string | null): number | null {
  if (!valor) return null;
  const ms = Date.parse(valor);
  return Number.isFinite(ms) ? ms : null;
}

export function estadoDoPrazo(prazo: string | null, agoraMs: number): PrioridadeCalculada['prazoEstado'] {
  const ms = msIso(prazo);
  if (ms === null) return 'desconhecido';
  if (ms < agoraMs) return 'vencido';
  return ms - agoraMs <= PRAZO_PROXIMO_MS ? 'proximo' : 'futuro';
}

export function estadoDaJanela(
  janela: EntradaPrioridade['janelaOperacional'],
  agoraMs: number,
): EstadoJanelaOperacional {
  if (!janela) return 'desconhecida';
  const inicio = msIso(janela.inicio);
  const fim = msIso(janela.fim);
  if (inicio === null && fim === null) return 'desconhecida';
  if (fim !== null && fim < agoraMs) return 'vencida';
  if (inicio !== null && inicio <= agoraMs && (fim === null || fim >= agoraMs)) {
    return fim !== null && fim - agoraMs <= JANELA_PROXIMA_MS ? 'proxima' : 'aberta';
  }
  if (inicio !== null && inicio - agoraMs <= JANELA_PROXIMA_MS) return 'proxima';
  return 'futura';
}

function fator(codigo: FatorPrioridade['codigo'], descricao: string): FatorPrioridade {
  return { codigo, descricao };
}

// Regra documentada: decisao humana pendente vem primeiro; dentro dela e fora
// dela, prazo vencido pesa mais que prazo proximo; janela vencida ou perto do
// fim adiciona urgencia. Estados desconhecidos entram no motivo, mas valem 0.
export function calcularPrioridade(item: EntradaPrioridade, agoraMs: number): PrioridadeCalculada {
  if (!Number.isFinite(agoraMs)) throw new RangeError('agoraMs invalido');
  let pontuacao = 0;
  const fatores: FatorPrioridade[] = [];
  if (item.decisaoHumanaPendente === true) {
    pontuacao += 100;
    fatores.push(fator('decisao_humana_pendente', 'há uma decisão humana pendente'));
  }

  const prazoEstado = estadoDoPrazo(item.prazo, agoraMs);
  if (prazoEstado === 'vencido') {
    pontuacao += 80;
    fatores.push(fator('prazo_vencido', 'o prazo está vencido'));
  } else if (prazoEstado === 'proximo') {
    pontuacao += 45;
    fatores.push(fator('prazo_proximo', 'o prazo vence nas próximas 24 horas'));
  } else if (prazoEstado === 'desconhecido') {
    fatores.push(fator('prazo_desconhecido', 'o prazo é desconhecido'));
  }

  const janelaEstado = estadoDaJanela(item.janelaOperacional, agoraMs);
  if (janelaEstado === 'vencida') {
    pontuacao += 40;
    fatores.push(fator('janela_vencida', 'a janela operacional está vencida'));
  } else if (janelaEstado === 'proxima') {
    pontuacao += 20;
    fatores.push(fator('janela_proxima', 'a janela operacional está perto do fim'));
  } else if (janelaEstado === 'desconhecida') {
    fatores.push(fator('janela_desconhecida', 'a janela operacional é desconhecida'));
  }
  if (fatores.length === 0) fatores.push(fator('rotina', 'não há urgência conhecida'));
  return {
    pontuacao,
    fatores,
    motivoPrioridade: fatores.map((f) => f.descricao),
    prazoEstado,
    janelaEstado,
  };
}

function prazoMsOuInfinito(prazo: string | null): number {
  return msIso(prazo) ?? Number.POSITIVE_INFINITY;
}

export function montarFilaOperacional(itens: readonly EntradaPrioridade[], agoraMs: number): ItemFilaOperacional[] {
  return itens
    .map((item) => {
      const prioridade = calcularPrioridade(item, agoraMs);
      return { ...item, fontesIncompletas: [...item.fontesIncompletas].sort(), motivoPrioridade: prioridade.motivoPrioridade, prioridade };
    })
    .sort(
      (a, b) =>
        b.prioridade.pontuacao - a.prioridade.pontuacao ||
        prazoMsOuInfinito(a.prazo) - prazoMsOuInfinito(b.prazo) ||
        a.identificador.localeCompare(b.identificador, 'pt-BR') ||
        a.id.localeCompare(b.id),
    );
}

// Mesma falha em varios pedidos vira um aviso operacional so. O codigo e
// canonico (ex.: smtp_ausente); o destino aponta a superficie real de correcao.
export function consolidarAvisosConfiguracao(
  ocorrencias: readonly { codigo: string; detalhe: string; destinoCorrecao: string; pedidoId: string }[],
): AvisoConfiguracaoConsolidado[] {
  const porCodigo = new Map<string, AvisoConfiguracaoConsolidado>();
  for (const o of ocorrencias) {
    const atual = porCodigo.get(o.codigo) ?? {
      codigo: o.codigo,
      titulo: tituloDoAviso(o.codigo),
      detalhe: o.detalhe,
      destinoCorrecao: o.destinoCorrecao,
      pedidosAfetados: [],
      ocorrencias: 0,
    };
    if (!atual.pedidosAfetados.includes(o.pedidoId)) atual.pedidosAfetados.push(o.pedidoId);
    atual.ocorrencias += 1;
    porCodigo.set(o.codigo, atual);
  }
  return [...porCodigo.values()]
    .map((a) => ({ ...a, pedidosAfetados: a.pedidosAfetados.sort() }))
    .sort((a, b) => b.ocorrencias - a.ocorrencias || a.codigo.localeCompare(b.codigo));
}

function tituloDoAviso(codigo: string): string {
  switch (codigo) {
    case 'smtp_ausente':
      return 'E-mail de saída não configurado';
    case 'contato_email_ausente':
      return 'Contato de e-mail da transportadora ausente';
    default:
      return 'Configuração operacional pendente';
  }
}
