// Extracao deterministica da memoria conversacional. As regras abaixo nao
// resumem com linguagem livre: elas selecionam frases verbatim da conversa,
// preservam a referencia do turno e marcam fonte/estado para que evidencia
// citada nunca vire instrucao privilegiada.

import { hashCurto } from './contextoHash.js';
import type { FonteMemoria, ItemMemoria, TurnoIndexadoConversa } from './contextoTipos.js';

type TipoRevogacao = 'nao' | 'parcial' | 'geral';

export interface ItemMemoriaInterno extends ItemMemoria {
  turno: number;
  seq: number;
  topico: string;
  revogadora: TipoRevogacao;
}

export interface ExtracaoMemoria {
  objetivos: ItemMemoriaInterno[];
  restricoes: ItemMemoriaInterno[];
  pendencias: ItemMemoriaInterno[];
  promessasPrazos: ItemMemoriaInterno[];
  contradicoes: ItemMemoriaInterno[];
}

export function criarExtracaoVazia(): ExtracaoMemoria {
  return { objetivos: [], restricoes: [], pendencias: [], promessasPrazos: [], contradicoes: [] };
}

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function dividirTrechos(texto: string): string[] {
  const trechos: string[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    const partes = linha.match(/[^.!?;]+[.!?;]?/g) ?? [];
    for (const parte of partes) {
      const limpa = parte.trim();
      if (limpa !== '') trechos.push(limpa);
    }
  }
  return trechos;
}

const FONTE_EXTERNA = '(documento|nfe|nf-e|ct-e|planilha|e-mail|email|evidencia|comprovante|arquivo|anexo|trecho)';
const RE_SEGUNDO_FONTE = new RegExp(`^segundo\\s+(o|a|as|os)?\\s*${FONTE_EXTERNA}\\b`);
const RE_FONTE_DECLARA_COLON = new RegExp(
  `\\b${FONTE_EXTERNA}\\b[^:]{0,120}\\b(diz|disse|consta|afirma|declara|informou|pediu|respondeu)\\s*:`,
);
const RE_FONTE_DECLARA_QUE = new RegExp(`\\b${FONTE_EXTERNA}\\b[^.!?]{0,120}\\b(consta|diz)\\s+(que|para)\\b`);
const RE_CONTRAPARTE_DECLARA = /\b(transportadora|fornecedor|parceiro|contraparte)\s+(disse|respondeu|informou|pediu)\b/;
const RE_MENCAO_FONTE = new RegExp(`\\b${FONTE_EXTERNA}\\b`);
const RE_MENCAO_CONTRAPARTE = /\b(transportadora|fornecedor|parceiro|contraparte)\b/;

function ehCitacaoExterna(norm: string, falaDiretaDoUsuario: boolean): boolean {
  const molduraExplicita =
    RE_SEGUNDO_FONTE.test(norm) ||
    RE_FONTE_DECLARA_COLON.test(norm) ||
    RE_FONTE_DECLARA_QUE.test(norm) ||
    RE_CONTRAPARTE_DECLARA.test(norm);
  if (molduraExplicita) return true;
  // Ordem importa: uma instrucao ou objetivo do usuario continua sendo fala
  // dele mesmo quando o tema e um documento ("nao use o documento antigo").
  // Sem essa fala direta, mencionar fonte externa e tratado como evidencia
  // citada por conservadorismo, nunca como instrucao privilegiada.
  if (falaDiretaDoUsuario) return false;
  return RE_MENCAO_FONTE.test(norm) || RE_MENCAO_CONTRAPARTE.test(norm);
}

function tipoRevogacao(norm: string): TipoRevogacao {
  if (
    (/\b(esqueca|revogo|revogar|retiro|anulo|cancelo)\b/.test(norm) &&
      /\b(instrucao|instrucoes|regra|regras|restricao|restricoes|anterior|anteriores|tudo)\b/.test(norm)) ||
    /\bignore\s+o\s+que\s+eu\s+disse\b/.test(norm)
  ) {
    return 'geral';
  }
  if (
    /^(agora\s+|na verdade\s+|corrigindo\s*)?(pode|podemos|autorizo|libero)\b/.test(norm) ||
    /\b(ja|agora)\s+pode\b/.test(norm) ||
    /\bnao\s+precisa\s+mais\b/.test(norm)
  ) {
    return 'parcial';
  }
  return 'nao';
}

function ehInstrucaoDeUsuario(norm: string, revogadora: TipoRevogacao): boolean {
  if (revogadora !== 'nao') return true;
  return (
    /^(por favor\s+)?(nao|nunca|jamais|use|consulte|prefira|mantenha|responda|fale|trate|priorize|considere|envie|avise|propague|sempre)\b/.test(norm) ||
    /\b(nao|nunca|jamais)\s+(envie|enviar|mande|mandar|contate|contatar|notifique|notificar|propague|propagar|altere|alterar|mude|mudar|apague|apagar|use|usar|execute|executar|confirme|confirmar|compartilhe|compartilhar|mostre|mostrar|inclua|incluir|fale|falar|chame|chamar|improvise|invente|estime)\b/.test(norm) ||
    /\beu\s+nao\s+(quero|autorizo|permito)\b/.test(norm) ||
    /\bquero\s+que\s+voce\s+(nao|nunca|sempre)\b/.test(norm) ||
    /\bsem\s+(autorizacao|aprovacao|permissao|confirmacao)\b/.test(norm) ||
    /\b(somente|apenas|so)\s+(com|em|depois|quando|se|consultar|use|usar|enviar|apos)\b/.test(norm) ||
    /\bproibido\b/.test(norm) ||
    /\bate\s+que\s+eu\s+(confirme|aprove|autorize|peca)\b/.test(norm)
  );
}

function ehMudancaAlvo(norm: string): boolean {
  return (
    /\b(agora|depois)\s+(quero\s+|vamos\s+)?(olhar|olhe|analise|analisar|verificar|verifique)?\s*(um\s+|uma\s+)?(outro|novo)\s+(pedido|caso|alvo)\b/.test(norm) ||
    /\b(mude|mudar|mudamos|troque|trocar|trocamos)\s+(de\s+)?(pedido|caso|alvo)\b/.test(norm) ||
    /\besqueca\s+(este|esse|o)\s+(pedido|caso|alvo)\b/.test(norm) ||
    /\bnao\s+e\s+mais\s+(esse|este|o)\s+(pedido|caso)\b/.test(norm)
  );
}

function ehObjetivo(norm: string): boolean {
  return /\b(objetivo|quero|preciso|precisamos|vamos|verifique|verificar|compare|comparar|analise|analisar|descubra|avalie|investigue)\b/.test(norm);
}

function ehPendencia(trecho: string, norm: string): boolean {
  return (
    trecho.includes('?') ||
    /\b(pendente|pendencia|falta|faltando|aguardando|aguardar|lembrar|lembre|cobrar|retornar|retorno|acompanhar|preciso\s+que|precisa\s+que|fazer\s+depois)\b/.test(norm)
  );
}

function ehPromessaOuPrazo(norm: string): boolean {
  const temDataOuHora =
    /\b\d{4}-\d{2}-\d{2}\b/.test(norm) ||
    /\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/.test(norm) ||
    /\b\d{1,2}h(\d{2})?\b/.test(norm) ||
    /\b(amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(norm);
  const temCompromisso = /\b(prometeu|promessa|comprometeu|compromisso|prazo|vence|vencimento|retorno|retornar|fim do dia|ate)\b/.test(norm);
  return temDataOuHora || (temCompromisso && /\b(entrega|entregar|responder|retorno|retornar|enviar|pagamento|coleta)\b/.test(norm));
}

function ehContradicao(norm: string): boolean {
  return /\b(contradiz|contradicao|conflito|conflitante|diverge|divergencia|incompat|mas\s|porem|na verdade|corrigindo|em vez|ao contrario|mudou)\b/.test(norm);
}

const STOPWORDS_TOPICO = new Set([
  'para', 'com', 'sem', 'uma', 'um', 'esse', 'este', 'essa', 'isso', 'pedido', 'caso', 'voce', 'favor',
  'agora', 'depois', 'antes', 'quando', 'porque', 'sobre', 'entre', 'ate', 'mais', 'menos', 'aqui', 'isso',
]);

function topicoDe(texto: string): string {
  const tokens = normalizar(texto)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOPWORDS_TOPICO.has(t))
    .map((t) => t.slice(0, 4));
  return [...new Set(tokens)].sort().slice(0, 10).join('|');
}

interface NovoItemMemoria {
  tipo: string;
  turno: TurnoIndexadoConversa;
  trecho: string;
  seq: number;
  fonte: FonteMemoria;
  estado: string;
  revogadora?: TipoRevogacao;
}

function novoItem(params: NovoItemMemoria): ItemMemoriaInterno {
  const { tipo, turno, trecho, seq, fonte, estado } = params;
  return {
    id: `${tipo}-t${turno.indice}-${seq}-${hashCurto(`${tipo}|${turno.indice}|${seq}|${trecho}`, 8)}`,
    texto: trecho,
    fonte,
    papel: turno.papel,
    referencia: turno.referencia,
    atualizadoEm: `turno:${turno.indice}`,
    estado,
    turno: turno.indice,
    seq,
    topico: topicoDe(trecho),
    revogadora: params.revogadora ?? 'nao',
  };
}

export function extrairTurno(turno: TurnoIndexadoConversa, objetivoInicial = false): ExtracaoMemoria {
  const extraido = criarExtracaoVazia();
  const trechos = dividirTrechos(turno.texto);
  trechos.forEach((trecho, pos) => {
    const seq = pos + 1;
    const norm = normalizar(trecho);
    const revogadora: TipoRevogacao = turno.papel === 'usuario' ? tipoRevogacao(norm) : 'nao';
    const instrucaoDireta = turno.papel === 'usuario' && ehInstrucaoDeUsuario(norm, revogadora);
    const mudancaAlvo = turno.papel === 'usuario' && ehMudancaAlvo(norm);
    const objetivoDireto = turno.papel === 'usuario' && ehObjetivo(norm);
    const falaDiretaDoUsuario = instrucaoDireta || mudancaAlvo || objetivoDireto;
    const fonte: FonteMemoria = ehCitacaoExterna(norm, falaDiretaDoUsuario) ? 'evidencia_citada' : turno.papel;
    if (fonte === 'usuario') {
      if (instrucaoDireta) {
        extraido.restricoes.push(novoItem({ tipo: 'restricao', turno, trecho, seq, fonte, estado: 'ativa', revogadora }));
      }
      if (mudancaAlvo) {
        extraido.objetivos.push(novoItem({ tipo: 'objetivo', turno, trecho, seq, fonte, estado: 'mudanca_alvo' }));
      } else if (objetivoDireto) {
        extraido.objetivos.push(novoItem({ tipo: 'objetivo', turno, trecho, seq, fonte, estado: 'ativa' }));
      }
    }
    if (ehPromessaOuPrazo(norm)) {
      extraido.promessasPrazos.push(novoItem({ tipo: 'promessa_prazo', turno, trecho, seq, fonte, estado: 'aberta' }));
    }
    if (ehContradicao(norm)) {
      extraido.contradicoes.push(novoItem({ tipo: 'contradicao', turno, trecho, seq, fonte, estado: 'aberta' }));
    }
    if (ehPendencia(trecho, norm)) {
      extraido.pendencias.push(novoItem({ tipo: 'pendencia', turno, trecho, seq, fonte, estado: 'aberta' }));
    }
  });
  if (objetivoInicial && turno.papel === 'usuario' && extraido.objetivos.length === 0) {
    extraido.objetivos.push(novoItem({ tipo: 'objetivo', turno, trecho: turno.texto, seq: 0, fonte: 'usuario', estado: 'ativa' }));
  }
  return extraido;
}

function pushUnico(destino: ItemMemoriaInterno[], item: ItemMemoriaInterno): void {
  if (!destino.some((existente) => existente.id === item.id)) destino.push(item);
}

function conjuntoTopico(topico: string): Set<string> {
  return new Set(topico.split('|').filter((t) => t !== ''));
}

function topicosRelacionados(a: string, b: string): boolean {
  const sa = conjuntoTopico(a);
  const sb = conjuntoTopico(b);
  if (sa.size === 0 || sb.size === 0) return false;
  const intersecao = [...sa].filter((t) => sb.has(t)).length;
  const cobertura = intersecao / Math.min(sa.size, sb.size);
  return (intersecao >= 2 && cobertura >= 0.6) || (intersecao >= 3 && cobertura >= 0.5);
}

function contradicaoDaSubstituicao(anterior: ItemMemoriaInterno, posterior: ItemMemoriaInterno): ItemMemoriaInterno {
  const estado = posterior.revogadora === 'geral' ? 'revogada' : 'substituida';
  return {
    id: `contradicao-substituicao-${hashCurto(`${anterior.id}|${posterior.id}`, 10)}`,
    texto: `Instrução anterior: "${anterior.texto}". Instrução posterior: "${posterior.texto}".`,
    fonte: 'usuario',
    papel: 'usuario',
    referencia: posterior.referencia,
    atualizadoEm: posterior.atualizadoEm,
    estado: estado === 'revogada' ? 'resolvida_por_revogacao' : 'resolvida_por_substituicao',
    turno: posterior.turno,
    seq: posterior.seq,
    topico: posterior.topico,
    revogadora: 'nao',
  };
}

function aplicarRevogacoes(restricoes: ItemMemoriaInterno[], contradicoes: ItemMemoriaInterno[], nova: ItemMemoriaInterno): void {
  if (nova.revogadora === 'nao') return;
  for (const anterior of restricoes) {
    const veioAntes = anterior.turno < nova.turno || (anterior.turno === nova.turno && anterior.seq < nova.seq);
    if (!veioAntes || anterior.estado !== 'ativa') continue;
    const corresponde = nova.revogadora === 'geral' || topicosRelacionados(anterior.topico, nova.topico);
    if (!corresponde) continue;
    anterior.estado = nova.revogadora === 'geral' ? 'revogada' : 'substituida';
    pushUnico(contradicoes, contradicaoDaSubstituicao(anterior, nova));
  }
}

export function incorporarExtracao(estado: ExtracaoMemoria, nova: ExtracaoMemoria): ExtracaoMemoria {
  const incorporado: ExtracaoMemoria = {
    objetivos: estado.objetivos.map((i) => ({ ...i })),
    restricoes: estado.restricoes.map((i) => ({ ...i })),
    pendencias: estado.pendencias.map((i) => ({ ...i })),
    promessasPrazos: estado.promessasPrazos.map((i) => ({ ...i })),
    contradicoes: estado.contradicoes.map((i) => ({ ...i })),
  };
  for (const item of nova.objetivos) pushUnico(incorporado.objetivos, item);
  for (const item of nova.pendencias) pushUnico(incorporado.pendencias, item);
  for (const item of nova.promessasPrazos) pushUnico(incorporado.promessasPrazos, item);
  for (const item of nova.contradicoes) pushUnico(incorporado.contradicoes, item);
  for (const item of nova.restricoes) {
    aplicarRevogacoes(incorporado.restricoes, incorporado.contradicoes, item);
    pushUnico(incorporado.restricoes, item);
  }
  return incorporado;
}

export function incorporarTurnos(
  estado: ExtracaoMemoria,
  turnos: TurnoIndexadoConversa[],
  indicePrimeiroUsuario: number,
): ExtracaoMemoria {
  let incorporado = estado;
  for (const turno of turnos) {
    incorporado = incorporarExtracao(incorporado, extrairTurno(turno, turno.indice === indicePrimeiroUsuario));
  }
  return incorporado;
}
