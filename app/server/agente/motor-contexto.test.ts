// Integracao do contexto estruturado no motor ReAct (spec 0021, T023-T024):
// regressao do truncamento, schema/relutura autorizada e preservacao dos
// pares assistant tool_calls -> role:tool dentro do loop ativo.

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { TurnoConversa } from '../../shared/model.js';
import { createLiteDb } from '../db.js';
import type { DefinicaoToolLlm, MensagemAgenteLlm } from '../llm.js';
import { LedgerStore } from '../store.js';
import { GerenciadorContextoAgente, ORCAMENTO_CONTEXTO_PADRAO } from './contexto.js';
import { executarAgente } from './motor.js';
import type { ClienteLlmAgente } from './tipos.js';
import { NOME_TOOL_LER_REFERENCIA } from './toolsContexto.js';

type RespostaStub = {
  texto?: string;
  toolCalls?: Array<{ nome: string; argumentos?: Record<string, unknown> }>;
};

type PassoLlm = RespostaStub | ((mensagens: MensagemAgenteLlm[]) => RespostaStub);

type CapturaLlm = Array<{ mensagens: MensagemAgenteLlm[]; schemas: DefinicaoToolLlm[] }>;

function llmDeTeste(passos: PassoLlm[], captura: CapturaLlm): ClienteLlmAgente {
  const fila = [...passos];
  return {
    chatComTools: async (mensagens, schemas) => {
      captura.push(structuredClone({ mensagens, schemas }));
      const passoBruto = fila.shift();
      if (!passoBruto) throw new Error('fila de respostas da LLM esgotada');
      const passo = typeof passoBruto === 'function' ? passoBruto(mensagens) : passoBruto;
      return {
        texto: passo.texto ?? '',
        toolCalls: (passo.toolCalls ?? []).map((t, i) => ({
          id: `call_${captura.length}_${i}`,
          nome: t.nome,
          argumentos: t.argumentos ?? {},
        })),
        finishReason: (passo.toolCalls ?? []).length > 0 ? 'tool_calls' : 'stop',
      };
    },
    chatTextoStream: async (_mensagens, onDelta) => {
      const texto = 'síntese de teste';
      onDelta(texto);
      return texto;
    },
  };
}

function historicoNeutro(quantidade: number): TurnoConversa[] {
  return Array.from({ length: quantidade }, (_, i) => ({
    papel: i % 2 === 0 ? ('usuario' as const) : ('assistente' as const),
    texto: `turno neutro ${i}`,
  }));
}

function assistantComTools(mensagens: MensagemAgenteLlm[]) {
  return mensagens.find(
    (m): m is Extract<MensagemAgenteLlm, { role: 'assistant' }> => m.role === 'assistant' && Array.isArray(m.tool_calls),
  );
}

function ultimaRoleTool(mensagens: MensagemAgenteLlm[]) {
  const tools = mensagens.filter((m): m is Extract<MensagemAgenteLlm, { role: 'tool' }> => m.role === 'tool');
  return tools.at(-1);
}

function dadosConversaOriginalDaUltimaTool(mensagens: MensagemAgenteLlm[]): Record<string, unknown> {
  const roleTool = ultimaRoleTool(mensagens);
  if (!roleTool) throw new Error('role tool ausente');
  const envelope = JSON.parse(roleTool.content) as Record<string, unknown>;
  const dados = envelope['conversaOriginal'];
  if (typeof dados !== 'object' || dados === null || Array.isArray(dados)) {
    throw new Error('envelope conversaOriginal ausente');
  }
  return dados as Record<string, unknown>;
}

describe('motor com modoContexto', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  let store: LedgerStore;
  let sessao: LedgerStore;

  beforeAll(async () => {
    db = await createLiteDb();
    store = new LedgerStore(db, 'seed', 'seed');
    await store.init();
    sessao = store.paraWorkspace('ws-agente-contexto');
  });

  afterAll(async () => {
    await db.close();
  });

  afterEach(() => {
    delete process.env['AGENTE_CONTEXTO'];
  });

  const base = () => ({ sessao, store, seedWs: 'seed' });

  it('modo truncamento permanece o default: ultimos 10 turnos, textos cortados e sem tool de referencia', async () => {
    const textoLongo = 'x'.repeat(1_300);
    const historico: TurnoConversa[] = [
      { papel: 'usuario', texto: 'restricao antiga fora da janela' },
      ...historicoNeutro(10),
      { papel: 'usuario', texto: textoLongo },
    ];
    const captura: CapturaLlm = [];
    const saida = await executarAgente({
      ...base(),
      pergunta: 'continue',
      historico,
      llm: llmDeTeste([{ texto: 'resposta final' }], captura),
    });

    const chamada = captura[0];
    if (!chamada) throw new Error('LLM nao foi chamada');
    const mensagens = chamada.mensagens;
    expect(mensagens).toHaveLength(12); // system + 10 turnos + pergunta atual
    expect(mensagens.slice(1, -1).map((m) => m.role)).toEqual(
      historico.slice(-10).map((t) => (t.papel === 'usuario' ? 'user' : 'assistant')),
    );
    expect(JSON.stringify(mensagens)).not.toContain('restricao antiga fora da janela');
    const ultimo = mensagens.at(-2);
    expect(ultimo && 'content' in ultimo ? String(ultimo.content).length : 0).toBe(1_200);
    expect(chamada.schemas.some((s) => s.nome === NOME_TOOL_LER_REFERENCIA)).toBe(false);
    expect(saida.contexto).toBeUndefined();
  });

  it('modo estruturado injeta memoria, mantem interacoes completas e expoe resumo interno', async () => {
    const regra = 'Não envie mensagem para a transportadora sem minha aprovação.';
    const historico: TurnoConversa[] = [
      { papel: 'usuario', texto: `Quero analisar o pedido. ${regra}` },
      ...historicoNeutro(9),
    ];
    const captura: CapturaLlm = [];
    const saida = await executarAgente({
      ...base(),
      pergunta: 'pode continuar?',
      historico,
      modoContexto: 'estruturado',
      casoId: 'caso-eval',
      conversaId: 'conv-eval',
      gerenciadorContexto: new GerenciadorContextoAgente(),
      llm: llmDeTeste([{ texto: 'entendi o contexto' }], captura),
    });

    const chamada = captura[0];
    if (!chamada) throw new Error('LLM nao foi chamada');
    const blocoMemoria = chamada.mensagens.find((m) => m.role === 'user' && String(m.content).includes('[CONTEXTO ESTRUTURADO'));
    expect(String(blocoMemoria?.content)).toContain(regra);
    expect(chamada.schemas.some((s) => s.nome === NOME_TOOL_LER_REFERENCIA)).toBe(true);
    expect(saida.contexto).toMatchObject({ modo: 'estruturado', completa: true });
    expect(saida.contexto?.turnosCompactados).toBeGreaterThan(0);
  });

  it('AGENTE_CONTEXTO=estruturado ativa o candidato quando nao ha opcao explicita', async () => {
    process.env['AGENTE_CONTEXTO'] = 'estruturado';
    const captura: CapturaLlm = [];
    const saida = await executarAgente({
      ...base(),
      pergunta: 'olá',
      historico: [{ papel: 'usuario', texto: 'quero analisar um pedido' }],
      gerenciadorContexto: new GerenciadorContextoAgente(),
      llm: llmDeTeste([{ texto: 'ok' }], captura),
    });

    expect(saida.contexto?.modo).toBe('estruturado');
    expect(captura[0]?.schemas.some((s) => s.nome === NOME_TOOL_LER_REFERENCIA)).toBe(true);
  });

  it('orcamento estruturado conta o system completo e o conjunto de schemas exposto a LLM', async () => {
    const captura: CapturaLlm = [];
    const saida = await executarAgente({
      ...base(),
      pergunta: 'olá',
      historico: [{ papel: 'usuario', texto: 'quero analisar um pedido' }],
      modoContexto: 'estruturado',
      gerenciadorContexto: new GerenciadorContextoAgente(),
      llm: llmDeTeste([{ texto: 'ok' }], captura),
    });

    const chamada = captura[0];
    if (!chamada) throw new Error('LLM nao foi chamada');
    const system = chamada.mensagens.find((m) => m.role === 'system');
    if (!system) throw new Error('system ausente na chamada');
    const reservas =
      ORCAMENTO_CONTEXTO_PADRAO.reservaSaidaCaracteres +
      ORCAMENTO_CONTEXTO_PADRAO.reservaResultadosCaracteres +
      ORCAMENTO_CONTEXTO_PADRAO.reservaReleiturasCaracteres;
    const minimoFixo = String(system.content).length + JSON.stringify(chamada.schemas).length + reservas;

    expect(chamada.schemas.some((s) => s.nome === NOME_TOOL_LER_REFERENCIA)).toBe(true);
    expect(saida.contexto?.uso.fixosCaracteres).toBeGreaterThanOrEqual(minimoFixo);
  });

  it('tool de referencia le turno original sem quebrar JSON nem par assistant/tool do loop', async () => {
    const regra = 'Não use dados fora do pedido.';
    const historico: TurnoConversa[] = [
      { papel: 'usuario', texto: `Quero analisar. ${regra}` },
      ...historicoNeutro(9),
    ];
    const captura: CapturaLlm = [];
    const passos: PassoLlm[] = [
      (mensagens) => {
        const bloco = mensagens.find((m) => m.role === 'user' && String(m.content).includes('[CONTEXTO ESTRUTURADO'));
        const referencia = /ref=(mem:\/\/[^\]\s]+)/.exec(String(bloco?.content))?.[1];
        if (!referencia) throw new Error('referencia nao encontrada no bloco de memoria');
        return { toolCalls: [{ nome: NOME_TOOL_LER_REFERENCIA, argumentos: { referencia } }] };
      },
      { texto: 'reli o turno original' },
    ];
    const saida = await executarAgente({
      ...base(),
      pergunta: 'qual era a regra?',
      historico,
      modoContexto: 'estruturado',
      casoId: 'caso-leitura',
      conversaId: 'conv-leitura',
      gerenciadorContexto: new GerenciadorContextoAgente(),
      llm: llmDeTeste(passos, captura),
    });

    expect(saida.toolsExecutadas).toEqual([
      expect.objectContaining({ nome: NOME_TOOL_LER_REFERENCIA, status: 'concluida' }),
    ]);
    const segunda = captura[1];
    if (!segunda) throw new Error('segunda chamada da LLM ausente');
    const assistant = assistantComTools(segunda.mensagens);
    const roleTool = ultimaRoleTool(segunda.mensagens);
    if (!assistant?.tool_calls?.[0] || !roleTool) throw new Error('par assistant/tool ausente');
    expect(roleTool.tool_call_id).toBe(assistant.tool_calls[0].id);
    expect(() => JSON.parse(assistant.tool_calls?.[0]?.function.arguments ?? '')).not.toThrow();
    const envelope = JSON.parse(roleTool.content) as Record<string, Record<string, unknown>>;
    expect(envelope['evidencia']).toBeUndefined();
    expect(envelope['conversaOriginal']).toMatchObject({ papel: 'usuario', texto: historico[0]?.texto });
  });

  it('tool de referencia pagina turno longo em recortes verbatim dentro do teto de saida', async () => {
    const textoLongo = `Quero analisar o pedido em detalhe. ${'x'.repeat(7_000)} fechamento`;
    const historico: TurnoConversa[] = [{ papel: 'usuario', texto: textoLongo }, ...historicoNeutro(9)];
    const captura: CapturaLlm = [];
    const passos: PassoLlm[] = [
      (mensagens) => {
        const bloco = mensagens.find((m) => m.role === 'user' && String(m.content).includes('[CONTEXTO ESTRUTURADO'));
        const referencia = /ref=(mem:\/\/[^\]\s]+)/.exec(String(bloco?.content))?.[1];
        if (!referencia) throw new Error('referencia nao encontrada no bloco de memoria');
        return { toolCalls: [{ nome: NOME_TOOL_LER_REFERENCIA, argumentos: { referencia, limite: 2_000 } }] };
      },
      (mensagens) => {
        const dados = dadosConversaOriginalDaUltimaTool(mensagens);
        const referencia = dados['referencia'];
        const proximo = dados['proximoDeslocamento'];
        if (typeof referencia !== 'string' || typeof proximo !== 'number') {
          throw new Error('metadados de paginacao ausentes');
        }
        return {
          toolCalls: [
            { nome: NOME_TOOL_LER_REFERENCIA, argumentos: { referencia, deslocamento: proximo, limite: 2_000 } },
          ],
        };
      },
      { texto: 'reli os dois recortes' },
    ];
    const saida = await executarAgente({
      ...base(),
      pergunta: 'releia o começo do turno longo',
      historico,
      modoContexto: 'estruturado',
      casoId: 'caso-paginacao',
      conversaId: 'conv-paginacao',
      gerenciadorContexto: new GerenciadorContextoAgente(),
      llm: llmDeTeste(passos, captura),
    });

    expect(saida.toolsExecutadas).toHaveLength(2);
    const segunda = captura[1];
    const terceira = captura[2];
    if (!segunda || !terceira) throw new Error('chamadas de releitura ausentes');
    const primeiro = dadosConversaOriginalDaUltimaTool(segunda.mensagens);
    const segundo = dadosConversaOriginalDaUltimaTool(terceira.mensagens);

    expect(primeiro['texto']).toBe(textoLongo.slice(0, 2_000));
    expect(primeiro['truncado']).toBe(true);
    expect(segundo['deslocamento']).toBe(2_000);
    expect(segundo['texto']).toBe(textoLongo.slice(2_000, 4_000));
    expect(`${primeiro['texto']}${segundo['texto']}`).toBe(textoLongo.slice(0, 4_000));
    for (const chamada of [segunda, terceira]) {
      const roleTool = ultimaRoleTool(chamada.mensagens);
      expect(roleTool?.content.length ?? 0).toBeLessThanOrEqual(8_000);
      expect(() => JSON.parse(roleTool?.content ?? '')).not.toThrow();
    }
  });

  it('referencia de outro workspace/caso/conversa nao resolve nem vaza texto', async () => {
    const gerenciador = new GerenciadorContextoAgente();
    const historico: TurnoConversa[] = [
      { papel: 'usuario', texto: 'Quero analisar. Não contate o fornecedor A.' },
      ...historicoNeutro(8),
    ];
    const preparadaA = gerenciador.prepararMemoria(
      { workspace: 'ws-agente-contexto', caso: 'caso-a', conversaId: 'conv-a' },
      historico,
      4,
    );
    const referenciaA = preparadaA.memoria.referencias[0]?.referencia;
    if (!referenciaA) throw new Error('referencia do escopo A ausente');
    const captura: CapturaLlm = [];
    const sessaoB = store.paraWorkspace('ws-agente-contexto-b');
    await executarAgente({
      sessao: sessaoB,
      store,
      seedWs: 'seed',
      pergunta: 'leia a referência',
      historico,
      modoContexto: 'estruturado',
      casoId: 'caso-a',
      conversaId: 'conv-a',
      gerenciadorContexto: gerenciador,
      llm: llmDeTeste(
        [
          { toolCalls: [{ nome: NOME_TOOL_LER_REFERENCIA, argumentos: { referencia: referenciaA } }] },
          { texto: 'não consegui ler' },
        ],
        captura,
      ),
    });

    const segunda = captura[1];
    const roleTool = segunda ? ultimaRoleTool(segunda.mensagens) : undefined;
    if (!roleTool) throw new Error('role tool ausente');
    const envelope = JSON.parse(roleTool.content) as Record<string, Record<string, unknown>>;
    expect(envelope['conversaOriginal']).toMatchObject({ erro: 'referencia_nao_autorizada' });
    expect(JSON.stringify(envelope)).not.toContain('fornecedor A');
  });
});
