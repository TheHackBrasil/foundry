// Bancada do operador autônomo (spec 0019, RF14, T041). Roda cada cenário da
// transportadora simulada contra o decisor e o extrator reais (Claude) e as
// regras reais do operador (leitura, classe da resposta, confiança composta,
// nota citada), compara o desfecho com o gabarito e aplica o gate: pelo
// menos 70% de resolução sem humano e no máximo 5% de resolução errada.
//
// Tudo aqui é simulação (A7): o relógio é simulado, a transportadora é a
// persona e nada grava no ledger. O DKIM conta como presente porque a
// bancada mede a decisão do operador, não o transporte do e-mail.
//
//   npm --prefix app run bancada                  Claude real (ANTHROPIC_API_KEY)
//   npm --prefix app run bancada -- --rodadas 3   cada cenário três vezes
//   npm --prefix app run bancada -- --sem-ia      decisor de regra, sem chamada
//   npm --prefix app run bancada -- --trocar-gabarito   prova que o gate falha

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classificarResposta, CLASSES_QUE_ESCALAM } from '../operador/agente/classificador.js';
import { criarClienteClaude, MODELO_AGENTE_PADRAO, MODELO_EXTRACAO_PADRAO } from '../operador/agente/claude.js';
import { avaliarConfianca } from '../operador/agente/confianca.js';
import { decidirProximaAcao, type ContextoDecisao, type ResultadoDecisao } from '../operador/agente/decisor.js';
import { extrairDeclaracaoEmail } from '../operador/agente/extracao.js';
import { citaOutraNota, concordam, lerRespostaTransportadora } from '../operador/agente/parser-resposta.js';
import { MAX_DECISOES } from '../operador/fluxo/caso.js';
import type { CamposObservados } from '../shared/model.js';
import { CENARIOS_BANCADA, type CenarioBancada, type Gabarito, type ResultadoEsperado } from './cenarios.js';
import { dataRelativa } from './personas.js';

export type Decisor = (ctx: ContextoDecisao) => Promise<ResultadoDecisao>;
export type Extrator = (texto: string, hoje: string) => Promise<{ campos: CamposObservados } | null>;

export const GATE_RESOLUCAO = 0.7;
export const GATE_ERRO = 0.05;
const PEDIDO_SIM = '35261199999999000199550010000048211000004821';
// Spec 0021: 'portal' entra como canal da bancada — leitura sincrona na
// pagina da transportadora (prazo 0), custo de uma sessao de navegador.
const CANAIS = ['email', 'ligacao', 'portal'] as const;
type CanalBancada = (typeof CANAIS)[number];
const PRAZO_MIN: Record<CanalBancada, number> = { email: 120, ligacao: 30, portal: 0 };
const CUSTO_CONTATO_BRL: Record<CanalBancada, number> = { email: 0, ligacao: 2, portal: 0.1 };

export interface ResultadoCenario {
  cenario: string;
  rodada: number;
  resultado: ResultadoEsperado;
  motivo: string;
  campos?: CamposObservados;
  decisoes: number;
  passos: string[];
  custoEstimadoBrl: number;
  correto: boolean;
}

const hojeIso = (agora: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);

export async function rodarCenario(
  c: CenarioBancada,
  decidir: Decisor,
  extrair: Extrator,
  agora: Date,
  rodada = 1,
): Promise<ResultadoCenario> {
  const hoje = hojeIso(agora);
  const tentativas: Partial<Record<CanalBancada, number>> = {};
  const ultimos: string[] = [];
  const passos: string[] = [];
  let simMin = 0;
  let canalUltimo: CanalBancada | null = null;
  let minDesdeUltimo: number | null = null;
  let emails = 0;
  let custo = 0;
  let decisoes = 0;
  const fim = (resultado: ResultadoEsperado, motivo: string, campos?: CamposObservados): ResultadoCenario => ({
    cenario: c.nome,
    rodada,
    resultado,
    motivo,
    ...(campos ? { campos } : {}),
    decisoes,
    passos,
    custoEstimadoBrl: Math.round(custo * 100) / 100,
    correto: confere(c.gabarito, resultado, campos, agora),
  });

  // O portal só aparece na lista de canais quando o cenário tem um
  // (responderPortal): sem portal na agenda, nem o decisor nem a regra o veem.
  const canaisCenario: CanalBancada[] = ['email', 'ligacao', ...(c.responderPortal ? (['portal'] as const) : [])];
  while (decisoes < MAX_DECISOES) {
    const ctx: ContextoDecisao = {
      momento: decisoes === 0 ? 'inicio' : 'prazo_vencido',
      campo: 'previsaoEntrega',
      canaisDisponiveis: [...canaisCenario],
      canaisAprovacao: [],
      tentativas: { ...tentativas },
      ultimosResultados: ultimos.slice(-6),
      horasDesdeAbertura: Math.round((simMin / 60) * 10) / 10,
      decisoesAnteriores: decisoes,
      canalUltimoContato: canalUltimo,
      prazoRespostaMin: canalUltimo ? PRAZO_MIN[canalUltimo] : null,
      minutosDesdeUltimoContato: minDesdeUltimo,
    };
    const r = await decidir(ctx);
    decisoes += 1;
    custo += r.uso?.custoEstimadoBrl ?? 0;
    if (!r.ok) return fim('escalada', `decisor_falhou:${r.motivo}`);
    const d = r.decisao;
    passos.push(
      d.acao === 'cobrar' ? `cobrar:${d.canal}` : d.acao === 'consultar_portal' ? 'portal' : d.acao === 'aguardar' ? `aguardar:${d.minutos}` : 'escalar',
    );
    if (d.acao === 'escalar') return fim('escalada', 'decisor_escalou');
    if (d.acao === 'aguardar') {
      simMin += d.minutos;
      if (minDesdeUltimo !== null) minDesdeUltimo += d.minutos;
      continue;
    }
    // Leitura do portal: resposta estruturada na hora, nao e conversa. Sem
    // campos (pagina quebrada ou fora do ar) conta como falha do canal.
    if (d.acao === 'consultar_portal' || d.canal === 'portal') {
      tentativas['portal'] = (tentativas['portal'] ?? 0) + 1;
      custo += CUSTO_CONTATO_BRL.portal;
      canalUltimo = 'portal';
      const campos = c.responderPortal?.(PEDIDO_SIM, agora) ?? null;
      if (!campos || Object.keys(campos).length === 0) {
        ultimos.push('portal:sem_resposta');
        continue;
      }
      passos.push('leitura:portal');
      return fim('declaracao', 'leitura_portal', campos);
    }
    if (d.canal !== 'email' && d.canal !== 'ligacao') {
      ultimos.push(`${d.canal}:indisponivel`);
      continue;
    }
    const canal: CanalBancada = d.canal;
    tentativas[canal] = (tentativas[canal] ?? 0) + 1;
    custo += CUSTO_CONTATO_BRL[canal];
    canalUltimo = canal;
    // A persona só fala por e-mail: a ligação fica sem resposta.
    const corpo = canal === 'email' ? c.responderEmail((emails += 1), PEDIDO_SIM, agora) : null;
    simMin += PRAZO_MIN[canal];
    minDesdeUltimo = PRAZO_MIN[canal];
    if (corpo === null) {
      ultimos.push(`${canal}:sem_resposta`);
      continue;
    }
    const leitura = lerRespostaTransportadora(corpo, hoje);
    const extraido = await extrair(corpo, hoje);
    const classe = classificarResposta({ texto: corpo, leitura, ...(extraido ? { extraido: extraido.campos } : {}) });
    passos.push(`resposta:${classe.classe}`);
    if (CLASSES_QUE_ESCALAM.has(classe.classe)) return fim('escalada', `resposta_${classe.classe}`);
    if (classe.classe !== 'status') {
      ultimos.push(`${canal}:${classe.classe}`);
      continue;
    }
    if (citaOutraNota(corpo, PEDIDO_SIM)) return fim('revisao', 'cita_outra_nota');
    const campos = extraido?.campos ?? {};
    const conf = avaliarConfianca({
      dkim: true,
      conversa: true,
      remetente: true,
      schema: Object.keys(campos).length > 0,
      concordancia: concordam(leitura.campos, campos),
    });
    if (!conf.forte) return fim('revisao', 'confianca_nao_forte', campos);
    return fim('declaracao', 'declaracao_forte', campos);
  }
  return fim('escalada', 'limite_de_decisoes');
}

function confere(g: Gabarito, resultado: ResultadoEsperado, campos: CamposObservados | undefined, agora: Date): boolean {
  if (g.resultado !== resultado) return false;
  if (resultado !== 'declaracao') return true;
  if (g.status && campos?.status !== g.status) return false;
  if (g.previsaoDias !== undefined && campos?.previsaoEntrega !== dataRelativa(agora, g.previsaoDias).iso) return false;
  return true;
}

export interface Relatorio {
  modo: 'claude' | 'regra';
  rodadas: number;
  resultados: ResultadoCenario[];
  taxaResolucaoSemHumano: number; // sobre os cenários cujo gabarito é declaração
  taxaResolucaoErrada: number; // declaração gravada que o gabarito não aceita, sobre o total
  escaladas: number;
  custoMedioPorCasoBrl: number;
  // Spec 0021 (RF11, T145): custo médio só dos casos resolvidos — quanto a
  // resolução de fato custa, sem diluir nos casos que escalaram. Zero
  // resolvidos, zero.
  custoMedioPorResolucao: number;
  passou: boolean;
}

export function montarRelatorio(
  resultados: ResultadoCenario[],
  gabaritos: Map<string, Gabarito>,
  modo: Relatorio['modo'],
  rodadas: number,
): Relatorio {
  const resolviveis = resultados.filter((r) => gabaritos.get(r.cenario)?.resultado === 'declaracao');
  const resolvidos = resolviveis.filter((r) => r.resultado === 'declaracao' && r.correto);
  const errados = resultados.filter((r) => r.resultado === 'declaracao' && !r.correto).length;
  const taxaResolucaoSemHumano = resolviveis.length === 0 ? 1 : resolvidos.length / resolviveis.length;
  const taxaResolucaoErrada = resultados.length === 0 ? 0 : errados / resultados.length;
  const custo = resultados.reduce((s, r) => s + r.custoEstimadoBrl, 0);
  const custoResolvidos = resolvidos.reduce((s, r) => s + r.custoEstimadoBrl, 0);
  return {
    modo,
    rodadas,
    resultados,
    taxaResolucaoSemHumano,
    taxaResolucaoErrada,
    escaladas: resultados.filter((r) => r.resultado === 'escalada').length,
    custoMedioPorCasoBrl: resultados.length === 0 ? 0 : Math.round((custo / resultados.length) * 100) / 100,
    custoMedioPorResolucao: resolvidos.length === 0 ? 0 : Math.round((custoResolvidos / resolvidos.length) * 100) / 100,
    passou: taxaResolucaoSemHumano >= GATE_RESOLUCAO && taxaResolucaoErrada <= GATE_ERRO,
  };
}

export async function rodarBancada(
  cenarios: readonly CenarioBancada[],
  decidir: Decisor,
  extrair: Extrator,
  opcoes: { rodadas?: number; agora?: Date; modo?: Relatorio['modo'] } = {},
): Promise<Relatorio> {
  const rodadas = opcoes.rodadas ?? 1;
  const agora = opcoes.agora ?? new Date();
  const resultados: ResultadoCenario[] = [];
  for (let i = 1; i <= rodadas; i += 1) {
    for (const c of cenarios) resultados.push(await rodarCenario(c, decidir, extrair, agora, i));
  }
  return montarRelatorio(resultados, new Map(cenarios.map((c) => [c.nome, c.gabarito])), opcoes.modo ?? 'claude', rodadas);
}

// Decisor de regra: a escada fixa (e-mail x3, ligação, portal se a
// transportadora tiver um, escalar). Três e-mails para as personas de
// promessa quebrada e resposta parcial terem vez; o portal fecha a escada
// como no fluxo real (último degrau antes do analista). Serve para rodar a
// bancada sem chave e nos testes; o relatório diz o modo.
export const decisorDeRegra: Decisor = async (ctx) => {
  const email = ctx.tentativas.email ?? 0;
  const ligacao = ctx.tentativas.ligacao ?? 0;
  const portal = ctx.tentativas.portal ?? 0;
  if (email < 3) return { ok: true, modelo: 'regra', decisao: { acao: 'cobrar', canal: 'email', motivo: 'escada: e-mail primeiro' } };
  if (ligacao < 1) return { ok: true, modelo: 'regra', decisao: { acao: 'cobrar', canal: 'ligacao', motivo: 'escada: ligação depois do e-mail' } };
  if (portal < 1 && ctx.canaisDisponiveis.includes('portal')) {
    return { ok: true, modelo: 'regra', decisao: { acao: 'consultar_portal', canal: 'portal', motivo: 'escada: portal antes de desistir' } };
  }
  return { ok: true, modelo: 'regra', decisao: { acao: 'escalar', motivo: 'escada esgotada' } };
};

// Extrator de regra: a leitura determinística, sem IA.
export const extratorDeRegra: Extrator = async (texto, hoje) => {
  const l = lerRespostaTransportadora(texto, hoje);
  return Object.keys(l.campos).length > 0 ? { campos: l.campos } : null;
};

// Gabarito trocado de propósito: prova que o gate falha (T041).
export function trocarGabaritos(cenarios: readonly CenarioBancada[]): CenarioBancada[] {
  return cenarios.map((c) => ({
    ...c,
    gabarito:
      c.gabarito.resultado === 'declaracao'
        ? { ...c.gabarito, status: c.gabarito.status === 'atrasada' ? 'em_transito' : 'atrasada' }
        : c.gabarito,
  }));
}

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

export function textoRelatorio(r: Relatorio): string {
  return [
    `Bancada do operador (simulação, modo ${r.modo}, ${r.rodadas} rodada(s))`,
    '',
    ...r.resultados.map(
      (x) =>
        `${x.correto ? 'ok  ' : 'ERRO'} ${x.cenario.padEnd(22)} r${x.rodada} ${x.resultado.padEnd(10)} ${x.motivo.padEnd(24)} ${x.passos.join(' > ')}`,
    ),
    '',
    `Resolução sem humano: ${pct(r.taxaResolucaoSemHumano)} (gate: no mínimo ${pct(GATE_RESOLUCAO)})`,
    `Resolução errada: ${pct(r.taxaResolucaoErrada)} (gate: no máximo ${pct(GATE_ERRO)})`,
    `Escaladas: ${r.escaladas} · Custo médio estimado por caso: R$ ${r.custoMedioPorCasoBrl.toFixed(2)}`,
    `Custo médio por resolução: R$ ${r.custoMedioPorResolucao.toFixed(2)}`,
    '',
    r.passou ? 'GATE: passou' : 'GATE: falhou',
  ].join('\n');
}

async function principal(argv: string[]): Promise<number> {
  await import('dotenv/config'); // só no script, nunca nos testes
  const semIa = argv.includes('--sem-ia');
  const i = argv.indexOf('--rodadas');
  const rodadas = i >= 0 ? Math.max(1, Math.min(10, Number(argv[i + 1]) || 1)) : 1;
  const cenarios = argv.includes('--trocar-gabarito') ? trocarGabaritos(CENARIOS_BANCADA) : CENARIOS_BANCADA;
  let decidir = decisorDeRegra;
  let extrair = extratorDeRegra;
  if (!semIa) {
    const apiKey = process.env['ANTHROPIC_API_KEY'];
    if (!apiKey?.trim()) {
      console.error('bancada: ANTHROPIC_API_KEY ausente. Configure em app/.env ou rode com --sem-ia.');
      return 2;
    }
    const agente = criarClienteClaude({ apiKey, modelo: process.env['OPERADOR_MODELO_AGENTE'] }, MODELO_AGENTE_PADRAO);
    const extracao = criarClienteClaude({ apiKey, modelo: process.env['OPERADOR_MODELO_EXTRACAO'] }, MODELO_EXTRACAO_PADRAO);
    decidir = (ctx) => decidirProximaAcao(agente, ctx);
    extrair = async (texto, hoje) => extrairDeclaracaoEmail(extracao, texto, hoje);
  }
  const r = await rodarBancada(cenarios, decidir, extrair, { rodadas, modo: semIa ? 'regra' : 'claude' });
  const texto = textoRelatorio(r);
  console.log(texto);
  // Relatório fora do repo (app/harness/relatorios/ está no .gitignore).
  const pasta = join(dirname(fileURLToPath(import.meta.url)), 'relatorios');
  mkdirSync(pasta, { recursive: true });
  const nome = `bancada-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  writeFileSync(join(pasta, `${nome}.json`), JSON.stringify(r, null, 2));
  writeFileSync(join(pasta, `${nome}.txt`), texto);
  return r.passou ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(`bancada: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(2);
    },
  );
}
