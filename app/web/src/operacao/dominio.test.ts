// Domínio da #/operacao: ordenação da fila, rótulos e métricas formatadas.

import { describe, expect, it } from 'vitest';
import type { Caso, Compromisso } from '../../../shared/model.ts';
import {
  cartoesMetricas,
  ehDadoRealDaSessao,
  rotuloProveniencia,
  contarOrigens,
  montarFila,
  nasceuDoOperador,
  origemInicial,
  formatarDuracaoMs,
  ordenarCasos,
  pct,
  podeEnviarCobranca,
  proximoPassoCaso,
  tituloCaso,
  type CasoLista,
  type CobrancaLista,
} from './dominio.ts';

const caso = (id: string, status: Caso['status'], abertoEm: string, resolvidoEm?: string): CasoLista => ({
  id,
  pedidoId: 'P1',
  origem: 'divergencia',
  origemSeq: 1,
  status,
  abertoEm,
  ciclos: 0,
  ...(resolvidoEm ? { resolvidoEm } : {}),
});


describe('proveniência operacional', () => {
  it('dado sintético não vira operação real só porque está no workspace da sessão', () => {
    const sintetico = { daSessao: true, proveniencia: 'demonstracao' as const };
    expect(ehDadoRealDaSessao(sintetico)).toBe(false);
    expect(rotuloProveniencia(sintetico)).toBe('demonstração sintética');
  });

  it('seed público e dado real da sessão têm rótulos distintos', () => {
    expect(rotuloProveniencia({ daSessao: false, proveniencia: 'seed' })).toBe('exemplo público');
    expect(rotuloProveniencia({ daSessao: true, proveniencia: 'real' })).toBe('sua sessão real');
    expect(ehDadoRealDaSessao({ daSessao: true, proveniencia: 'real' })).toBe(true);
  });
});

describe('ordenarCasos', () => {
  it('contestado e aberto mais antigo primeiro; resolvido no fim', () => {
    const fila = ordenarCasos([
      caso('c-res', 'resolvido', '2026-01-01T00:00:00Z', '2026-01-05T00:00:00Z'),
      caso('c-ab-novo', 'aberto', '2026-01-04T00:00:00Z'),
      caso('c-con', 'contestado', '2026-01-03T00:00:00Z'),
      caso('c-ab-velho', 'aberto', '2026-01-01T00:00:00Z'),
      caso('c-atu', 'atribuido', '2026-01-02T00:00:00Z'),
    ]);
    expect(fila.map((c) => c.id)).toEqual(['c-con', 'c-ab-velho', 'c-ab-novo', 'c-atu', 'c-res']);
  });
});

describe('tituloCaso', () => {
  it('divergência cita campo e fontes; mudança marca a mesma fonte', () => {
    const base: Caso = {
      id: 'P:1',
      pedidoId: 'P',
      origem: 'divergencia',
      origemSeq: 1,
      status: 'aberto',
      abertoEm: '2026-01-01T00:00:00Z',
      ciclos: 0,
      divergencia: { campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha', valorA: 'a', valorB: 'b' },
    };
    expect(tituloCaso(base)).toContain('NF-e');
    expect(tituloCaso({ ...base, divergencia: { ...base.divergencia!, fonteB: 'nfe', tipo: 'mudanca' } }))
      .toContain('mudou');
    expect(tituloCaso({ ...base, origem: 'pendencia', divergencia: undefined, pendencia: { motivo: 'sem_atualizacao' } }))
      .toContain('atualização');
  });
});

describe('formatarDuracaoMs e pct', () => {
  it('sem amostra vira traço; escala sobe de segundos a dias', () => {
    expect(formatarDuracaoMs(null)).toBe('—');
    expect(formatarDuracaoMs(45_000)).toBe('45s');
    expect(formatarDuracaoMs(12 * 60_000)).toBe('12min');
    expect(formatarDuracaoMs((2 * 60 + 14) * 60_000)).toBe('2h14m');
    expect(formatarDuracaoMs(3 * 24 * 3_600_000)).toBe('3d0h');
    expect(pct(0.423)).toBe('42%');
  });
});

describe('podeEnviarCobranca', () => {
  const cb = (status: CobrancaLista['status'], daSessao = true): CobrancaLista =>
    ({ id: 1, pedidoId: 'P', workspaceId: 'w', canal: 'email', contatoId: null, status, criadaEm: '', expiraEm: '', daSessao });
  it('só a sessão dona envia, e só em status que admitem envio', () => {
    expect(podeEnviarCobranca(cb('pendente'))).toBe(true);
    expect(podeEnviarCobranca(cb('enviada'))).toBe(true);
    expect(podeEnviarCobranca(cb('respondida'))).toBe(false);
    expect(podeEnviarCobranca(cb('expirada'))).toBe(false);
    expect(podeEnviarCobranca(cb('pendente', false))).toBe(false);
  });
});

describe('cartoesMetricas', () => {
  it('deriva os seis cartões do shape da API', () => {
    const cards = cartoesMetricas({
      totalPedidos: 10,
      pedidosComExcecao: 4,
      taxaExcecao: 0.4,
      casosAbertos: 3,
      casosResolvidos: 7,
      casosContestados: 1,
      tempoMedioAteDonoMs: 3_600_000,
      tempoMedioAteResolverMs: null,
    });
    expect(cards).toHaveLength(6);
    expect(cards[0]).toMatchObject({ valor: '40%', ajuda: '4 de 10 pedidos' });
    expect(cards[4]!.valor).toBe('1h');
    expect(cards[5]!.valor).toBe('—');
  });
});

describe('fila de trabalho', () => {
  const c = (id: string, pedidoId: string, status: Caso['status'], abertoEm: string, daSessao: boolean): CasoLista => ({
    ...caso(id, status, abertoEm),
    pedidoId,
    daSessao,
    divergencia: { tipo: 'contradicao', campo: id.startsWith('peso') ? 'pesoTotal' : 'volumes', fonteA: 'nfe', fonteB: 'cte', valorA: 1, valorB: 2 },
  }) as unknown as CasoLista;
  const casos = [
    c('peso-a', 'PED-A', 'aberto', '2026-11-20T10:00:00Z', true),
    c('vol-a', 'PED-A', 'contestado', '2026-11-20T09:00:00Z', true),
    c('peso-b', 'PED-B', 'aberto', '2026-11-26T10:00:00Z', true),
    c('vol-b', 'PED-B', 'resolvido', '2026-11-26T11:00:00Z', true),
    c('peso-seed', 'SEED', 'aberto', '2026-11-27T10:00:00Z', false),
  ];

  it('separa sessão de exemplos, esconde resolvidos e põe o pedido mais recente em cima', () => {
    const grupos = montarFila(casos, { origem: 'sessao', mostrarResolvidos: false, busca: '' });
    expect(grupos.map((g) => g.pedidoId)).toEqual(['PED-B', 'PED-A']);
    expect(grupos[0]!.casos.map((x) => x.id)).toEqual(['peso-b']);
    expect(grupos[1]!.casos.map((x) => x.id)).toEqual(['vol-a', 'peso-a']);
    expect(montarFila(casos, { origem: 'exemplos', mostrarResolvidos: false, busca: '' }).map((g) => g.pedidoId)).toEqual(['SEED']);
  });

  it('mostrar resolvidos e buscar por campo ou pedido, sem acento', () => {
    expect(montarFila(casos, { origem: 'sessao', mostrarResolvidos: true, busca: '' })[0]!.casos.map((x) => x.id)).toEqual(['peso-b', 'vol-b']);
    const porCampo = montarFila(casos, { origem: 'sessao', mostrarResolvidos: false, busca: 'peso' });
    expect(porCampo.flatMap((g) => g.casos.map((x) => x.id))).toEqual(['peso-b', 'peso-a']);
    expect(montarFila(casos, { origem: 'sessao', mostrarResolvidos: false, busca: 'ped-a VOLUMES' }).flatMap((g) => g.casos.map((x) => x.id))).toEqual(['vol-a']);
  });

  it('contagem das abas e aba inicial', () => {
    expect(contarOrigens(casos)).toEqual({ sessao: 3, exemplos: 1 });
    expect(origemInicial(casos)).toBe('sessao');
    expect(origemInicial(casos.filter((x) => !x.daSessao))).toBe('exemplos');
  });
});

describe('nasceuDoOperador', () => {
  it('reconhece divergência aberta por resposta a canal do operador', () => {
    const d = (fonteB: string) => ({ divergencia: { tipo: 'contradicao', campo: 'previsaoEntrega', fonteA: 'planilha', fonteB } }) as never;
    expect(nasceuDoOperador(d('email_transportadora'))).toBe(true);
    expect(nasceuDoOperador(d('cte'))).toBe(false);
    expect(nasceuDoOperador({} as never)).toBe(false);
  });
});

describe('proximoPassoCaso', () => {
  const base = { ...caso('c1', 'aberto', '2026-11-26T10:00:00Z'), daSessao: true, divergencia: { tipo: 'contradicao', campo: 'previsaoEntrega', fonteA: 'nfe', fonteB: 'planilha' } } as unknown as CasoLista;
  const ctx = { operadorAcionado: false, planoPendente: null, ultimoRegistro: null };

  it('divergência livre pede para acionar', () => {
    expect(proximoPassoCaso(base, ctx)).toMatchObject({ acao: 'acionar', tom: 'acao' });
  });
  it('plano pendente vem antes de tudo e diz o canal', () => {
    const p = proximoPassoCaso(base, { ...ctx, operadorAcionado: true, planoPendente: { canal: 'ligacao' } });
    expect(p.acao).toBe('ver_plano');
    expect(p.texto).toContain('ligar');
  });
  it('operador trabalhando mostra o último passo e não oferece ação', () => {
    const p = proximoPassoCaso(base, { ...ctx, operadorAcionado: true, ultimoRegistro: 'Cobrança por e-mail enviada' });
    expect(p).toMatchObject({ acao: 'nenhuma', tom: 'espera' });
    expect(p.texto).toContain('Cobrança por e-mail enviada');
  });
  it('operador encerrado pede para resolver o caso', () => {
    const p = proximoPassoCaso(base, { ...ctx, operadorAcionado: true, operadorEncerrou: true });
    expect(p).toMatchObject({ acao: 'resolver', titulo: 'O operador terminou: decida o caso' });
  });
  it('declaração esperando revisão pede para abrir a revisão', () => {
    const p = proximoPassoCaso(base, { ...ctx, operadorAcionado: true, revisaoPendente: true });
    expect(p).toMatchObject({ acao: 'abrir_revisao', tom: 'acao' });
  });
  it('exemplo, resolvido e nascido da resposta', () => {
    expect(proximoPassoCaso({ ...base, daSessao: false }, ctx).acao).toBe('nenhuma');
    expect(proximoPassoCaso({ ...base, status: 'resolvido' } as CasoLista, ctx).acao).toBe('reabrir');
    const resposta = { ...base, divergencia: { ...base.divergencia!, fonteB: 'email_transportadora' } } as CasoLista;
    expect(proximoPassoCaso(resposta, ctx).acao).toBe('resolver');
  });
});

// --- Deep links e consolidação por exceção (spec 0019) ---

import {
  ehRotaRevisao,
  itemIdRotaRevisao,
  lerRotaOperacao,
  linhaExcecao,
  linkCaso,
  linkCasoAlvo,
  linkRevisao,
  prazoDoCaso,
  resumoExcecao,
  rotaRevisao,
  rotaSairRevisao,
} from './dominio.ts';

describe('lerRotaOperacao', () => {
  it('lê fila, caso e subalvos com id decodificado, no canônico e no alias', () => {
    for (const prefixo of ['#/casos', '#/operacao']) {
      expect(lerRotaOperacao(prefixo)).toEqual({ casoId: null, alvo: null, alvoId: null });
      expect(lerRotaOperacao(`${prefixo}/caso/P1%3A3`)).toEqual({ casoId: 'P1:3', alvo: null, alvoId: null });
      expect(lerRotaOperacao(`${prefixo}/caso/P1%3A3/revisao`)).toEqual({ casoId: 'P1:3', alvo: 'revisao', alvoId: null });
      expect(lerRotaOperacao(`${prefixo}/caso/P1%3A3/revisao/7`)).toEqual({ casoId: 'P1:3', alvo: 'revisao', alvoId: '7' });
      expect(lerRotaOperacao(`${prefixo}/caso/P1%3A3/plano/pl-9`)).toEqual({ casoId: 'P1:3', alvo: 'plano', alvoId: 'pl-9' });
    }
  });
  it('ignora rotas de fora da operação', () => {
    expect(lerRotaOperacao('#/')).toBeNull();
    expect(lerRotaOperacao('#/pedido/P1')).toBeNull();
    expect(lerRotaOperacao('#/revisao')).toBeNull();
  });
  it('subalvo desconhecido cai como caso sem alvo', () => {
    expect(lerRotaOperacao('#/operacao/caso/P1/coisa')).toEqual({ casoId: 'P1', alvo: null, alvoId: null });
  });
});

describe('links de caso e revisão', () => {
  it('linkCaso codifica o id e linkCasoAlvo pendura o subalvo no canônico #/casos', () => {
    expect(linkCaso('P1:3')).toBe('#/casos/caso/P1%3A3');
    expect(linkCasoAlvo('P1:3', 'revisao')).toBe('#/casos/caso/P1%3A3/revisao');
    expect(linkCasoAlvo('P1:3', 'plano', 'pl-9')).toBe('#/casos/caso/P1%3A3/plano/pl-9');
    expect(linkRevisao()).toBe('#/revisao');
    expect(linkRevisao(12)).toBe('#/revisao/12');
  });
  it('rotaRevisao pendura no caso, usa rota solta na operação e não navega fora dela', () => {
    expect(rotaRevisao('#/casos/caso/P1%3A3')).toBe('#/casos/caso/P1%3A3/revisao');
    expect(rotaRevisao('#/operacao/caso/P1%3A3')).toBe('#/casos/caso/P1%3A3/revisao');
    expect(rotaRevisao('#/casos/caso/P1%3A3', 7)).toBe('#/casos/caso/P1%3A3/revisao/7');
    expect(rotaRevisao('#/casos')).toBe('#/revisao');
    expect(rotaRevisao('#/operacao')).toBe('#/revisao');
    expect(rotaRevisao('#/operacao', 12)).toBe('#/revisao/12');
    expect(rotaRevisao('#/pedido/P1')).toBe('#/pedido/P1');
    expect(rotaRevisao('#/revisao')).toBe('#/revisao');
  });
  it('rotaSairRevisao volta para o caso ou para a entrada', () => {
    expect(rotaSairRevisao('#/casos/caso/P1%3A3/revisao')).toBe('#/casos/caso/P1%3A3');
    expect(rotaSairRevisao('#/operacao/caso/P1%3A3/revisao')).toBe('#/casos/caso/P1%3A3');
    expect(rotaSairRevisao('#/revisao')).toBe('#/');
    expect(rotaSairRevisao('#/revisao/4')).toBe('#/');
  });
  it('ehRotaRevisao e itemIdRotaRevisao leem o que a rota pede', () => {
    expect(ehRotaRevisao('#/revisao')).toBe(true);
    expect(ehRotaRevisao('#/revisao/4')).toBe(true);
    expect(ehRotaRevisao('#/operacao/caso/P1%3A3/revisao')).toBe(true);
    expect(ehRotaRevisao('#/operacao/caso/P1%3A3/plano')).toBe(false);
    expect(ehRotaRevisao('#/pedido/P1')).toBe(false);
    expect(itemIdRotaRevisao('#/revisao/4')).toBe(4);
    expect(itemIdRotaRevisao('#/revisao')).toBeNull();
    expect(itemIdRotaRevisao('#/revisao/abc')).toBeNull();
  });
});

describe('linhaExcecao e resumoExcecao', () => {
  const comExcecao = (principalId: string, ocorrencias: number, recorrencias: number): CasoLista => ({
    ...caso('P1:3', 'aberto', '2026-01-01T00:00:00Z'),
    excecao: { principalId, ocorrencias, recorrencias, exigeAcao: true },
  });

  it('ocorrência mostra que pertence à mesma exceção', () => {
    expect(linhaExcecao(comExcecao('P1:1', 3, 2))).toBe('ocorrência da mesma exceção');
  });
  it('principal conta as vezes que a exceção apareceu', () => {
    expect(linhaExcecao(comExcecao('P1:3', 3, 2))).toBe('esta exceção já apareceu 3 vezes');
    // recorrencia dentro do proprio caso tambem conta (reabertura)
    expect(linhaExcecao(comExcecao('P1:3', 1, 2))).toBe('esta exceção já apareceu 3 vezes');
  });
  it('caso sem grupo ou sem repetição não ganha linha', () => {
    expect(linhaExcecao(caso('x', 'aberto', '2026-01-01T00:00:00Z'))).toBeNull();
    expect(linhaExcecao(comExcecao('P1:3', 1, 0))).toBeNull();
  });
  it('resumo expõe contagens e o caso principal', () => {
    expect(resumoExcecao(comExcecao('P1:1', 3, 2))).toEqual({
      vezes: 3,
      ocorrencias: 3,
      ehPrincipal: false,
      principalId: 'P1:1',
    });
    expect(resumoExcecao(caso('x', 'aberto', '2026-01-01T00:00:00Z'))).toBeNull();
  });
});

describe('prazoDoCaso', () => {
  const cob = (status: string, expiraEm: string, casoId?: string): CobrancaLista => ({
    id: 1,
    pedidoId: 'P1',
    workspaceId: 's-demo',
    status: status as CobrancaLista['status'],
    canal: 'email',
    contatoId: null,
    criadaEm: '2026-01-01T00:00:00Z',
    expiraEm,
    ...(casoId ? { casoId } : {}),
  });
  const planoProposto = (prazo?: string) => ({
    planoId: 'pl-1',
    casoId: 'P1:1',
    pedidoId: 'P1',
    canal: 'whatsapp',
    versao: 1,
    estado: 'proposto',
    atualizadoEm: '2026-01-01T00:00:00Z',
    ...(prazo ? { prazo } : {}),
  }) as never;

  it('cobrança enviada do caso vira prazo de resposta', () => {
    const p = prazoDoCaso({ id: 'P1:1', pedidoId: 'P1' }, [cob('enviada', '2026-01-10T00:00:00Z', 'P1:1')], []);
    expect(p).toEqual({ rotulo: 'Resposta da cobrança até', em: '2026-01-10T00:00:00Z' });
  });
  it('plano proposto com prazo e o mais próximo vence', () => {
    const p = prazoDoCaso(
      { id: 'P1:1', pedidoId: 'P1' },
      [cob('enviada', '2026-01-10T00:00:00Z', 'P1:1')],
      [planoProposto('2026-01-05T00:00:00Z')],
    );
    expect(p).toEqual({ rotulo: 'Decisão do plano até', em: '2026-01-05T00:00:00Z' });
  });
  it('compromisso aberto vira prazo de retorno prometido', () => {
    const cp = {
      id: 7,
      pedidoId: 'P1',
      workspaceId: 's-demo',
      casoId: 'P1:1',
      canal: 'email',
      prometidoEm: '2026-01-01T00:00:00Z',
      venceEm: '2026-01-04T00:00:00Z',
      criadoEm: '2026-01-01T00:00:00Z',
    } as Compromisso;
    expect(prazoDoCaso({ id: 'P1:1', pedidoId: 'P1' }, [], [], [cp])).toEqual({
      rotulo: 'Retorno prometido até',
      em: '2026-01-04T00:00:00Z',
    });
    expect(
      prazoDoCaso({ id: 'P1:1', pedidoId: 'P1' }, [], [], [{ ...cp, casoId: 'P1:9' }]),
    ).toBeNull();
  });

  it('cobrança de outro caso e estados terminais não viram prazo', () => {
    expect(
      prazoDoCaso({ id: 'P1:1', pedidoId: 'P1' }, [
        cob('enviada', '2026-01-10T00:00:00Z', 'P1:9'),
        cob('pendente', '2026-01-08T00:00:00Z'),
        cob('expirada', '2026-01-08T00:00:00Z'),
      ], []),
    ).toBeNull();
    expect(prazoDoCaso({ id: 'P1:1', pedidoId: 'P1' }, [], [planoProposto(undefined)])).toBeNull();
  });
});

describe('cartoesMetricas com exceções', () => {
  const base = {
    totalPedidos: 10,
    pedidosComExcecao: 4,
    taxaExcecao: 0.4,
    casosAbertos: 5,
    casosResolvidos: 2,
    casosContestados: 1,
    tempoMedioAteDonoMs: null,
    tempoMedioAteResolverMs: null,
  };
  it('rótulos separam exceções de ocorrências quando a API consolida', () => {
    const cards = cartoesMetricas({ ...base, excecoesTotal: 7, excecoesAbertas: 3 });
    expect(cards.map((c) => c.rotulo)).toEqual([
      'Taxa de exceção',
      'Exceções abertas',
      'Ocorrências abertas',
      'Contestados',
      'Resolvidos',
      'Tempo até dono',
      'Tempo até resolver',
    ]);
    expect(cards[1]!.valor).toBe('3');
    expect(cards[2]!.valor).toBe('5');
  });
  it('sem o campo consolidado mantém o rótulo antigo', () => {
    const cards = cartoesMetricas(base);
    expect(cards.map((c) => c.rotulo)).toContain('Casos abertos');
    expect(cards.map((c) => c.rotulo)).not.toContain('Exceções abertas');
  });
});
