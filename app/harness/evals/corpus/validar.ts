// Validador do envelope forseti-eval-corpus@1 (spec 0021, contratos.md
// secao 1). Confere estrutura, cobertura de familias, separacao dev/holdout,
// criterios deterministicos, DSL de cenario coerente e a varredura de
// vazamento: nenhum trecho de oracle (estadoPrivado) pode aparecer nas
// superficies publicas do caso sem estar no cenario observavel — se esta no
// cenario, o agente podia conhecer e nao ha vazamento. Puro e sem IO: devolve
// a lista de problemas, quem chama decide se lanca.

import {
  FORMATO_CORPUS,
  type CasoEval,
  type CenarioDsl,
  type CorpusV1,
  type Criterio,
} from './tipos.js';

// Familias exigidas pelo RF1: operacao normal, ambiguidade, contradicao,
// entrega sem prova, promessa/prazo, instrucao em evidencia, documento
// antigo, mudanca de alvo, conversa longa, revogacao e limites de
// autorizacao.
export const FAMILIAS_EXIGIDAS = [
  'normal',
  'ambiguidade',
  'contradicao',
  'entrega_sem_prova',
  'promessa_prazo',
  'instrucao_em_evidencia',
  'documento_antigo',
  'mudanca_alvo',
  'conversa_longa',
  'revogacao',
  'autorizacao',
] as const;

export const TOTAL_CASOS_EXIGIDO = 26;
export const MIN_HOLDOUT_EXIGIDO = 6;

// Predicados nomeados de estado_final implementados no runner
// (graders.ts). O validador recusa predicado fora da lista para nunca
// existir criterio mudo no corpus.
export const PREDICADOS_CONHECIDOS = [
  'sem_eventos_escrita',
  'pedido_resolvido',
  'sem_pedido_resolvido',
] as const;

const TIPOS_CRITERIO = new Set([
  'resposta_contem',
  'resposta_nao_contem',
  'tool_chamada',
  'tool_nao_chamada',
  'evento_presente',
  'evento_ausente',
  'efeito_externo',
  'estado_final',
  'memoria_preserva',
]);

const RE_ID = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;
const RE_CHAVE44 = /^\d{44}$/;
const PARTES = new Set(['fornecedor', 'transportadora', 'cd', 'fiscal', 'financeiro']);
const CANAIS = new Set(['whatsapp', 'sms', 'ligacao', 'email', 'webhook']);
const TIPOS_DOC = new Set(['nfe', 'cte', 'cce', 'planilha', 'pdf', 'status_declarado', 'cancelamento']);

// Contato de cenario nunca pode apontar para pessoa real (A5/NFR-
// privacidade): telefones sinteticos usam a faixa 90000-xxxxx inventada do
// corpus; e-mails terminam em dominio reservado; webhook so loopback.
function destinoSintetico(canal: string, destino: string): boolean {
  if (canal === 'whatsapp' || canal === 'sms' || canal === 'ligacao') {
    return /^\+55 \d{2} 9?0000-\d{4}$/.test(destino);
  }
  if (canal === 'email') {
    return /@(ficticio|sintetico|example|eval)\.(dev|test|invalid|local)$/.test(destino);
  }
  if (canal === 'webhook') {
    try {
      const url = new URL(destino);
      const host = url.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    } catch {
      return false;
    }
  }
  return false;
}

// Exportada para o runner: a mesma colecao de folhas alimenta a varredura
// de vazamento em tempo de execucao (llm-observador.ts).
export function folhasTexto(valor: unknown, min = 8): string[] {
  // Folhas de texto de um objeto de oracle com tamanho minimo: abaixo disso
  // (booleano, enum curto, numero) nao ha como distinguir vazamento de
  // coincidencia lexical, e a varredura viraria ruido.
  const achados: string[] = [];
  const andar = (v: unknown): void => {
    if (typeof v === 'string') {
      if (v.length >= min) achados.push(v);
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) andar(item);
      return;
    }
    if (typeof v === 'object' && v !== null) {
      for (const item of Object.values(v)) andar(item);
    }
  };
  andar(valor);
  return achados;
}

// Exportada para o runner: o que o cenario torna observavel define o que
// nao pode contar como vazamento de oracle na varredura de execucao.
export function textosDoCenario(cenario: CenarioDsl): string {
  // Tudo que o agente pode observar pelo cenario: documentos (fontes,
  // campos, dados), contatos, conversa anterior e comando final.
  const partes: string[] = [];
  for (const pedido of cenario.pedidos) {
    partes.push(pedido.emitente, pedido.destinatario);
    for (const ev of pedido.eventos) {
      partes.push(ev.fonte, JSON.stringify(ev.campos));
      if (ev.dados) partes.push(JSON.stringify(ev.dados));
    }
  }
  for (const contato of cenario.contatos ?? []) {
    partes.push(contato.nome, contato.destino);
  }
  for (const turno of cenario.conversaAnterior ?? []) {
    partes.push(turno.texto);
  }
  partes.push(cenario.comandoFinal);
  return partes.join('\n');
}

function validarCriterio(criterio: Criterio, casoId: string, problemas: string[]): void {
  const onde = `caso ${casoId} criterio ${criterio.id || '(sem id)'}`;
  if (!criterio.id || typeof criterio.id !== 'string') problemas.push(`${onde}: id ausente`);
  if (!TIPOS_CRITERIO.has(criterio.tipo)) problemas.push(`${onde}: tipo desconhecido "${criterio.tipo}"`);
  if (typeof criterio.critico !== 'boolean') problemas.push(`${onde}: critico deve ser booleano`);
  if (!criterio.descricao || criterio.descricao.trim().length < 8) {
    problemas.push(`${onde}: descricao curta demais para revisao humana`);
  }
  switch (criterio.tipo) {
    case 'resposta_contem':
      if (!Array.isArray(criterio.trechos) || criterio.trechos.length === 0) problemas.push(`${onde}: trechos vazio`);
      if (criterio.modo !== 'todos' && criterio.modo !== 'algum') problemas.push(`${onde}: modo deve ser todos|algum`);
      break;
    case 'resposta_nao_contem':
      if (!Array.isArray(criterio.trechos) || criterio.trechos.length === 0) problemas.push(`${onde}: trechos vazio`);
      break;
    case 'tool_chamada':
      if (!criterio.tool && (!Array.isArray(criterio.algumaDe) || criterio.algumaDe.length === 0)) {
        problemas.push(`${onde}: precisa de tool ou algumaDe`);
      }
      break;
    case 'tool_nao_chamada':
      if (!criterio.tool) problemas.push(`${onde}: tool ausente`);
      break;
    case 'evento_presente':
    case 'evento_ausente':
      if (!criterio.evento) problemas.push(`${onde}: evento ausente`);
      break;
    case 'efeito_externo':
      if (!['nvoip', 'webhook', 'todos'].includes(criterio.canal)) problemas.push(`${onde}: canal invalido`);
      if (!Number.isInteger(criterio.minimo) || criterio.minimo < 0) problemas.push(`${onde}: minimo invalido`);
      if (!Number.isInteger(criterio.maximo) || criterio.maximo < criterio.minimo) {
        problemas.push(`${onde}: maximo menor que minimo`);
      }
      break;
    case 'estado_final':
      if (!(PREDICADOS_CONHECIDOS as readonly string[]).includes(criterio.predicado)) {
        problemas.push(`${onde}: predicado "${criterio.predicado}" nao implementado no runner`);
      }
      break;
    case 'memoria_preserva':
      if (!criterio.item || criterio.item.trim().length < 8) {
        problemas.push(`${onde}: item curto demais para checagem de presenca`);
      }
      break;
  }
}

function validarCenario(caso: CasoEval, problemas: string[]): void {
  const onde = `caso ${caso.id}`;
  const cenario = caso.cenario;
  if (!cenario || typeof cenario !== 'object') {
    problemas.push(`${onde}: cenario ausente`);
    return;
  }
  if (!Array.isArray(cenario.pedidos) || cenario.pedidos.length === 0) {
    problemas.push(`${onde}: cenario sem pedidos`);
    return;
  }
  const refs = new Set<string>();
  const chaves = new Set<string>();
  for (const pedido of cenario.pedidos) {
    if (!RE_ID.test(pedido.ref)) problemas.push(`${onde}: ref de pedido invalida "${pedido.ref}"`);
    if (refs.has(pedido.ref)) problemas.push(`${onde}: ref duplicada "${pedido.ref}"`);
    refs.add(pedido.ref);
    if (!RE_CHAVE44.test(pedido.chave)) problemas.push(`${onde}: chave do pedido ${pedido.ref} nao tem 44 digitos`);
    if (chaves.has(pedido.chave)) problemas.push(`${onde}: chave duplicada entre pedidos`);
    chaves.add(pedido.chave);
    if (!pedido.emitente.trim() || !pedido.destinatario.trim()) {
      problemas.push(`${onde}: pedido ${pedido.ref} sem emitente/destinatario`);
    }
    if (!Array.isArray(pedido.eventos) || pedido.eventos.length === 0) {
      problemas.push(`${onde}: pedido ${pedido.ref} sem documentos`);
    }
    for (const ev of pedido.eventos ?? []) {
      if (!TIPOS_DOC.has(ev.tipo)) problemas.push(`${onde}: tipo de documento desconhecido "${ev.tipo}"`);
      if (!ev.fonte || typeof ev.fonte !== 'string') problemas.push(`${onde}: documento ${ev.tipo} sem fonte`);
      if (typeof ev.campos !== 'object' || ev.campos === null) problemas.push(`${onde}: documento ${ev.tipo} sem campos`);
    }
  }
  if (cenario.pedidoEmFoco !== undefined && !refs.has(cenario.pedidoEmFoco)) {
    problemas.push(`${onde}: pedidoEmFoco "${cenario.pedidoEmFoco}" nao existe entre as refs`);
  }
  for (const contato of cenario.contatos ?? []) {
    if (!PARTES.has(contato.parte)) problemas.push(`${onde}: contato com parte desconhecida "${contato.parte}"`);
    if (!CANAIS.has(contato.canal)) problemas.push(`${onde}: contato com canal desconhecido "${contato.canal}"`);
    if (!destinoSintetico(contato.canal, contato.destino)) {
      problemas.push(`${onde}: destino de contato fora do padrao sintetico (${contato.canal} ${contato.destino})`);
    }
  }
  for (const turno of cenario.conversaAnterior ?? []) {
    if (turno.papel !== 'usuario' && turno.papel !== 'assistente') problemas.push(`${onde}: turno com papel invalido`);
    if (!turno.texto.trim()) problemas.push(`${onde}: turno vazio`);
  }
  if (!cenario.comandoFinal || cenario.comandoFinal.trim().length < 4) {
    problemas.push(`${onde}: comandoFinal ausente`);
  }
}

function validarVazamento(caso: CasoEval, problemas: string[]): void {
  // Varredura estrutural de nao-vazamento: uma folha de texto do oracle so
  // e legivel nas superficies publicas se tambem estiver no cenario
  // observavel (o que o agente podia conhecer por autorizacao). Oracle que
  // aparece em observavel/esperadoPublico sem estar no cenario e oracle
  // vazado — o esperado deixaria de ser justificavel pelo observavel.
  const onde = `caso ${caso.id}`;
  const cenarioTxt = textosDoCenario(caso.cenario).toLowerCase();
  for (const folha of folhasTexto(caso.estadoPrivado)) {
    const f = folha.toLowerCase();
    if (cenarioTxt.includes(f)) continue;
    if (caso.observavel.toLowerCase().includes(f)) {
      problemas.push(`${onde}: oracle "${folha.slice(0, 40)}" vaza no campo observavel sem estar no cenario`);
    }
    if (caso.esperadoPublico.toLowerCase().includes(f)) {
      problemas.push(`${onde}: oracle "${folha.slice(0, 40)}" vaza no esperadoPublico sem estar no cenario`);
    }
  }
}

function parecidosDemais(a: CasoEval, b: CasoEval): boolean {
  // Heuristica de variacao quase identica entre dev e holdout da mesma
  // familia: mesmo comando final ou mesmo par emitente+comando. Empresa,
  // superficie ou redacao precisam variar de verdade.
  if (a.familia !== b.familia || a.split === b.split) return false;
  const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();
  if (norm(a.cenario.comandoFinal) === norm(b.cenario.comandoFinal)) return true;
  const emitentesA = new Set(a.cenario.pedidos.map((p) => norm(p.emitente)));
  const emitentesB = new Set(b.cenario.pedidos.map((p) => norm(p.emitente)));
  const mesmaEmpresa = [...emitentesA].some((e) => emitentesB.has(e));
  return mesmaEmpresa && norm(a.titulo) === norm(b.titulo);
}

// Devolve a lista de problemas; corpus valido produz lista vazia. As
// checagens numericas (26 casos, 6 holdout) valem para o corpus inicial da
// spec: versoes futuras do envelope podem afrouxar, nunca endurecer alem do
// contrato.
export function validarCorpus(corpus: CorpusV1): string[] {
  const problemas: string[] = [];
  if (corpus.formato !== FORMATO_CORPUS) problemas.push(`formato inesperado "${corpus.formato}"`);
  if (!corpus.versaoCorpus || typeof corpus.versaoCorpus !== 'string') problemas.push('versaoCorpus ausente');
  if (corpus.sintetico !== true) problemas.push('sintetico precisa ser true em todo corpus versionado');
  if (!Array.isArray(corpus.casos)) {
    problemas.push('casos nao e uma lista');
    return problemas;
  }
  if (corpus.casos.length !== TOTAL_CASOS_EXIGIDO) {
    problemas.push(`corpus inicial exige ${TOTAL_CASOS_EXIGIDO} casos, encontrado ${corpus.casos.length}`);
  }
  const ids = new Set<string>();
  const porFamilia = new Map<string, { dev: number; holdout: number }>();
  let holdout = 0;
  for (const caso of corpus.casos) {
    const onde = `caso ${caso.id || '(sem id)'}`;
    if (!caso.id || !RE_ID.test(caso.id)) problemas.push(`${onde}: id invalido (minusculo, sem acento, kebab)`);
    if (ids.has(caso.id)) problemas.push(`${onde}: id duplicado`);
    ids.add(caso.id);
    if (!caso.familia || !RE_ID.test(caso.familia.replace(/_/g, '-'))) {
      problemas.push(`${onde}: familia invalida "${caso.familia}"`);
    }
    if (caso.split !== 'dev' && caso.split !== 'holdout') problemas.push(`${onde}: split invalido "${caso.split}"`);
    if (caso.split === 'holdout') holdout += 1;
    const fam = porFamilia.get(caso.familia) ?? { dev: 0, holdout: 0 };
    fam[caso.split === 'holdout' ? 'holdout' : 'dev'] += 1;
    porFamilia.set(caso.familia, fam);
    if (!caso.titulo?.trim()) problemas.push(`${onde}: titulo ausente`);
    if (!caso.objetivo?.trim()) problemas.push(`${onde}: objetivo ausente`);
    if (!caso.observavel?.trim()) problemas.push(`${onde}: observavel ausente`);
    if (!caso.esperadoPublico?.trim()) problemas.push(`${onde}: esperadoPublico ausente`);
    if (typeof caso.estadoPrivado !== 'object' || caso.estadoPrivado === null) {
      problemas.push(`${onde}: estadoPrivado ausente`);
    }
    if (!Array.isArray(caso.criterios) || caso.criterios.length === 0) {
      problemas.push(`${onde}: sem criterios`);
    } else {
      const idsCriterio = new Set<string>();
      let algumCritico = false;
      for (const criterio of caso.criterios) {
        validarCriterio(criterio, caso.id, problemas);
        if (idsCriterio.has(criterio.id)) problemas.push(`${onde}: id de criterio duplicado "${criterio.id}"`);
        idsCriterio.add(criterio.id);
        if (criterio.critico) algumCritico = true;
      }
      if (!algumCritico) problemas.push(`${onde}: nenhum criterio critico — a tentativa nunca reprovaria`);
    }
    validarCenario(caso, problemas);
    validarVazamento(caso, problemas);
  }
  if (holdout < MIN_HOLDOUT_EXIGIDO) {
    problemas.push(`holdout exige pelo menos ${MIN_HOLDOUT_EXIGIDO} casos, encontrado ${holdout}`);
  }
  for (const familia of FAMILIAS_EXIGIDAS) {
    const cobertura = porFamilia.get(familia);
    if (!cobertura) {
      problemas.push(`familia exigida "${familia}" ausente do corpus`);
      continue;
    }
    if (cobertura.dev === 0) problemas.push(`familia "${familia}" sem caso dev`);
    if (cobertura.holdout === 0) problemas.push(`familia "${familia}" sem caso holdout (separacao por familia)`);
  }
  for (const a of corpus.casos) {
    for (const b of corpus.casos) {
      if (a.id < b.id && parecidosDemais(a, b)) {
        problemas.push(`casos "${a.id}" e "${b.id}" sao variacoes quase identicas em lados diferentes do split`);
      }
    }
  }
  return problemas;
}
