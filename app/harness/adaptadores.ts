// Adaptadores de contato da contraparte simulada (T022). Os dois falam com o
// MESMO modelo de dominio e a MESMA persona: email e voz sao so bordas
// diferentes sobre os mesmos livros (fato x conhecimento x declarado).
//
// O que cada adaptador substitui (doubles declarados, A7):
// - Email: nada do lado do app. Substitui apenas a transportadora real e o
//   Gmail/IMAP dela: a mensagem sai como .eml real, com threading, e entra
//   pelo caminho real (processarRespostaEml ou caixa IMAP do harness).
// - Voz (criarAdaptadorVozTeste): substitui a API da Retell
//   (create-phone-call), a telefonia/STT/TTS e o agente de voz (LLM). O
//   roteiro falado e um script fixo de perguntas; as respostas saem dos
//   livros do dominio. NAO substitui: o contrato AdaptadorCanal, a
//   assinatura do webhook (configWebhookRetell + processarWebhook reais),
//   o handler aoFimDaLigacaoRetell, a gravacao de evidencias, a fila de
//   revisao e os sinais ao fluxo. Nenhuma afirmacao sobre LLM ou voz real
//   e validada aqui.

import type { EnvelopeSmtp } from './servidor-smtp.js';
import {
  comporResposta,
  lerCobranca,
  type RespostaComposta,
} from './mensagens.js';
import { DOMINIO_TRANSP } from './cenarios.js';
import type { TransportadoraSimulada } from './personas.js';
import {
  configWebhookRetell,
  FORNECEDOR_RETELL,
} from '../operador/canais/voz/retell.js';
import {
  assinarWebhook,
  type ConfigWebhook,
  type RequisicaoWebhook,
} from '../operador/webhooks.js';
import type {
  AdaptadorCanal,
  PedidoEnvio,
  RespostaConsulta,
  RespostaEnvio,
} from '../operador/fluxo/caso.js';

// --- E-mail -------------------------------------------------------------------

export interface AdaptadorEmailTeste {
  /** Le a cobranca capturada, decide com a persona e compoe o .eml.
   *  Null quando a decisao e silencio. Registra no livro de declaracoes. */
  responderCobranca(env: EnvelopeSmtp): Promise<RespostaComposta | null>;
  readonly respostas: RespostaComposta[];
}

export function criarAdaptadorEmail(o: {
  transportadora: TransportadoraSimulada;
  remetente: string;
}): AdaptadorEmailTeste {
  const { transportadora } = o;
  const respostas: RespostaComposta[] = [];
  return {
    respostas,
    async responderCobranca(env: EnvelopeSmtp): Promise<RespostaComposta | null> {
      const lida = await lerCobranca(env.de, env.para, env.raw);
      const cab = lida.lida.cabecalho;
      const threadKey = cab.messageId ?? transportadora.dominio.ids.proximo('thread');
      const decisao = transportadora.responder({
        canal: 'email',
        pedidoId: lida.pedidoId ?? 'desconhecido',
        threadKey,
        textoRecebido: `${cab.assunto ?? ''}\n${lida.lida.corpo}`,
      });
      if (decisao.tipo !== 'responder') return null;
      const sequencia = transportadora.dominio.proximaSequencia(`email:${threadKey}`);
      const r = comporResposta({
        de: o.remetente,
        para: env.de,
        assuntoOriginal: cab.assunto ?? undefined,
        inReplyTo: cab.messageId ?? undefined,
        references: cab.references,
        corpo: decisao.corpo,
        dominio: DOMINIO_TRANSP,
        sequencia,
        data: transportadora.dominio.relogio.agora(),
        messageId: `<${transportadora.dominio.ids.proximo('msg')}@${DOMINIO_TRANSP}>`,
      });
      respostas.push(r);
      return r;
    },
  };
}

// --- Voz de teste ---------------------------------------------------------------
//
// Perguntas do agente de voz simulado: substituem o LLM da Retell por um
// roteiro fixo. Cada pergunta vai para a mesma persona sobre o mesmo dominio.

const PERGUNTAS_ROTEIRO = [
  'Qual a posicao atual da carga?',
  'Qual a previsao de entrega? Pode confirmar?',
];

export interface LigacaoSimulada {
  callId: string;
  pedido: PedidoEnvio;
  transcript: { role: 'agent' | 'user'; content: string }[];
  disconnectionReason: string;
  durationMs: number;
}

export interface AdaptadorVozTeste {
  /** AdaptadorCanal 'ligacao' no contrato real; fornecedor 'retell' para o
   *  handler aoFimDaLigacaoRetell achar a tentativa e gravar os eventos. */
  canal: AdaptadorCanal;
  /** Config de webhook real da Retell, com o segredo de teste. */
  webhook: ConfigWebhook;
  /** Segredo de teste usado para assinar as requisicoes do webhook. */
  readonly segredo: string;
  readonly ligacoes: LigacaoSimulada[];
  /** Monta a requisicao assinada (x-retell-signature) do call_ended. */
  requisicaoWebhook(callId: string, agoraMs: number): RequisicaoWebhook;
}

export function criarAdaptadorVozTeste(o: {
  transportadora: TransportadoraSimulada;
  segredo: string;
}): AdaptadorVozTeste {
  const { transportadora } = o;
  const ligacoes: LigacaoSimulada[] = [];
  const webhook = configWebhookRetell(o.segredo);

  const canal: AdaptadorCanal = {
    canal: 'ligacao',
    fornecedor: FORNECEDOR_RETELL,
    custoEstimadoBrl: 0,

    async enviar(pedido: PedidoEnvio): Promise<RespostaEnvio> {
      if (pedido.canal !== 'ligacao') {
        return { status: 'recusado', motivo: 'canal_incompativel' };
      }
      if (!pedido.destino.trim()) {
        return { status: 'recusado', motivo: 'destino_vazio' };
      }
      const callId = transportadora.dominio.ids.proximo('call');
      const transcript: LigacaoSimulada['transcript'] = [];
      for (const pergunta of PERGUNTAS_ROTEIRO) {
        transcript.push({ role: 'agent', content: pergunta });
        const decisao = transportadora.responder({
          canal: 'ligacao',
          pedidoId: pedido.pedidoId,
          threadKey: callId,
          textoRecebido: pergunta,
        });
        transcript.push({
          role: 'user',
          content: decisao.tipo === 'fala' ? decisao.texto : '(silencio)',
        });
      }
      const durationMs = 60_000 + Math.floor(transportadora.dominio.rng() * 120_000);
      ligacoes.push({
        callId,
        pedido,
        transcript,
        disconnectionReason: 'agent_hangup',
        durationMs,
      });
      return { status: 'aceito', idExterno: callId };
    },

    // Igual ao adaptador real: a Retell nao oferece busca por metadado.
    async consultar(): Promise<RespostaConsulta> {
      return { status: 'desconhecido' };
    },
  };

  return {
    canal,
    webhook,
    segredo: o.segredo,
    ligacoes,
    requisicaoWebhook(callId: string, agoraMs: number): RequisicaoWebhook {
      const ligacao = ligacoes.find((l) => l.callId === callId);
      if (!ligacao) throw new Error(`ligacao simulada desconhecida: ${callId}`);
      const corpoBruto = Buffer.from(
        JSON.stringify({
          event: 'call_ended',
          call: {
            call_id: callId,
            transcript_object: ligacao.transcript,
            disconnection_reason: ligacao.disconnectionReason,
            duration_ms: ligacao.durationMs,
            metadata: { chave: ligacao.pedido.chave },
          },
        }),
        'utf8',
      );
      const timestamp = String(agoraMs);
      const assinatura = assinarWebhook(
        o.segredo,
        timestamp,
        corpoBruto,
        webhook.montarMensagem,
      );
      return {
        cabecalhos: { 'x-retell-signature': `v=${timestamp},d=${assinatura}` },
        corpoBruto,
      };
    },
  };
}
