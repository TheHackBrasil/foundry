import { describe, expect, it } from 'vitest';
import type { PropostaMandatoDados } from './components/genui/BlocoPropostaMandato.tsx';
import { fingerprintRascunhoMandato, guardarRascunhoMandato, lerRascunhoMandato } from './mandatoRascunho.ts';

const proposta = (extra: Partial<PropostaMandatoDados> = {}): PropostaMandatoDados => ({
  pedidoId: 'pedido-1',
  nomePedido: 'Pedido 1',
  objetivo: 'Acompanhar status dentro dos limites aprovados',
  alvos: [
    { pedidoId: 'pedido-1', casoId: 'caso-1', tituloCaso: 'Caso 1', destinatario: 'operacao@loopback.test' },
  ],
  horasValidade: 4,
  maxEfeitos: 2,
  tetoCustoBrl: 25,
  somenteLeitura: false,
  ...extra,
});

function storageFake() {
  const dados = new Map<string, string>();
  return {
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => void dados.set(k, v),
    removeItem: (k: string) => void dados.delete(k),
    clear: () => dados.clear(),
    key: () => null,
    get length() { return dados.size; },
  } as Storage;
}

describe('rascunho de mandato', () => {
  it('preserva e valida o fingerprint dos alvos e do teto', () => {
    const storage = storageFake();
    guardarRascunhoMandato({ pedidoId: 'pedido-1', proposta: proposta(), etapa: 2, estado: 'proposto', detalhe: null }, storage);
    const lido = lerRascunhoMandato('pedido-1', storage);
    expect(lido?.fingerprint).toBe(fingerprintRascunhoMandato(proposta()));
    expect(lido?.proposta.tetoCustoBrl).toBe(25);
  });

  it('descarta rascunho cujo conteudo foi alterado sem recalcular fingerprint', () => {
    const storage = storageFake();
    guardarRascunhoMandato({ pedidoId: 'pedido-1', proposta: proposta(), etapa: 2, estado: 'proposto', detalhe: null }, storage);
    const chave = 'forseti:mandato-rascunho:v1:pedido-1';
    const bruto = JSON.parse(storage.getItem(chave)!) as { proposta: PropostaMandatoDados };
    bruto.proposta.alvos[0]!.casoId = 'caso-adulterado';
    storage.setItem(chave, JSON.stringify(bruto));
    expect(lerRascunhoMandato('pedido-1', storage)).toBeNull();
  });
});
