// Sugestão de política do operador (spec 0021, RF6). Projeção pura: dado o
// mapa de memórias semânticas por transportadora e as decisões já tomadas,
// emite as sugestões pendentes. Nada aqui se aplica sozinho (invariante 3 da
// spec): aprovar ou recusar é sempre do analista no backoffice.
//
// Regras:
// - canal com 3+ tentativas e nenhuma resposta, havendo outro canal que
//   responde -> sugerir `canalInicial` nesse canal;
// - uma faixa do dia com 80%+ das respostas da transportadora -> sugerir
//   `janelaPreferida` nessa faixa.
// O id é determinístico ("<slug da transportadora>:<tipo>"): decidida uma
// vez, a sugestão não volta a aparecer como pendente.

import { CANAIS_MEMORIA, canalMelhorDoHistorico, FAIXAS_HORARIO, type CanalMemoria, type FaixaHorario, type MemoriaSemantica } from './memoria.js';

export type CanalInicialSugerido = CanalMemoria; // 'email' | 'whatsapp' | 'ligacao' | 'portal'
export type JanelaPreferidaSugerida = FaixaHorario; // 'manha' | 'tarde' | 'noite'

export interface AjustePolitica {
  canalInicial?: CanalInicialSugerido;
  janelaPreferida?: JanelaPreferidaSugerida;
}

export type TipoSugestaoPolitica = keyof AjustePolitica; // 'canalInicial' | 'janelaPreferida'

export interface SugestaoPolitica {
  id: string;
  transportadora: string; // chave do mapa de memórias (o mesmo de preferenciasTransportadora)
  tipo: TipoSugestaoPolitica;
  ajuste: AjustePolitica;
  texto: string; // pt-BR, cita a evidência que gerou a sugestão
  geradaEm: string; // ISO recebido na chamada
}

// Decisão gravada em operador_config.ajustes.sugestoesDecididas (contrato da
// integração): status, motivo opcional e o instante.
export interface DecisaoSugestao {
  status: 'aprovada' | 'recusada';
  motivo?: string;
  decididaEm: string;
}

export type SugestoesDecididas = Record<string, DecisaoSugestao>;

export type MemoriasPorTransportadora = ReadonlyMap<string, MemoriaSemantica> | Readonly<Record<string, MemoriaSemantica>>;

export const TENTATIVAS_SEM_RESPOSTA_MIN = 3; // canal "mudo" a partir de 3 tentativas
export const DOMINANCIA_JANELA_MIN = 0.8; // 80% das respostas numa faixa
export const RESPOSTAS_JANELA_MIN = 2; // uma resposta só não é padrão

const ROTULO_TENTATIVA: Record<CanalMemoria, { um: string; varios: string; nome: string; artigo: 'o' | 'a' }> = {
  email: { um: 'e-mail', varios: 'e-mails', nome: 'e-mail', artigo: 'o' },
  whatsapp: { um: 'WhatsApp', varios: 'mensagens de WhatsApp', nome: 'WhatsApp', artigo: 'o' },
  ligacao: { um: 'ligação', varios: 'ligações', nome: 'ligação', artigo: 'a' },
  portal: { um: 'consulta ao portal', varios: 'consultas ao portal', nome: 'portal', artigo: 'o' },
};

const ROTULO_JANELA: Record<JanelaPreferidaSugerida, { nome: string; periodo: string }> = {
  manha: { nome: 'manhã', periodo: 'de manhã' },
  tarde: { nome: 'tarde', periodo: 'à tarde' },
  noite: { nome: 'noite', periodo: 'à noite' },
};

// Slug estável do nome da transportadora para o id da sugestão: minúsculo,
// sem acento, só [a-z0-9-]. Vazio vira 'transportadora'.
export function slugTransportadora(nome: string): string {
  const s = nome
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return s || 'transportadora';
}

export function idSugestao(transportadora: string, tipo: TipoSugestaoPolitica): string {
  return `${slugTransportadora(transportadora)}:${tipo}`;
}

function tentativasSemResposta(m: MemoriaSemantica): CanalMemoria | null {
  // O pior canal primeiro (mais tentativas mudas); desempate pela ordem de
  // CANAIS_MEMORIA — a saída é sempre a mesma para a mesma memória.
  let pior: CanalMemoria | null = null;
  let maisTentativas = 0;
  for (const canal of CANAIS_MEMORIA) {
    const c = m.historico[canal];
    if (!c || c.tentativas < TENTATIVAS_SEM_RESPOSTA_MIN || c.respostas > 0) continue;
    if (c.tentativas > maisTentativas) {
      pior = canal;
      maisTentativas = c.tentativas;
    }
  }
  return pior;
}

// Canal que responde para receber o canalInicial: o "melhor" da memória se
// responde; senão, o de mais respostas (desempate por CANAIS_MEMORIA).
function canalQueResponde(m: MemoriaSemantica): CanalMemoria | null {
  const melhor = m.notas.canalMelhor ?? canalMelhorDoHistorico(m.historico);
  if (melhor && (m.historico[melhor]?.respostas ?? 0) > 0) return melhor;
  let escolhido: CanalMemoria | null = null;
  let maisRespostas = 0;
  for (const canal of CANAIS_MEMORIA) {
    const r = m.historico[canal]?.respostas ?? 0;
    if (r > maisRespostas) {
      escolhido = canal;
      maisRespostas = r;
    }
  }
  return escolhido;
}

function janelaDominante(m: MemoriaSemantica): { faixa: FaixaHorario; respostas: number; total: number } | null {
  const porFaixa = new Map<FaixaHorario, number>();
  let total = 0;
  for (const canal of CANAIS_MEMORIA) {
    const faixas = m.notas.faixasPorCanal[canal];
    if (!faixas) continue;
    for (const faixa of FAIXAS_HORARIO) {
      const n = faixas[faixa] ?? 0;
      if (n > 0) porFaixa.set(faixa, (porFaixa.get(faixa) ?? 0) + n);
      total += n;
    }
  }
  if (total < RESPOSTAS_JANELA_MIN) return null;
  let dominante: FaixaHorario | null = null;
  let mais = 0;
  for (const faixa of FAIXAS_HORARIO) {
    const n = porFaixa.get(faixa) ?? 0;
    if (n > mais) {
      dominante = faixa;
      mais = n;
    }
  }
  if (dominante === null || mais / total < DOMINANCIA_JANELA_MIN) return null;
  return { faixa: dominante, respostas: mais, total };
}

function textoCanal(transportadora: string, morto: CanalMemoria, tentativas: number, vivo: CanalMemoria, respostas: number): string {
  const mortoTxt = `${tentativas} ${tentativas === 1 ? ROTULO_TENTATIVA[morto].um : ROTULO_TENTATIVA[morto].varios} sem resposta`;
  const vivoTxt = `${ROTULO_TENTATIVA[vivo].um} com ${respostas} ${respostas === 1 ? 'resposta' : 'respostas'}`;
  return `${transportadora}: ${mortoTxt}, ${vivoTxt}. Sugerido começar pel${ROTULO_TENTATIVA[vivo].artigo} ${ROTULO_TENTATIVA[vivo].nome}.`;
}

function textoJanela(transportadora: string, faixa: FaixaHorario, respostas: number, total: number): string {
  const j = ROTULO_JANELA[faixa];
  return `${transportadora}: ${respostas} de ${total} ${total === 1 ? 'resposta chegou' : 'respostas chegaram'} ${j.periodo}. Sugerida a janela "${j.nome}".`;
}

function entradas(memorias: MemoriasPorTransportadora): Array<[string, MemoriaSemantica]> {
  const lista: Array<[string, MemoriaSemantica]> =
    memorias instanceof Map ? [...memorias.entries()] : Object.entries(memorias);
  // Ordem determinística da saída: por chave da transportadora.
  return lista.sort(([a], [b]) => a.localeCompare(b));
}

// Todas as sugestões que a evidência emite agora, inclusive as já decididas:
// a rota do backoffice usa para juntar status e para validar a decisão.
export function gerarSugestoes(memorias: MemoriasPorTransportadora, agora: string): SugestaoPolitica[] {
  const out: SugestaoPolitica[] = [];
  for (const [transportadora, m] of entradas(memorias)) {
    const morto = tentativasSemResposta(m);
    const vivo = canalQueResponde(m);
    if (morto !== null && vivo !== null) {
      out.push({
        id: idSugestao(transportadora, 'canalInicial'),
        transportadora,
        tipo: 'canalInicial',
        ajuste: { canalInicial: vivo },
        texto: textoCanal(transportadora, morto, m.historico[morto]!.tentativas, vivo, m.historico[vivo]!.respostas),
        geradaEm: agora,
      });
    }
    const janela = janelaDominante(m);
    if (janela !== null) {
      out.push({
        id: idSugestao(transportadora, 'janelaPreferida'),
        transportadora,
        tipo: 'janelaPreferida',
        ajuste: { janelaPreferida: janela.faixa },
        texto: textoJanela(transportadora, janela.faixa, janela.respostas, janela.total),
        geradaEm: agora,
      });
    }
  }
  return out;
}

// Sugestões pendentes: as geradas menos as já decididas. Banco sem a chave
// `sugestoesDecididas` equivale a {} — nenhuma sugestão some.
export function sugerirPoliticas(
  memorias: MemoriasPorTransportadora,
  decididas: SugestoesDecididas | undefined,
  agora: string,
): SugestaoPolitica[] {
  const feitas = decididas ?? {};
  return gerarSugestoes(memorias, agora).filter((s) => feitas[s.id] === undefined);
}
