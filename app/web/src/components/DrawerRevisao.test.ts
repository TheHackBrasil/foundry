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
