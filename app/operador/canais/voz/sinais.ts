// Sinais deterministicos do fim da ligacao (spec 0021, ligacao mais
// conversada). Le o objeto `call` da Retell (disconnection_reason,
// duration_ms, transcricao e tool calls) e classifica o que aconteceu sem
// LLM: caixa postal, URA navegada e retorno combinado. O resultado vai no
// payload de ligacao_concluida para a politica e a memoria aprenderem:
// caixa postal conta como tentativa sem contato e pede outro canal mais
// cedo; a opcao de URA que chegou a pessoa vale ouro na agenda.
//
// Ordem das fontes: 1) o que a Retell ja detectou (disconnection_reason
// voicemail_reached/ivr_reached e call_analysis.in_voicemail, quando a
// deteccao nativa esta ligada no agente); 2) os campos de extracao que o
// agente devolve em custom_analysis_data (ANALISE_POS_LIGACAO); 3) as
// nossas regras sobre a transcricao (saudacao de correio, menu "disque N",
// tecla discada, pedido de retorno) e a duracao sem fala humana.

export const RESULTADO_CAIXA_POSTAL = 'caixa_postal';

// Ligacao que conectou e nao teve nenhuma fala da transportadora em menos
// de N ms: atendeu uma maquina (correio de voz, URA que nao falou ou caiu
// no mudo). Conta como caixa postal para a politica tentar outro canal.
export const LIMIAR_CAIXA_POSTAL_SEM_FALA_MS = 15_000;

export interface SinaisLigacao {
  caixaPostal: boolean;
  uraDetectada: boolean;
  uraOpcao?: string; // teclas usadas, na ordem, separadas por '>' (ex.: '2' ou '1>4')
  promessaDeHorario: boolean;
  codigos: string[]; // quais detectores dispararam, em snake_case
}

interface FalaLike {
  quem: 'agente' | 'transportadora';
  texto: string;
}

// Motivos de desconexao da Retell que ja dizem maquina (documentados):
// voicemail_reached exige a deteccao de caixa postal ligada no agente,
// ivr_reached o IVR hangup. Sem a conta o agente pode nao ter nenhum dos
// dois: dai pesam os sinais de transcricao e duracao abaixo.
const MOTIVOS_CAIXA_POSTAL = new Set(['voicemail_reached']);
const MOTIVOS_URA = new Set(['ivr_reached']);

// Saudacao tipica de correio de voz/secretaria. Forte de proposito: frase
// de maquina ("deixe sua mensagem", "apos o sinal"), nunca contexto humano
// como "ligue depois" (isso e promessa de retorno, sinal proprio).
const RE_CAIXA_POSTAL =
  /\bcaixa\s+(?:de\s+)?(?:mensagens?|postal)\b|\bsecret[aá]ria\s+eletr[oô]nica\b|\bdeixe\s+(?:a\s+sua\s+|sua\s+|um\s+)?(?:mensagem|recado)\b|\b(?:ap[oó]s|depois\s+d)\s*o\s+sinal\b|\bgrave?\s+(?:a\s+sua\s+|sua\s+)?mensagem\b|\bn[aã]o\s+podemos\s+atender\b|\bhor[aá]rio\s+de\s+atendimento\b/i;

// Menu de opcoes: verbo de discagem + opcao numerada/tecla. "Digite o
// número da nota" nao entra: a opcao pedida e digito, extenso, tecla,
// asterisco ou cerquilha, nunca a palavra "numero" solta.
const RE_URA =
  /\b(?:disque|digite|pressione|tecle|selecione)\s+(?:a\s+tecla\s+|\d|um|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|zero|asterisco|cerquilha|uma\s+das\s+op)/i;

// Pedido de retorno feito pela transportadora: verbo de ligar/retornar +
// referencia de tempo. So conta com pessoa do outro lado (ver caixaPostal).
// Sem \b antes da referencia: "às 10" comeca com letra acentuada, que o \b
// do JS nao trata como caractere de palavra.
const RE_PROMESSA =
  /\b(?:ligar?|ligue|retorn[ae]r?|telefon[ae]r?|cham[ae]r?|passa(?:r|ndo)?\s+aqui|retorno)\b[^\n!?]{0,40}?(?:depois|mais\s+tarde|amanh[ãa]|outro\s+dia|outro\s+hor[áa]rio|de\s+(?:manh[ãa]|tarde)|(?:segunda|ter[çc]a|quarta|quinta|sexta)(?:[\s-]?feira)?|semana\s+que\s+vem|[aà]s\s+\d{1,2}|\d{1,2}\s*horas?)/i;

// Ferramenta de tecla DTMF no transcript_with_tool_calls: a embutida da
// Retell (press_digit) e o nosso nome em pt-BR, com folga para variacao.
const RE_FERRAMENTA_TECLA = /press_?digit|pressionar|tecla|dtmf|d[ií]gito/i;

const RE_TECLA = /[0-9*#]+/g;
const RE_URA_OPCAO = /^[0-9*#>]{1,32}$/;

// Invocacoes de ferramenta na transcricao: transcript_with_tool_calls tem
// os argumentos; transcript_object costuma trazer so o nome em content.
function invocacoes(call: Record<string, unknown>): Array<{ nome: string; argumentos: string }> {
  const lista = (call['transcript_with_tool_calls'] ?? call['transcript_object']) as unknown;
  if (!Array.isArray(lista)) return [];
  const out: Array<{ nome: string; argumentos: string }> = [];
  for (const item of lista.slice(0, 500)) {
    const i = item as { role?: unknown; name?: unknown; content?: unknown; arguments?: unknown } | null;
    if (i?.role !== 'tool_call_invocation' && i?.role !== 'tool_call_result') continue;
    const nome = typeof i.name === 'string' ? i.name : typeof i.content === 'string' ? i.content : '';
    if (!nome) continue;
    const argumentos = typeof i.arguments === 'string' ? i.arguments : i.arguments ? JSON.stringify(i.arguments) : '';
    out.push({ nome, argumentos });
  }
  return out;
}

// Teclas discadas na ordem: '2', '1>4'. Deduplica mantendo a sequencia.
function teclasDasInvocacoes(call: Record<string, unknown>): string | undefined {
  const passos: string[] = [];
  for (const inv of invocacoes(call)) {
    if (!RE_FERRAMENTA_TECLA.test(inv.nome)) continue;
    const achadas = inv.argumentos.match(RE_TECLA) ?? [];
    for (const t of achadas) if (t.length <= 8) passos.push(t);
  }
  return passos.length ? passos.join('>') : undefined;
}

// Campos de extracao do agente (ANALISE_POS_LIGACAO), quando o evento traz
// call_analysis (call_analyzed; call_ended nao inclui). Nomes alternativos
// aceitos cobrem configuracao manual equivalente.
function leituraAnalise(call: Record<string, unknown>): { voicemail: boolean; ura: boolean; uraOpcao?: string; promessa: boolean } {
  const a = call['call_analysis'] as { in_voicemail?: unknown; custom_analysis_data?: unknown } | null | undefined;
  if (!a || typeof a !== 'object') return { voicemail: false, ura: false, promessa: false };
  const c = (a.custom_analysis_data ?? {}) as Record<string, unknown>;
  const texto = (k: string): string => (typeof c[k] === 'string' ? (c[k] as string).trim() : '');
  const uraOpcao = texto('ura_opcao') || texto('ivr_path');
  const promessa = texto('promessa_horario') || texto('retorno_pedido');
  return {
    voicemail: a.in_voicemail === true || c['voicemail'] === true,
    ura: c['ura_encontrada'] === true || c['hit_ivr'] === true || uraOpcao !== '',
    ...(RE_URA_OPCAO.test(uraOpcao.replace(/\s+/g, '')) ? { uraOpcao: uraOpcao.replace(/\s+/g, '') } : {}),
    promessa: promessa !== '',
  };
}

// Classifica o fim da ligacao. So codigos entram no resultado; nada de
// texto cru da transcricao (ela fica na evidencia por hash).
export function sinaisDaLigacao(call: unknown, falas: readonly FalaLike[]): SinaisLigacao {
  const c = (call ?? {}) as Record<string, unknown>;
  const motivoFim = typeof c['disconnection_reason'] === 'string' ? (c['disconnection_reason'] as string).toLowerCase() : '';
  const duracaoMs = typeof c['duration_ms'] === 'number' && c['duration_ms'] >= 0 ? (c['duration_ms'] as number) : null;
  const falasTransportadora = falas.filter((f) => f.quem === 'transportadora');
  const analise = leituraAnalise(c);
  const codigos: string[] = [];

  // Caixa postal: sinal do fornecedor, extracao do agente, saudacao de
  // correio na transcricao ou ligacao curta demais sem fala humana.
  if (MOTIVOS_CAIXA_POSTAL.has(motivoFim)) codigos.push('fim_caixa_postal');
  if (analise.voicemail) codigos.push('analise_caixa_postal');
  if (falasTransportadora.some((f) => RE_CAIXA_POSTAL.test(f.texto))) codigos.push('transcricao_caixa_postal');
  if (duracaoMs !== null && duracaoMs < LIMIAR_CAIXA_POSTAL_SEM_FALA_MS && falasTransportadora.length === 0) {
    codigos.push('curta_sem_fala');
  }
  const caixaPostal =
    codigos.includes('fim_caixa_postal') ||
    codigos.includes('analise_caixa_postal') ||
    codigos.includes('transcricao_caixa_postal') ||
    codigos.includes('curta_sem_fala');

  // URA: motivo da Retell, extracao do agente, menu na transcricao ou tecla
  // DTMF discada. uraOpcao vem da tecla; a extracao cobre menu falado.
  let uraDetectada = false;
  let uraOpcao: string | undefined;
  if (MOTIVOS_URA.has(motivoFim)) {
    uraDetectada = true;
    codigos.push('fim_ura');
  }
  if (analise.ura) codigos.push('analise_ura');
  if (falasTransportadora.some((f) => RE_URA.test(f.texto))) {
    uraDetectada = true;
    codigos.push('transcricao_ura');
  }
  const teclas = teclasDasInvocacoes(c);
  if (teclas) {
    uraDetectada = true;
    uraOpcao = teclas;
    codigos.push('tecla_ura');
  }
  if (analise.ura) uraDetectada = true;
  if (!uraOpcao && analise.uraOpcao) uraOpcao = analise.uraOpcao;

  // Retorno combinado: so faz sentido com pessoa do outro lado. Uma
  // gravacao de correio pedindo "ligue depois" nao e promessa.
  let promessaDeHorario = false;
  if (!caixaPostal) {
    if (falasTransportadora.some((f) => RE_PROMESSA.test(f.texto))) {
      promessaDeHorario = true;
      codigos.push('promessa_de_horario');
    }
    if (analise.promessa) {
      promessaDeHorario = true;
      codigos.push('analise_promessa');
    }
  }

  return { caixaPostal, uraDetectada, ...(uraOpcao ? { uraOpcao } : {}), promessaDeHorario, codigos };
}
