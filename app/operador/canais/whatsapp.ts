// Degrau de WhatsApp pela Cloud API da Meta (spec 0024). O adaptador
// obedece a regra de janela do fornecedor de forma honesta:
//
// - Dentro da janela de 24h (a transportadora respondeu ha pouco) o texto
//   do roteiro aprovado sai como mensagem livre (type 'text').
// - Fora da janela a Meta so aceita template: o erro 131047 troca o envio
//   para o template configurado (META_WA_TEMPLATE, padrao
//   'forseti_contato') com o mesmo texto em {{1}} do corpo. O analista
//   aprova um texto e e esse texto que chega, como texto ou como
//   parametro.
//
// Como o degrau de ligacao: repete a checagem de destino da politica
// (RF8), exige o hashRoteiro do plano e le o roteiro da evidencia (RF11).
// O id externo e o wamid (messages[0].id). A Meta nao oferece chave de
// idempotencia no envio: o fluxo chama uma vez por contato_iniciado e a
// queda entre o envio e a escrita pode reenviar (aceito, declarado).
// consultar devolve desconhecido: o status de entrega chega por webhook
// e fica fora do escopo desta spec.

import type { AdaptadorCanal, PedidoEnvio, RespostaConsulta, RespostaEnvio } from '../fluxo/caso.js';
import { normalizarTelefoneE164 } from '../politica.js';
import type { RoteiroPlano } from '../roteiro.js';

export const FORNECEDOR_WHATSAPP = 'meta';
export const URL_API_META = 'https://graph.facebook.com';
export const TEMPLATE_WHATSAPP_PADRAO = 'forseti_contato';
export const VERSAO_API_META_PADRAO = 'v22.0';

export interface ConfigWhatsapp {
  token: string; // META_WA_TOKEN (temporario de 24h ou permanente de system user)
  phoneNumberId: string; // META_WA_PHONE_NUMBER_ID (o numero, nao a WABA)
  apiVersion: string;
  template: string; // nome do template com {{1}} no corpo
}

type Env = Readonly<Record<string, string | undefined>>;

// null quando falta qualquer peca: o canal nao sobe e a faixa mostra
// sem_canal, como os demais adaptadores sem credencial.
export function configWhatsappDoEnv(env: Env = process.env): ConfigWhatsapp | null {
  const token = env['META_WA_TOKEN']?.trim();
  const phoneNumberId = env['META_WA_PHONE_NUMBER_ID']?.trim();
  if (!token || !phoneNumberId) return null;
  return {
    token,
    phoneNumberId,
    apiVersion: env['META_WA_API_VERSION']?.trim() || VERSAO_API_META_PADRAO,
    template: env['META_WA_TEMPLATE']?.trim() || TEMPLATE_WHATSAPP_PADRAO,
  };
}

// Texto que sai no envio, montado so do roteiro aprovado (RF11, RF16): a
// pessoa quando a agenda sabe, a empresa contratante, a pergunta fechada
// e a nota pelos ultimos digitos (a chave de 44 nunca sai).
export function textoWhatsapp(roteiro: RoteiroPlano): string {
  const digitos = roteiro.campos.chaveNota.replace(/\D/g, '');
  const nota = digitos.length >= 4 ? digitos.slice(-4) : roteiro.campos.chaveNota;
  const pessoa = roteiro.campos.pessoa ? `, ${roteiro.campos.pessoa}` : '';
  const pergunta = roteiro.perguntas[0] ?? '';
  return `Olá${pessoa}, aqui é da ${roteiro.campos.empresa}. ${pergunta} É sobre a nota fiscal terminada em ${nota}.`;
}

type FetchWhatsapp = (url: string, init: RequestInit) => Promise<Response>;

export interface OpcoesCanalWhatsapp {
  config: ConfigWhatsapp;
  // Lista fixa ou lida a cada envio (backoffice no banco).
  destinosPermitidos: readonly string[] | (() => readonly string[]);
  // Roteiro aprovado, lido da evidencia pelo hash do plano.
  lerRoteiro(workspace: string, hashRoteiro: string): Promise<RoteiroPlano | null>;
  fetch?: FetchWhatsapp;
  custoEstimadoBrl?: number;
}

interface ErroMeta {
  error?: { code?: unknown; message?: unknown };
}

// Erro da Meta que pede re-engajamento: o destinatario esta fora da
// janela de 24h e so template passa.
const CODIGO_JANELA_META = 131047;

// Resposta livre da conversa (spec 0027): sempre dentro da janela de 24h
// aberta pela mensagem recebida, entao sai texto, nunca template.
export function criarResponderWhatsappMeta(o: { config: ConfigWhatsapp; fetch?: FetchWhatsapp }): (destino: string, texto: string) => Promise<{ idExterno: string }> {
  const fetcher = o.fetch ?? ((url, init) => fetch(url, init));
  const url = `${URL_API_META}/${o.config.apiVersion}/${o.config.phoneNumberId}/messages`;
  return async (destino, texto) => {
    const r = await fetcher(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${o.config.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: destino.replace(/^\+/, ''), type: 'text', text: { body: texto } }),
    });
    const corpo: unknown = await r.json().catch(() => null);
    if (!r.ok) {
      const c = Number((corpo as ErroMeta | null)?.error?.code);
      throw new Error(`meta_${Number.isFinite(c) && c > 0 ? c : r.status}`);
    }
    const id = (corpo as { messages?: Array<{ id?: unknown }> } | null)?.messages?.[0]?.id;
    if (typeof id !== 'string' || !id) throw new Error('meta: id da mensagem ausente');
    return { idExterno: id };
  };
}

export function criarCanalWhatsappCloud(o: OpcoesCanalWhatsapp): AdaptadorCanal {
  const fetcher = o.fetch ?? ((url, init) => fetch(url, init));
  const url = `${URL_API_META}/${o.config.apiVersion}/${o.config.phoneNumberId}/messages`;
  const permitidos = (): Set<string> => {
    const lista = typeof o.destinosPermitidos === 'function' ? o.destinosPermitidos() : o.destinosPermitidos;
    return new Set(lista.map((d) => normalizarTelefoneE164(d)).filter((d): d is string => !!d));
  };
  const postar = async (payload: Record<string, unknown>): Promise<Response> =>
    fetcher(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${o.config.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
    });
  const idExterno = (corpo: unknown): string | null => {
    const id = (corpo as { messages?: Array<{ id?: unknown }> } | null)?.messages?.[0]?.id;
    return typeof id === 'string' && id.length > 0 && id.length <= 200 ? id : null;
  };

  return {
    canal: 'whatsapp',
    fornecedor: FORNECEDOR_WHATSAPP,
    custoEstimadoBrl: o.custoEstimadoBrl ?? 0,

    async enviar(pedido: PedidoEnvio): Promise<RespostaEnvio> {
      if (pedido.canal !== 'whatsapp') return { status: 'recusado', motivo: 'canal_incompativel' };
      const destino = normalizarTelefoneE164(pedido.destino);
      if (!destino || !permitidos().has(destino)) return { status: 'recusado', motivo: 'destino_nao_permitido' };
      if (!pedido.hashRoteiro) return { status: 'recusado', motivo: 'sem_roteiro' };
      const roteiro = await o.lerRoteiro(pedido.workspace, pedido.hashRoteiro);
      if (!roteiro || roteiro.canal !== 'whatsapp') return { status: 'recusado', motivo: 'roteiro_indisponivel' };

      const para = destino.replace(/^\+/, ''); // a Meta quer digitos com DDI, sem o +
      const texto = textoWhatsapp(roteiro);
      let r = await postar({ to: para, type: 'text', text: { body: texto } });
      let corpo: unknown = await r.json().catch(() => null);
      const codigo = Number((corpo as ErroMeta | null)?.error?.code);
      // Fora da janela de 24h: o mesmo texto vai como {{1}} do template.
      if (!r.ok && codigo === CODIGO_JANELA_META) {
        r = await postar({
          to: para,
          type: 'template',
          template: {
            name: o.config.template,
            language: { code: 'pt_BR' },
            components: [{ type: 'body', parameters: [{ type: 'text', text: texto }] }],
          },
        });
        corpo = await r.json().catch(() => null);
      }
      // 5xx: nao se sabe se a mensagem saiu; lancar faz o fluxo consultar.
      if (r.status >= 500) throw new Error(`meta ${r.status}`);
      if (!r.ok) {
        const c = Number((corpo as ErroMeta | null)?.error?.code);
        return { status: 'recusado', motivo: Number.isFinite(c) && c > 0 ? `meta_${c}` : `meta_${r.status}` };
      }
      const id = idExterno(corpo);
      if (!id) throw new Error('meta: id da mensagem ausente');
      return { status: 'aceito', idExterno: id };
    },

    async consultar(): Promise<RespostaConsulta> {
      return { status: 'desconhecido' };
    },
  };
}
