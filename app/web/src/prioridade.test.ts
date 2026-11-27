// Fila de trabalho da entrada (spec 0020, RF1-RF5): prioridade por prazo e
// decisão, ausente é desconhecido (nunca urgência inventada), dedup de caso
// coberto por item específico e ordenação determinística.

import { describe, expect, it } from 'vitest';
import type { ItemRevisao } from '../../shared/model.ts';
import type { PlanoContatoProjetado } from '../../shared/casos.ts';
import type { CasoLista, CobrancaLista, CompromissoLista } from './operacao/dominio.ts';
import {
  avisoConfiguracaoConsolidado,
  comporFilaTrabalho,
  ordenarFila,
  type EntradasFila,
  type ItemTrabalho,
} from './prioridade.ts';
import { tarefaDoHash, paginaDoHash } from './rotas.ts';

const AGORA = '2026-11-26T12:00:00Z';
const DENTRO = '2026-11-26T02:00:00Z';

const casoDiv = (
  id: string,
  pedidoId: string,
  extra: Partial<CasoLista> = {},
): CasoLista => ({
  id,
  pedidoId,
  origem: 'divergencia',
  origemSeq: 3,
  status: 'aberto',
  abertoEm: '2026-11-26T10:00:00Z',
  ciclos: 0,
  divergencia: {
    campo: 'previsaoEntrega',
    fonteA: 'cte',
    fonteB: 'planilha',
    valorA: '2026-01-22',
    valorB: '2026-01-25',
  },
  ...extra,
});

const rev = (id: number, pedidoId: string | null, motivo: string, ts = DENTRO): ItemRevisao => ({
  id,
  origem: 'operador',
  motivo,
  payload: pedidoId ? { docTipo: 'status_declarado', pedidoId } : { docTipo: 'status_declarado' },
  status: 'pendente',
  ts,
});

const cob = (id: number, status: string, extra: Partial<CobrancaLista> = {}): CobrancaLista => ({
  id,
  pedidoId: 'P1',
  workspaceId: 's-demo',
  canal: 'email',
  contatoId: null,
  status: status as CobrancaLista['status'],
  criadaEm: DENTRO,
  expiraEm: '2026-11-30T00:00:00Z',
  daSessao: true,
  ...extra,
});

const plano = (
  planoId: string,
  casoId: string,
  estado: string,
  extra: Partial<PlanoContatoProjetado> = {},
): PlanoContatoProjetado => ({
  planoId,
  casoId,
  pedidoId: 'P1',
  canal: 'whatsapp',
  versao: 1,
  contatoId: 1,
  hashRoteiro: 'abc123',
  prazo: '2026-11-30T00:00:00Z',
  custoEstimadoBrl: 0,
  estado: estado as PlanoContatoProjetado['estado'],
  atualizadoEm: DENTRO,
  ...extra,
});

const comp = (id: number, casoId: string, extra: Partial<CompromissoLista> = {}): CompromissoLista => ({
  id,
  pedidoId: 'P1',
  workspaceId: 's-demo',
  casoId,
  canal: 'email',
  prometidoEm: DENTRO,
  venceEm: '2026-11-27T12:00:00Z',
  criadoEm: DENTRO,
  daSessao: true,
  ...extra,
});

const entradas = (extra: Partial<EntradasFila> = {}): EntradasFila => ({
  casos: [],
  cobrancas: [],
  compromissos: [],
  revisao: [],
  planosPorCaso: new Map(),
  agora: AGORA,
  ...extra,
});

describe('comporFilaTrabalho: deep links', () => {
  it('item de revisão com caso linka a revisão pendurada no caso canônico', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        revisao: [rev(9, 'P1', 'canal_sem_assinatura')],
      }),
    );
    const item = f.fila.find((i) => i.id === 'revisao-9');
    expect(item?.cta.href).toBe('#/casos/caso/P1%3A3/revisao/9');
  });

  it('item de revisão sem pedido usa a rota solta de revisão', () => {
    const f = comporFilaTrabalho(entradas({ revisao: [rev(9, null, 'extracao_indisponivel')] }));
    const item = f.fila.find((i) => i.id === 'revisao-9');
    expect(item?.cta.href).toBe('#/revisao/9');
  });

  it('plano proposto linka o subalvo de plano no caso', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        planosPorCaso: new Map([['P1:3', [plano('pl-7', 'P1:3', 'proposto')]]]),
      }),
    );
    const item = f.fila.find((i) => i.id === 'plano-pl-7');
    expect(item?.cta.href).toBe('#/casos/caso/P1%3A3/plano/pl-7');
  });
});

describe('comporFilaTrabalho: prioridade', () => {
  it('decisão com prazo vencido vem antes de prazo vencido sem decisão, que vem antes de decisão sem prazo', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [
          casoDiv('P1:3', 'P1', { daSessao: true }),
          casoDiv('P1:4', 'P1', { daSessao: true }),
        ],
        planosPorCaso: new Map([
          ['P1:3', [plano('pl-vencido', 'P1:3', 'proposto', { prazo: '2026-11-25T00:00:00Z' })]],
        ]),
        compromissos: [comp(7, 'P1:4', { venceEm: '2026-11-26T11:00:00Z' })],
        revisao: [rev(9, 'P1', 'canal_sem_assinatura')],
      }),
    );
    const niveis = f.fila.map((i) => i.nivel);
    const idxDv = niveis.indexOf('decisao_vencida');
    const idxPv = niveis.indexOf('prazo_vencido');
    const idxD = niveis.indexOf('decisao');
    expect(idxDv).toBeGreaterThanOrEqual(0);
    expect(idxPv).toBeGreaterThan(idxDv);
    expect(idxD).toBeGreaterThan(idxPv);
  });

  it('plano com prazo vencido explica a urgência com fonte verificável', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        planosPorCaso: new Map([
          ['P1:3', [plano('pl-7', 'P1:3', 'proposto', { prazo: '2026-11-24T12:00:00Z' })]],
        ]),
      }),
    );
    const item = f.fila.find((i) => i.id === 'plano-pl-7');
    expect(item?.nivel).toBe('decisao_vencida');
    expect(item?.motivoPrioridade).toContain('prazo vencido');
    expect(item?.motivoPrioridade).toContain('há 2 dias');
    expect(item?.prazo?.em).toBe('2026-11-24T12:00:00Z');
  });

  it('sem fonte de prazo o motivo declara desconhecido, nunca inventa urgência', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        revisao: [rev(9, 'P1', 'canal_sem_assinatura')],
      }),
    );
    const item = f.fila.find((i) => i.id === 'revisao-9');
    expect(item?.prazo).toBeNull();
    expect(item?.motivoPrioridade).toBe('Decisão humana pendente; nenhum prazo conhecido.');
    expect(item?.nivel).toBe('decisao');
  });

  it('compromisso vencido e não consumido vira trabalho; não vencido fica em acompanhamento', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        compromissos: [
          comp(7, 'P1:3', { venceEm: '2026-11-26T11:00:00Z' }),
          comp(8, 'P1:3', { venceEm: '2026-11-27T12:00:00Z' }),
        ],
      }),
    );
    expect(f.fila.some((i) => i.id === 'compromisso-7')).toBe(true);
    expect(f.fila.some((i) => i.id === 'compromisso-8')).toBe(false);
    expect(f.acompanhamentos.some((i) => i.id === 'compromisso-8')).toBe(true);
    expect(f.acompanhamentos.some((i) => i.id === 'compromisso-7')).toBe(false);
  });

  it('compromisso vencido mas consumido pelo operador volta ao acompanhamento', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        compromissos: [comp(7, 'P1:3', { venceEm: '2026-11-26T11:00:00Z', consumidoEm: DENTRO })],
      }),
    );
    expect(f.fila.some((i) => i.id === 'compromisso-7')).toBe(false);
    expect(f.acompanhamentos.some((i) => i.id === 'compromisso-7')).toBe(true);
  });

  it('caso coberto por item específico não duplica como caso genérico', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        revisao: [rev(9, 'P1', 'canal_sem_assinatura')],
      }),
    );
    expect(f.fila.some((i) => i.id === 'caso-P1:3')).toBe(false);
    expect(f.fila.some((i) => i.id === 'revisao-9')).toBe(true);
  });

  it('caso aberto sem item específico entra como trabalho genérico', () => {
    const f = comporFilaTrabalho(
      entradas({ casos: [casoDiv('P1:3', 'P1', { daSessao: true })] }),
    );
    const item = f.fila.find((i) => i.id === 'caso-P1:3');
    expect(item).toBeDefined();
    expect(item?.empresa).toBeNull();
    expect(item?.cta.rotulo).toBe('Abrir o caso');
  });

  it('empresa vem do resumo do pedido; sem resumo fica null, nunca inventada', () => {
    const f = comporFilaTrabalho(
      entradas({
        casos: [casoDiv('P1:3', 'P1', { daSessao: true })],
        pedidos: [
          {
            pedidoId: 'P1',
            totalEventos: 3,
            criadoEm: DENTRO,
            ultimoEm: DENTRO,
            emitente: 'Krona Eletrônicos',
          },
        ],
      }),
    );
    expect(f.fila.find((i) => i.id === 'caso-P1:3')?.empresa).toBe('Krona Eletrônicos');
    const sem = comporFilaTrabalho(entradas({ casos: [casoDiv('P1:3', 'P1', { daSessao: true })] }));
    expect(sem.fila.find((i) => i.id === 'caso-P1:3')?.empresa).toBeNull();
  });

  it('fontes vazias rendem fila vazia, nunca exceção', () => {
    const f = comporFilaTrabalho(entradas());
    expect(f.fila).toEqual([]);
    expect(f.acompanhamentos).toEqual([]);
    expect(f.avisoConfig).toBeNull();
  });
});

describe('aviso de configuração consolidado', () => {
  it('duas ou mais cobranças pendente_envio viram um aviso e saem da fila', () => {
    const cobrancas = [cob(1, 'pendente_envio'), cob(2, 'pendente_envio')];
    const aviso = avisoConfiguracaoConsolidado(cobrancas);
    expect(aviso?.quantas).toBe(2);
    expect(aviso?.cta.href).toBe('#/casos');
    const f = comporFilaTrabalho(entradas({ cobrancas }));
    expect(f.fila.filter((i) => i.id.startsWith('cobranca-'))).toEqual([]);
    expect(f.avisoConfig?.quantas).toBe(2);
  });

  it('uma cobrança só continua item normal da fila', () => {
    const f = comporFilaTrabalho(entradas({ cobrancas: [cob(1, 'pendente_envio')] }));
    expect(f.avisoConfig).toBeNull();
    expect(f.fila.some((i) => i.id === 'cobranca-1')).toBe(true);
  });
});

describe('ordenarFila: determinismo', () => {
  const item = (id: string, nivel: ItemTrabalho['nivel'], prazoEm?: string): ItemTrabalho => ({
    id,
    casoId: null,
    pedidoId: null,
    titulo: id,
    detalhe: '',
    empresa: null,
    prazo: prazoEm ? { rotulo: 'x', em: prazoEm, vencido: true, proximo: false } : null,
    responsavel: null,
    ultimaAcao: null,
    motivoPrioridade: '',
    cta: { rotulo: 'x', href: '#/casos' },
    nivel,
    exemplo: false,
  });

  it('desconhecido vai para o fim dentro do nível e id desempata', () => {
    const ordenada = ordenarFila([
      item('b-sem', 'decisao'),
      item('a-com', 'decisao', '2026-11-20T00:00:00Z'),
      item('c-sem', 'decisao'),
    ]);
    expect(ordenada.map((i) => i.id)).toEqual(['a-com', 'b-sem', 'c-sem']);
  });

  it('ordenar duas vezes devolve o mesmo resultado', () => {
    const entrada = [item('z', 'decisao'), item('a', 'decisao_vencida', '2026-11-20T00:00:00Z')];
    expect(ordenarFila(entrada).map((i) => i.id)).toEqual(ordenarFila(entrada).map((i) => i.id));
  });
});

describe('rotas: navegação por tarefas', () => {
  it('alias antigo #/operacao e canônico #/casos resolvem para casos', () => {
    expect(tarefaDoHash('#/casos')).toBe('casos');
    expect(tarefaDoHash('#/casos/caso/P1%3A3')).toBe('casos');
    expect(tarefaDoHash('#/operacao')).toBe('casos');
    expect(tarefaDoHash('#/operacao/caso/P1%3A3/revisao/9')).toBe('casos');
    expect(paginaDoHash('#/operacao/caso/P1%3A3')).toBe('casos');
  });

  it('pedido individual e lista de pedidos são a tarefa pedidos', () => {
    expect(tarefaDoHash('#/pedidos')).toBe('pedidos');
    expect(tarefaDoHash('#/pedido/ABC')).toBe('pedidos');
  });

  it('demais tarefas e raiz', () => {
    expect(tarefaDoHash('#/parceiros')).toBe('parceiros');
    expect(tarefaDoHash('#/ia')).toBe('assistente');
    expect(tarefaDoHash('#/ia/ABC')).toBe('assistente');
    expect(tarefaDoHash('#/admin')).toBe('admin');
    expect(tarefaDoHash('#/')).toBe('visao');
    expect(tarefaDoHash('')).toBe('visao');
    expect(paginaDoHash('#/')).toBe('torre');
  });

  it('revisão solta não acende item da navegação e cai na torre', () => {
    expect(tarefaDoHash('#/revisao/9')).toBeNull();
    expect(paginaDoHash('#/revisao/9')).toBe('torre');
  });
});
