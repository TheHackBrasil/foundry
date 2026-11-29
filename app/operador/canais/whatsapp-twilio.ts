// Degrau de WhatsApp pela API do Twilio (spec 0026): o sandbox usa um
// numero compartilhado ja verificado pela Meta, entao o canal funciona
// sem verificacao de empresa. O destinatario precisa ter dado opt-in no
// sandbox ("join <codigo>") e a janela de 24h se abre com a ultima
// mensagem dele; fora dela a API recusa e o motivo volta declarado.
//
// Mesmas fronteiras do adaptador da Meta (spec 0024): repete a checagem
// de destino da politica (RF8), exige hashRoteiro do plano e le o
// roteiro da evidencia (RF11) com o mesmo textoWhatsapp. O id externo e
// o MessageSid (SM...). A Twilio nao oferece chave de idempotencia: o
// fluxo chama uma vez por contato_iniciado e a queda entre envio e
// escrita pode reenviar (aceito, declarado). consultar devolve
// desconhecido: status de entrega chegaria por webhook de status, fora
// do escopo desta spec.

import type { AdaptadorCanal, PedidoEnvio, RespostaConsulta, RespostaEnvio } from '../fluxo/caso.js';
import { normalizarTelefoneE164 } from '../politica.js';
import type { RoteiroPlano } from '../roteiro.js';
import { textoWhatsapp } from './whatsapp.js';

export const FORNECEDOR_WHATSAPP_TWILIO = 'twilio';
export const URL_API_TWILIO = 'https://api.twilio.com';
export const WHATSAPP_TWILIO_PADRAO = 'whatsapp:+14155238886'; // numero do sandbox

export interface ConfigWhatsappTwilio {
  sid: string; // TWILIO_SID (AC...)
  token: string; // TWILIO_TOKEN (auth token)
  de: string; // TWILIO_WA_FROM, formato whatsapp:+E164
  contentSid: string | null; // TWILIO_CONTENT_SID (HX...): template aprovado; Body livre quando null
}

type Env = Readonly<Record<string, string | undefined>>;

// null quando falta qualquer peca: o canal nao sobe e a faixa mostra
// sem_canal, como os demais adaptadores sem credencial.
export function configWhatsappTwilioDoEnv(env: Env = process.env): ConfigWhatsappTwilio | null {
  const sid = env['TWILIO_SID']?.trim();
  const token = env['TWILIO_TOKEN']?.trim();
  if (!sid || !token) return null;
  return {
    sid,
    token,
    de: env['TWILIO_WA_FROM']?.trim() || WHATSAPP_TWILIO_PADRAO,
    contentSid: env['TWILIO_CONTENT_SID']?.trim() || null,
  };
}

type FetchTwilio = (url: string, init: RequestInit) => Promise<Response>;

export interface OpcoesCanalWhatsappTwilio {
  config: ConfigWhatsappTwilio;
  destinosPermitidos: readonly string[] | (() => readonly string[]);
  lerRoteiro(workspace: string, hashRoteiro: string): Promise<RoteiroPlano | null>;
  fetch?: FetchTwilio;
  custoEstimadoBrl?: number;
}

interface ErroTwilio {
  code?: unknown;
  status?: unknown;
}

// Resposta livre da conversa (spec 0027): sempre dentro da janela aberta
// pela mensagem recebida, entao vai em Body mesmo com ContentSid na env.
export function criarResponderWhatsappTwilio(o: { config: ConfigWhatsappTwilio; fetch?: FetchTwilio }): (destino: string, texto: string) => Promise<{ idExterno: string }> {
  const fetcher = o.fetch ?? ((url, init) => fetch(url, init));
  const url = `${URL_API_TWILIO}/2010-04-01/Accounts/${o.config.sid}/Messages.json`;
  const autorizacao = `Basic ${Buffer.from(`${o.config.sid}:${o.config.token}`).toString('base64')}`;
  return async (destino, texto) => {
    const r = await fetcher(url, {
      method: 'POST',
      headers: { authorization: autorizacao, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ From: o.config.de, To: `whatsapp:${destino}`, Body: texto }).toString(),
    });
    const corpo: unknown = await r.json().catch(() => null);
    if (!r.ok) {
      const c = Number((corpo as ErroTwilio | null)?.code);
      throw new Error(`twilio_${Number.isFinite(c) && c > 0 ? c : r.status}`);
    }
    const sid = (corpo as { sid?: unknown } | null)?.sid;
    if (typeof sid !== 'string' || !sid) throw new Error('twilio: sid da mensagem ausente');
    return { idExterno: sid };
  };
}

export function criarCanalWhatsappTwilio(o: OpcoesCanalWhatsappTwilio): AdaptadorCanal {
  const fetcher = o.fetch ?? ((url, init) => fetch(url, init));
  const url = `${URL_API_TWILIO}/2010-04-01/Accounts/${o.config.sid}/Messages.json`;
  const autorizacao = `Basic ${Buffer.from(`${o.config.sid}:${o.config.token}`).toString('base64')}`;
  const permitidos = (): Set<string> => {
    const lista = typeof o.destinosPermitidos === 'function' ? o.destinosPermitidos() : o.destinosPermitidos;
    return new Set(lista.map((d) => normalizarTelefoneE164(d)).filter((d): d is string => !!d));
  };

  return {
    canal: 'whatsapp',
    fornecedor: FORNECEDOR_WHATSAPP_TWILIO,
    custoEstimadoBrl: o.custoEstimadoBrl ?? 0,

    async enviar(pedido: PedidoEnvio): Promise<RespostaEnvio> {
      if (pedido.canal !== 'whatsapp') return { status: 'recusado', motivo: 'canal_incompativel' };
      const destino = normalizarTelefoneE164(pedido.destino);
      if (!destino || !permitidos().has(destino)) return { status: 'recusado', motivo: 'destino_nao_permitido' };
      if (!pedido.hashRoteiro) return { status: 'recusado', motivo: 'sem_roteiro' };
      const roteiro = await o.lerRoteiro(pedido.workspace, pedido.hashRoteiro);
      if (!roteiro || roteiro.canal !== 'whatsapp') return { status: 'recusado', motivo: 'roteiro_indisponivel' };

      // ContentSid quando configurado (trial e fora da janela de 24h num
      // remetente proprio); sem ele, Body livre, o que o sandbox aceita.
      const texto = textoWhatsapp(roteiro);
      const form = new URLSearchParams({ From: o.config.de, To: `whatsapp:${destino}` });
      if (o.config.contentSid) {
        form.set('ContentSid', o.config.contentSid);
        form.set('ContentVariables', JSON.stringify({ 1: texto }));
      } else {
        form.set('Body', texto);
      }
      const r = await fetcher(url, {
        method: 'POST',
        headers: { authorization: autorizacao, 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const corpo: unknown = await r.json().catch(() => null);
      // 5xx: nao se sabe se a mensagem saiu; lancar faz o fluxo consultar.
      if (r.status >= 500) throw new Error(`twilio ${r.status}`);
      if (!r.ok) {
        const c = Number((corpo as ErroTwilio | null)?.code);
        return { status: 'recusado', motivo: Number.isFinite(c) && c > 0 ? `twilio_${c}` : `twilio_${r.status}` };
      }
      const sid = (corpo as { sid?: unknown } | null)?.sid;
      if (typeof sid !== 'string' || !sid) throw new Error('twilio: sid da mensagem ausente');
      return { status: 'aceito', idExterno: sid };
    },

    async consultar(): Promise<RespostaConsulta> {
      return { status: 'desconhecido' };
    },
  };
}
