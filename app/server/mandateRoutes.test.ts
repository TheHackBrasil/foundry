import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildServer } from './index.js';
import { createLiteDb, type Db } from './db.js';
import { configDoEnv } from './config.js';
import { definicaoMandatoTeste } from '../shared/mandatePolicy.test.js';

const WS = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'token-teste-aprovador';

describe('API mínima de mandatos autônomos', () => {
  let db: Db;
  let app: Awaited<ReturnType<typeof buildServer>>['app'];

  beforeEach(async () => {
    db = await createLiteDb();
    const cfg = { ...configDoEnv({}), operadorAprovadorToken: TOKEN, mandatosFallbackLocal: true };
    app = (await buildServer(db, { workspacePadrao: WS, config: cfg })).app;
  });

  afterEach(async () => {
    await app.close();
  });

  async function criar() {
    const r = await app.inject({ method: 'POST', url: '/api/autonomia/mandatos', payload: { definicao: definicaoMandatoTeste() } });
    expect(r.statusCode).toBe(201);
    return r.json() as {
      mandato: { mandatoId: string; versao: number; estado: string };
      intervencoesHumanas: number;
    };
  }

  it('cria proposta, exige credencial e aprova com versão exata', async () => {
    const criado = await criar();
    expect(criado.mandato.estado).toBe('proposto');
    const semCredencial = await app.inject({ method: 'POST', url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/aprovar`, payload: { versao: 1 } });
    expect(semCredencial.statusCode).toBe(401);
    const errada = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/aprovar`,
      headers: { authorization: 'Bearer errado' },
      payload: { versao: 1 },
    });
    expect(errada.statusCode).toBe(401);
    const antiga = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/aprovar`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { versao: 2 },
    });
    expect(antiga.statusCode).toBe(409);
    const ok = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/aprovar`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { versao: 1 },
    });
    expect(ok.statusCode).toBe(200);
    const corpo = ok.json() as { mandato: { estado: string }; intencoes: Array<{ estado: string }>; intervencoesHumanas: number };
    expect(['ativo', 'concluido']).toContain(corpo.mandato.estado);
    expect(corpo.intencoes.length).toBeGreaterThanOrEqual(1);
    expect(corpo.intervencoesHumanas).toBe(1);
  });

  it('recupera progresso após nova leitura e executa o segundo passo pela varredura', async () => {
    const criado = await criar();
    await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/aprovar`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { versao: 1 },
    });
    await new Promise((resolve) => setTimeout(resolve, 1800));
    const r = await app.inject({ method: 'GET', url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}` });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { mandato: { estado: string }; intencoes: Array<{ estado: string }>; efeitos: unknown[]; intervencoesPosAprovacao: number };
    expect(corpo.intencoes.map((i) => i.estado)).toEqual(['aceito', 'aceito']);
    expect(corpo.efeitos).toHaveLength(2);
    expect(corpo.mandato.estado).toBe('concluido');
    expect(corpo.intervencoesPosAprovacao).toBe(0);
  }, 10_000);

  it('ordem fora do escopo passa pela API sem efeito externo', async () => {
    const criado = await criar();
    await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/aprovar`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { versao: 1 },
    });
    const r = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/ordens`,
      payload: {
        ordem: {
          acao: 'solicitar_status',
          canal: 'email_loopback',
          pedidoId: 'pedido-local-1',
          casoId: 'caso-local-1',
          destinatario: 'fora@loopback.test',
          custoEstimadoBrl: 0.01,
        },
      },
    });
    expect(r.statusCode).toBe(200);
    const corpo = r.json() as { resultado: { tipo: string }; detalhe: { efeitos: unknown[]; decisoes: Array<{ tipo: string; motivos: string[] }> } };
    expect(corpo.resultado.tipo).toBe('ampliacao_proposta');
    expect(corpo.detalhe.decisoes.at(-1)?.motivos).toContain('destinatario_fora_da_regra');
    expect((corpo.detalhe.efeitos as Array<{ destinatario: string }>).some((e) => e.destinatario === 'fora@loopback.test')).toBe(false);
    expect(corpo.detalhe.efeitos.length).toBeLessThanOrEqual(1);
  });

  it('pausa e revoga exigem versão e capacidade server-side', async () => {
    const criado = await criar();
    const sem = await app.inject({ method: 'POST', url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/revogar`, payload: { versao: 1 } });
    expect(sem.statusCode).toBe(401);
    const ok = await app.inject({
      method: 'POST',
      url: `/api/autonomia/mandatos/${criado.mandato.mandatoId}/revogar`,
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { versao: 1, motivo: 'teste' },
    });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as { mandato: { estado: string } }).mandato.estado).toBe('revogado');
  });
});
