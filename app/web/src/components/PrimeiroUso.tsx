import { useEffect, useState } from 'react';
import type { ItemRevisao } from '../../../shared/model.ts';
import type { PedidoResumo } from '../api.ts';
import type { CasoLista } from '../operacao/dominio.ts';
import { listarTransportadoras } from '../valor/api.ts';
import { comporPrimeiroUso } from '../valor/primeiroUso.ts';

export function PrimeiroUso({
  pedidos,
  casos,
  revisao,
  aoEnviarDocumento,
}: {
  pedidos: readonly PedidoResumo[];
  casos: readonly CasoLista[];
  revisao: readonly ItemRevisao[];
  aoEnviarDocumento: () => void;
}) {
  const [temTransportadora, setTemTransportadora] = useState<boolean | null>(null);
  useEffect(() => {
    let vivo = true;
    void listarTransportadoras()
      .then((r) => { if (vivo) setTemTransportadora(r.transportadoras.some((t) => t.contatos.length > 0)); })
      .catch(() => { if (vivo) setTemTransportadora(null); });
    return () => { vivo = false; };
  }, []);

  const reais = pedidos.filter((p) => p.daSessao === true);
  const casoReal = casos.find((c) => c.daSessao === true) ?? null;
  const passos = comporPrimeiroUso({
    temPedidoReal: reais.length > 0,
    primeiroPedidoId: reais[0]?.pedidoId ?? null,
    temTransportadoraComContato: temTransportadora === true,
    revisoesPendentes: revisao.filter((i) => i.status === 'pendente').length,
    primeiroCasoId: casoReal?.id ?? null,
  });
  const feitos = passos.filter((p) => p.feito).length;

  return (
    <section className="primeiro-uso" aria-labelledby="primeiro-uso-t">
      <div className="primeiro-uso-cab">
        <h2 id="primeiro-uso-t">Primeiro uso real</h2>
        <p className="meta">{feitos} de {passos.length} passos observáveis concluídos. A demonstração não conta como operação real.</p>
      </div>
      <ol className="primeiro-uso-lista">
        {passos.map((p, i) => (
          <li key={p.id} data-feito={p.feito ? 'true' : 'false'}>
            <span className="primeiro-uso-n" aria-hidden="true">{i + 1}</span>
            <div>
              <strong>{p.titulo}</strong>
              <p className="meta">{p.detalhe}</p>
            </div>
            {p.id === 'documento' && !p.feito ? (
              <button type="button" className="botao-sutil" onClick={aoEnviarDocumento}>Enviar documento</button>
            ) : p.href ? (
              <a className="botao-sutil" href={p.href}>{p.feito ? 'Abrir' : 'Ir para o passo'}</a>
            ) : null}
          </li>
        ))}
      </ol>
      {temTransportadora === null && <p className="meta">Não foi possível confirmar transportadoras agora; o passo correspondente fica como pendente até a leitura voltar.</p>}
    </section>
  );
}
