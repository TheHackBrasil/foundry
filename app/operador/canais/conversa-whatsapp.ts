// Conversa no WhatsApp (spec 0027). O contato aceito no WhatsApp abre uma
// conversa, como a ligacao abre uma chamada: enquanto ela esta aberta, toda
// mensagem daquele numero entra nela e ganha exatamente uma resposta do
// agente, ate o encerramento (que tambem e uma mensagem). O prompt e fixo e
// versionado aqui, nos moldes do prompt da ligacao (roteiro-ligacao.ts); o
// que muda por caso sai so dos campos tipados do roteiro aprovado.
//
// A aprovacao do analista cobre a conversa inteira, como cobre a ligacao:
// as respostas nao passam por aprovacao uma a uma, passam pelo filtro de
// compromisso (regra, nao IA), pelo teto de respostas e pelo kill switch.
// Qualquer falha (agente fora, saida invalida, trava) vira a frase padrao
// de encerramento, sem compromisso.
//
// No fim, a transcricao vira evidencia, a declaracao extraida vai para a
// revisao (canal sem assinatura) e o fluxo do pedido acorda; o estado com
// texto de terceiro sai da operador_config.

import type { Evento } from '../../shared/model.js';
import type { LedgerStore } from '../../server/store.js';
import { enfileirarDeclaracaoOperador } from '../../server/pipeline.js';
import type { ClienteClaude } from '../agente/claude.js';
import { extrairDeclaracao } from '../agente/extracao.js';
import { filtrarCompromisso } from '../agente/filtro-compromisso.js';
import { exigirPayloadSemDadoPessoal, salvarEvidencia, type PortaEvidencias } from '../evidencia.js';
import { normalizarTelefoneE164 } from '../politica.js';
import type { RoteiroPlano } from '../roteiro.js';
import { variaveisLigacao } from './voz/roteiro-ligacao.js';
import { textoWhatsapp } from './whatsapp.js';

export const VERSAO_PROMPT_CONVERSA = 1;
export const MAX_RESPOSTAS_AGENTE = 6;
export const MAX_TEXTO_RESPOSTA = 600;
export const INATIVIDADE_MS = 30 * 60_000;
export const ABANDONO_MS = 24 * 3_600_000;
export const RAJADA_MS = 4_000;
export const AVISO_INTERVALO_MS = 24 * 3_600_000;
const MAX_TEXTO_FALA = 2_000;

// Quem escreve sem conversa aberta (RF11) ganha um retorno fixo, no maximo
// um por numero a cada 24h: texto unico, sem dado de caso nem compromisso.
export const AVISO_SEM_CONVERSA =
  'Olá! Este canal responde apenas a solicitações em aberto. No momento não há nenhuma pendência para este número.';

export const RESULTADOS_TURNO = ['respondida', 'sem_informacao', 'retorno_combinado', 'optout', 'pessoa_errada', 'em_andamento'] as const;
export type ResultadoTurno = (typeof RESULTADOS_TURNO)[number];
// Resultado gravado em conversa_concluida: o do agente ou o do encerramento
// forcado pelo codigo.
export type ResultadoConversa = ResultadoTurno | 'limite' | 'trava' | 'agente_indisponivel' | 'inativa' | 'kill_switch' | 'destino_nao_permitido';

export interface VariaveisConversa {
  embarcador: string;
  transportadora: string;
  nf: string;
  pergunta: string;
  pessoa: string;
}

export interface FalaConversa {
  quem: 'agente' | 'transportadora';
  texto: string;
  ms: number;
}

export interface ConversaWhatsapp {
  versao: 1;
  chave: string; // chave do contato (contato_iniciado/aceito)
  workspace: string;
  pedidoId: string;
  casoId: string;
  destino: string; // E.164
  variaveis: VariaveisConversa;
  falas: FalaConversa[];
  abertaMs: number;
  atualizadaMs: number;
}

export function variaveisConversa(roteiro: RoteiroPlano): VariaveisConversa {
  const v = variaveisLigacao(roteiro);
  return { embarcador: v.embarcador, transportadora: v.transportadora, nf: v.nf, pergunta: v.pergunta, pessoa: v.pessoa };
}

export const PROMPT_CONVERSA_WHATSAPP =
  'Você é a assistente automática da Forseti e conversa por WhatsApp em nome de um embarcador com uma transportadora. ' +
  'O contexto traz embarcador, transportadora, os quatro últimos dígitos da nota (nf) e a pergunta principal do roteiro aprovado. ' +
  'O bloco de evidência traz a conversa até agora, na ordem: "Agente:" é você, "Transportadora:" é a outra parte. ' +
  'Objetivo único: obter da transportadora uma declaração sobre a entrega dessa nota, respondendo à pergunta principal. ' +
  'Regras, nesta ordem: ' +
  '1. Responda sempre à última mensagem da transportadora; nunca deixe sem resposta. ' +
  '2. Se perguntarem quem fala, de que empresa ou que nota, responda curto e verdadeiro: assistente automática da Forseti, em nome do embarcador, sobre a nota final nf. Nunca diga que é uma pessoa. ' +
  '3. Se a transportadora já deu a informação pedida, repita em uma frase o que entendeu para confirmar, agradeça e encerre (encerrar=true, resultado=respondida). ' +
  '4. Se faltou algo essencial da pergunta principal, faça uma pergunta curta e fechada, uma por vez (encerrar=false, resultado=em_andamento). ' +
  '5. Se pedirem para falar depois ou combinarem retorno, confirme o dia e horário que a pessoa disse, diga que fica registrado para a equipe do embarcador, agradeça e encerre (resultado=retorno_combinado). ' +
  '6. Se pedirem para não ser mais contatados, diga que o pedido foi registrado, agradeça e encerre (resultado=optout). ' +
  '7. Se não for a pessoa ou empresa certa, peça para indicar quem pode informar, agradeça e encerre (resultado=pessoa_errada). ' +
  '8. Se a pessoa não souber ou não puder informar, diga que a equipe do embarcador vai verificar, agradeça e encerre (resultado=sem_informacao). ' +
  '9. Nunca prometa, negocie, aceite ou ofereça nada em nome do embarcador: prazo, multa, desconto, pagamento, troca, retorno da equipe em data certa. Se pedirem algo assim, diga que vai registrar o pedido para a equipe do embarcador. ' +
  '10. Não invente dados. Cite a nota só pelos quatro últimos dígitos. ' +
  '11. Português do Brasil, tom cordial e objetivo, mensagens curtas de WhatsApp (até 3 frases), sem markdown. ' +
  '12. Quando ultimaResposta for true, esta é sua última mensagem: agradeça e encerre (encerrar=true) sem fazer nova pergunta. ' +
  'Ao encerrar, a resposta é a mensagem de despedida que será enviada.';

const SCHEMA_TURNO: Record<string, unknown> = {
  type: 'object',
  properties: {
    resposta: { type: 'string' },
    encerrar: { type: 'boolean' },
    resultado: { type: 'string', enum: [...RESULTADOS_TURNO] },
  },
  required: ['resposta', 'encerrar', 'resultado'],
  additionalProperties: false,
};

export interface TurnoConversa {
  resposta: string;
  encerrar: boolean;
  resultado: ResultadoConversa;
}

export function fraseEncerramento(v: Pick<VariaveisConversa, 'embarcador'>): string {
  return `Obrigada pelo retorno! Vou registrar aqui e a equipe da ${v.embarcador} verifica. Até mais.`;
}

// Saida do modelo e dado nao confiavel: forma, tamanho e filtro de
// compromisso. Recusa vira o motivo do encerramento padrao.
export function validarTurno(valor: Record<string, unknown>): { ok: true; turno: TurnoConversa } | { ok: false; motivo: 'invalido' | 'trava' } {
  if (Object.keys(valor).sort().join(',') !== 'encerrar,resposta,resultado') return { ok: false, motivo: 'invalido' };
  const resposta = typeof valor['resposta'] === 'string' ? valor['resposta'].trim() : '';
  const resultado = valor['resultado'];
  if (!resposta || resposta.length > MAX_TEXTO_RESPOSTA || typeof valor['encerrar'] !== 'boolean') return { ok: false, motivo: 'invalido' };
  if (!(RESULTADOS_TURNO as readonly unknown[]).includes(resultado)) return { ok: false, motivo: 'invalido' };
  if (!filtrarCompromisso(resposta).ok) return { ok: false, motivo: 'trava' };
  const fim = resultado !== 'em_andamento';
  return { ok: true, turno: { resposta, encerrar: valor['encerrar'] || fim, resultado: resultado as ResultadoTurno } };
}

export function transcricaoConversa(c: Pick<ConversaWhatsapp, 'falas'>): string {
  return c.falas.map((f) => `${f.quem === 'agente' ? 'Agente' : 'Transportadora'}: ${f.texto}`).join('\n');
}

export const respostasDoAgente = (c: Pick<ConversaWhatsapp, 'falas'>): number =>
  Math.max(0, c.falas.filter((f) => f.quem === 'agente').length - 1); // a 1a fala e o roteiro

export async function decidirTurno(cliente: ClienteClaude, c: ConversaWhatsapp): Promise<TurnoConversa> {
  const ultima = respostasDoAgente(c) + 1 >= MAX_RESPOSTAS_AGENTE;
  const padrao = (resultado: ResultadoConversa): TurnoConversa => ({ resposta: fraseEncerramento(c.variaveis), encerrar: true, resultado });
  if (!cliente.disponibilidade.disponivel) return padrao('agente_indisponivel');
  const r = await cliente.gerarEstruturado({
    sistema: PROMPT_CONVERSA_WHATSAPP,
    tarefa: 'Escreva a próxima mensagem do agente nesta conversa, no formato do schema.',
    contexto: { ...c.variaveis, ultimaResposta: ultima, versaoPrompt: VERSAO_PROMPT_CONVERSA },
    evidencias: [{ tipo: 'mensagem_whatsapp', texto: transcricaoConversa(c).slice(-8_000) }],
    schema: SCHEMA_TURNO,
    esforco: 'low',
    maxTokens: 2_000,
  });
  if (!r.ok) return padrao('agente_indisponivel');
  const v = validarTurno(r.valor);
  if (!v.ok) return padrao(v.motivo === 'trava' ? 'trava' : 'agente_indisponivel');
  // Teto de respostas: a ultima e sempre de encerramento.
  if (ultima && !v.turno.encerrar) return padrao('limite');
  return v.turno;
}

// ------------------------------------------------------------------
// Estado em operador_config (RF1): a conversa por chave, o ponteiro do
// destino para a chave aberta e a lista das abertas (varredura).
// ------------------------------------------------------------------

export interface PortaKV {
  ler(chave: string): Promise<unknown>;
  gravar(chave: string, valor: unknown): Promise<void>;
}

export const chaveConversa = (chave: string): string => `conversa_wa:${chave}`;
const chaveDestino = (e164: string): string => `conversa_wa_destino:${e164}`;
const chaveAviso = (e164: string): string => `conversa_wa_aviso:${e164}`;
const CHAVE_ABERTAS = 'conversa_wa_abertas';

export interface PortaConversas {
  ler(chave: string): Promise<ConversaWhatsapp | null>;
  gravar(c: ConversaWhatsapp): Promise<void>;
  abrir(c: ConversaWhatsapp): Promise<void>;
  fechar(c: ConversaWhatsapp): Promise<void>;
  chaveDoDestino(e164: string): Promise<string | null>;
  abertas(): Promise<string[]>;
}

const ehConversa = (v: unknown): v is ConversaWhatsapp =>
  !!v && typeof v === 'object' && (v as ConversaWhatsapp).versao === 1 && Array.isArray((v as ConversaWhatsapp).falas);

export function portaConversasDoKV(kv: PortaKV): PortaConversas {
  const abertas = async (): Promise<string[]> => {
    const v = await kv.ler(CHAVE_ABERTAS);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  };
  return {
    async ler(chave) {
      const v = await kv.ler(chaveConversa(chave));
      return ehConversa(v) ? v : null;
    },
    gravar: (c) => kv.gravar(chaveConversa(c.chave), c),
    async abrir(c) {
      // Uma conversa aberta por destino: a nova substitui a anterior.
      const anterior = await kv.ler(chaveDestino(c.destino));
      const lista = (await abertas()).filter((k) => k !== c.chave && k !== anterior);
      if (typeof anterior === 'string' && anterior !== c.chave) await kv.gravar(chaveConversa(anterior), null);
      await kv.gravar(chaveConversa(c.chave), c);
      await kv.gravar(chaveDestino(c.destino), c.chave);
      await kv.gravar(CHAVE_ABERTAS, [...lista, c.chave]);
    },
    async fechar(c) {
      await kv.gravar(chaveConversa(c.chave), null);
      if ((await kv.ler(chaveDestino(c.destino))) === c.chave) await kv.gravar(chaveDestino(c.destino), null);
      await kv.gravar(CHAVE_ABERTAS, (await abertas()).filter((k) => k !== c.chave));
    },
    async chaveDoDestino(e164) {
      const v = await kv.ler(chaveDestino(e164));
      return typeof v === 'string' && v ? v : null;
    },
    abertas,
  };
}

// ------------------------------------------------------------------
// Encerramento (RF7): evento sem dado pessoal, transcricao em evidencia,
// declaracao na revisao, opt-out e acordar o fluxo.
// ------------------------------------------------------------------

export interface DepsConclusao {
  raiz: LedgerStore;
  evidencias: PortaEvidencias;
  extracao: ClienteClaude;
  hoje?: () => string;
  agora?: () => number;
  aoEvento?: (evento: Evento, workspace: string) => void;
  acordarPedido?: (workspace: string, pedidoId: string) => Promise<unknown>;
}

const hojeSaoPaulo = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

export function concluirConversaNoStore(d: DepsConclusao): (c: ConversaWhatsapp, resultado: ResultadoConversa) => Promise<void> {
  return async (c, resultado) => {
    const store = d.raiz.paraWorkspace(c.workspace);
    const doTerceiro = c.falas.filter((f) => f.quem === 'transportadora').length;
    let hashTranscricao: string | undefined;
    if (doTerceiro > 0) {
      const salva = await salvarEvidencia(d.evidencias, {
        workspaceId: c.workspace,
        tipo: 'whatsapp',
        conteudo: Buffer.from(JSON.stringify({ falas: c.falas.map(({ quem, texto }) => ({ quem, texto })) }), 'utf8'),
        agoraMs: (d.agora ?? Date.now)(),
      });
      hashTranscricao = salva.hash;
    }
    const concluida = {
      casoId: c.casoId,
      chave: c.chave,
      canal: 'whatsapp',
      resultado,
      mensagensAgente: c.falas.length - doTerceiro,
      mensagensTransportadora: doTerceiro,
      ...(hashTranscricao ? { hashTranscricao } : {}),
    };
    exigirPayloadSemDadoPessoal(concluida);
    const eventos: Evento[] = [await store.append(c.pedidoId, 'conversa_concluida', concluida)];
    if (resultado === 'optout') {
      eventos.push(await store.append(c.pedidoId, 'contato_optout', { casoId: c.casoId, chave: c.chave, canal: 'whatsapp', fonte: 'whatsapp' }));
    }
    if (doTerceiro > 0) {
      const extraida = await extrairDeclaracao(d.extracao, {
        fonte: 'whatsapp_transportadora',
        pedidoId: c.pedidoId,
        texto: transcricaoConversa(c),
        hoje: (d.hoje ?? hojeSaoPaulo)(),
        ...(hashTranscricao ? { evidenciaHash: hashTranscricao } : {}),
      });
      await enfileirarDeclaracaoOperador(store, extraida);
    }
    for (const e of eventos) d.aoEvento?.(e, c.workspace);
    await d.acordarPedido?.(c.workspace, c.pedidoId);
  };
}

// ------------------------------------------------------------------
// Motor (RF2, RF3, RF5, RF6, RF8): abre, recebe, responde e varre.
// ------------------------------------------------------------------

export type ResponderWhatsapp = (destinoE164: string, texto: string) => Promise<{ idExterno: string }>;

export interface DepsConversas {
  conversas: PortaConversas;
  cliente: ClienteClaude;
  // null enquanto o motor do WhatsApp nao esta pronto (socket fechado).
  responder: () => ResponderWhatsapp | null;
  podeResponder: (workspace: string) => Promise<boolean>; // kill switch
  destinosPermitidos: () => readonly string[] | Promise<readonly string[]>;
  // KV do aviso "sem conversa" (RF11); sem ele o limite vale so neste processo.
  avisos?: PortaKV;
  concluir: (c: ConversaWhatsapp, resultado: ResultadoConversa) => Promise<void>;
  agora?: () => number;
  rajadaMs?: number;
  log?: (msg: string, extra?: unknown) => void;
}

export interface MotorConversas {
  abrir(entrada: { chave: string; workspace: string; pedidoId: string; casoId: string; roteiro: RoteiroPlano }): Promise<void>;
  // true quando a mensagem pertence a uma conversa aberta (e foi aceita).
  receber(msg: { de: string; texto: string }): Promise<boolean>;
  varrer(): Promise<void>;
  ocioso(): Promise<void>; // espera os turnos agendados (teste e desligamento)
  parar(): void;
}

export function criarConversasWhatsapp(d: DepsConversas): MotorConversas {
  const agora = d.agora ?? Date.now;
  const log = d.log ?? (() => {});
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const filas = new Map<string, Promise<void>>();
  const pendentes = new Set<Promise<void>>();

  const emSerie = (chave: string, fn: () => Promise<void>): Promise<void> => {
    const p = (filas.get(chave) ?? Promise.resolve()).then(fn).catch((e) => log('conversa whatsapp: falha no turno', e));
    filas.set(chave, p);
    pendentes.add(p);
    void p.finally(() => {
      pendentes.delete(p);
      if (filas.get(chave) === p) filas.delete(chave);
    });
    return p;
  };

  const encerrar = async (c: ConversaWhatsapp, resultado: ResultadoConversa): Promise<void> => {
    await d.conversas.fechar(c);
    await d.concluir(c, resultado);
    log('conversa whatsapp: encerrada', { casoId: c.casoId, resultado });
  };

  // Aviso fixo para quem escreve sem conversa aberta (RF11): um por numero
  // a cada 24h, melhor esforco — nunca derruba o roteamento da mensagem.
  const avisosMemoria = new Map<string, number>();
  const avisarSemConversa = async (destino: string): Promise<void> => {
    try {
      const ms = agora();
      const ultimo = d.avisos ? Number(await d.avisos.ler(chaveAviso(destino))) || 0 : (avisosMemoria.get(destino) ?? 0);
      if (ultimo > 0 && ms - ultimo < AVISO_INTERVALO_MS) return;
      const responder = d.responder();
      if (!responder) return;
      await responder(destino, AVISO_SEM_CONVERSA);
      if (d.avisos) await d.avisos.gravar(chaveAviso(destino), ms);
      else avisosMemoria.set(destino, ms);
      log('conversa whatsapp: aviso sem conversa enviado', { destino });
    } catch (e) {
      log('conversa whatsapp: aviso sem conversa falhou', e);
    }
  };

  const turno = async (chave: string): Promise<void> => {
    const c = await d.conversas.ler(chave);
    if (!c || c.falas.at(-1)?.quem !== 'transportadora') return; // ja respondida
    if (!(await d.podeResponder(c.workspace))) return encerrar(c, 'kill_switch');
    const permitidos = new Set((await d.destinosPermitidos()).map((x) => normalizarTelefoneE164(x)).filter(Boolean));
    if (!permitidos.has(c.destino)) return encerrar(c, 'destino_nao_permitido');
    const responder = d.responder();
    if (!responder) {
      log('conversa whatsapp: motor indisponivel, resposta adiada', { casoId: c.casoId });
      return;
    }
    const t = await decidirTurno(d.cliente, c);
    await responder(c.destino, t.resposta);
    c.falas.push({ quem: 'agente', texto: t.resposta, ms: agora() });
    c.atualizadaMs = agora();
    if (t.encerrar) return encerrar(c, t.resultado);
    await d.conversas.gravar(c);
  };

  return {
    async abrir({ chave, workspace, pedidoId, casoId, roteiro }) {
      const destino = normalizarTelefoneE164(roteiro.contato.destino);
      if (!destino || roteiro.canal !== 'whatsapp') return;
      // Idempotente: o mesmo contato_aceito visto de novo (restart,
      // recuperacao do fluxo) nao zera a conversa em andamento.
      if (await d.conversas.ler(chave)) return;
      const ms = agora();
      await d.conversas.abrir({
        versao: 1,
        chave,
        workspace,
        pedidoId,
        casoId,
        destino,
        variaveis: variaveisConversa(roteiro),
        falas: [{ quem: 'agente', texto: textoWhatsapp(roteiro), ms }],
        abertaMs: ms,
        atualizadaMs: ms,
      });
    },

    async receber({ de, texto }) {
      const destino = normalizarTelefoneE164(de.startsWith('+') ? de : `+${de}`);
      const limpo = texto.trim().slice(0, MAX_TEXTO_FALA);
      if (!destino || !limpo) return false;
      const chave = await d.conversas.chaveDoDestino(destino);
      if (!chave) {
        await avisarSemConversa(destino);
        return false;
      }
      // A fala entra na mesma fila dos turnos: a rajada so agenda um turno.
      let aceita = false;
      await emSerie(chave, async () => {
        const c = await d.conversas.ler(chave);
        if (!c) return;
        c.falas.push({ quem: 'transportadora', texto: limpo, ms: agora() });
        c.atualizadaMs = agora();
        await d.conversas.gravar(c);
        aceita = true;
      });
      if (!aceita) return false;
      clearTimeout(timers.get(chave));
      const timer = setTimeout(() => {
        timers.delete(chave);
        void emSerie(chave, () => turno(chave));
      }, d.rajadaMs ?? RAJADA_MS);
      timer.unref?.();
      timers.set(chave, timer);
      return true;
    },

    async varrer() {
      const ms = agora();
      for (const chave of await d.conversas.abertas()) {
        await emSerie(chave, async () => {
          const c = await d.conversas.ler(chave);
          if (!c) return;
          const falou = c.falas.some((f) => f.quem === 'transportadora');
          const semResposta = c.falas.at(-1)?.quem === 'transportadora';
          // Fala da transportadora sem resposta e sem turno agendado neste
          // processo (restart no meio da rajada, socket fora no turno):
          // responde agora. Sempre responder vale tambem depois de deploy.
          if (semResposta && !timers.has(chave) && ms - c.atualizadaMs >= (d.rajadaMs ?? RAJADA_MS)) {
            if (ms - c.atualizadaMs < INATIVIDADE_MS) return turno(chave);
          }
          // Parada demais: encerra (com ou sem resposta pendente), senao a
          // conversa e a espera do caso (RF9) nao teriam fim.
          if (falou && ms - c.atualizadaMs >= INATIVIDADE_MS) return encerrar(c, 'inativa');
          // Silencio total: o prazo do degrau ja tratou; so some do estado.
          if (!falou && ms - c.abertaMs >= ABANDONO_MS) await d.conversas.fechar(c);
        });
      }
    },

    async ocioso() {
      while (timers.size > 0 || pendentes.size > 0) {
        for (const [chave, t] of timers) {
          clearTimeout(t);
          timers.delete(chave);
          void emSerie(chave, () => turno(chave));
        }
        await Promise.all([...pendentes]);
      }
    },

    parar() {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    },
  };
}
