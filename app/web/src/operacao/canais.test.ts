// Faixa de canais do caso (spec 0032): a derivação lê a agenda, a linha do
// tempo e os planos; a rota /canais vence quando existe. O texto do chip
// diz canal operacional, nunca autorização de contato.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ItemLinhaTempo, PlanoContatoProjetado } from '../../../shared/casos.ts';
import type { Contato, Divergencia } from '../../../shared/model.ts';
import type { CasoLista } from './dominio.ts';
import { FaixaCanais } from './FaixaCanais.tsx';
import {
  derivarCanaisDoCaso,
  dicaDoCanal,
  fundirCanaisDoCaso,
  parteDoCaso,
  textoFaixaVazia,
  type CanaisDoCaso,
} from './canais.ts';

const div = (campo: Divergencia['campo']): Divergencia => ({
  campo,
  fonteA: 'nfe',
  valorA: '2026-11-30',
  fonteB: 'cte',
  valorB: '2026-12-02',
});

const caso = (extra: Partial<CasoLista> = {}): CasoLista => ({
  id: 'p:1',
  pedidoId: 'p',
  origem: 'divergencia',
  origemSeq: 1,
  status: 'aberto',
  divergencia: div('previsaoEntrega'),
  abertoEm: '2026-11-28T10:00:00Z',
  ciclos: 0,
  ...extra,
});

const contato = (canal: Contato['canal'], extra: Partial<Contato> = {}): Contato => ({
  parte: 'transportadora',
  nome: 'Transportadora Fictícia',
  canal,
  destino: '+5511900000002',
  fonte: 'manual',
  ...extra,
});

const item = (tipo: ItemLinhaTempo['tipo'], canal?: string): ItemLinhaTempo => ({
  seq: 1,
  ts: '2026-11-28T11:00:00Z',
  tipo,
  categoria: 'tentativa',
  ...(canal ? { canal } : {}),
});

const plano = (canal: string, estado: PlanoContatoProjetado['estado'] = 'proposto'): PlanoContatoProjetado => ({
  planoId: 'pl1',
  pedidoId: 'p',
  casoId: 'p:1',
  versao: 1,
  canal: canal as PlanoContatoProjetado['canal'],
  contatoId: 7,
  hashRoteiro: 'a'.repeat(64),
  prazo: '2026-11-29T10:00:00Z',
  custoEstimadoBrl: 0.42,
  estado,
  atualizadoEm: '2026-11-28T10:00:00Z',
});

describe('parteDoCaso', () => {
  it('divergência cobre a primeira parte propagada', () => {
    expect(parteDoCaso(caso())).toBe('transportadora');
    expect(parteDoCaso(caso({ divergencia: div('volumes') }))).toBe('cd');
  });
  it('pendência cai no dono marcado ou na transportadora', () => {
    expect(parteDoCaso({ donoPapel: 'fiscal' })).toBe('fiscal');
    expect(parteDoCaso({})).toBe('transportadora');
  });
});

describe('derivarCanaisDoCaso', () => {
  it('contato manual na agenda marca o canal; tooltip diz agenda, não autorização', () => {
    const r = derivarCanaisDoCaso(caso(), [contato('whatsapp')], [], []);
    const wa = r.canais.find((c) => c.canal === 'whatsapp')!;
    expect(wa.disponivel).toBe(true);
    expect(wa.contato?.nome).toBe('Transportadora Fictícia');
    expect(dicaDoCanal(wa, undefined, true)).toContain('contato cadastrado na agenda');
  });

  it('motivos da agenda bloqueiam como a regra do fluxo', () => {
    const r = derivarCanaisDoCaso(
      caso(),
      [contato('email', { fonte: 'seed' }), contato('whatsapp', { fonte: 'documento' }), contato('ligacao', { naoContatarIa: true })],
      [],
      [],
    );
    expect(r.canais.map((c) => c.motivo)).toEqual(['contato_seed', 'contato_documento', 'nao_contatar_ia']);
    expect(r.canais.every((c) => !c.disponivel)).toBe(true);
  });

  it('sem contato na agenda o motivo é sem_contato', () => {
    const r = derivarCanaisDoCaso(caso(), [], [], []);
    expect(r.canais.map((c) => c.motivo)).toEqual(['sem_contato', 'sem_contato', 'sem_contato']);
  });

  it('cobrança marca e-mail usado; contato no canal marca o canal usado', () => {
    const r = derivarCanaisDoCaso(
      caso(),
      [contato('email'), contato('ligacao')],
      [item('cobranca_enviada'), item('ligacao_concluida', 'ligacao')],
      [],
    );
    expect(r.canais.find((c) => c.canal === 'email')!.usado).toBe(true);
    expect(r.canais.find((c) => c.canal === 'ligacao')!.usado).toBe(true);
    expect(r.canais.find((c) => c.canal === 'whatsapp')!.usado).toBeUndefined();
  });

  it('plano proposto ou aprovado prevê o canal; recusado não', () => {
    const r = derivarCanaisDoCaso(caso(), [contato('whatsapp')], [], [plano('whatsapp'), plano('ligacao', 'recusado')]);
    expect(r.canais.find((c) => c.canal === 'whatsapp')!.previsto).toBe(true);
    expect(r.canais.find((c) => c.canal === 'ligacao')!.previsto).toBeUndefined();
  });
});

describe('fundirCanaisDoCaso', () => {
  const derivado = derivarCanaisDoCaso(
    caso(),
    [contato('email'), contato('whatsapp')],
    [item('cobranca_enviada')],
    [plano('whatsapp')],
  );

  it('servidor vence disponibilidade e motivo, e traz preferido', () => {
    const servidor: CanaisDoCaso = {
      parte: 'transportadora',
      preferido: 'ligacao',
      canais: [
        { canal: 'email', disponivel: true, contato: { nome: 'T', destino: 't@t.com' } },
        { canal: 'whatsapp', disponivel: false, motivo: 'destino_nao_permitido' },
        { canal: 'ligacao', disponivel: true },
      ],
    };
    const r = fundirCanaisDoCaso(derivado, servidor);
    const wa = r.canais.find((c) => c.canal === 'whatsapp')!;
    expect(wa.disponivel).toBe(false);
    expect(wa.motivo).toBe('destino_nao_permitido');
    expect(wa.previsto).toBe(true); // leitura local sobrevive
    expect(r.preferido).toBe('ligacao');
    expect(r.canais.find((c) => c.canal === 'email')!.usado).toBe(true);
  });

  it('canal que só o servidor conhece (portal) entra na faixa', () => {
    const servidor: CanaisDoCaso = {
      parte: 'transportadora',
      canais: [{ canal: 'portal', disponivel: true }],
    };
    const r = fundirCanaisDoCaso(derivado, servidor);
    expect(r.canais).toHaveLength(1);
    expect(r.canais[0]!.canal).toBe('portal');
  });
});

describe('dicaDoCanal', () => {
  it('bloqueado narra o motivo, com uso anterior quando há', () => {
    expect(dicaDoCanal({ canal: 'whatsapp', disponivel: false, motivo: 'nao_contatar_ia', usado: true }))
      .toBe('WhatsApp usado — pediu para não ser contatado pela IA');
  });
  it('servidor certifica com contato mascarado e preferido', () => {
    const dica = dicaDoCanal(
      { canal: 'ligacao', disponivel: true, contato: { nome: 'Ana', destino: '+5511987654321' } },
      'ligacao',
    );
    expect(dica).toContain('Ana · +55 11 •••••-4321');
    expect(dica).toContain('o operador começa por aqui');
  });
  it('previsto diz previsto; motivo desconhecido cai em indisponível', () => {
    expect(dicaDoCanal({ canal: 'email', disponivel: true, previsto: true })).toContain('e-mail previsto');
    expect(dicaDoCanal({ canal: 'portal', disponivel: false })).toBe('portal — indisponível');
  });
});

describe('FaixaCanais', () => {
  const base: CanaisDoCaso = derivarCanaisDoCaso(
    caso(),
    [contato('email'), contato('whatsapp', { naoContatarIa: true })],
    [item('cobranca_enviada')],
    [plano('whatsapp')],
  );

  it('chips são botões com motivo alcançável por teclado/toque, não só hover', () => {
    const html = renderToStaticMarkup(createElement(FaixaCanais, { canais: base }));
    expect(html).toContain('Cobre a parte');
    // Cada canal é um botão de detalhe (aria-expanded), não um span de tooltip.
    expect(html.match(/<button[^>]*class="op-canal[ "]/g)?.length).toBe(3);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('usado');
    // O motivo sai no title (mouse) e fica um clique/toque de distância.
    expect(html).toContain('pediu para não ser contatado pela IA');
  });

  it('faixa derivada diz contatos da agenda e etiqueta "agenda", nunca disponibilidade', () => {
    const html = renderToStaticMarkup(createElement(FaixaCanais, { canais: base, derivada: true }));
    expect(html).toContain('Contatos da agenda');
    expect(html).not.toContain('Cobre a parte');
    // Canal livre derivado carrega a etiqueta de origem.
    expect(html).toContain('>agenda<');
    // Contato cadastrado é fato da agenda; "a política decide" é honesto.
    expect(html).toContain('contato cadastrado na agenda');
  });

  it('marca 1º no canal preferido; o vazio narra o fato, nunca a escalada', () => {
    const comPref: CanaisDoCaso = { ...base, preferido: 'email' };
    const html = renderToStaticMarkup(createElement(FaixaCanais, { canais: comPref }));
    expect(html).toContain('1º');
    const vazio: CanaisDoCaso = derivarCanaisDoCaso(caso(), [], [], []);
    // Na derivação a frase fala só da agenda — a política não foi consultada.
    const htmlVazioDeriv = renderToStaticMarkup(createElement(FaixaCanais, { canais: vazio, derivada: true }));
    expect(htmlVazioDeriv).toContain('a agenda não tem contato usável');
    expect(htmlVazioDeriv).not.toContain('escala');
  });

  it('vazio do servidor diz canal indisponível e o motivo, sem prometer escalada', () => {
    // Todos sem_contato: a frase fecha no fato do cadastro.
    const soSemContato: CanaisDoCaso = {
      parte: 'transportadora',
      canais: [
        { canal: 'email', disponivel: false, motivo: 'sem_contato' },
        { canal: 'whatsapp', disponivel: false, motivo: 'sem_contato' },
      ],
    };
    expect(textoFaixaVazia(soSemContato, false)).toBe(
      'a parte Transportadora não tem canal disponível: nenhum contato cadastrado serve para o operador.',
    );
    // Motivo de política misto: aponta para os chips, que carregam o porquê.
    const comPolitica: CanaisDoCaso = {
      parte: 'fiscal',
      canais: [
        { canal: 'email', disponivel: false, motivo: 'destino_nao_permitido' },
        { canal: 'whatsapp', disponivel: false, motivo: 'nao_contatar_ia' },
      ],
    };
    const texto = textoFaixaVazia(comPolitica, false);
    expect(texto).toContain('não tem canal disponível');
    expect(texto).toContain('motivo');
    expect(texto).not.toContain('escala');
    const html = renderToStaticMarkup(createElement(FaixaCanais, { canais: comPolitica }));
    expect(html).toContain('não tem canal disponível');
    expect(html).not.toContain('escala');
  });
});
