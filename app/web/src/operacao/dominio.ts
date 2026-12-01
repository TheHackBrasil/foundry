// Domínio puro da tela #/operacao (specs 0010/0011): ordenação da fila de
// casos, rótulos de status e formatação das métricas. Sem DOM nem fetch —
// tudo testável como o matriz.ts.

import type { OrigemWorkspace } from '../../../shared/namespaces.ts';
import type {
  Caso,
  Cobranca,
  Compromisso,
  StatusCaso,
  StatusCobranca,
} from '../../../shared/model.ts';
import type { PlanoContatoProjetado } from '../../../shared/casos.ts';
import { rotuloCampo, rotuloFonte } from '../format.ts';

// Resumo da exceção consolidada exposto por GET /api/casos (spec 0019, RF14):
// identidade canônica, caso principal e contagens, sem reescrever a lista.
export interface ExcecaoResumo {
  identidade?: string;
  principalId: string;
  ocorrencias: number;
  recorrencias: number;
  exigeAcao: boolean;
}

export type CasoLista = Caso & { daSessao?: boolean; proveniencia?: OrigemWorkspace; excecao?: ExcecaoResumo };
export type CobrancaLista = Cobranca & { daSessao?: boolean; proveniencia?: OrigemWorkspace };
export type CompromissoLista = Compromisso & { daSessao?: boolean; proveniencia?: OrigemWorkspace };

// Posse e proveniência são perguntas diferentes. `daSessao` diz se o cookie
// atual é dono do workspace; `proveniencia` diz se aquele conteúdo é operação
// real, seed pública ou cenário sintético. Servidor antigo sem o campo cai no
// comportamento anterior (posse como aproximação), nunca em falso sintético.
export function ehDadoRealDaSessao(dado: { daSessao?: boolean; proveniencia?: OrigemWorkspace }): boolean {
  return dado.daSessao === true && (dado.proveniencia === undefined || dado.proveniencia === 'real');
}

export function rotuloProveniencia(dado: { daSessao?: boolean; proveniencia?: OrigemWorkspace }): string {
  if (dado.proveniencia === 'demonstracao') return 'demonstração sintética';
  if (dado.proveniencia === 'seed') return 'exemplo público';
  if (ehDadoRealDaSessao(dado)) return 'sua sessão real';
  return dado.daSessao ? 'sua sessão' : 'exemplo público';
}

// --- Deep links estáveis (spec 0019, RF19; spec 0020, RF17) ---
// Canônico da navegação por tarefas: #/casos e, sob ele, o caso com subalvos
// de revisão e plano. O prefixo antigo #/operacao segue como alias de
// leitura para não quebrar link compartilhado. Só ids de caso/item/plano —
// nunca token, segredo, credencial ou PII.

function decodificarSeg(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export interface RotaOperacao {
  casoId: string | null;
  alvo: 'revisao' | 'plano' | null;
  alvoId: string | null;
}

// Prefixos que abrem a página de casos: o canônico e o alias antigo.
export const PREFIXO_CASOS = '#/casos';
export const PREFIXO_CASOS_ALIAS = '#/operacao';

export function ehHashCasos(hash: string): boolean {
  return hash.startsWith(PREFIXO_CASOS) || hash.startsWith(PREFIXO_CASOS_ALIAS);
}

// Lê #/casos, #/casos/caso/<id>, .../revisao(/<itemId>) e .../plano(/<planoId>),
// aceitando o alias #/operacao nas mesmas formas.
export function lerRotaOperacao(hash: string): RotaOperacao | null {
  const prefixo = hash.startsWith(PREFIXO_CASOS)
    ? PREFIXO_CASOS
    : hash.startsWith(PREFIXO_CASOS_ALIAS)
      ? PREFIXO_CASOS_ALIAS
      : null;
  if (prefixo === null) return null;
  const segs = hash
    .slice(prefixo.length)
    .split('/')
    .filter(Boolean)
    .map(decodificarSeg);
  if (segs[0] !== 'caso' || segs.length < 2 || !segs[1]) {
    return { casoId: null, alvo: null, alvoId: null };
  }
  const alvo = segs[2] === 'revisao' || segs[2] === 'plano' ? segs[2] : null;
  return { casoId: segs[1], alvo, alvoId: alvo ? (segs[3] ?? null) : null };
}

export function linkCaso(casoId: string): string {
  return `${PREFIXO_CASOS}/caso/${encodeURIComponent(casoId)}`;
}

// Hash canônico da fila de casos, sem caso aberto.
export function linkFilaCasos(): string {
  return PREFIXO_CASOS;
}

export function linkCasoAlvo(
  casoId: string,
  alvo: 'revisao' | 'plano',
  alvoId?: string | number | null,
): string {
  let h = `${linkCaso(casoId)}/${alvo}`;
  if (alvoId !== undefined && alvoId !== null) h += `/${encodeURIComponent(String(alvoId))}`;
  return h;
}

export function linkRevisao(itemId?: number | null): string {
  return itemId === undefined || itemId === null ? '#/revisao' : `#/revisao/${itemId}`;
}

// Hash que abre a revisão a partir da rota atual: pendurada no caso quando
// existe, rota própria dentro da página de casos e, fora dela, o hash
// intacto (o drawer abre por cima sem tirar o pedido do lugar). itemId foca
// o item exato.
export function rotaRevisao(hash: string, itemId?: number | null): string {
  const r = lerRotaOperacao(hash);
  if (r?.casoId) return linkCasoAlvo(r.casoId, 'revisao', itemId ?? null);
  if (ehHashCasos(hash) || hash.startsWith('#/revisao')) {
    return linkRevisao(itemId ?? null);
  }
  return hash;
}

// Saída da revisão: volta para o caso quando pendurada nele; a rota solta cai
// na entrada. Só vale quando o hash atual já é de revisão.
export function rotaSairRevisao(hash: string): string {
  const r = lerRotaOperacao(hash);
  if (r?.casoId) return linkCaso(r.casoId);
  return '#/';
}

export function ehRotaRevisao(hash: string): boolean {
  if (/^#\/revisao(?:\/\d+)?$/.test(hash)) return true;
  return lerRotaOperacao(hash)?.alvo === 'revisao';
}

// Item focado pela rota solta #/revisao/<id>.
export function itemIdRotaRevisao(hash: string): number | null {
  const m = /^#\/revisao\/(\d+)$/.exec(hash);
  return m?.[1] ? Number(m[1]) : null;
}

// A fila trabalha o urgente primeiro: contestado pede decisão, depois
// aberto, depois atribuído; resolvido fica no fim, mais recente primeiro.
const ORDEM_STATUS: Record<StatusCaso, number> = {
  contestado: 0,
  aberto: 1,
  atribuido: 2,
  resolvido: 3,
};

export function ordenarCasos(casos: readonly CasoLista[]): CasoLista[] {
  return [...casos].sort((a, b) => {
    const dif = ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status];
    if (dif !== 0) return dif;
    if (a.status === 'resolvido') {
      return (b.resolvidoEm ?? b.abertoEm).localeCompare(a.resolvidoEm ?? a.abertoEm);
    }
    return a.abertoEm.localeCompare(b.abertoEm);
  });
}

const ROTULO_STATUS_CASO = new Map<StatusCaso, string>([
  ['aberto', 'Aberto'],
  ['atribuido', 'Atribuído'],
  ['resolvido', 'Resolvido'],
  ['contestado', 'Contestado'],
]);

export const rotuloStatusCaso = (s: StatusCaso): string => ROTULO_STATUS_CASO.get(s) ?? s;

export function classeStatusCaso(s: StatusCaso): string {
  switch (s) {
    case 'contestado':
      return 'pilula-erro';
    case 'resolvido':
      return 'pilula-ok';
    case 'atribuido':
      return 'pilula-coord';
    default:
      return 'pilula-neutra';
  }
}

const ROTULO_PENDENCIA = new Map<string, string>([
  ['sem_atualizacao', 'Pedido sem atualização além do limite'],
  ['cte_sem_nfe', 'CT-e presente sem a NF-e correspondente'],
  ['entrega_sem_confirmacao', 'Previsão passou sem status de entrega'],
  ['previsao_proxima_sem_confirmacao', 'Previsão chegando sem confirmação'],
]);

export const rotuloPendencia = (motivo: string): string =>
  ROTULO_PENDENCIA.get(motivo) ?? motivo.replaceAll('_', ' ');

// Título curto do caso na fila: campo + fontes na divergência, motivo na
// pendência. O detalhe completo fica no painel.
export function tituloCaso(c: Caso): string {
  if (c.origem === 'pendencia') return rotuloPendencia(c.pendencia?.motivo ?? 'pendencia');
  const d = c.divergencia;
  if (!d) return 'Divergência entre fontes';
  if (d.tipo === 'mudanca') {
    return `${rotuloCampo(d.campo)}: ${rotuloFonte(d.fonteA)} mudou de versão`;
  }
  return `${rotuloCampo(d.campo)}: ${rotuloFonte(d.fonteA)} vs ${rotuloFonte(d.fonteB)}`;
}

const ROTULO_STATUS_COBRANCA = new Map<StatusCobranca, string>([
  ['pendente', 'Aguardando aprovação'],
  ['pendente_envio', 'SMTP não configurado'],
  ['enviada', 'Enviada'],
  ['respondida', 'Respondida'],
  ['expirada', 'Expirada sem resposta'],
  ['erro_envio', 'Falha no envio'],
]);

export const rotuloStatusCobranca = (s: StatusCobranca): string =>
  ROTULO_STATUS_COBRANCA.get(s) ?? s;

export function classeStatusCobranca(s: StatusCobranca): string {
  switch (s) {
    case 'respondida':
      return 'pilula-ok';
    case 'enviada':
      return 'pilula-coord';
    case 'erro_envio':
    case 'expirada':
      return 'pilula-erro';
    case 'pendente_envio':
      return 'pilula-warn';
    default:
      return 'pilula-neutra';
  }
}

// O botão de enviar existe para a sessão dona em status que admitem envio
// ou reenvio; a janela anti-spam e o 409 final ficam no servidor.
export function podeEnviarCobranca(c: CobrancaLista): boolean {
  return (
    Boolean(c.daSessao) &&
    (c.status === 'pendente' ||
      c.status === 'pendente_envio' ||
      c.status === 'enviada' ||
      c.status === 'erro_envio')
  );
}

// Métricas vêm em ms; o painel mostra "—" sem amostra, segundos na demo e
// horas/dias em operação real.
export function formatarDuracaoMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 === 0 ? `${h}h` : `${h}h${min % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d${h % 24}h`;
}

export const pct = (v: number): string => `${Math.round(v * 100)}%`;

// RF13 (spec 0019): casosAbertos/Resolvidos contam ocorrências gravadas no
// ledger; excecoes* contam identidades canônicas depois da consolidação. Os
// rótulos dizem isso explicitamente — são números de coisas distintas.
export function cartoesMetricas(m: {
  totalPedidos: number;
  pedidosComExcecao: number;
  taxaExcecao: number;
  casosAbertos: number;
  casosResolvidos: number;
  casosContestados: number;
  tempoMedioAteDonoMs: number | null;
  tempoMedioAteResolverMs: number | null;
  excecoesTotal?: number;
  excecoesAbertas?: number;
}): Array<{ rotulo: string; valor: string; ajuda?: string }> {
  const cards: Array<{ rotulo: string; valor: string; ajuda?: string }> = [
    {
      rotulo: 'Taxa de exceção',
      valor: pct(m.taxaExcecao),
      ajuda: `${m.pedidosComExcecao} de ${m.totalPedidos} pedidos`,
    },
  ];
  if (m.excecoesAbertas !== undefined) {
    cards.push({
      rotulo: 'Exceções abertas',
      valor: String(m.excecoesAbertas),
      ajuda: 'exceções únicas, repetições consolidadas',
    });
    cards.push({
      rotulo: 'Ocorrências abertas',
      valor: String(m.casosAbertos),
      ajuda: 'casos registrados no pedido',
    });
  } else {
    cards.push({ rotulo: 'Casos abertos', valor: String(m.casosAbertos) });
  }
  cards.push(
    { rotulo: 'Contestados', valor: String(m.casosContestados) },
    { rotulo: 'Resolvidos', valor: String(m.casosResolvidos) },
    { rotulo: 'Tempo até dono', valor: formatarDuracaoMs(m.tempoMedioAteDonoMs), ajuda: 'média' },
    { rotulo: 'Tempo até resolver', valor: formatarDuracaoMs(m.tempoMedioAteResolverMs), ajuda: 'média' },
  );
  return cards;
}

// --- Consolidação por exceção canônica (spec 0019, RF14) ---
// A fila agrupa visualmente pela exceção principal sem esconder as
// ocorrências: o chip diz quando o caso é o principal de um grupo e quando
// é só mais uma ocorrência da mesma exceção.

// Vezes que a exceção apareceu: as ocorrências além da primeira já somam nas
// recorrências do resumo, então o total é recorrencias + 1.
const vezesDaExcecao = (e: ExcecaoResumo): number => e.recorrencias + 1;

// Linha curta exibida sob o título do caso na fila.
export function linhaExcecao(c: CasoLista): string | null {
  const e = c.excecao;
  if (!e) return null;
  if (e.principalId !== c.id) return 'ocorrência da mesma exceção';
  const vezes = vezesDaExcecao(e);
  return vezes > 1 ? `esta exceção já apareceu ${vezes} vezes` : null;
}

export interface ResumoExcecao {
  vezes: number;
  ocorrencias: number;
  ehPrincipal: boolean;
  principalId: string;
}

// Resumo do agrupamento para o detalhe do caso; null quando o servidor não
// mandou a exceção consolidada (API antiga).
export function resumoExcecao(c: CasoLista): ResumoExcecao | null {
  const e = c.excecao;
  if (!e) return null;
  return {
    vezes: vezesDaExcecao(e),
    ocorrencias: e.ocorrencias,
    ehPrincipal: e.principalId === c.id,
    principalId: e.principalId,
  };
}

// --- Prazo do caso (spec 0019, RF14) ---
// Só fontes reais: a cobrança enviada espera resposta até expiraEm, o plano
// proposto pede decisão até prazo e a promessa da contraparte vence em
// venceEm. O mais próximo vence como "o prazo".
export interface PrazoCaso {
  rotulo: string;
  em: string;
}

export function prazoDoCaso(
  caso: Pick<Caso, 'id' | 'pedidoId'>,
  cobrancas: readonly CobrancaLista[],
  planos: readonly PlanoContatoProjetado[],
  compromissos: readonly Compromisso[] = [],
): PrazoCaso | null {
  const candidatos: PrazoCaso[] = [];
  for (const cb of cobrancas) {
    if (cb.status !== 'enviada') continue;
    // Cobrança com casoId pertence àquele caso; sem casoId (legada) vale o
    // vínculo pelo pedido.
    if (cb.casoId !== undefined ? cb.casoId !== caso.id : cb.pedidoId !== caso.pedidoId) continue;
    candidatos.push({ rotulo: 'Resposta da cobrança até', em: cb.expiraEm });
  }
  for (const pl of planos) {
    if (pl.estado !== 'proposto' || !pl.prazo) continue;
    candidatos.push({ rotulo: 'Decisão do plano até', em: pl.prazo });
  }
  for (const cp of compromissos) {
    if (cp.encerradoEm) continue;
    if (cp.casoId !== undefined && cp.casoId !== caso.id) continue;
    candidatos.push({ rotulo: 'Retorno prometido até', em: cp.venceEm });
  }
  return candidatos.sort((a, b) => a.em.localeCompare(b.em))[0] ?? null;
}

// --- Fila de trabalho (triagem) ---
// A fila separa a sessão do analista dos exemplos da seed (somente leitura),
// esconde os resolvidos por padrão, busca por pedido ou campo e agrupa por
// pedido: um pedido costuma abrir vários casos de uma vez (peso, volumes,
// status), e o grupo evita repetir a mesma chave em cada linha.

export type OrigemFila = 'sessao' | 'exemplos';

export interface FiltroFila {
  origem: OrigemFila;
  mostrarResolvidos: boolean;
  busca: string;
}

export interface GrupoFila {
  pedidoId: string;
  casos: CasoLista[];
  maisRecente: string; // abertoEm do caso mais novo do grupo
}

const normalizar = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const daOrigem = (c: CasoLista, origem: OrigemFila): boolean => (origem === 'sessao' ? ehDadoRealDaSessao(c) : !ehDadoRealDaSessao(c));

// Abertos (não resolvidos) por origem: os números das abas.
export function contarOrigens(casos: readonly CasoLista[]): Record<OrigemFila, number> {
  const conta = { sessao: 0, exemplos: 0 };
  for (const c of casos) if (c.status !== 'resolvido') conta[ehDadoRealDaSessao(c) ? 'sessao' : 'exemplos'] += 1;
  return conta;
}

// A aba inicial: a sessão quando ela tem caso, senão os exemplos.
export function origemInicial(casos: readonly CasoLista[]): OrigemFila {
  return casos.some((c) => ehDadoRealDaSessao(c)) ? 'sessao' : 'exemplos';
}

// Busca: todas as palavras precisam aparecer no título ou na chave do pedido.
export function casaBusca(c: CasoLista, busca: string): boolean {
  const termos = normalizar(busca).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return true;
  const alvo = normalizar(`${tituloCaso(c)} ${c.pedidoId}`);
  return termos.every((t) => alvo.includes(t));
}

// Grupos do mais recente para o mais antigo; dentro do grupo, o urgente
// primeiro (contestado, aberto, atribuído, resolvido) e depois o mais novo.
export function montarFila(casos: readonly CasoLista[], filtro: FiltroFila): GrupoFila[] {
  const grupos = new Map<string, GrupoFila>();
  for (const c of casos) {
    if (!daOrigem(c, filtro.origem)) continue;
    if (!filtro.mostrarResolvidos && c.status === 'resolvido') continue;
    if (!casaBusca(c, filtro.busca)) continue;
    const g = grupos.get(c.pedidoId) ?? { pedidoId: c.pedidoId, casos: [], maisRecente: c.abertoEm };
    g.casos.push(c);
    if (c.abertoEm > g.maisRecente) g.maisRecente = c.abertoEm;
    grupos.set(c.pedidoId, g);
  }
  const lista = [...grupos.values()];
  for (const g of lista) {
    g.casos.sort((a, b) => ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status] || b.abertoEm.localeCompare(a.abertoEm));
  }
  return lista.sort((a, b) => b.maisRecente.localeCompare(a.maisRecente) || a.pedidoId.localeCompare(b.pedidoId));
}

// Divergência nascida da resposta a um canal do operador (e-mail, WhatsApp
// ou ligação): o servidor não abre escada nova nela (invariante 7), então a
// tela explica em vez de oferecer o botão.
const FONTES_DO_OPERADOR = new Set(['email_transportadora', 'whatsapp_transportadora', 'ligacao_transportadora']);

export function nasceuDoOperador(c: Pick<Caso, 'divergencia'>): boolean {
  const d = c.divergencia;
  return !!d && (FONTES_DO_OPERADOR.has(d.fonteA) || FONTES_DO_OPERADOR.has(d.fonteB));
}

// --- Próximo passo do caso ---
// Uma resposta só para "o que faço agora?": título, o porquê em uma frase e,
// quando há, a ação principal. A tela mostra isto no topo do caso.

export type AcaoPasso = 'acionar' | 'ver_plano' | 'abrir_revisao' | 'resolver' | 'reabrir' | 'nenhuma';

export interface PassoCaso {
  titulo: string;
  texto: string;
  acao: AcaoPasso;
  rotuloAcao?: string;
  tom: 'acao' | 'espera' | 'neutro' | 'feito';
}

export interface ContextoPasso {
  operadorAcionado: boolean;
  // Plano de WhatsApp ou ligação esperando a decisão do analista.
  planoPendente: { canal: string } | null;
  // Rótulo do último registro do operador na linha do tempo, se houver.
  ultimoRegistro: string | null;
  // Declaração da transportadora deste pedido esperando a Revisão.
  revisaoPendente?: boolean;
  // O operador já encerrou o trabalho neste caso (operador_encerrou).
  operadorEncerrou?: boolean;
}

const ROTULO_CANAL_PASSO: Record<string, string> = { whatsapp: 'mandar WhatsApp', ligacao: 'ligar' };

export function proximoPassoCaso(c: CasoLista, ctx: ContextoPasso): PassoCaso {
  if (!ehDadoRealDaSessao(c)) {
    const sintetico = c.proveniencia === 'demonstracao';
    return {
      titulo: sintetico ? 'Caso sintético da demonstração' : 'Exemplo público',
      texto: sintetico
        ? 'Só leitura nesta fila. O cenário avança pelo bloco de demonstração e permanece fora da operação real.'
        : 'Só leitura. Para testar as ações, abra um caso real na aba da sessão.',
      acao: 'nenhuma',
      tom: 'neutro',
    };
  }
  if (c.status === 'resolvido') {
    return {
      titulo: 'Caso resolvido',
      texto: c.resolucao ? `Nota: ${c.resolucao}` : 'Reabra se o problema voltar.',
      acao: 'reabrir',
      rotuloAcao: 'Reabrir caso',
      tom: 'feito',
    };
  }
  if (ctx.planoPendente) {
    const verbo = ROTULO_CANAL_PASSO[ctx.planoPendente.canal] ?? 'contatar';
    return {
      titulo: 'Sua aprovação é necessária',
      texto: `O operador quer ${verbo} para a transportadora. Confira o roteiro e aprove ou recuse.`,
      acao: 'ver_plano',
      rotuloAcao: 'Ver o plano',
      tom: 'acao',
    };
  }
  if (ctx.revisaoPendente) {
    return {
      titulo: 'A transportadora respondeu',
      texto: 'O que ela disse já foi lido e está na Revisão. Confira os campos e aprove para gravar no pedido.',
      acao: 'abrir_revisao',
      rotuloAcao: 'Abrir a revisão',
      tom: 'acao',
    };
  }
  if (ctx.operadorAcionado && ctx.operadorEncerrou) {
    return {
      titulo: 'O operador terminou: decida o caso',
      texto:
        'Ele já fez os contatos que podia. Veja na linha do tempo o que a transportadora respondeu e resolva com uma nota.',
      acao: 'resolver',
      rotuloAcao: 'Resolver com nota',
      tom: 'acao',
    };
  }
  if (ctx.operadorAcionado) {
    return {
      titulo: 'O operador está cuidando',
      texto: ctx.ultimoRegistro
        ? `Último passo: ${ctx.ultimoRegistro}. Você é avisado aqui quando precisar decidir algo.`
        : 'Você é avisado aqui quando precisar decidir algo.',
      acao: 'nenhuma',
      tom: 'espera',
    };
  }
  if (nasceuDoOperador(c)) {
    return {
      titulo: 'Confira a resposta e resolva',
      texto:
        'Este caso nasceu da resposta da transportadora. O operador não cobra de novo o que ela acabou de declarar: compare os valores e resolva com uma nota.',
      acao: 'resolver',
      rotuloAcao: 'Resolver com nota',
      tom: 'acao',
    };
  }
  if (c.origem !== 'divergencia') {
    return {
      titulo: 'Cobre o status ou resolva',
      texto: 'É uma pendência de prazo. Use a cobrança por e-mail na lista à esquerda ou resolva com uma nota.',
      acao: 'resolver',
      rotuloAcao: 'Resolver com nota',
      tom: 'acao',
    };
  }
  return {
    titulo: 'Acione o operador',
    texto:
      'Ele cobra a transportadora começando pelo canal mais barato e decide os próximos passos sozinho, dentro dos limites do backoffice. O motivo de cada decisão aparece na linha do tempo.',
    acao: 'acionar',
    rotuloAcao: 'Acionar o operador',
    tom: 'acao',
  };
}
