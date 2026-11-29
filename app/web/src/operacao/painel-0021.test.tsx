// Spec 0021 (RF8): narração determinística da decisão no painel e na linha
// do tempo, selo conferida/diverge da entrega conferida, custo por
// resolução no resumo e as notificações do navegador na escalada e na
// resolução. Renderizado com renderToStaticMarkup, sem jsdom.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ItemLinhaTempo } from '../../../shared/casos.ts';
import type { Evento } from '../../../shared/model.ts';
import { LinhaTempoCaso } from './LinhaTempoCaso.tsx';
import { CorpoPainelOperador } from './PainelOperador.tsx';
import type { ResumoOperador } from './api.ts';
import { divergenciasDoItem, narrarDecisao, seloConferencia } from './operador.ts';
import {
  iniciarNotificacoesOperador,
  notificacaoDoEvento,
  pedirPermissaoNotificacao,
  permissaoNotificacoes,
  type NotificacaoOperador,
} from './notificacoes.ts';

const render = (el: Parameters<typeof renderToStaticMarkup>[0]): string => renderToStaticMarkup(el);
const noop = (): void => undefined;

const item = (over: Partial<ItemLinhaTempo>): ItemLinhaTempo => ({
  seq: 1,
  ts: '2026-11-29T14:00:00.000Z',
  tipo: 'operador_decidiu',
  categoria: 'operador',
  ...over,
});

const evo = (tipo: Evento['tipo'], payload: Record<string, unknown>): Evento =>
  ({ seq: 7, pedidoId: '35260123456789000123550010000000011000000019', tipo, payload, ts: '2026-11-29T14:00:00.000Z' }) as Evento;

// EventSource de mentira: captura os ouvintes por nome e dispara quadros.
class FonteFalsa {
  ouvintes = new Map<string, (m: MessageEvent<string>) => void>();
  fechada = false;
  addEventListener(nome: string, fn: (m: MessageEvent<string>) => void): void {
    this.ouvintes.set(nome, fn);
  }
  close(): void {
    this.fechada = true;
  }
  emitir(nome: string, dados: unknown): void {
    this.ouvintes.get(nome)?.({ data: JSON.stringify(dados) } as MessageEvent<string>);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('narrarDecisao (T114)', () => {
  it('compõe verbo + motivo em primeira pessoa', () => {
    expect(narrarDecisao({ acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta' })).toBe(
      'Liguei porque 2 e-mails sem resposta',
    );
    expect(narrarDecisao({ acao: 'cobrar', canal: 'email', racional: 'Caso recém-aberto.' })).toBe(
      'Mandei e-mail porque caso recém-aberto.',
    );
    expect(narrarDecisao({ acao: 'escalar' })).toBe('Devolvi o caso para o analista');
    expect(narrarDecisao({ acao: 'aguardar', racional: 'Motivo omitido: o texto citava um contato.' })).toBe(
      'Esperei. Motivo omitido: o texto citava um contato.',
    );
  });
});

describe('selo da entrega conferida (T117)', () => {
  it('confere quando a lista de divergências vem vazia ou ausente', () => {
    expect(seloConferencia(item({ tipo: 'entrega_conferida', categoria: 'evidencia' }))).toEqual({
      texto: 'Confere com a declaração',
      classe: 'pilula-ok',
    });
  });
  it('diverge quando há campos divergentes ou o resultado diz diverge', () => {
    const div = { ...item({ tipo: 'entrega_conferida', categoria: 'evidencia' }), divergencias: ['previsaoEntrega'] } as ItemLinhaTempo;
    expect(seloConferencia(div)).toEqual({ texto: 'Diverge da declaração (1 campo(s))', classe: 'pilula-warn' });
    expect(divergenciasDoItem(div)).toEqual(['previsaoEntrega']);
    expect(seloConferencia(item({ tipo: 'entrega_conferida', resultado: 'documento_diverge' }))!.classe).toBe('pilula-warn');
    expect(seloConferencia(item({ tipo: 'documento_lido' }))).toBeNull();
  });
});

describe('LinhaTempoCaso (T114 e T117)', () => {
  it('narra a decisão no título sem repetir o motivo e sela a conferência', () => {
    const itens: ItemLinhaTempo[] = [
      item({ tipo: 'operador_decidiu', acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta' }),
      { ...item({ tipo: 'entrega_conferida', categoria: 'evidencia', seq: 2 }), divergencias: ['previsaoEntrega'] } as ItemLinhaTempo,
      item({ tipo: 'documento_lido', categoria: 'evidencia', seq: 3 }),
      item({ tipo: 'entrega_conferida', categoria: 'evidencia', seq: 4 }),
    ];
    const html = render(createElement(LinhaTempoCaso, { casoId: 'P1:3', carga: { estado: 'ok', itens } }));
    expect(html).toContain('Liguei porque 2 e-mails sem resposta');
    expect(html).toContain('Diverge da declaração');
    expect(html).toContain('Confere com a declaração');
    expect(html).toContain('Comprovante lido pela visão');
    // O motivo vai embutido no título narrado, sem a linha "Motivo:" a seguir.
    expect(html).not.toContain('Motivo:');
  });
});

describe('PainelOperador: custo por resolução e decisão narrada (T114/T115)', () => {
  const resumo: ResumoOperador = {
    desde: '2026-11-29T03:00:00.000Z',
    casosAssumidos: 1,
    decisoes: 1,
    emails: 1,
    ligacoes: 1,
    ligacoesAtendidas: 0,
    respostasLidas: 2,
    declaracoesAutomaticas: 0,
    coletasConcluidas: 0,
    resolucoes: 2,
    custoPorResolucaoBrl: 1.5,
    escaladas: [],
    custoEstimadoBrl: 3,
    ultimasDecisoes: [
      { casoId: 'P1:3', acao: 'cobrar', canal: 'ligacao', racional: '2 e-mails sem resposta', ts: '2026-11-29T14:00:00.000Z' },
    ],
  };
  it('mostra o custo por resolução e a decisão narrada', () => {
    const html = render(
      createElement(CorpoPainelOperador, { resumo, aoAbrirCaso: noop, permissao: 'padrao', aoPedir: noop }),
    );
    expect(html).toContain('Custo por resolução');
    expect(html).toContain('1,50');
    expect(html).toContain('2 resolução(ões) do operador');
    expect(html).toContain('Liguei porque 2 e-mails sem resposta');
    expect(html).toContain('Ativar notificações do operador');
  });
  it('sem resolução o custo sai declarado e a permissão concedida avisa', () => {
    const html = render(
      createElement(CorpoPainelOperador, {
        resumo: { ...resumo, resolucoes: 0, custoPorResolucaoBrl: null, ultimasDecisoes: [] },
        aoAbrirCaso: noop,
        permissao: 'concedida',
        aoPedir: noop,
      }),
    );
    expect(html).toContain('o operador ainda não resolveu um caso hoje');
    expect(html).toContain('Notificações do operador ativas');
  });
});

describe('notificacoes (T116)', () => {
  it('só vira notificação a escalada, a resolução e o caso resolvido', () => {
    expect(notificacaoDoEvento(evo('operador_encerrou', { motivo: 'escada_esgotada', casoId: 'p:1' }))).toMatchObject({
      titulo: 'Operador devolveu um caso para você',
    });
    expect(notificacaoDoEvento(evo('operador_encerrou', { motivo: 'coleta_concluida', casoId: 'p:1' }))!.titulo).toContain(
      'resolveu um caso',
    );
    expect(notificacaoDoEvento(evo('caso_resolvido', {}))!.titulo).toBe('Caso resolvido');
    expect(notificacaoDoEvento(evo('operador_decidiu', {}))).toBeNull();
    expect(notificacaoDoEvento(evo('operador_encerrou', { motivo: 'caso_fechado' }))!.titulo).toContain('resolveu um caso');
  });

  it('ouvinte do stream dispara na escalada com a página oculta e fecha ao parar', () => {
    const fonte = new FonteFalsa();
    const notificadas: NotificacaoOperador[] = [];
    const parar = iniciarNotificacoesOperador({
      abrirFonte: () => fonte as unknown as EventSource,
      notificar: (n) => notificadas.push(n),
      oculto: () => true,
    });
    fonte.emitir('evento', evo('operador_encerrou', { motivo: 'escada_esgotada', casoId: 'P1:3' }));
    fonte.emitir('evento', evo('operador_decidiu', { acao: 'aguardar' }));
    fonte.emitir('evento', 'quadro quebrado {');
    expect(notificadas).toHaveLength(1);
    expect(notificadas[0]!.corpo).toContain('acabaram os canais');
    parar();
    expect(fonte.fechada).toBe(true);
  });

  it('página visível não apita: o painel já mostra', () => {
    const fonte = new FonteFalsa();
    const notificadas: NotificacaoOperador[] = [];
    iniciarNotificacoesOperador({
      abrirFonte: () => fonte as unknown as EventSource,
      notificar: (n) => notificadas.push(n),
      oculto: () => false,
    });
    fonte.emitir('evento', evo('caso_resolvido', {}));
    expect(notificadas).toHaveLength(0);
  });

  it('permissão segue o Notification do navegador e a falta dele declara sem_suporte', async () => {
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: async () => 'granted' });
    expect(permissaoNotificacoes()).toBe('padrao');
    expect(await pedirPermissaoNotificacao()).toBe('concedida');
    vi.stubGlobal('Notification', { permission: 'denied' });
    expect(permissaoNotificacoes()).toBe('negada');
    vi.unstubAllGlobals();
    expect(permissaoNotificacoes()).toBe('sem_suporte');
  });
});
