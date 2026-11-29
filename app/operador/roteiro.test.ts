// Roteiro do plano de contato (RF11, RF16): montagem com defaults, hash
// canonico estavel, leitura do guardado e ajuste do analista so nos campos
// da lista. O campo pessoa (spec 0021) endereca a abertura da ligacao.
import { describe, expect, it } from 'vitest';
import {
  ajustarRoteiro,
  EMPRESA_PADRAO,
  hashRoteiro,
  lerRoteiroGuardado,
  montarRoteiro,
  serializarRoteiro,
} from './roteiro.js';

const CHAVE_NF = '35260211222333000181550010000048211000004821';

const base = () => ({
  canal: 'ligacao' as const,
  chaveNota: CHAVE_NF,
  motivo: 'divergencia',
  contato: { nome: 'Transportadora Teste', destino: '+5511900000000' },
  empresa: 'Embarcador Teste',
});

describe('montarRoteiro', () => {
  it('preenche defaults: pergunta por motivo, empresa padrao, sem pessoa', () => {
    const divergente = montarRoteiro({ ...base(), empresa: null });
    expect(divergente.campos.pergunta).toBe('confirmar_valor');
    expect(divergente.campos.empresa).toBe(EMPRESA_PADRAO);
    expect(divergente.campos.pessoa).toBeUndefined();
    const padrao = montarRoteiro({ ...base(), motivo: 'prazo_vencido' });
    expect(padrao.campos.pergunta).toBe('status_entrega');
    expect(padrao.perguntas).toHaveLength(1);
  });

  it('pessoa sanitizada entra; suja ou vazia sai', () => {
    const comPessoa = montarRoteiro({ ...base(), pessoa: ' setor de rastreio ' });
    expect(comPessoa.campos.pessoa).toBe('setor de rastreio');
    expect(montarRoteiro({ ...base(), pessoa: 'linha1\nlinha2' }).campos.pessoa).toBeUndefined();
    expect(montarRoteiro({ ...base(), pessoa: '' }).campos.pessoa).toBeUndefined();
    expect(montarRoteiro({ ...base(), pessoa: 'x'.repeat(81) }).campos.pessoa).toBeUndefined();
  });

  it('hash canonico: mesmos campos, mesmo hash, com e sem pessoa', () => {
    const a = serializarRoteiro(montarRoteiro({ ...base(), pessoa: 'João' }));
    const b = serializarRoteiro(montarRoteiro({ ...base(), pessoa: 'João' }));
    expect(hashRoteiro(a)).toBe(hashRoteiro(b));
    const sem = serializarRoteiro(montarRoteiro(base()));
    expect(hashRoteiro(a)).not.toBe(hashRoteiro(sem));
  });
});

describe('lerRoteiroGuardado', () => {
  it('reconstroi o roteiro serializado, com pessoa quando presente', () => {
    const original = montarRoteiro({ ...base(), pessoa: 'Maria do expedição' });
    const lido = lerRoteiroGuardado(serializarRoteiro(original));
    expect(lido).toEqual(original);
    expect(lido?.campos.pessoa).toBe('Maria do expedição');
  });

  it('roteiro antigo (sem pessoa no JSON) le com pessoa ausente', () => {
    const original = montarRoteiro(base());
    const bruto = JSON.parse(serializarRoteiro(original).toString('utf8')) as Record<string, unknown>;
    delete (bruto['campos'] as Record<string, unknown>)['pessoa'];
    const lido = lerRoteiroGuardado(Buffer.from(JSON.stringify(bruto), 'utf8'));
    expect(lido?.campos.pessoa).toBeUndefined();
  });

  it('recusa conteudo invalido, canal errado e pergunta fora da lista', () => {
    expect(lerRoteiroGuardado(Buffer.from('nao-json'))).toBeNull();
    expect(lerRoteiroGuardado(Buffer.from('{"canal":"email"}'))).toBeNull();
    const r = JSON.parse(serializarRoteiro(montarRoteiro(base())).toString('utf8')) as { campos: Record<string, unknown> };
    r.campos['pergunta'] = 'pergunta_livre';
    expect(lerRoteiroGuardado(Buffer.from(JSON.stringify(r)))).toBeNull();
  });
});

describe('ajustarRoteiro', () => {
  const atual = montarRoteiro(base());

  it('ajusta pergunta e empresa, mantendo chave e contato', () => {
    const r = ajustarRoteiro(atual, { pergunta: 'previsao_entrega', empresa: 'Outra Empresa' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.roteiro.campos.pergunta).toBe('previsao_entrega');
      expect(r.roteiro.campos.empresa).toBe('Outra Empresa');
      expect(r.roteiro.campos.chaveNota).toBe(CHAVE_NF);
      expect(r.roteiro.contato).toEqual(atual.contato);
    }
  });

  it('ajusta pessoa, limpa com vazio e rejeita formato ruim', () => {
    const definida = ajustarRoteiro(atual, { pessoa: 'João do rastreio' });
    expect(definida.ok).toBe(true);
    if (definida.ok) expect(definida.roteiro.campos.pessoa).toBe('João do rastreio');
    if (definida.ok) {
      const limpa = ajustarRoteiro(definida.roteiro, { pessoa: '' });
      expect(limpa.ok).toBe(true);
      if (limpa.ok) expect(limpa.roteiro.campos.pessoa).toBeUndefined();
    }
    expect(ajustarRoteiro(atual, { pessoa: 'a\nb' })).toMatchObject({ ok: false });
  });

  it('recusa campo fora da lista, objeto vazio e nenhuma mudanca', () => {
    expect(ajustarRoteiro(atual, { chaveNota: 'x' })).toMatchObject({ ok: false, erro: 'campo não ajustável: chaveNota' });
    expect(ajustarRoteiro(atual, {})).toMatchObject({ ok: false, erro: 'nenhum campo para ajustar' });
    expect(ajustarRoteiro(atual, { empresa: atual.campos.empresa })).toMatchObject({ ok: false, erro: 'nenhum campo mudou' });
    expect(ajustarRoteiro(atual, 'texto')).toMatchObject({ ok: false });
    expect(ajustarRoteiro(atual, { pergunta: 'inventada' })).toMatchObject({ ok: false });
  });
});
