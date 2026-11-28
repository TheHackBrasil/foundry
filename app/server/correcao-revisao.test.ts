import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from './index.js';
import { createLiteDb } from './db.js';
import type { LedgerStore } from './store.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const CHAVE = '35260123456789000123550010000000011000000019';
const WS = '00000000-0000-4000-8000-00000000c002';

describe('correção documental versionada e auditável', () => {
  let app: Awaited<ReturnType<typeof buildServer>>['app'];
  let store: LedgerStore;
  let revisaoId = 0;
  let versao = '';

  beforeAll(async () => {
    const r = await buildServer(await createLiteDb(), { workspacePadrao: WS });
    app = r.app;
    store = r.store.paraWorkspace(WS);
    await app.ready();
    const ing = await app.inject({ method: 'POST', url: '/api/ingest', payload: { nome: 'nfe-ok.xml', conteudo: readFileSync(join(FIX, 'nfe-ok.xml'), 'utf8') } });
    expect(ing.statusCode).toBe(200);
    revisaoId = await store.enfileirarRevisao('operador', 'extracao_ok', {
      pedidoId: CHAVE,
      docTipo: 'status_declarado',
      fonte: 'whatsapp_transportadora',
      campos: { volumes: 10, previsaoEntrega: '2026-12-02' },
      dados: { canal: 'whatsapp' },
      textoPreview: 'transportadora declarou volumes 10 e previsão 02/12/2026',
      confianca: 0.42,
    });
    const fila = (await app.inject({ method: 'GET', url: '/api/revisao' })).json() as { itens: Array<{ id: number; ts: string }> };
    versao = fila.itens.find((i) => i.id === revisaoId)!.ts;
  });

  afterAll(async () => {
    await app.close();
  });

  it('exige versão da revisão e rejeita versão obsoleta', async () => {
    const semVersao = await app.inject({
      method: 'POST',
      url: `/api/revisao/${revisaoId}/decisao`,
      payload: { status: 'aprovado', camposCorrigidos: { volumes: 12 } },
    });
    expect(semVersao.statusCode).toBe(400);
    expect(semVersao.json()).toMatchObject({ codigo: 'versao_revisao_obrigatoria' });

    const obsoleta = await app.inject({
      method: 'POST',
      url: `/api/revisao/${revisaoId}/decisao`,
      payload: { status: 'aprovado', camposCorrigidos: { volumes: 12 }, versaoRevisao: '2026-01-01T00:00:00.000Z' },
    });
    expect(obsoleta.statusCode).toBe(409);
    expect(obsoleta.json()).toMatchObject({ codigo: 'versao_revisao_obsoleta' });
  });

  it('rejeita data impossível e volume fracionário pela API', async () => {
    for (const camposCorrigidos of [{ previsaoEntrega: '2026-99-99' }, { volumes: 2.6 }]) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/revisao/${revisaoId}/decisao`,
        payload: { status: 'aprovado', camposCorrigidos, versaoRevisao: versao },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ codigo: 'correcao_invalida' });
    }
  });

  it('grava versão, justificativa e referência de trecho no evento de correção', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/revisao/${revisaoId}/decisao`,
      payload: {
        status: 'aprovado',
        camposCorrigidos: { volumes: 12 },
        versaoRevisao: versao,
        justificativa: 'conferido com a mensagem original da transportadora',
      },
    });
    expect(res.statusCode).toBe(200);
    const eventos = await store.eventosDoPedido(CHAVE);
    const corrigido = eventos.find((e) => e.tipo === 'revisao_corrigida')!;
    expect(corrigido.payload['versaoRevisao']).toBe(versao);
    expect(corrigido.payload['justificativa']).toBe('conferido com a mensagem original da transportadora');
    expect(corrigido.payload['trecho']).toMatchObject({
      tipo: 'textoPreview',
      escopo: 'preview_completo',
      inicio: 0,
    });
    expect(typeof (corrigido.payload['trecho'] as { hash?: unknown }).hash).toBe('string');
    expect((corrigido.payload['trecho'] as { hash: string }).hash).toHaveLength(64);
    const declarado = eventos.find((e) => e.tipo === 'status_declarado')!;
    const dados = declarado.payload['dados'] as { correcaoExtracao?: Record<string, unknown> };
    expect(dados.correcaoExtracao?.['versaoRevisao']).toBe(versao);
    expect(dados.correcaoExtracao?.['trecho']).toMatchObject({ tipo: 'textoPreview' });
    expect((await store.auditar(CHAVE)).valida).toBe(true);
  });
});
