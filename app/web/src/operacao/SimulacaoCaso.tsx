// Simulação operacional persistente do caso (spec 0023, RF16). O painel é
// recolhido por padrão para não competir com a decisão principal; ao abrir,
// usa a projeção real do pedido e o mesmo /api/simulate do assistente.

import { useCallback, useEffect, useState } from 'react';
import type { ProjecaoPedido } from '../../../shared/model.ts';
import { obterPedido } from '../api.ts';
import type { Carga } from '../useTorre.ts';
import { SimuladorVivo } from '../components/SimuladorVivo.tsx';

export function SimulacaoCaso({
  pedidoId,
  daSessao,
  aoAplicada,
  aoAnunciar,
}: {
  pedidoId: string;
  daSessao: boolean;
  aoAplicada: () => Promise<void> | void;
  aoAnunciar: (texto: string) => void;
}) {
  const [projecao, setProjecao] = useState<Carga<ProjecaoPedido>>({ estado: 'carregando' });
  const [seqRecarga, setSeqRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    setProjecao((atual) => (atual.estado === 'ok' ? atual : { estado: 'carregando' }));
    void obterPedido(pedidoId).then(
      (dados) => {
        if (vivo) setProjecao({ estado: 'ok', dados });
      },
      (erro: unknown) => {
        if (!vivo) return;
        setProjecao({
          estado: 'erro',
          mensagem: erro instanceof Error ? erro.message : 'Não foi possível carregar a projeção do pedido.',
        });
      },
    );
    return () => {
      vivo = false;
    };
  }, [pedidoId, seqRecarga]);

  const aplicada = useCallback(async () => {
    setSeqRecarga((n) => n + 1);
    await aoAplicada();
  }, [aoAplicada]);

  return (
    <details className="op-simulacao">
      <summary>
        <span>Simular impacto antes de decidir</span>
        <span className="meta">simulação · nada é gravado até você aplicar explicitamente</span>
      </summary>
      {projecao.estado === 'carregando' && <p className="meta">Carregando projeção do pedido…</p>}
      {projecao.estado === 'erro' && (
        <div className="op-retorno" data-tipo="erro" role="alert">
          <span>{projecao.mensagem}</span>
          <button type="button" className="botao-sutil" onClick={() => setSeqRecarga((n) => n + 1)}>
            Tentar novamente
          </button>
        </div>
      )}
      {projecao.estado === 'ok' && (
        <SimuladorVivo
          pedidoId={pedidoId}
          versoes={projecao.dados.versoes}
          daSessao={daSessao}
          aoAplicada={aplicada}
          aoAnunciar={aoAnunciar}
        />
      )}
    </details>
  );
}
