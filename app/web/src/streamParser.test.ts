import { describe, expect, it } from 'vitest';
import { parseEventoStream } from './apiOps.ts';
import { acumularBlocoUnico } from './components/assistente/conversaUtils.ts';
import type { BlocoGenUI } from '../../shared/model.ts';
import { adaptarCartoesDespachoA2ui } from '../../shared/a2uiOperacional.ts';

const json = (v: unknown): string => JSON.stringify(v);

describe('parser de eventos SSE do assistente', () => {
  it('aceita bloco sem partes quando o tipo não exige partes', () => {
    const ev = parseEventoStream(json({
      tipo: 'bloco',
      bloco: { id: 'execucao-geral', tipo: 'execucao_resultado', titulo: 'Execução e resultado' },
    }));
    expect(ev?.tipo).toBe('bloco');
  });

  it('aceita os tipos estruturais usados pelo compositor', () => {
    const blocos: BlocoGenUI[] = [
      { id: 'cmp', tipo: 'comparador_conflito', titulo: 'Conflito', campo: 'pesoTotal', fonteA: 'nfe', fonteB: 'cte' },
      { id: 'sim', tipo: 'simulador_interativo', titulo: 'Simular', campoInicial: 'previsaoEntrega' },
      { id: 'linha', tipo: 'linha_tempo_causal', titulo: 'Linha', incluirSinais: false },
    ];
    for (const bloco of blocos) {
      expect(parseEventoStream(json({ tipo: 'bloco', bloco }))?.tipo).toBe('bloco');
    }
  });

  it('rejeita tipo desconhecido, shape essencial ausente e enum inválido', () => {
    for (const bloco of [
      { id: 'x', tipo: 'html_livre', titulo: 'X' },
      { id: 'x', tipo: 'cartoes_despacho', titulo: 'X', rascunhos: [] },
      { id: 'x', tipo: 'checklist_papel', titulo: 'X', parte: 'root', camposPrioritarios: [] },
    ]) {
      expect(parseEventoStream(json({ tipo: 'bloco', bloco }))).toBeNull();
    }
  });

  it('aceita envelope A2UI válido vindo do servidor e rejeita surface adulterada', () => {
    const base = {
      id: 'despacho',
      tipo: 'cartoes_despacho' as const,
      titulo: 'Cartões de despacho',
      partes: ['transportadora' as const],
      rascunhos: [{ parte: 'transportadora' as const, campo: 'previsaoEntrega' as const, mensagemSugerida: 'texto', via: 'deterministico' as const }],
    };
    const a2ui = adaptarCartoesDespachoA2ui(base, { pedidoId: 'pedido-teste', versao: 3 });
    const valido = { ...base, a2ui };
    expect(parseEventoStream(json({ tipo: 'bloco', bloco: valido }))?.tipo).toBe('bloco');

    const adulterado = structuredClone(valido);
    const superficie = adulterado.a2ui.superficies[0]!;
    const update = superficie.mensagens.find((m) => m['updateComponents'])!['updateComponents'] as { components: Array<Record<string, unknown>> };
    update.components[0]!['html'] = '<script>alert(1)</script>';
    expect(parseEventoStream(json({ tipo: 'bloco', bloco: adulterado }))).toBeNull();

    const acaoErrada = structuredClone(valido);
    const updateAcao = acaoErrada.a2ui.superficies[0]!.mensagens.find((m) => m['updateComponents'])!['updateComponents'] as { components: Array<Record<string, unknown>> };
    ((updateAcao.components[0]!['onConfirm'] as { event: { name: string } }).event).name = 'abrirUrl';
    expect(parseEventoStream(json({ tipo: 'bloco', bloco: acaoErrada }))).toBeNull();
  });

  it('evento repetido atualiza o card por identidade em vez de empilhar cópia', () => {
    const antes: BlocoGenUI[] = [
      { id: 'execucao-geral', tipo: 'execucao_resultado', titulo: 'Execução antiga' },
    ];
    const repetido: BlocoGenUI = { id: 'execucao-geral', tipo: 'execucao_resultado', titulo: 'Execução atual' };
    const depois = acumularBlocoUnico(antes, repetido);
    expect(depois).toHaveLength(1);
    expect(depois[0]?.titulo).toBe('Execução atual');
  });
});
