// Card da revisao mostra o que o extrator leu da resposta (fixture sintetica).
import { describe, expect, it } from 'vitest';
import { lerDeclarada } from './DrawerRevisao.tsx';

describe('lerDeclarada', () => {
  it('le campos vigiados, local, observacao e alerta da resposta declarada', () => {
    const d = lerDeclarada({
      docTipo: 'status_declarado',
      campos: { previsaoEntrega: '2027-01-25', inventado: 'x' },
      dados: { observacao: 'Peso 520 kg, 12 volumes', local: 'CD Cajamar', alertaInstrucao: true },
    });
    expect(d).toEqual({
      campos: [['previsaoEntrega', '2027-01-25']],
      observacao: 'Peso 520 kg, 12 volumes',
      local: 'CD Cajamar',
      alertaInstrucao: true,
    });
  });

  it('item que nao e declaracao nao ganha o bloco', () => {
    expect(lerDeclarada({ docTipo: 'nfe', campos: {} })).toBeNull();
    expect(lerDeclarada({ arquivo: 'planilha.xlsx' })).toBeNull();
  });

  it('declaracao sem campos devolve lista vazia', () => {
    expect(lerDeclarada({ docTipo: 'status_declarado' })).toEqual({ campos: [], observacao: null, local: null, alertaInstrucao: false });
  });
});

// --- Revisão contextual (spec 0019, RF16): partição por caso, consequência
// real da decisão, comparação com o pedido e rótulos dos motivos novos. ---

import {
  acaoAprovarRevisao,
  consequenciaRevisao,
  linhasContraAtual,
  particionarRevisao,
  rotuloMotivo,
} from './DrawerRevisao.tsx';
import type { ItemRevisao } from '../../../shared/model.ts';

const item = (id: number, pedidoId?: string, docTipo = 'status_declarado'): ItemRevisao => ({
  id,
  origem: 'operador',
  motivo: 'canal_sem_assinatura',
  payload: { docTipo, ...(pedidoId ? { pedidoId } : {}) },
  status: 'pendente',
  ts: '2026-11-26T10:00:00Z',
});

describe('particionarRevisao', () => {
  it('separa declarações do pedido em contexto do resto da fila', () => {
    const { doCaso, outros } = particionarRevisao(
      [item(1, 'P1'), item(2, 'P2'), item(3, 'P1'), item(4)],
      'P1',
    );
    expect(doCaso.map((i) => i.id)).toEqual([1, 3]);
    expect(outros.map((i) => i.id)).toEqual([2, 4]);
  });
  it('sem contexto tudo cai no resto', () => {
    const { doCaso, outros } = particionarRevisao([item(1, 'P1')], undefined);
    expect(doCaso).toEqual([]);
    expect(outros).toHaveLength(1);
  });
});

describe('acaoAprovarRevisao', () => {
  it('comprovante sem pedido pode concluir a revisão com rótulo honesto', () => {
    const acao = acaoAprovarRevisao(
      { ...item(9), origem: 'comprovante', motivo: 'comprovante_sem_pedido' },
      { pedidoId: null, temCsvCompleto: false, truncado: false },
    );
    expect(acao.permite).toBe(true);
    expect(acao.rotulo).toBe('Concluir revisão');
    expect(acao.rotulo).not.toContain('gravar');
    expect(acao.rotulo).not.toContain('entrega');
  });

  it('comprovante vinculado registra veredito; item genérico sem pedido continua oculto', () => {
    const vinculado = acaoAprovarRevisao(
      { ...item(10, 'P1'), origem: 'comprovante', motivo: 'documento_diverge' },
      { pedidoId: 'P1', temCsvCompleto: false, truncado: false },
    );
    expect(vinculado).toEqual({ permite: true, rotulo: 'Registrar veredito' });
    const generico = acaoAprovarRevisao(item(11), { pedidoId: null, temCsvCompleto: false, truncado: false });
    expect(generico.permite).toBe(false);
  });
});

describe('consequenciaRevisao', () => {
  it('declaração grava no pedido e avisa o operador', () => {
    const c = consequenciaRevisao(item(1, 'P1'));
    expect(c.aprovar).toContain('operador');
    expect(c.descartar).toContain('fila');
  });
  it('proposta de mapeamento salva template do remetente', () => {
    const c = consequenciaRevisao({
      ...item(2),
      proposta: { mapeamento: { col: 'pedidoId' }, confianca: 0.9, motivo: 'x' },
    });
    expect(c.aprovar).toContain('template');
  });
  it('documento genérico grava no registro do pedido', () => {
    const c = consequenciaRevisao(item(3, 'P1', 'nfe'));
    expect(c.aprovar).toContain('registro do pedido');
  });
  it('comprovante grava veredito, nunca promove leitura; sem pedido resolve a fila', () => {
    const vinculado = consequenciaRevisao({
      ...item(4, 'P1'),
      origem: 'comprovante',
      motivo: 'documento_diverge',
    });
    expect(vinculado.aprovar).toContain('veredito');
    expect(vinculado.aprovar).toContain('leitura não muda');
    expect(vinculado.descartar).toContain('veredito');
    const semPedido = consequenciaRevisao({
      ...item(5),
      origem: 'comprovante',
      motivo: 'comprovante_sem_pedido',
    });
    expect(semPedido.aprovar).toContain('não é gravado');
    expect(semPedido.descartar).toContain('nenhum veredito');
  });
});

describe('linhasContraAtual', () => {
  it('cruza declarado com o que está no pedido agora', () => {
    const linhas = linhasContraAtual(
      [['previsaoEntrega', '2027-01-25']],
      { previsaoEntrega: '2027-01-22', volumes: 12 },
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.declarado).toContain('25');
    expect(linhas[0]!.agora).toContain('22');
  });
  it('sem leitura do pedido a coluna atual vira traço', () => {
    const linhas = linhasContraAtual([['previsaoEntrega', '2027-01-25']], null);
    expect(linhas[0]!.agora).toBe('—');
  });
});

describe('rotuloMotivo', () => {
  it('motivos do operador e do e-mail assinado ganham rótulo próprio', () => {
    expect(rotuloMotivo('canal_sem_assinatura')).toBe('Resposta em canal sem assinatura verificada');
    expect(rotuloMotivo('dkim_nao_verificado')).toBe('E-mail sem assinatura verificada');
    expect(rotuloMotivo('extracao_indisponivel')).toBe('Extração da declaração indisponível');
    expect(rotuloMotivo('resposta_baixa_confianca')).toBe('Resposta lida com confiança baixa');
    expect(rotuloMotivo('desconhecido_qualquer')).toBe('desconhecido qualquer');
  });
  it('motivos da leitura de comprovante ganham rótulo humano, nunca código cru', () => {
    expect(rotuloMotivo('comprovante_visao_desligada')).toBe('Comprovante sem leitura por visão nesta instalação');
    expect(rotuloMotivo('comprovante_sem_permissao')).toBe('Leitura do comprovante não autorizada pela política');
    expect(rotuloMotivo('comprovante_nao_lido')).toBe('Comprovante recebido sem leitura concluída');
    expect(rotuloMotivo('comprovante_sem_pedido')).toBe('Comprovante sem pedido correspondente no registro');
    expect(rotuloMotivo('documento_diverge')).toBe('Comprovante diverge da declaração da transportadora');
    expect(rotuloMotivo('leitura_inconclusiva')).toBe('Leitura do comprovante inconclusiva');
    for (const m of [
      'comprovante_visao_desligada',
      'comprovante_sem_permissao',
      'comprovante_nao_lido',
      'comprovante_sem_pedido',
      'documento_diverge',
      'leitura_inconclusiva',
    ]) {
      expect(rotuloMotivo(m)).not.toContain('_');
    }
  });
});

// --- Revisão legível (spec 0033, RF4/RF5): markup real do card extraído e
// contrato estrutural do CSS. Sem layout engine no harness, o que se verifica
// aqui é a estrutura que sustenta a quebra: elementos dentro do card carregam
// as classes cobertas pelas regras de wrap, e as regras existem de fato. A
// geometria em 320/390px é oráculo do gate 4 (browser), não deste teste. ---

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { CartaoRevisao, DrawerRevisao } from './DrawerRevisao.tsx';

const callbacks = {
  aoDecidir: () => {},
  aoCorrigir: () => {},
  aoJustificar: () => {},
};

function renderCard(item: ItemRevisao, extra?: Record<string, unknown>): string {
  return renderToStaticMarkup(
    createElement(CartaoRevisao, {
      item,
      decidindo: false,
      atualPedido: undefined,
      correcao: undefined,
      justificativa: undefined,
      ...callbacks,
      ...extra,
    }),
  );
}

describe('CartaoRevisao markup (RF4)', () => {
  const comprovanteSemPedido: ItemRevisao = {
    id: 3,
    origem: 'comprovante',
    motivo: 'comprovante_sem_pedido',
    payload: {
      arquivo: 'comprovante-sem-identificador-muito-longo-de-entrega.pdf',
      docId: 'doc-1cf63e9a2b7d4f',
    },
    status: 'pendente',
    ts: '2026-11-29T11:44:00Z',
  };

  it('comprovante sem pedido mostra badges, motivo, arquivo, evidência e ações honestas', () => {
    const html = renderCard(comprovanteSemPedido);
    expect(html).toContain('id="revisao-item-3"');
    expect(html).toContain('aria-label="Item de revisão 3"');
    // Linha de badges na classe que faz flex-wrap; id no .meta.mono.num.
    expect(html).toContain('palco-cab-linha');
    expect(html).toContain('pilula-coord');
    expect(html).toContain('Pendente');
    expect(html).toContain('pilula-neutra');
    expect(html).toContain('comprovante de entrega');
    expect(html).toContain('#3');
    // Título do motivo e nome de arquivo (token longo, quebra via CSS do card).
    expect(html).toContain('Comprovante sem pedido correspondente no registro');
    expect(html).toContain('comprovante-sem-identificador-muito-longo-de-entrega.pdf');
    // Evidência abre pela rota da própria revisão, botão dentro do card.
    expect(html).toContain('Documento do comprovante');
    expect(html).toContain('op-evidencia');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Abrir documento do comprovante');
    // Conclusão honesta: sem pedido vinculado nenhum veredito é gravado.
    expect(html).toContain('Concluir revisão');
    expect(html).not.toContain('Registrar veredito');
    expect(html).toContain('sem pedido vinculado o veredito não é gravado');
    expect(html).toContain('nenhum veredito é gravado');
    expect(html).toContain('despacho-acoes');
    expect(html).toContain('Descartar');
  });

  it('proposta de mapeamento mantém tabela dentro de contêiner com scroll local', () => {
    const planilha: ItemRevisao = {
      id: 7,
      origem: 'imap',
      motivo: 'xlsx_layout_desconhecido',
      payload: {
        arquivo: 'planilha-de-entregas-com-nome-longo.xlsx',
        amostraCsv: 'col_a;col_b\n1;2',
        csvCompleto: 'col_a;col_b\n1;2',
      },
      proposta: {
        confianca: 0.82,
        motivo: 'Colunas fora do padrão esperado',
        mapeamento: { coluna_do_pedido_muito_longa_sem_quebra: 'pedidoId' },
      },
      status: 'pendente',
      ts: '2026-11-29T10:00:00Z',
    };
    const html = renderCard(planilha);
    expect(html).toContain('Proposta IA de mapeamento');
    expect(html).toContain('drawer-tabela');
    expect(html).toContain('overflow-x:auto');
    expect(html).toContain('coluna_do_pedido_muito_longa_sem_quebra');
    expect(html).toContain('82%');
    expect(html).toContain('Aprovar e salvar template');
  });

  it('declaração traz campos, bloco de correção e evidência do caso', () => {
    const declarada: ItemRevisao = {
      id: 8,
      origem: 'operador',
      motivo: 'resposta_baixa_confianca',
      payload: {
        docTipo: 'status_declarado',
        pedidoId: '3529-pedido-com-chave-bem-longa-para-quebrar',
        campos: { previsaoEntrega: '2026-12-05', volumes: 12 },
        dados: { observacao: 'Chega na sexta', evidenciaHash: 'ev-9f8e7d6c5b' },
      },
      status: 'pendente',
      ts: '2026-11-29T09:30:00Z',
    };
    const html = renderCard(declarada, {
      contexto: { pedidoId: '3529-pedido-com-chave-bem-longa-para-quebrar', casoId: 'caso-1' },
    });
    expect(html).toContain('pilula-warn');
    expect(html).toContain('deste caso');
    expect(html).toContain('O que a transportadora declarou');
    expect(html).toContain('revisao-correcao');
    expect(html).toContain('Corrigir extração antes de aprovar');
    expect(html).toContain('Evidência da declaração');
    expect(html).toContain('Abrir evidência da declaração');
    expect(html).toContain('Aprovar e gravar');
  });

  it('item decidido não mostra ações nem consequência', () => {
    const html = renderCard({ ...comprovanteSemPedido, status: 'aprovado' });
    expect(html).toContain('Aprovado');
    expect(html).not.toContain('despacho-acoes');
    expect(html).not.toContain('Concluir revisão');
  });
});

describe('DrawerRevisao shell (RF4)', () => {
  it('aberto renderiza diálogo modal com título e ações de cabeçalho', () => {
    const html = renderToStaticMarkup(
      createElement(DrawerRevisao, { aberto: true, aoFechar: () => {} }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('drawer-cab');
    expect(html).toContain('Fila de revisão');
    expect(html).toContain('Atualizar');
    expect(html).toContain('aria-label="Fechar fila de revisão"');
    expect(html).toContain('drawer-corpo');
    expect(html).toContain('Fila limpa');
    // aria-labelledby aponta para o h2 real do título.
    const m = /aria-labelledby="([^"]+)"[^>]*>[\s\S]*?<h2 id="([^"]+)"/.exec(html);
    expect(m?.[1]).toBe(m?.[2]);
  });
});

// Contrato estrutural do CSS: sem layout engine no Node, verificamos as
// regras que sustentam a quebra de linha e o encolhimento da cadeia. Não é
// snapshot: cada expectação mira uma propriedade com efeito comportamental.
describe('contrato CSS do drawer de revisão (RF4/RF5)', () => {
  const fonteOps = readFileSync(new URL('../apiOps.ts', import.meta.url), 'utf8');
  const fonteStyles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const opsCss = /OPS_BASE_CSS = `([\s\S]*?)`/.exec(fonteOps)?.[1] ?? '';
  expect(opsCss).not.toBe('');

  // Extrai pares seletor -> corpo, inclusive regras dentro de @media.
  function regrasCss(css: string): Map<string, string[]> {
    const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const mapa = new Map<string, string[]>();
    for (const m of limpo.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
      const seletor = m[1]!.replace(/\s+/g, ' ').trim();
      mapa.set(seletor, [...(mapa.get(seletor) ?? []), m[2]!]);
    }
    return mapa;
  }
  const ops = regrasCss(opsCss);
  const styles = regrasCss(fonteStyles);

  // Regras combinadas (`.a, .b {`) contam para cada seletor da lista.
  function corposDe(mapa: Map<string, string[]>, seletor: string): string {
    const partes: string[] = [];
    for (const [sel, corpos] of mapa) {
      if (sel.split(',').map((s) => s.trim()).includes(seletor)) {
        partes.push(...corpos);
      }
    }
    return partes.join('\n');
  }

  it('card não esconde conteúdo e permite quebra de tokens longos', () => {
    const corpo = corposDe(ops, '.drawer-card');
    expect(corpo).toContain('overflow-wrap: anywhere');
    expect(corpo).toContain('max-width: 100%');
    expect(corpo).not.toMatch(/overflow[^-]*:\s*(hidden|clip)/);
  });

  it('cadeia grid/flex inteira do painel pode encolher', () => {
    expect(corposDe(ops, '.drawer-panel *')).toContain('min-width: 0');
  });

  it('corpo mantém scroll vertical legítimo', () => {
    expect(corposDe(ops, '.drawer-corpo')).toContain('overflow-y: auto');
  });

  it('pré-formatado mantém scroll local e quebra', () => {
    const corpo = corposDe(ops, '.drawer-pre');
    expect(corpo).toContain('overflow-x: auto');
    expect(corpo).toContain('pre-wrap');
  });

  it('grade de correção não força coluna maior que o espaço útil', () => {
    expect(corposDe(ops, '.revisao-correcao-grade')).toMatch(/minmax\(min\(100%,\s*10rem\)/);
  });

  it('controles de correção (inclusive textarea) têm largura contida', () => {
    const entradas = [...ops.entries()].filter(([s]) => s.includes('.revisao-correcao-campo'));
    const corpo = entradas.flatMap(([, corpos]) => corpos).join('\n');
    expect(entradas.map(([s]) => s).join(' ')).toContain('textarea');
    expect(corpo).toContain('max-width: 100%');
  });

  it('disclosure de correção vira alvo de 44px em telas pequenas', () => {
    expect(corposDe(ops, '.revisao-correcao summary')).toContain('2.75rem');
  });

  it('botões e pílulas dentro do card aceitam quebra de linha', () => {
    for (const sel of [
      '.drawer-card .botao-sutil',
      '.drawer-card .cmd-btn-enviar',
      '.drawer-card .pilula-neutra',
      '.drawer-card .pilula-erro',
    ]) {
      expect(corposDe(styles, sel), sel).toContain('white-space: normal');
    }
    const recibo = corposDe(styles, '.drawer-corpo > .pilula-ok');
    expect(recibo).toContain('white-space: normal');
    expect(recibo).toContain('overflow-wrap: anywhere');
  });
});
