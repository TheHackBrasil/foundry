// Sugestões de política do operador (spec 0021, RF6, T123): a rota projeta a
// memória do workspace, decide com a senha de admin e grava na
// operador_config. Banco PGlite em memória; contatos fictícios (A7).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { ConfigBackoffice, registrarSugestoes, validarAjustes, type AjustesOperador } from './backoffice.js';
import { createLiteDb } from './db.js';
import { LedgerStore } from './store.js';

const SENHA = 'senha-admin-teste';
const auth = { authorization: `Bearer ${SENHA}` };
const WS = 'sessao-sugestoes';
const PEDIDO = '35260123456789000123550010000000011000000019';

const AJUSTES: AjustesOperador = {
  prazoEmailMin: 240,
  prazoWhatsappMin: 60,
  validadeAprovacaoMin: 30,
  tentativasDia: 2,
  tetoCasoBrl: 5,
  tetoDiaBrl: 50,
  janelaInicio: 8,
  janelaFim: 18,
  janelaTodosDias: false,
  nivelAutonomia: 2,
  horaResumo: 18,
  emailAnalista: '',
};

let base: LedgerStore;
let app: FastifyInstance;
let config: ConfigBackoffice;

// Quatro e-mails sem resposta e duas ligações atendidas à tarde (Brasília):
// gera 'canalInicial' para a ligação e 'janelaPreferida' para a tarde.
async function plantarEvidencia(store: LedgerStore): Promise<void> {
  // Datas recentes fixadas em 18h UTC (15h em Brasília): sempre dentro da
  // janela de 30 dias da memória e sempre na faixa "tarde".
  const tarde = (diasAtras: number, min: number) => {
    const d = new Date(Date.now() - diasAtras * 86_400_000);
    d.setUTCHours(18, min, 0, 0);
    return d.toISOString();
  };
  for (let i = 0; i < 4; i += 1) {
    await store.append(PEDIDO, 'contato_aceito', { canal: 'email', chave: `e${i}`, casoId: `${PEDIDO}:1` }, tarde(3, i));
  }
  for (let i = 0; i < 2; i += 1) {
    const chave = `l${i}`;
    await store.append(PEDIDO, 'contato_iniciado', { canal: 'ligacao', chave, contatoId: 7, casoId: `${PEDIDO}:1` }, tarde(2, i * 10));
    await store.append(PEDIDO, 'contato_aceito', { canal: 'ligacao', chave, casoId: `${PEDIDO}:1` }, tarde(2, i * 10 + 1));
    await store.append(
      PEDIDO,
      'ligacao_concluida',
      { canal: 'ligacao', chave, resultado: 'user_hangup', duracaoS: 90, casoId: `${PEDIDO}:1` },
      tarde(2, i * 10 + 3),
    );
  }
}

beforeAll(async () => {
  base = new LedgerStore(await createLiteDb(), 'seed');
  await base.init();
  const store = base.paraWorkspace(WS);
  await store.upsertContato({ parte: 'transportadora', nome: 'JSL', canal: 'email', destino: 'ops@jsl.dev', fonte: 'manual' });
  await plantarEvidencia(store);
  config = new ConfigBackoffice([], false, AJUSTES);
  await config.carregar(base);
  app = Fastify({ logger: false });
  app.addHook('onRequest', async (req) => {
    req.workspace = WS;
  });
  registrarSugestoes(app, { store: base, config, senha: SENHA });
});

afterAll(async () => {
  await app.close();
});

describe('rotas de sugestão do operador', () => {
  it('sem a senha não lê nem decide', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/operador/sugestoes' })).statusCode).toBe(401);
    const r = await app.inject({
      method: 'POST',
      url: '/api/operador/sugestoes/decidir',
      headers: { authorization: 'Bearer errada' },
      payload: { id: 'x', acao: 'aprovar' },
    });
    expect(r.statusCode).toBe(401);
  });

  it('sem senha configurada responde 503', async () => {
    const desligado = Fastify({ logger: false });
    desligado.addHook('onRequest', async (req) => {
      req.workspace = WS;
    });
    registrarSugestoes(desligado, { store: base, config, senha: null });
    expect((await desligado.inject({ method: 'GET', url: '/api/operador/sugestoes' })).statusCode).toBe(503);
    await desligado.close();
  });

  it('projeta as pendentes a partir da memória do workspace', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/operador/sugestoes', headers: auth });
    expect(r.statusCode).toBe(200);
    const sugestoes = r.json().sugestoes as Array<Record<string, unknown>>;
    const canal = sugestoes.find((s) => s['tipo'] === 'canalInicial')!;
    expect(canal).toMatchObject({ id: 'jsl:canalInicial', transportadora: 'JSL', status: 'pendente', ajuste: { canalInicial: 'ligacao' } });
    expect(canal['texto']).toContain('4 e-mails sem resposta');
    const janela = sugestoes.find((s) => s['tipo'] === 'janelaPreferida')!;
    expect(janela).toMatchObject({ id: 'jsl:janelaPreferida', status: 'pendente', ajuste: { janelaPreferida: 'tarde' } });
  });

  it('aprovar grava a preferência e a decisão; repetir atualiza', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/operador/sugestoes/decidir',
      headers: auth,
      payload: { id: 'jsl:canalInicial', acao: 'aprovar' },
    });
    expect(r.statusCode).toBe(200);
    const lista = r.json().sugestoes as Array<Record<string, unknown>>;
    expect(lista.find((s) => s['id'] === 'jsl:canalInicial')).toMatchObject({ status: 'aprovada' });
    expect(config.ajustes().preferenciasTransportadora).toEqual({ JSL: { canalInicial: 'ligacao' } });

    // Idempotente: aprovar de novo atualiza a decisão, não duplica.
    const deNovo = await app.inject({
      method: 'POST',
      url: '/api/operador/sugestoes/decidir',
      headers: auth,
      payload: { id: 'jsl:canalInicial', acao: 'aprovar' },
    });
    expect(deNovo.statusCode).toBe(200);
    const decididas = config.ajustes().sugestoesDecididas ?? {};
    expect(Object.keys(decididas).filter((k) => k === 'jsl:canalInicial')).toHaveLength(1);
    expect(decididas['jsl:canalInicial']).toMatchObject({ status: 'aprovada' });
  });

  it('recusar registra o motivo e não aplica preferência', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/operador/sugestoes/decidir',
      headers: auth,
      payload: { id: 'jsl:janelaPreferida', acao: 'recusar', motivo: 'a transportadora atende fora do horário' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().sugestoes.find((s: Record<string, unknown>) => s['id'] === 'jsl:janelaPreferida')).toMatchObject({
      status: 'recusada',
      motivo: 'a transportadora atende fora do horário',
    });
    expect(config.ajustes().preferenciasTransportadora).toEqual({ JSL: { canalInicial: 'ligacao' } });
    expect(config.ajustes().sugestoesDecididas?.['jsl:janelaPreferida']).toMatchObject({ status: 'recusada' });
  });

  it('valida o corpo e responde 404 para id fora da evidência', async () => {
    expect(
      (await app.inject({ method: 'POST', url: '/api/operador/sugestoes/decidir', headers: auth, payload: { acao: 'aprovar' } })).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/operador/sugestoes/decidir',
          headers: auth,
          payload: { id: 'jsl:canalInicial', acao: 'ignorar' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/operador/sugestoes/decidir',
          headers: auth,
          payload: { id: 'outra:canalInicial', acao: 'aprovar' },
        })
      ).statusCode,
    ).toBe(404);
  });
});

describe('validação das chaves novas de ajustes', () => {
  it('aceita preferenciasTransportadora e sugestoesDecididas na forma do contrato', () => {
    const r = validarAjustes(AJUSTES, {
      preferenciasTransportadora: { JSL: { canalInicial: 'portal', janelaPreferida: 'noite' } },
      sugestoesDecididas: { 'jsl:canalInicial': { status: 'aprovada', decididaEm: '2026-11-28T12:00:00Z' } },
    });
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.ajustes.preferenciasTransportadora).toEqual({ JSL: { canalInicial: 'portal', janelaPreferida: 'noite' } });
      expect(r.ajustes.sugestoesDecididas?.['jsl:canalInicial']).toMatchObject({ status: 'aprovada' });
    }
  });

  it('banco sem as chaves segue igual; conteúdo ruim recusa', () => {
    expect(validarAjustes(AJUSTES, { prazoEmailMin: 120 })).toMatchObject({ ok: true });
    expect(validarAjustes(AJUSTES, { preferenciasTransportadora: { JSL: { canalInicial: 'sms' } } })).toMatchObject({ ok: false });
    expect(validarAjustes(AJUSTES, { sugestoesDecididas: { x: { status: 'talvez', decididaEm: 'hoje' } } })).toMatchObject({ ok: false });
    expect(validarAjustes(AJUSTES, { preferenciasTransportadora: 'nada' })).toMatchObject({ ok: false });
  });
});
