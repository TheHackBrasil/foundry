// Adaptador WhatsApp Cloud API (spec 0024): o texto sai so do roteiro
// aprovado, a janela de 24h decide texto livre ou template com o mesmo
// texto em {{1}}, e as recusas da fronteira nao chamam a rede. Fixtures
// sinteticas (A7): o fetch e espiado, nunca bate na Meta.

import { describe, expect, it } from 'vitest';
import { montarRoteiro, type RoteiroPlano } from '../roteiro.js';
import {
  configWhatsappDoEnv,
  criarCanalWhatsappCloud,
  textoWhatsapp,
  TEMPLATE_WHATSAPP_PADRAO,
} from './whatsapp.js';

const CHAVE_NF = '35260211222333000181550010000048211000004821';
const DESTINO = '+5511900000000';
const HASH = 'b'.repeat(64);

const roteiro = (canal: 'whatsapp' | 'ligacao' = 'whatsapp'): RoteiroPlano =>
  montarRoteiro({
    canal,
    chaveNota: CHAVE_NF,
    motivo: 'divergencia',
    contato: { nome: 'Transportadora Teste', destino: DESTINO },
    empresa: 'Embarcador Teste',
    pessoa: 'Maria do rastreio',
  });

const pedido = (extra: Record<string, unknown> = {}) => ({
  chave: 'ws:pedido:3:1:whatsapp:1',
  canal: 'whatsapp' as const,
  workspace: 'ws',
  pedidoId: CHAVE_NF,
  casoId: `${CHAVE_NF}:3`,
  contatoId: 7,
  destino: '(11) 90000-0000',
  hashRoteiro: HASH,
  ...extra,
});

const config = { token: 'tok-meta', phoneNumberId: '123456789', apiVersion: 'v22.0', template: 'forseti_contato' };

const respostaOk = () =>
  new Response(JSON.stringify({ messages: [{ id: 'wamid.abc123' }] }), { status: 200 });

function canal(resposta: () => Response | Promise<Response>, lerRoteiro: () => Promise<RoteiroPlano | null> = async () => roteiro()) {
  const chamadas: Array<{ url: string; corpo: Record<string, unknown> }> = [];
  const c = criarCanalWhatsappCloud({
    config,
    destinosPermitidos: [DESTINO],
    lerRoteiro,
    fetch: async (url, init) => {
      chamadas.push({ url, corpo: JSON.parse(String(init.body)) as Record<string, unknown> });
      return resposta();
    },
  });
  return { c, chamadas };
}

describe('config do env', () => {
  it('sem token ou phone_number_id devolve null (canal nao sobe)', () => {
    expect(configWhatsappDoEnv({})).toBeNull();
    expect(configWhatsappDoEnv({ META_WA_TOKEN: 't' })).toBeNull();
    expect(configWhatsappDoEnv({ META_WA_PHONE_NUMBER_ID: '1' })).toBeNull();
    const c = configWhatsappDoEnv({ META_WA_TOKEN: 't', META_WA_PHONE_NUMBER_ID: '1' });
    expect(c?.template).toBe(TEMPLATE_WHATSAPP_PADRAO);
    expect(c?.apiVersion).toBe('v22.0');
  });
});

describe('texto da mensagem', () => {
  it('sai so do roteiro: pessoa, empresa, pergunta fechada e nota pelos 4 digitos', () => {
    const texto = textoWhatsapp(roteiro());
    expect(texto).toContain('Maria do rastreio');
    expect(texto).toContain('Embarcador Teste');
    expect(texto).toContain('4821');
    expect(texto).not.toContain(CHAVE_NF); // chave de 44 nunca sai
    expect(texto).not.toContain(DESTINO);
  });
});

describe('enviar', () => {
  it('texto livre na janela: aceito com o wamid; para vai sem o +', async () => {
    const { c, chamadas } = canal(respostaOk);
    const r = await c.enviar(pedido());
    expect(r).toEqual({ status: 'aceito', idExterno: 'wamid.abc123' });
    expect(chamadas).toHaveLength(1);
    const corpo = chamadas[0]!.corpo;
    expect(corpo['messaging_product']).toBe('whatsapp');
    expect(corpo['to']).toBe('5511900000000');
    expect(corpo['type']).toBe('text');
    expect((corpo['text'] as { body: string }).body).toContain('Maria do rastreio');
    expect(chamadas[0]!.url).toBe('https://graph.facebook.com/v22.0/123456789/messages');
  });

  it('fora da janela (131047): o mesmo texto vai como {{1}} do template', async () => {
    let n = 0;
    const { c, chamadas } = canal(async () => {
      n += 1;
      if (n === 1) {
        return new Response(JSON.stringify({ error: { code: 131047, message: 'Re-engagement message' } }), {
          status: 400,
        });
      }
      return respostaOk();
    });
    const r = await c.enviar(pedido());
    expect(r).toEqual({ status: 'aceito', idExterno: 'wamid.abc123' });
    expect(chamadas).toHaveLength(2);
    const t = chamadas[1]!.corpo['template'] as {
      name: string;
      language: { code: string };
      components: Array<{ parameters: Array<{ text: string }> }>;
    };
    expect(chamadas[1]!.corpo['type']).toBe('template');
    expect(t.name).toBe('forseti_contato');
    expect(t.language.code).toBe('pt_BR');
    expect(t.components[0]!.parameters[0]!.text).toBe((chamadas[0]!.corpo['text'] as { body: string }).body);
  });

  it('outro erro da Meta recusa com o codigo; 5xx lanca para o fluxo consultar', async () => {
    const erroMeta = canal(async () => new Response(JSON.stringify({ error: { code: 132000, message: 'x' } }), { status: 400 }));
    expect(await erroMeta.c.enviar(pedido())).toEqual({ status: 'recusado', motivo: 'meta_132000' });
    const erro500 = canal(async () => new Response('x', { status: 503 }));
    await expect(erro500.c.enviar(pedido())).rejects.toThrow('meta 503');
    const semId = canal(async () => new Response(JSON.stringify({ messages: [] }), { status: 200 }));
    await expect(semId.c.enviar(pedido())).rejects.toThrow('meta: id da mensagem ausente');
  });

  it('recusa da fronteira nao chama a rede', async () => {
    let chamadas = 0;
    const c = criarCanalWhatsappCloud({
      config,
      destinosPermitidos: [DESTINO],
      lerRoteiro: async () => roteiro(),
      fetch: async () => {
        chamadas += 1;
        return respostaOk();
      },
    });
    expect(await c.enviar(pedido({ canal: 'email' }))).toEqual({ status: 'recusado', motivo: 'canal_incompativel' });
    expect(await c.enviar(pedido({ destino: '+5511900000001' }))).toEqual({ status: 'recusado', motivo: 'destino_nao_permitido' });
    expect(await c.enviar(pedido({ hashRoteiro: undefined }))).toEqual({ status: 'recusado', motivo: 'sem_roteiro' });
    expect(chamadas).toBe(0);

    const semRoteiro = canal(respostaOk, async () => null);
    expect(await semRoteiro.c.enviar(pedido())).toEqual({ status: 'recusado', motivo: 'roteiro_indisponivel' });
    const roteiroVoz = canal(respostaOk, async () => roteiro('ligacao'));
    expect(await roteiroVoz.c.enviar(pedido())).toEqual({ status: 'recusado', motivo: 'roteiro_indisponivel' });
    expect(semRoteiro.chamadas).toHaveLength(0);
    expect(roteiroVoz.chamadas).toHaveLength(0);
  });
});

describe('consultar', () => {
  it('desconhecido: a entrega chega por webhook e fica fora do escopo', async () => {
    const { c } = canal(respostaOk);
    expect(await c.consultar('qualquer')).toEqual({ status: 'desconhecido' });
  });
});
