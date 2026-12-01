// Integracao seletiva Gui (spec 0032): corroboracao por campo, nota
// divergente, memoria/sugestao por workspace, permissao de visao,
// conferencia de comprovante e resumo com custo ausente/parcial.
// Banco PGlite em memoria; nenhum dado real nem inferencia externa.

import { beforeAll, describe, expect, it } from 'vitest';
import { createLiteDb } from './db.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import { conferirComprovante, conferirEntrega, ingerir, permissaoVisaoNoWorkspace } from './pipeline.js';
import { corroborarCampos, citaOutraNota, lerRespostaTransportadora } from '../operador/agente/parser-resposta.js';
import { memoriasPorTransportadora, chaveTransportadoraDoPedido, CHAVE_SEM_VINCULO } from '../operador/memoria.js';
import { gerarSugestoes, sugerirPoliticas } from '../operador/sugestao.js';
import { calcularResumo } from '../operador/resumo.js';
import { validarDecisao, proporProximaAcao, montarContextoDecisao, type ContextoDecisao } from '../operador/agente/decisor.js';
import {
  autoridadeParaReligar,
  canaisDisponiveisDoCaso,
  ESPERA_RELIGAR_MIN,
  esperaReligarMinDoSnapshot,
  falhaDeRede,
  type CanalDoCaso,
} from '../operador/fluxo/caso.js';
import { configDoEnv } from './config.js';
import { mimeDocumentoEvidencia } from './evidencia-mime.js';
import { buildServer } from './index.js';
import type { ContatoDaAgenda } from './store.js';
import { lerComprovante, validarLeitura, parteMidia } from '../operador/agente/visao-comprovante.js';
import type { ClienteClaude, RespostaClaude } from '../operador/agente/claude.js';
import type { Evento } from '../shared/model.js';

const CHAVE = '35260123456789000123550010000000011000000019';
const OUTRA_CHAVE = '35260199999999000123550010000000011000000099';
const WS = 'sessao-gui';
const HOJE = '2026-02-01';

const ev = (pedidoId: string, seq: number, tipo: Evento['tipo'], payload: Record<string, unknown>, ts = '2026-02-01T10:00:00.000Z'): Evento =>
  ({ pedidoId, seq, tipo, payload, ts, prevHash: '', hash: 'x'.repeat(64) }) as Evento;

// RespostaClaude minima dos fakes de visao (PortaMensagensClaude): o texto
// e o JSON que a API devolveria; null simula o envelope sem bloco de texto.
const respVisao = (texto: string | null, modelo = 'visao-fake'): RespostaClaude =>
  ({
    model: modelo,
    content: texto === null ? [] : [{ type: 'text', text: texto, citations: null }],
    stop_reason: 'end_turn',
    stop_details: null,
  }) as RespostaClaude;

describe('parser-resposta: corroboracao por campo', () => {
  it('promove so o campo corroborado; divergente e nao lido ficam fora', () => {
    const r = corroborarCampos(
      { status: 'entregue', previsaoEntrega: '2026-01-30' },
      { status: 'entregue', previsaoEntrega: '2026-01-29', pesoTotal: 120 },
    );
    expect(r.porCampo.status).toBe('corroborado');
    expect(r.porCampo.previsaoEntrega).toBe('divergente');
    expect(r.porCampo.pesoTotal).toBe('nao_corroborado');
    expect(r.houveDivergencia).toBe(true);
    expect(r.corroborados).toBe(1);
    // O fix do concordam: so o campo que a regra leu igual promove.
    expect(r.promovidos).toEqual({ status: 'entregue' });
  });

  it('sem campo em comum nao ha corroboracao nem divergencia', () => {
    const r = corroborarCampos({ status: 'entregue' }, { pesoTotal: 100 });
    expect(r.corroborados).toBe(0);
    expect(r.houveDivergencia).toBe(false);
    expect(r.promovidos).toEqual({});
  });

  it('parser le status, data relativa e texto citado fica de fora', () => {
    const l = lerRespostaTransportadora('entregue amanha\n> 25/02 foi prometido antes', HOJE);
    expect(l.campos.status).toBe('entregue');
    expect(l.campos.previsaoEntrega).toBe('2026-02-02');
  });

  it('citaOutraNota marca chave diferente e numero de nota diverso', () => {
    expect(citaOutraNota(`segue o canhoto da nota ${OUTRA_CHAVE}`, CHAVE)).toBe(true);
    expect(citaOutraNota('a NF 4821 saiu para entrega', CHAVE)).toBe(true);
    expect(citaOutraNota(`nota ${CHAVE} entregue`, CHAVE)).toBe(false);
    const nfe = Number(CHAVE.slice(25, 34));
    expect(citaOutraNota(`a NF ${nfe} foi entregue`, CHAVE)).toBe(false);
  });

  it('data invalida nao corrobora: mes inexistente, dia sem mes e zero', () => {
    // Date.UTC rolava mes/ano silenciosamente: 01/13/2026 virava jan/2027.
    expect(lerRespostaTransportadora('entrega prevista para 01/13/2026', HOJE).campos.previsaoEntrega).toBeUndefined();
    expect(lerRespostaTransportadora('entrega prevista para 01/00/2026', HOJE).campos.previsaoEntrega).toBeUndefined();
    expect(lerRespostaTransportadora('entrega prevista para 31/02/2026', HOJE).campos.previsaoEntrega).toBeUndefined();
    expect(lerRespostaTransportadora('entrega prevista para 31/04', HOJE).campos.previsaoEntrega).toBeUndefined();
    expect(lerRespostaTransportadora('entrega prevista para 00/02', HOJE).campos.previsaoEntrega).toBeUndefined();
    // "dia 31" em mes sem 31 tambem nao rola.
    expect(lerRespostaTransportadora('entrega dia 31', '2026-04-10').campos.previsaoEntrega).toBeUndefined();
    // Validos seguem valendo, inclusive bissexto e a virada de mes legitima.
    expect(lerRespostaTransportadora('entrega prevista para 28/02/2026', HOJE).campos.previsaoEntrega).toBe('2026-02-28');
    expect(lerRespostaTransportadora('entrega prevista para 29/02/2028', HOJE).campos.previsaoEntrega).toBe('2028-02-29');
    expect(lerRespostaTransportadora('entrega dia 05', '2026-04-10').campos.previsaoEntrega).toBe('2026-05-05');
    expect(lerRespostaTransportadora('entrega dia 31', '2026-03-10').campos.previsaoEntrega).toBe('2026-03-31');
  });

  it('futuro, condicional e negacao nao corroboram entregue; foi entregue vale', () => {
    expect(lerRespostaTransportadora('sera entregue amanha', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('vai ser entregue na sexta', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('previsao de ser entregue amanha', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('quando for entregue avisamos', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('se entregue, conferimos', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('a carga esta a ser entregue', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('nao foi entregue ainda', HOJE).campos.status).toBeUndefined();
    expect(lerRespostaTransportadora('ainda nao entregou', HOJE).campos.status).toBeUndefined();
    // Controle positivo e os demais status seguem sendo lidos.
    expect(lerRespostaTransportadora('foi entregue hoje cedo', HOJE).campos.status).toBe('entregue');
    expect(lerRespostaTransportadora('entregue', HOJE).campos.status).toBe('entregue');
    expect(lerRespostaTransportadora('sera entregue amanha, em transito', HOJE).campos.status).toBe('em_transito');
    expect(lerRespostaTransportadora('seria entregue hoje, mas atrasou', HOJE).campos.status).toBe('atrasada');
  });
});

describe('memoria por transportadora', () => {
  it('agrupa pela chave estavel e nao mistura transportadoras', () => {
    const eventos = [
      ev('p1', 1, 'transportadora_vinculada', { transportadoraId: 't-1' }),
      ev('p1', 2, 'contato_aceito', { canal: 'whatsapp', chave: 'c1' }),
      ev('p1', 3, 'resposta_cobranca', { canal: 'email', classe: 'status_informado', chave: 'c2' }),
      ev('p2', 1, 'transportadora_vinculada', { transportadoraId: 't-2' }),
      ev('p2', 2, 'contato_aceito', { canal: 'whatsapp', chave: 'x' }),
      ev('p2', 3, 'contato_aceito', { canal: 'whatsapp', chave: 'y' }),
    ];
    expect(chaveTransportadoraDoPedido(eventos, 'p1')).toBe('transp:t-1');
    const mapa = memoriasPorTransportadora(eventos);
    const t1 = mapa.get('transp:t-1')!;
    expect(t1.historico.whatsapp?.tentativas).toBe(1);
    expect(t1.historico.email?.respostas).toBe(1);
    const t2 = mapa.get('transp:t-2')!;
    expect(t2.historico.whatsapp?.tentativas).toBe(2);
    expect(t2.historico.whatsapp?.respostas ?? 0).toBe(0);
  });

  it('automatica e nao_relacionada nao contam como resposta', () => {
    const eventos = [
      ev('p1', 1, 'contato_aceito', { canal: 'email', chave: 'a' }),
      ev('p1', 2, 'resposta_cobranca', { canal: 'email', classe: 'automatica' }),
      ev('p1', 3, 'resposta_cobranca', { canal: 'email', classe: 'nao_relacionada' }),
    ];
    const m = memoriasPorTransportadora(eventos).get('pedido:p1')!;
    expect(m.historico.email?.tentativas).toBe(1);
    expect(m.historico.email?.respostas).toBe(0);
  });

  it('sem vinculo nao agrupa transportadoras desconhecidas nem gera sugestao compartilhada', () => {
    // p1 e p2 nao tem transportadora_vinculada nem contato identificavel:
    // o agregado 'sem_vinculo' misturava o historico de cargas distintas.
    const eventos = [
      ev('p1', 1, 'contato_aceito', { canal: 'whatsapp', chave: 'a' }),
      ev('p1', 2, 'contato_aceito', { canal: 'whatsapp', chave: 'b' }),
      ev('p1', 3, 'contato_aceito', { canal: 'whatsapp', chave: 'c' }),
      ev('p1', 4, 'resposta_cobranca', { canal: 'email', classe: 'status_informado' }),
      ev('p1', 5, 'resposta_cobranca', { canal: 'email', classe: 'status_informado' }),
      ev('p2', 1, 'contato_aceito', { canal: 'email', chave: 'd' }),
      ev('p2', 2, 'resposta_cobranca', { canal: 'email', classe: 'status_informado' }),
    ];
    expect(chaveTransportadoraDoPedido(eventos, 'p1')).toBe('pedido:p1');
    expect(chaveTransportadoraDoPedido(eventos, 'p2')).toBe('pedido:p2');
    const mapa = memoriasPorTransportadora(eventos);
    // A memoria continua existindo — por pedido, nunca em grupo comum.
    expect(mapa.has(CHAVE_SEM_VINCULO)).toBe(false);
    expect(mapa.get('pedido:p1')!.historico.whatsapp?.tentativas).toBe(3);
    expect(mapa.get('pedido:p2')!.historico.whatsapp).toBeUndefined();
    // Mesmo com evidencia de canal morto, nenhum dos dois agregados por
    // pedido produz sugestao: preferencia compartilhada exige identidade.
    const geradas = gerarSugestoes(mapa, '2026-02-01T12:00:00Z');
    expect(geradas.find((s) => s.transportadora.startsWith('pedido:') || s.transportadora === CHAVE_SEM_VINCULO)).toBeUndefined();
    expect(geradas).toHaveLength(0);
  });
});

describe('sugestao de politica', () => {
  const memoriaMuda = {
    historico: {
      whatsapp: { tentativas: 3, respostas: 0, minutosMedioResposta: null },
      email: { tentativas: 3, respostas: 2, minutosMedioResposta: 60 },
    },
    notas: { canalMelhor: 'email' as const, faixasPorCanal: { email: { tarde: 2 } }, ultimoContatoQueRespondeu: null },
  };

  it('canal mudo com outro respondendo gera canalInicial; decidida nao volta', () => {
    const mapa = new Map([['transp:t-1', memoriaMuda]]);
    const geradas = gerarSugestoes(mapa, '2026-02-01T12:00:00Z');
    expect(geradas.map((s) => s.tipo)).toContain('canalInicial');
    const canal = geradas.find((s) => s.tipo === 'canalInicial')!;
    expect(canal.ajuste.canalInicial).toBe('email');
    expect(canal.transportadora).toBe('transp:t-1');
    const pendentes = sugerirPoliticas(mapa, { [canal.id]: { status: 'aprovada', decididaEm: 'x' } }, '2026-02-01T12:00:00Z');
    expect(pendentes.find((s) => s.id === canal.id)).toBeUndefined();
  });
});

describe('resumo do operador', () => {
  it('custo ausente e null, misto e parcial, zero resolucao vira null', () => {
    const eventos = [
      ev('p1', 1, 'operador_assumiu', { casoId: 'p1:1' }),
      ev('p1', 2, 'contato_iniciado', { canal: 'ligacao', custoEstimadoBrl: 0.5 }),
      ev('p1', 3, 'operador_decidiu', { casoId: 'p1:1', acao: 'aguardar', motivo: 'espera_religar' }),
      ev('p1', 4, 'operador_encerrou', { casoId: 'p1:1', motivo: 'escada_esgotada' }),
    ];
    const r = calcularResumo(eventos, '2026-02-01T00:00:00Z');
    expect(r.casosAssumidos).toBe(1);
    expect(r.decisoes).toBe(1);
    expect(r.custoEstimadoBrl).toBe(0.5);
    expect(r.custoParcial).toBe(true); // operador_decidiu sem custo
    expect(r.custoPorResolucaoBrl).toBeNull();
    expect(r.escaladas).toHaveLength(1);
  });

  it('sem nenhum evento de custo o total e null, nao zero', () => {
    const r = calcularResumo([ev('p1', 1, 'operador_assumiu', { casoId: 'p1:1' })], '2026-02-01T00:00:00Z');
    expect(r.custoEstimadoBrl).toBeNull();
    expect(r.custoParcial).toBe(false);
  });

  it('coletasConcluidas conta so coleta_concluida e todo campo serializa', () => {
    const r = calcularResumo(
      [
        ev('p1', 1, 'operador_encerrou', { casoId: 'p1:1', motivo: 'coleta_concluida' }),
        ev('p1', 2, 'operador_encerrou', { casoId: 'p1:2', motivo: 'caso_fechado' }),
        ev('p1', 3, 'status_declarado', { dados: { confiancaComposta: 'forte' } }),
      ],
      '2026-02-01T00:00:00Z',
    );
    expect(r.coletasConcluidas).toBe(1);
    expect(r.resolucoes).toBe(2);
    expect(r.declaracoesAutomaticas).toBe(1);
    // O contrato da UI le o objeto inteiro: nenhum campo pode faltar ou
    // sair undefined depois do JSON.
    const j = JSON.parse(JSON.stringify(r)) as Record<string, unknown>;
    for (const k of [
      'desde',
      'casosAssumidos',
      'decisoes',
      'emails',
      'ligacoes',
      'ligacoesAtendidas',
      'respostasLidas',
      'declaracoesAutomaticas',
      'coletasConcluidas',
      'resolucoes',
      'custoEstimadoBrl',
      'custoParcial',
      'custoPorResolucaoBrl',
      'escaladas',
      'ultimasDecisoes',
      'escopo',
    ]) {
      expect(j[k], `campo ${k}`).not.toBeUndefined();
    }
  });

  it('declara a fronteira: so a trilha legada, mandatos fora das contagens', () => {
    // O resumo nao integra a projecao de mandatos (MandateStore fica fora
    // do ledger de pedidos): o payload diz o que cobre e o que exclui,
    // com rotulo legivel para a UI mostrar a fronteira.
    const r = calcularResumo([], '2026-02-01T00:00:00Z');
    expect(r.escopo.cobertura).toBe('trilha_operador_legada');
    expect(r.escopo.excluidos).toEqual(['mandatos']);
    expect(r.escopo.rotulo.length).toBeGreaterThan(0);
  });

  it('evento de efeito mandatado nao entra na projecao legada', () => {
    const r = calcularResumo(
      [
        ev('p1', 1, 'operador_decidiu', { casoId: 'p1:1', acao: 'aguardar', custoEstimadoBrl: 2 }),
        ev('p1', 2, 'contato_iniciado', { canal: 'email_loopback', mandatoId: 'mandato-sintetico' }),
      ],
      '2026-02-01T00:00:00Z',
    );
    expect(r.custoEstimadoBrl).toBe(2);
    expect(r.custoParcial).toBe(false);
  });
});

describe('decisor como proposta', () => {
  const ctx: ContextoDecisao = {
    momento: 'prazo_vencido',
    campo: 'previsaoEntrega',
    canaisDisponiveis: ['email', 'whatsapp'],
    canaisAprovacao: ['whatsapp'],
    tentativas: { email: 2 },
    ultimosResultados: ['email:sem_resposta'],
    horasDesdeAbertura: 30,
    decisoesAnteriores: 1,
  };

  it('proposta fora do schema, canal nao oferecido e compromisso nao valem', () => {
    expect(validarDecisao({ acao: 'cobrar', canal: 'ligacao', minutos: null, motivo: 'testar' }, ctx).ok).toBe(false);
    expect(validarDecisao({ acao: 'consultar_portal', canal: 'portal', minutos: null, motivo: 'portal' }, ctx).ok).toBe(false);
    expect(validarDecisao({ acao: 'aguardar', canal: null, minutos: 2, motivo: 'cedo' }, ctx).ok).toBe(false);
    expect(validarDecisao({ acao: 'cobrar', canal: 'whatsapp', minutos: null, motivo: 'garantimos retorno' }, ctx).ok).toBe(false);
    const ok = validarDecisao({ acao: 'cobrar', canal: 'whatsapp', minutos: null, motivo: 'whatsapp responde melhor' }, ctx);
    expect(ok.ok).toBe(true);
  });

  it('cliente indisponivel devolve motivo, nunca efeito', async () => {
    const cliente: ClienteClaude = {
      disponibilidade: { disponivel: false, motivo: 'sem_chave' },
      gerarEstruturado: async () => ({ ok: false, erro: { tipo: 'indisponivel', motivo: 'sem_chave' } }),
    };
    const r = await proporProximaAcao(cliente, ctx);
    expect(r.ok).toBe(false);
  });

  it('cliente fake devolve proposta tipada com modelo e uso', async () => {
    const cliente: ClienteClaude = {
      disponibilidade: { disponivel: true, modelo: 'teste' },
      gerarEstruturado: async () => ({
        ok: true,
        valor: { acao: 'cobrar', canal: 'whatsapp', minutos: null, motivo: 'email falhou duas vezes' },
        modelo: 'teste',
        uso: { modelo: 'teste', tokensEntrada: 1, tokensSaida: 2, tokensEscritaCache: 0, tokensLeituraCache: 0, custoEstimadoBrl: null, metodo: 'estimativa' },
      }),
    };
    const r = await proporProximaAcao(cliente, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.decisao).toEqual({ acao: 'cobrar', canal: 'whatsapp', motivo: 'email falhou duas vezes' });
  });
});

describe('visao do comprovante', () => {
  const resposta = (valor: unknown) => ({
    model: 'teste-visao',
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(valor) } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });

  it('a midia entra como image_url/file antes do texto', () => {
    const img = parteMidia({ mimeType: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) });
    expect(img).toMatchObject({ type: 'image_url' });
    const pdf = parteMidia({ mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4') });
    expect(pdf).toMatchObject({ type: 'file' });
    const nomeado = parteMidia({ mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4'), nomeArquivo: 'comprovante-Pessoa Sintetica.pdf' });
    expect(nomeado).toMatchObject({ type: 'file', file: { filename: 'comprovante.pdf' } });
    expect(parteMidia({ mimeType: 'text/plain', bytes: Buffer.from('oi') })).toBeNull();
  });

  it('saida estrita: nao-comprovante e chave a mais viram null', () => {
    expect(validarLeitura({ ehComprovante: false, assinatura: false, dataEntrega: null, recebedor: null, ressalva: null })).toBeNull();
    expect(
      validarLeitura({ ehComprovante: true, assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana', ressalva: null, extra: 1 }),
    ).toBeNull();
    const ok = validarLeitura({ ehComprovante: true, assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana Souza', ressalva: 'avaria na caixa 3' });
    expect(ok).toEqual({ assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana Souza', ressalva: 'avaria na caixa 3' });
  });

  it('lerComprovante nunca lanca: envelope quebrado vira null', async () => {
    const porta = { create: async () => ({ model: 'x', choices: [{ message: { content: 'nao e json' } }] }) };
    expect(await lerComprovante(porta, { mimeType: 'image/png', bytes: new Uint8Array([1]) }, { modelo: 'x' })).toBeNull();
  });

  it('leitura valida devolve campos saneados, modelo e uso', async () => {
    const porta = {
      create: async (params: { messages: Array<{ role: string; content: unknown }> }) => {
        const user = params.messages.find((m) => m.role === 'user')!;
        const partes = user.content as Array<{ type?: string }>;
        expect(partes[0]).toMatchObject({ type: 'image_url' });
        return resposta({ ehComprovante: true, assinatura: true, dataEntrega: '2026-01-30', recebedor: 'Ana', ressalva: null });
      },
    };
    const l = await lerComprovante(porta, { mimeType: 'image/png', bytes: new Uint8Array([1, 2, 3]) }, { modelo: 'teste-visao' });
    expect(l?.assinatura).toBe(true);
    expect(l?.modelo).toBe('teste-visao');
  });
});

describe('conferencia de comprovante no pipeline (PGlite)', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  beforeAll(async () => {
    db = await createLiteDb();
  });

  const leituraOk = { ehComprovante: true, assinatura: true, dataEntrega: '2026-02-05', recebedor: 'Ana', ressalva: null };
  const portaFake = {
    chamadas: 0,
    create: async function (this: { chamadas: number }) {
      this.chamadas += 1;
      return respVisao(JSON.stringify(leituraOk));
    },
  };

  async function storeComCaso(workspace: string) {
    const store = new LedgerStore(db, workspace, 'seed');
    await store.init();
    await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await store.append(CHAVE, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha', a: '2026-01-30', b: '2026-01-31' });
    await store.append(CHAVE, 'status_declarado', {
      fonte: 'email_transportadora',
      campos: { previsaoEntrega: '2026-02-01' },
      dados: {},
    });
    return store;
  }

  it('sem permissao a midia nao sai para a inferencia', async () => {
    const store = await storeComCaso(`${WS}-nperm`);
    const canal = new CanalSSE();
    const r = await conferirComprovante(store, canal, { porta: { create: portaFake.create }, modelo: 'x' }, { nome: 'canhoto.png', buf: Buffer.from('img'), mimeType: 'image/png', pedidoId: CHAVE });
    expect(r.desfecho).toBe('sem_permissao');
  });

  it('com permissao lida, grava eventos e divergencia abre revisao', async () => {
    const store = await storeComCaso(`${WS}-perm`);
    await store.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    expect(await permissaoVisaoNoWorkspace(store)).toBe(true);
    const canal = new CanalSSE();
    const deps = { porta: { create: portaFake.create }, modelo: 'visao-fake', permitir: async () => permissaoVisaoNoWorkspace(store) };
    // Leitura diverge da declaracao (2026-02-01 declarado vs 2026-02-05 lido).
    const r = await conferirComprovante(store, canal, deps, { nome: `comprovante-${CHAVE}.png`, buf: Buffer.from('img-unica'), mimeType: 'image/png' });
    expect(r.desfecho).toBe('escrito');
    const eventos = await store.eventosDoPedido(CHAVE);
    const lido = eventos.find((e) => e.tipo === 'documento_lido');
    const conf = eventos.find((e) => e.tipo === 'entrega_conferida');
    expect(lido).toBeTruthy();
    expect(conf?.payload['resultado']).toBe('diverge');
    expect(conf?.payload['divergencias']).toContain('data_entrega');
    expect(r.revisaoId).not.toBeNull();
    // Idempotente: o mesmo arquivo para o mesmo pedido nao repete.
    const r2 = await conferirComprovante(store, canal, deps, { nome: `comprovante-${CHAVE}.png`, buf: Buffer.from('img-unica'), mimeType: 'image/png' });
    expect(r2.desfecho).toBe('escrito');
    expect((await store.eventosDoPedido(CHAVE)).filter((e) => e.tipo === 'documento_lido')).toHaveLength(1);
  });

  it('config por workspace nao vaza para a vizinha', async () => {
    const a = new LedgerStore(db, `${WS}-a`, 'seed');
    const b = new LedgerStore(db, `${WS}-b`, 'seed');
    await a.init();
    await b.init();
    await a.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    await a.gravarConfigWorkspace('sugestoes_decididas', { 'transp:x:canalInicial': { status: 'aprovada', decididaEm: 't' } });
    expect(await permissaoVisaoNoWorkspace(a)).toBe(true);
    expect(await permissaoVisaoNoWorkspace(b)).toBe(false);
    expect(await b.lerConfigWorkspace('sugestoes_decididas')).toBeNull();
  });
});

// Canal disponivel do caso (RF5): a rota responde pela mesma regra da
// escada — adaptador, agenda e allowlist — nao pela derivacao local.
describe('canais do caso', () => {
  const contato = (over: Partial<ContatoDaAgenda> = {}): ContatoDaAgenda =>
    ({
      id: 1,
      workspaceId: WS,
      parte: 'transportadora',
      nome: 'Ops',
      canal: 'email',
      destino: 'ops@transp.dev',
      fonte: 'manual',
      naoContatarIa: false,
      ...over,
    }) as ContatoDaAgenda;

  const porCanal = (canais: CanalDoCaso[]) => new Map(canais.map((c) => [c.canal, c]));

  it('adaptador ausente e sem_canal; allowlist barra destino nao permitido', async () => {
    const agenda = new Map<string, ContatoDaAgenda>([
      ['email', contato()],
      ['whatsapp', contato({ canal: 'whatsapp', destino: 'nao-e164' })],
    ]);
    const canais = await canaisDisponiveisDoCaso({
      canais: ['email', 'whatsapp'], // ligacao sem adaptador neste ambiente
      contato: async (_w, _p, c) => agenda.get(c) ?? null,
      destinosPermitidos: async () => [],
      workspace: WS,
      parte: 'transportadora',
    });
    const por = porCanal(canais);
    expect(por.get('email')!.disponivel).toBe(true);
    expect(por.get('whatsapp')!.motivo).toBe('destino_nao_permitido');
    expect(por.get('ligacao')!.motivo).toBe('sem_canal');
  });

  it('agenda diz o motivo: sem contato, seed e documento', async () => {
    const agenda = new Map<string, ContatoDaAgenda>([
      ['whatsapp', contato({ canal: 'whatsapp', fonte: 'seed', destino: '5511999999999' })],
      ['ligacao', contato({ canal: 'ligacao', fonte: 'documento', destino: '5511999999999' })],
    ]);
    const canais = await canaisDisponiveisDoCaso({
      canais: ['email', 'whatsapp', 'ligacao'],
      contato: async (_w, _p, c) => agenda.get(c) ?? null,
      destinosPermitidos: async () => ['5511999999999'],
      workspace: WS,
      parte: 'transportadora',
    });
    const por = porCanal(canais);
    expect(por.get('email')!.motivo).toBe('sem_contato');
    expect(por.get('whatsapp')!.motivo).toBe('contato_seed');
    expect(por.get('ligacao')!.motivo).toBe('contato_documento');
  });

  it('naoContatarIa vence a allowlist; disponivel so com tudo ok', async () => {
    const agenda = new Map<string, ContatoDaAgenda>([
      ['ligacao', contato({ canal: 'ligacao', destino: '5511999999999', naoContatarIa: true })],
      ['whatsapp', contato({ canal: 'whatsapp', destino: '5511988888888' })],
    ]);
    const canais = await canaisDisponiveisDoCaso({
      canais: ['whatsapp', 'ligacao'], // sem adaptador de email
      contato: async (_w, _p, c) => agenda.get(c) ?? null,
      destinosPermitidos: async () => ['5511999999999', '5511988888888'],
      workspace: WS,
      parte: 'transportadora',
    });
    const por = porCanal(canais);
    expect(por.get('ligacao')!.motivo).toBe('nao_contatar_ia');
    expect(por.get('whatsapp')!.disponivel).toBe(true);
    expect(por.get('email')!.motivo).toBe('sem_canal');
  });

  it("'*' na allowlist libera qualquer E.164 valido; invalido segue barrado", async () => {
    const agenda = new Map<string, ContatoDaAgenda>([
      ['whatsapp', contato({ canal: 'whatsapp', destino: '5511988888888' })],
      ['ligacao', contato({ canal: 'ligacao', destino: 'nao-e164' })],
    ]);
    const canais = await canaisDisponiveisDoCaso({
      canais: ['whatsapp', 'ligacao'],
      contato: async (_w, _p, c) => agenda.get(c) ?? null,
      destinosPermitidos: async () => ['*'],
      workspace: WS,
      parte: 'transportadora',
    });
    const por = porCanal(canais);
    expect(por.get('whatsapp')!.disponivel).toBe(true);
    expect(por.get('ligacao')!.motivo).toBe('destino_nao_permitido');
  });
});

describe('rota /api/casos/:id/canais (PGlite)', () => {
  const abrir = async (workspace: string) => {
    const { app, store } = await buildServer(await createLiteDb(), { workspacePadrao: workspace });
    await app.ready();
    const s = store.paraWorkspace(workspace);
    await s.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const div = await s.append(CHAVE, 'divergencia', {
      campo: 'previsaoEntrega',
      fonteA: 'nfe',
      fonteB: 'cte',
      valorA: '2026-02-01',
      valorB: '2026-02-03',
      tipo: 'divergente',
    });
    return { app, s, casoId: `${CHAVE}:${div.seq}` };
  };

  it('responde a regra da escada: email disponivel, demais sem adaptador', async () => {
    const { app, s, casoId } = await abrir(`${WS}-canais`);
    await s.upsertContato({ parte: 'transportadora', nome: 'Ops', canal: 'email', destino: 'ops@transp.dev', fonte: 'manual' });
    const r = await app.inject({ method: 'GET', url: `/api/casos/${casoId}/canais` });
    expect(r.statusCode).toBe(200);
    const body = r.json() as {
      parte: string;
      canais: Array<{ canal: string; disponivel: boolean; motivo?: string; contato?: { nome: string; destino: string } }>;
      preferido?: string;
    };
    expect(body.parte).toBe('transportadora');
    const por = new Map(body.canais.map((c) => [c.canal, c]));
    expect(por.get('email')!.disponivel).toBe(true);
    expect(por.get('email')!.contato).toEqual({ nome: 'Ops', destino: 'ops@transp.dev' });
    expect(por.get('whatsapp')!.motivo).toBe('sem_canal');
    expect(por.get('ligacao')!.motivo).toBe('sem_canal');
    expect(body.preferido).toBeUndefined();
    await app.close();
  });

  it('preferido sai so quando o canal preferido tambem esta autorizado', async () => {
    const { app, s, casoId } = await abrir(`${WS}-pref`);
    await s.upsertContato({ parte: 'transportadora', nome: 'Ops', canal: 'email', destino: 'ops@transp.dev', fonte: 'manual' });
    // Preferencia por canal sem adaptador: preferencia nao cria canal.
    await s.gravarConfigWorkspace('preferencias_transportadora', { '*': { canalInicial: 'ligacao' } });
    let body = (await app.inject({ method: 'GET', url: `/api/casos/${casoId}/canais` })).json() as { preferido?: string };
    expect(body.preferido).toBeUndefined();
    // Preferencia por canal autorizado sai.
    await s.gravarConfigWorkspace('preferencias_transportadora', { '*': { canalInicial: 'email' } });
    body = (await app.inject({ method: 'GET', url: `/api/casos/${casoId}/canais` })).json() as { preferido?: string };
    expect(body.preferido).toBe('email');
    await app.close();
  });

  it('caso de outra sessao e da seed nao vazam (403/404)', async () => {
    const { app, s, casoId } = await abrir(`${WS}-iso`);
    void s;
    const r = await app.inject({ method: 'GET', url: '/api/casos/nao-existe:1/canais' });
    expect(r.statusCode).toBe(404);
    const outraSessao = await app.inject({ method: 'GET', url: `/api/casos/${casoId}/canais`, headers: { cookie: 'foundry_ws=00000000-0000-4000-8000-00000000ffff' } });
    expect([403, 404]).toContain(outraSessao.statusCode);
    await app.close();
  });
});

// Ausencia de dados comparaveis nao e conferencia: o controle precisa de
// um dado lido para conferir ou divergir (achado Codex).
describe('conferirEntrega: inconclusiva', () => {
  const declaracao = ev(CHAVE, 5, 'status_declarado', {
    fonte: 'email_transportadora',
    campos: { previsaoEntrega: '2026-02-01' },
    dados: {},
  });

  it('leitura sem dataEntrega nem ressalva nunca confere', () => {
    const r = conferirEntrega({ dataEntrega: null, ressalva: null }, declaracao);
    expect(r.resultado).toBe('inconclusiva');
    expect(r.resultado).not.toBe('conferida');
    expect(r.divergencias).toEqual([]);
  });

  it('com dado comparavel confere ou diverge como antes', () => {
    expect(conferirEntrega({ dataEntrega: '2026-02-01', ressalva: null }, declaracao).resultado).toBe('conferida');
    expect(conferirEntrega({ dataEntrega: '2026-02-05', ressalva: null }, declaracao).resultado).toBe('diverge');
    expect(conferirEntrega({ dataEntrega: null, ressalva: 'avaria' }, declaracao).resultado).toBe('diverge');
  });
});

// Comprovante identificado sujeito a politica nunca vaza pelo parsePdf:
// visao desligada, permissao negada ou leitura falha viram revisao com a
// evidencia guardada (achado Codex, contrato-privacidade.mts).
describe('comprovante identificado sem leitura (PGlite)', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  beforeAll(async () => {
    db = await createLiteDb();
  });

  const pdfComprovante = Buffer.from('%PDF-1.4\nconteudo sintetico');
  const leituraVazia = { ehComprovante: true, assinatura: false, dataEntrega: null, recebedor: null, ressalva: null };

  async function storeComPedido(workspace: string, comDeclaracao = true) {
    const store = new LedgerStore(db, workspace, 'seed');
    await store.init();
    await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    if (comDeclaracao) {
      await store.append(CHAVE, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte', valorA: 'a', valorB: 'b' });
      await store.append(CHAVE, 'status_declarado', { fonte: 'email_transportadora', campos: { previsaoEntrega: '2026-02-01' }, dados: {} });
    }
    return store;
  }

  const revisoes = async (store: LedgerStore) => (await store.listarRevisao()).filter((i) => i.origem === 'comprovante');

  it('sem permissao o comprovante identificado vira revisao, nao cai no parsePdf', async () => {
    const store = await storeComPedido(`${WS}-negado`);
    const nome = `comprovante-${CHAVE}.pdf`;
    const chamadas = { n: 0 };
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async () => {
      chamadas.n += 1;
      return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const r = await ingerir(store, new CanalSSE(), nome, pdfComprovante, {
        visao: { porta: { create: async () => respVisao(null) }, permitir: async () => false },
      });
      expect(chamadas.n).toBe(0); // nenhuma chamada externa: nem visao nem parsePdf
      expect(r.revisaoId).not.toBeNull();
      const itens = await revisoes(store);
      expect(itens).toHaveLength(1);
      expect(itens[0]!.motivo).toBe('comprovante_sem_permissao');
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });

  it('nao lido identificado abre revisao com a evidencia guardada', async () => {
    const store = await storeComPedido(`${WS}-naolido`);
    await store.gravarConfigWorkspace('permissao_visao', { visaoComprovante: true });
    const deps = {
      porta: { create: async () => respVisao('{quebrado', 'x') },
      modelo: 'x',
      permitir: async () => true,
    };
    const r = await conferirComprovante(store, new CanalSSE(), deps, { nome: `comprovante-${CHAVE}.png`, buf: Buffer.from('img'), mimeType: 'image/png' });
    expect(r.desfecho).toBe('nao_lido');
    expect(r.revisaoId).not.toBeNull();
    const itens = await revisoes(store);
    expect(itens[0]!.motivo).toBe('comprovante_nao_lido');
    expect((itens[0]!.payload as { docId?: string }).docId).toBeTruthy();
  });

  it('leitura sem dado comparavel vira inconclusiva e abre revisao', async () => {
    const store = await storeComPedido(`${WS}-inconc`);
    const deps = {
      porta: { create: async () => respVisao(JSON.stringify(leituraVazia), 'x') },
      modelo: 'x',
      permitir: async () => true,
    };
    const r = await conferirComprovante(store, new CanalSSE(), deps, { nome: `comprovante-${CHAVE}.png`, buf: Buffer.from('img-b'), mimeType: 'image/png' });
    expect(r.desfecho).toBe('escrito');
    const eventos = await store.eventosDoPedido(CHAVE);
    const conf = eventos.find((e) => e.tipo === 'entrega_conferida');
    expect(conf?.payload['resultado']).toBe('inconclusiva');
    expect(r.revisaoId).not.toBeNull();
    expect((await revisoes(store))[0]!.motivo).toBe('leitura_inconclusiva');
  });

  it('marca no nome sem pedido vira revisao propria; sem marca ou fora de escopo segue o caminho normal', async () => {
    const deps = { porta: { create: async () => respVisao(null) }, permitir: async () => false };
    // Chave de 44 digitos que nao existe no workspace + marca no nome:
    // falta de vinculo nao e falta de permissao — degrade com motivo
    // proprio e a evidencia guardada para o humano conferir na fila.
    const s1 = await storeComPedido(`${WS}-semp`);
    const r1 = await conferirComprovante(s1, new CanalSSE(), deps, { nome: 'comprovante-99999999999999999999999999999999999999999999.pdf', buf: pdfComprovante, mimeType: 'application/pdf' });
    expect(r1.desfecho).toBe('sem_pedido');
    expect(r1.revisaoId).not.toBeNull();
    const itens = await revisoes(s1);
    expect(itens).toHaveLength(1);
    expect(itens[0]!.motivo).toBe('comprovante_sem_pedido');
    const p1 = itens[0]!.payload as { pedidoId?: unknown; docId?: string };
    expect(p1.pedidoId).toBeNull();
    expect((await s1.evidenciaComTipo(p1.docId!))?.conteudo.equals(pdfComprovante)).toBe(true);

    // Sem marca e sem pedido: nao e comprovante declarado, caminho normal.
    const s2 = await storeComPedido(`${WS}-semp2`);
    const r2 = await conferirComprovante(s2, new CanalSSE(), deps, { nome: 'documento-123.pdf', buf: pdfComprovante, mimeType: 'application/pdf' });
    expect(r2.desfecho).toBe('sem_pedido');
    expect(r2.revisaoId).toBeNull();
    expect(await revisoes(s2)).toHaveLength(0);

    // Pedido existe mas sem marca no nome nem contexto de entrega (caso
    // algum declarou): nao e comprovante identificado, segue o caminho
    // textual normal e nenhuma revisao de comprovante sai.
    const s3 = await storeComPedido(`${WS}-fora`, false);
    const r3 = await conferirComprovante(s3, new CanalSSE(), deps, { nome: 'nota-aleatoria.pdf', buf: pdfComprovante, mimeType: 'application/pdf', pedidoId: CHAVE });
    expect(r3.desfecho).toBe('fora_de_escopo');
    expect(r3.revisaoId).toBeNull();
    expect(await revisoes(s3)).toHaveLength(0);
  });

  it('comprovante sem identificacao com permissao negada sai na fila sem tocar a inferencia (runner 5/5)', async () => {
    const store = await storeComPedido(`${WS}-semp-run`, false);
    const chamadas = { n: 0 };
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async () => {
      chamadas.n += 1;
      return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const r = await ingerir(store, new CanalSSE(), 'comprovante-sem-identificacao.pdf', pdfComprovante, {
        visao: {
          porta: {
            create: async () => {
              throw new Error('a porta nao pode ser chamada');
            },
          },
          permitir: async () => false,
        },
      });
      // Nenhuma chamada externa: nem visao nem parsePdf.
      expect(chamadas.n).toBe(0);
      expect(r.revisaoId).not.toBeNull();
      const itens = await revisoes(store);
      expect(itens).toHaveLength(1);
      expect(itens[0]!.motivo).toBe('comprovante_sem_pedido');
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });
});

// Espera de religar (RF6): default configuravel, so falha de rede terminal
// e releitura de autoridade antes da nova tentativa — incerto nunca retenta.
describe('espera de religar', () => {
  it('invalid_destination e dado errado, nao falha transitoria de rede', () => {
    // Destino invalido nao melhora com o tempo: segue a escada na hora.
    expect(falhaDeRede('invalid_destination')).toBe(false);
    expect(falhaDeRede('dial_failed')).toBe(true);
    expect(falhaDeRede('dial_no_answer')).toBe(true);
    expect(falhaDeRede('telephony_provider_timeout')).toBe(true);
  });

  const estado = (over = {}) => ({ casoFechado: false, optout: false, declaracao: 'nenhuma' as const, ...over });
  const kill = (global = false, workspaces: string[] = []) => ({ global, workspaces });

  it('espera configuravel com default e nunca zero/NaN', () => {
    expect(esperaReligarMinDoSnapshot(undefined)).toBe(ESPERA_RELIGAR_MIN);
    expect(esperaReligarMinDoSnapshot(10)).toBe(10);
    expect(esperaReligarMinDoSnapshot(0)).toBe(ESPERA_RELIGAR_MIN);
    expect(esperaReligarMinDoSnapshot(Number.NaN)).toBe(ESPERA_RELIGAR_MIN);
    expect(esperaReligarMinDoSnapshot(-3)).toBe(ESPERA_RELIGAR_MIN);
  });

  it('pausa global ou do workspace durante a espera nunca retenta', () => {
    expect(autoridadeParaReligar({ killSwitch: kill(true), estado: estado(), workspace: 'w' })).toEqual({
      fim: { motivo: 'politica', degrau: 'ligacao', extra: { motivos: ['kill_switch_global'] } },
    });
    expect(autoridadeParaReligar({ killSwitch: kill(false, ['w']), estado: estado(), workspace: 'w' })).toEqual({
      fim: { motivo: 'politica', degrau: 'ligacao', extra: { motivos: ['kill_switch_workspace'] } },
    });
    // Kill switch de outro workspace nao barra esta tentativa.
    expect(autoridadeParaReligar({ killSwitch: kill(false, ['outro']), estado: estado(), workspace: 'w' })).toEqual({ retry: true });
  });

  it('revogacao do caso (fechado ou opt-out) durante a espera encerra', () => {
    expect(autoridadeParaReligar({ killSwitch: kill(), estado: estado({ casoFechado: true }), workspace: 'w' })).toEqual({
      fim: { motivo: 'caso_fechado', degrau: 'ligacao' },
    });
    expect(autoridadeParaReligar({ killSwitch: kill(), estado: estado({ optout: true }), workspace: 'w' })).toEqual({
      fim: { motivo: 'optout', degrau: 'analista' },
    });
  });
});

// Contexto do decisor montado do ledger: so codigos e contagens.
describe('contexto do decisor do caso', () => {
  it('monta momento, tentativas e ultimos resultados dos eventos do caso', () => {
    const casoId = `${CHAVE}:2`;
    const eventos = [
      ev(CHAVE, 1, 'nfe', { fonte: 'nfe' }),
      ev(CHAVE, 2, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte' }, '2026-02-01T00:00:00.000Z'),
      ev(CHAVE, 3, 'contato_aceito', { casoId, canal: 'email' }, '2026-02-01T10:00:00.000Z'),
      ev(CHAVE, 4, 'contato_falhou', { casoId, canal: 'email', motivo: 'sem_resposta' }, '2026-02-02T10:00:00.000Z'),
      ev(CHAVE, 5, 'operador_decidiu', { casoId, acao: 'aguardar' }, '2026-02-02T11:00:00.000Z'),
    ];
    const caso = { id: casoId, pedidoId: CHAVE, origem: 'divergencia' as const, origemSeq: 2, status: 'aberto' as const, divergencia: { campo: 'previsaoEntrega' as const, fonteA: 'nfe' as const, fonteB: 'cte' as const, valorA: 'a', valorB: 'b', tipo: 'contradicao' as const }, abertoEm: '2026-02-01T00:00:00.000Z', ciclos: 0 };
    const ctx = montarContextoDecisao({
      eventos,
      caso,
      canaisDisponiveis: ['email'],
      canaisAprovacao: [],
      prazosRespostaMin: { email: 240 },
      agoraMs: Date.parse('2026-02-02T12:00:00.000Z'),
    });
    expect(ctx.momento).toBe('contato_falhou');
    expect(ctx.campo).toBe('previsaoEntrega');
    expect(ctx.tentativas).toEqual({ email: 1 });
    expect(ctx.ultimosResultados).toEqual(['email:aceito', 'email:sem_resposta']);
    expect(ctx.decisoesAnteriores).toBe(1);
    expect(ctx.canalUltimoContato).toBe('email');
    expect(ctx.prazoRespostaMin).toBe(240);
    expect(ctx.horasDesdeAbertura).toBe(36);
    // Evento de outro caso nao entra.
    const outro = montarContextoDecisao({
      eventos: [...eventos, ev(CHAVE, 6, 'contato_aceito', { casoId: 'outro:1', canal: 'whatsapp' }, '2026-02-02T11:30:00.000Z')],
      caso,
      canaisDisponiveis: ['email'],
      agoraMs: Date.parse('2026-02-02T12:00:00.000Z'),
    });
    expect(outro.tentativas).toEqual({ email: 1 });
  });
});

// PUT de permissao de visao: o alvo e sempre o workspace da sessao.
describe('permissao de visao na rota (PGlite)', () => {
  const A = '00000000-0000-4000-8000-0000000000aa';
  const B = '00000000-0000-4000-8000-0000000000bb';

  it('sessao A nao altera a permissao de B nem escreve no proprio', async () => {
    process.env['OPERADOR_APROVACAO_ABERTA'] = '1';
    const { app, store } = await buildServer(await createLiteDb(), { workspacePadrao: A });
    await app.ready();
    try {
      const r = await app.inject({ method: 'PUT', url: '/api/operador/permissoes/visao', payload: { workspaceId: B, visaoComprovante: true } });
      expect(r.statusCode).toBe(403);
      const configB = await store.paraWorkspace(B).lerConfigWorkspace('permissao_visao');
      expect(configB === null || (configB as { visaoComprovante?: unknown }).visaoComprovante !== true).toBe(true);
      // workspaceId invalido tambem nao passa.
      const r2 = await app.inject({ method: 'PUT', url: '/api/operador/permissoes/visao', payload: { workspaceId: 'nada', visaoComprovante: true } });
      expect(r2.statusCode).toBe(400);
      // O da propria sessao funciona.
      const r3 = await app.inject({ method: 'PUT', url: '/api/operador/permissoes/visao', payload: { workspaceId: A, visaoComprovante: true } });
      expect(r3.statusCode).toBe(200);
      const configA = (await store.paraWorkspace(A).lerConfigWorkspace('permissao_visao')) as { visaoComprovante?: boolean };
      expect(configA.visaoComprovante).toBe(true);
    } finally {
      delete process.env['OPERADOR_APROVACAO_ABERTA'];
      await app.close();
    }
  });
});

// Rota consultiva do decisor (RF4): contexto filtrado pelas guardas, nada
// sai como efeito — a resposta e dado, nunca mandato.
describe('rota /api/casos/:id/proxima-acao (PGlite)', () => {
  const WS_PROP = '00000000-0000-4000-8000-0000000000cc';

  const clienteFake = (valor: unknown): ClienteClaude => ({
    disponibilidade: { disponivel: true, modelo: 'decisor-fake' },
    gerarEstruturado: async () => ({
      ok: true as const,
      valor: valor as Record<string, unknown>,
      modelo: 'decisor-fake',
      uso: { modelo: 'x', tokensEntrada: 1, tokensSaida: 1, tokensEscritaCache: 0, tokensLeituraCache: 0, custoEstimadoBrl: null, metodo: 'estimativa' as const },
    }),
  });

  async function abrir(workspace: string, cliente?: ClienteClaude) {
    const { app, store } = await buildServer(await createLiteDb(), { workspacePadrao: workspace, ...(cliente ? { decisorCliente: cliente } : {}) });
    await app.ready();
    const s = store.paraWorkspace(workspace);
    await s.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    const div = await s.append(CHAVE, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte', valorA: 'a', valorB: 'b', tipo: 'divergente' });
    return { app, s, casoId: `${CHAVE}:${div.seq}` };
  }

  it('devolve a proposta validada com os canais autorizados', async () => {
    const { app, s, casoId } = await abrir(WS_PROP, clienteFake({ acao: 'cobrar', canal: 'email', minutos: null, motivo: 'prazo vencido' }));
    await s.upsertContato({ parte: 'transportadora', nome: 'Ops', canal: 'email', destino: 'ops@x.dev', fonte: 'manual' });
    const r = await app.inject({ method: 'POST', url: `/api/casos/${casoId}/proxima-acao` });
    expect(r.statusCode).toBe(200);
    const body = r.json() as { proposta: { acao: string; canal: string } | null; modelo?: string; canaisDisponiveis: string[] };
    expect(body.proposta).toEqual({ acao: 'cobrar', canal: 'email', motivo: 'prazo vencido' });
    expect(body.modelo).toBe('decisor-fake');
    expect(body.canaisDisponiveis).toEqual(['email']);
    await app.close();
  });

  it('proposta com canal nao autorizado pela guarda vira motivo, nunca efeito', async () => {
    const { app, casoId } = await abrir(`${WS_PROP}-2`, clienteFake({ acao: 'cobrar', canal: 'ligacao', minutos: null, motivo: 'ligar' }));
    const r = await app.inject({ method: 'POST', url: `/api/casos/${casoId}/proxima-acao` });
    const body = r.json() as { proposta: unknown; motivo?: string };
    expect(body.proposta).toBeNull();
    expect(body.motivo).toBe('canal_indisponivel');
    await app.close();
  });

  it('sem cliente de decisor a resposta e proposta null com motivo', async () => {
    const { app, casoId } = await abrir(`${WS_PROP}-3`);
    const r = await app.inject({ method: 'POST', url: `/api/casos/${casoId}/proxima-acao` });
    const body = r.json() as { proposta: unknown; motivo?: string };
    expect(body.proposta).toBeNull();
    expect(body.motivo).toBeTruthy();
    await app.close();
  });
});

// Decisao de sugestao: leitura-modificacao-escrita atomica na transacao —
// duas decisoes simultaneas nao perdem atualizacao nem deixam decisao sem
// ajuste (achado Codex).
describe('decidir sugestoes simultaneas (PGlite)', () => {
  const WS_DEC = 'ws-decide';

  async function appComMemoria() {
    const { app, store } = await buildServer(await createLiteDb(), {
      workspacePadrao: WS_DEC,
      config: { ...configDoEnv({}), operadorAprovadorToken: 'tok-decide-0123456789' },
    });
    await app.ready();
    const s = store.paraWorkspace(WS_DEC);
    // Dois agrupos com identidade propria e evidencia de canal morto:
    // gera uma sugestao canalInicial em cada um.
    for (const tid of ['t-1', 't-2']) {
      await s.append(`ped-${tid}`, 'transportadora_vinculada', { transportadoraId: tid });
      for (let i = 0; i < 3; i++) await s.append(`ped-${tid}`, 'contato_aceito', { canal: 'whatsapp', chave: `w${i}` });
      for (let i = 0; i < 2; i++) {
        await s.append(`ped-${tid}`, 'contato_aceito', { canal: 'email', chave: `e${i}` });
        await s.append(`ped-${tid}`, 'resposta_cobranca', { canal: 'email', classe: 'status_informado' });
      }
    }
    return { app, s };
  }

  it('duas aprovacoes simultaneas gravam as duas decisoes e os dois ajustes', async () => {
    const { app, s } = await appComMemoria();
    const auth = { authorization: 'Bearer tok-decide-0123456789' };
    const lista = (await app.inject({ method: 'GET', url: '/api/operador/sugestoes', headers: auth })).json() as { sugestoes: Array<{ id: string; transportadora: string; status: string }> };
    const pendentes = lista.sugestoes.filter((x) => x.status === 'pendente' && x.id.endsWith(':canalInicial'));
    expect(pendentes).toHaveLength(2);
    const respostas = await Promise.all(
      pendentes.map((x) => app.inject({ method: 'POST', url: '/api/operador/sugestoes/decidir', headers: auth, payload: { id: x.id, acao: 'aprovar' } })),
    );
    for (const d of respostas) expect(d.statusCode).toBe(200);
    const decididas = (await s.lerConfigWorkspace('sugestoes_decididas')) as Record<string, { status: string }>;
    for (const x of pendentes) expect(decididas[x.id]?.status).toBe('aprovada');
    const prefs = (await s.lerConfigWorkspace('preferencias_transportadora')) as Record<string, { canalInicial?: string }>;
    for (const x of pendentes) expect(prefs[x.transportadora]?.canalInicial).toBe('email');
    await app.close();
  });

  it('aprovar e recusar a mesma sugestao nunca deixa decisao sem ajuste coerente', async () => {
    const { app, s } = await appComMemoria();
    const auth = { authorization: 'Bearer tok-decide-0123456789' };
    const lista = (await app.inject({ method: 'GET', url: '/api/operador/sugestoes', headers: auth })).json() as { sugestoes: Array<{ id: string; status: string }> };
    const id = lista.sugestoes.find((x) => x.status === 'pendente' && x.id.endsWith(':canalInicial'))!.id;
    const rs = await Promise.all([
      app.inject({ method: 'POST', url: '/api/operador/sugestoes/decidir', headers: auth, payload: { id, acao: 'aprovar' } }),
      app.inject({ method: 'POST', url: '/api/operador/sugestoes/decidir', headers: auth, payload: { id, acao: 'recusar' } }),
    ]);
    for (const r of rs) expect(r.statusCode).toBe(200);
    const decididas = (await s.lerConfigWorkspace('sugestoes_decididas')) as Record<string, { status: string }>;
    const prefs = (await s.lerConfigWorkspace('preferencias_transportadora')) as Record<string, { canalInicial?: string }> | null;
    // O ultimo a gravar decide o par: aprovada implica ajuste presente,
    // recusada implica ajuste ausente — nunca meio termo.
    const tid = Object.keys(prefs ?? {})[0];
    if (decididas[id]!.status === 'aprovada') {
      expect(tid !== undefined && prefs![tid]!.canalInicial).toBe('email');
    } else {
      expect(tid === undefined || prefs![tid]!.canalInicial).not.toBe('email');
    }
    await app.close();
  });
});

describe('mime de evidencia documental', () => {
  it('reconhece PDF/imagens por assinatura e nunca libera HTML/SVG', () => {
    expect(mimeDocumentoEvidencia(Buffer.from('%PDF-1.4\nabc'))).toBe('application/pdf');
    expect(mimeDocumentoEvidencia(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4FoAAAAASUVORK5CYII=', 'base64'))).toBe('image/png');
    expect(mimeDocumentoEvidencia(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('application/octet-stream');
    expect(mimeDocumentoEvidencia(Buffer.from('<html><script>alert(1)</script></html>'), 'text/html')).toBe('application/octet-stream');
  });
});

// Revisao humana do comprovante end-to-end (RF8): a evidencia degradada e
// conferivel pelo docId — pela rota propria e, citado na linha do tempo,
// pela rota de evidencias do caso. A decisao grava comprovante_revisado no
// pedido; nunca promove leitura ausente nem doc extraido.
describe('decisao humana sobre revisao de comprovante (PGlite)', () => {
  const WS_A = '00000000-0000-4000-8000-0000000000dd';
  const WS_B = '00000000-0000-4000-8000-0000000000ee';
  const pdfBuf = Buffer.from('%PDF-1.4\ncanhoto sintetico');
  const portaNegada = { create: async () => respVisao(null, 'x') };

  async function appComItem(workspace: string, nome = `comprovante-${CHAVE}.pdf`) {
    const { app, store } = await buildServer(await createLiteDb(), { workspacePadrao: workspace });
    await app.ready();
    const s = store.paraWorkspace(workspace);
    await s.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    await s.append(CHAVE, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'cte', valorA: 'a', valorB: 'b', tipo: 'divergente' });
    await s.append(CHAVE, 'status_declarado', { fonte: 'email_transportadora', campos: { previsaoEntrega: '2026-02-01' }, dados: {} });
    const r = await ingerir(s, new CanalSSE(), nome, pdfBuf, {
      visao: { porta: portaNegada, permitir: async () => false },
    });
    return { app, s, revisaoId: r.revisaoId };
  }

  it('aprovar registra comprovante_revisado aceito; a evidencia abre pela revisao e pela linha do tempo', async () => {
    const { app, s, revisaoId } = await appComItem(WS_A);
    try {
      expect(revisaoId).not.toBeNull();
      const item = (await s.listarRevisao()).find((i) => i.id === revisaoId)!;
      const p = item.payload as { docId: string; casoId?: string; pedidoId?: string };
      expect(p.pedidoId).toBe(CHAVE);
      expect(p.casoId).toBeTruthy();

      // A evidencia sai pela rota da revisao, no workspace dono.
      const ev = await app.inject({ method: 'GET', url: `/api/revisao/${revisaoId}/evidencia` });
      expect(ev.statusCode).toBe(200);
      expect(ev.headers['content-type']).toBe('application/pdf');
      expect(ev.rawPayload.equals(pdfBuf)).toBe(true);

      const dec = await app.inject({ method: 'POST', url: `/api/revisao/${revisaoId}/decisao`, payload: { status: 'aprovado' } });
      expect(dec.statusCode).toBe(200);
      const reg = (await s.eventosDoPedido(CHAVE)).find((e) => e.tipo === 'comprovante_revisado');
      expect(reg).toBeTruthy();
      expect(reg!.payload['decisao']).toBe('aceito');
      expect(reg!.payload['docId']).toBe(p.docId);
      expect(reg!.payload['casoId']).toBe(p.casoId);
      expect(reg!.payload['motivo']).toBe('comprovante_sem_permissao');
      expect(reg!.payload['resultadoLeitura']).toBeUndefined(); // nao houve leitura
      // Nenhum doc foi promovido: o pedido nao ganhou pdf nem status_declarado novo.
      expect((await s.eventosDoPedido(CHAVE)).filter((e) => e.tipo === 'pdf')).toHaveLength(0);

      // docId citado na linha do tempo do caso: a mesma evidencia abre
      // pela rota de evidencias do caso.
      const lt = await app.inject({ method: 'GET', url: `/api/casos/${p.casoId}/linha-tempo` });
      const itens = (lt.json() as { itens: Array<{ tipo: string; hashes?: string[] }> }).itens;
      expect(itens.find((i) => i.tipo === 'comprovante_revisado')?.hashes).toContain(p.docId);
      const ev2 = await app.inject({ method: 'GET', url: `/api/casos/${p.casoId}/evidencias/${p.docId}` });
      expect(ev2.statusCode).toBe(200);
      expect(ev2.rawPayload.equals(pdfBuf)).toBe(true);

      // Segunda decisao sobre o mesmo item: 404, nada e regravado.
      const d2 = await app.inject({ method: 'POST', url: `/api/revisao/${revisaoId}/decisao`, payload: { status: 'descartado' } });
      expect(d2.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('PDF e PNG divergentes voltam com MIME correto nas rotas da revisao e do caso', async () => {
    const { app, store, canal } = await buildServer(await createLiteDb(), { workspacePadrao: WS_A });
    await app.ready();
    try {
      const s = store.paraWorkspace(WS_A);
      await s.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
      await s.append(CHAVE, 'divergencia', { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha', a: '2026-01-30', b: '2026-01-31' });
      await s.append(CHAVE, 'status_declarado', { fonte: 'email_transportadora', campos: { previsaoEntrega: '2026-02-01' }, dados: {} });
      const deps = {
        modelo: 'modelo-sintetico',
        permitir: async () => true,
        porta: {
          create: async () =>
            respVisao(JSON.stringify({ ehComprovante: true, assinatura: true, dataEntrega: '2026-02-05', recebedor: null, ressalva: null }), 'modelo-sintetico'),
        },
      };
      const casos = [
        { nome: 'comprovante.pdf', mimeType: 'application/pdf' as const, buf: Buffer.from('%PDF-1.4\ncomprovante sintetico') },
        {
          nome: 'comprovante.png',
          mimeType: 'image/png' as const,
          buf: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4FoAAAAASUVORK5CYII=', 'base64'),
        },
      ];
      for (const entrada of casos) {
        const leitura = await conferirComprovante(s, canal, deps, { ...entrada, pedidoId: CHAVE });
        expect(leitura.revisaoId).not.toBeNull();
        const conferencia = leitura.eventos.find((e) => e.tipo === 'entrega_conferida');
        const casoId = String(conferencia?.payload['casoId']);
        const docId = String(conferencia?.payload['docId']);
        const revisao = await app.inject({ method: 'GET', url: `/api/revisao/${leitura.revisaoId}/evidencia` });
        const caso = await app.inject({ method: 'GET', url: `/api/casos/${encodeURIComponent(casoId)}/evidencias/${docId}` });
        for (const resposta of [revisao, caso]) {
          expect(resposta.statusCode).toBe(200);
          expect(String(resposta.headers['content-type']).split(';')[0]).toBe(entrada.mimeType);
          expect(resposta.rawPayload.equals(entrada.buf)).toBe(true);
          expect(resposta.headers['cache-control']).toContain('no-store');
          expect(resposta.headers['content-security-policy']).toContain('sandbox');
        }
      }
    } finally {
      await app.close();
    }
  });

  it('descartar registra comprovante_revisado descartado no pedido', async () => {
    const { app, s, revisaoId } = await appComItem(`${WS_A}-desc`);
    try {
      const dec = await app.inject({ method: 'POST', url: `/api/revisao/${revisaoId}/decisao`, payload: { status: 'descartado' } });
      expect(dec.statusCode).toBe(200);
      const reg = (await s.eventosDoPedido(CHAVE)).find((e) => e.tipo === 'comprovante_revisado');
      expect(reg?.payload['decisao']).toBe('descartado');
      const item = (await s.listarRevisao()).find((i) => i.id === revisaoId)!;
      expect(item.status).toBe('descartado');
    } finally {
      await app.close();
    }
  });

  it('item sem pedido resolve a fila sem evento — nao ha ledger onde escrever', async () => {
    const { app, s, revisaoId } = await appComItem(`${WS_A}-semped`, 'comprovante-sem-identificacao.pdf');
    try {
      expect(revisaoId).not.toBeNull();
      const dec = await app.inject({ method: 'POST', url: `/api/revisao/${revisaoId}/decisao`, payload: { status: 'aprovado' } });
      expect(dec.statusCode).toBe(200);
      const item = (await s.listarRevisao()).find((i) => i.id === revisaoId)!;
      expect(item.status).toBe('aprovado');
      expect((await s.todosEventos()).filter((e) => e.tipo === 'comprovante_revisado')).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it('evidencia e decisao de outro workspace respondem 404', async () => {
    const { app, store } = await buildServer(await createLiteDb(), { workspacePadrao: WS_A });
    await app.ready();
    try {
      // O item nasce no workspace B: a sessao A nem ve o item na fila.
      const sB = store.paraWorkspace(WS_B);
      await sB.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
      const r = await ingerir(sB, new CanalSSE(), `comprovante-${CHAVE}.pdf`, pdfBuf, {
        visao: { porta: portaNegada, permitir: async () => false },
      });
      expect(r.revisaoId).not.toBeNull();
      const ev = await app.inject({ method: 'GET', url: `/api/revisao/${r.revisaoId}/evidencia` });
      expect(ev.statusCode).toBe(404);
      const dec = await app.inject({ method: 'POST', url: `/api/revisao/${r.revisaoId}/decisao`, payload: { status: 'aprovado' } });
      expect(dec.statusCode).toBe(404);
      // O item segue pendente para o dono.
      const item = await sB.buscarRevisao(r.revisaoId!);
      expect(item?.['status']).toBe('pendente');
    } finally {
      await app.close();
    }
  });
});

// Cotas de ingestao (S1): a midia e documento do envio — exigirCabe e,
// para PDF, antesDoPdf correm antes de guardar evidencia e antes de qualquer
// inferencia; quando o arquivo cai no parse textual a cota nao repete.
describe('cotas de midia no ingerir (PGlite)', () => {
  let db: Awaited<ReturnType<typeof createLiteDb>>;
  beforeAll(async () => {
    db = await createLiteDb();
  });
  const pdfBuf = Buffer.from('%PDF-1.4\ncanhoto sintetico');
  const limitesBase = {
    bytesPorArquivo: 1 << 20,
    eventosPorWorkspace: 10_000,
    documentosPorWorkspace: 10_000,
    documentosPorEnvio: 10,
    bytesBanco: 0,
    workspacesComEscrita: 10,
  };

  async function storeSimples(workspace: string) {
    const store = new LedgerStore(db, workspace, 'seed');
    await store.init();
    await store.append(CHAVE, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    return store;
  }

  it('envio sem espaco: zero chamadas a porta, nenhuma evidencia nem revisao', async () => {
    const store = await storeSimples(`${WS}-cota0`);
    const porta = {
      chamadas: 0,
      create: async () => {
        porta.chamadas += 1;
        return respVisao(null, 'x');
      },
    };
    await expect(
      ingerir(store, new CanalSSE(), `comprovante-${CHAVE}.pdf`, pdfBuf, {
        visao: { porta, permitir: async () => true },
        limites: { ...limitesBase, documentosPorEnvio: 0 },
      }),
    ).rejects.toMatchObject({ name: 'ErroRequisicao', status: 413 });
    expect(porta.chamadas).toBe(0);
    expect(await store.listarRevisao()).toHaveLength(0);
  });

  it('antesDoPdf roda uma unica vez quando a midia cai no parse textual', async () => {
    const store = await storeSimples(`${WS}-cota1`);
    let cobrancas = 0;
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } });
    try {
      // Sem marca e sem pedido: fora da visao, cai no case 'pdf' — a cota
      // do PDF ja foi cobrada no bloco da midia e nao pode repetir.
      await ingerir(store, new CanalSSE(), 'anexo-sem-marca.pdf', pdfBuf, {
        visao: { porta: { create: async () => respVisao(null) }, permitir: async () => false },
        antesDoPdf: () => {
          cobrancas += 1;
        },
        limites: limitesBase,
      }).catch(() => undefined); // o parse textual pode falhar; o ponto e a cota
      expect(cobrancas).toBe(1);
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });

  it('leitura positiva consume cota persistida e o envio seguinte falha antes da porta', async () => {
    const store = await storeSimples(`${WS}-cota2`);
    const antes = await store.uso();
    let chamadas = 0;
    const visao = {
      modelo: 'modelo-sintetico',
      permitir: async () => true,
      porta: {
        create: async () => {
          chamadas += 1;
          return respVisao(
            JSON.stringify({ ehComprovante: true, assinatura: true, dataEntrega: '2026-11-29', recebedor: null, ressalva: null }),
            'modelo-sintetico',
          );
        },
      },
    };
    const limites = { ...limitesBase, documentosPorWorkspace: antes.documentos + 1 };
    const primeiro = await ingerir(store, new CanalSSE(), `comprovante-${CHAVE}.pdf`, Buffer.from('%PDF-1.4\ncomprovante um'), { visao, limites, uso: antes });
    expect(primeiro.eventos.some((e) => e.tipo === 'documento_lido')).toBe(true);
    const depois = await store.uso();
    expect(depois.documentos).toBe(antes.documentos + 1);
    await expect(
      ingerir(store, new CanalSSE(), `comprovante-${CHAVE}.pdf`, Buffer.from('%PDF-1.4\ncomprovante dois'), { visao, limites, uso: depois }),
    ).rejects.toMatchObject({ status: 429 });
    expect(chamadas).toBe(1);
  });
});
