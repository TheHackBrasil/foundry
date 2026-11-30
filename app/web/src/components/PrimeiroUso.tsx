import { useEffect, useMemo, useState } from 'react';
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
  const [temTransportadora, setTemTransportadora] = useState<'carregando' | 'erro' | boolean>('carregando');
  useEffect(() => {
    let vivo = true;
    void listarTransportadoras()
      .then((r) => { if (vivo) setTemTransportadora(r.transportadoras.some((t) => t.contatos.length > 0)); })
      .catch(() => { if (vivo) setTemTransportadora('erro'); });
    return () => { vivo = false; };
  }, []);

  // Posse da sessão não prova operação real: a demonstração troca o cookie
  // para o namespace demo e ali daSessao também é verdade. O contrato
  // `origem` é a fronteira real/sintética; o fallback vale só para servidor antigo.
  const ehRealPedido = (p: PedidoResumo) => p.proveniencia !== undefined
    ? p.proveniencia === 'real' && p.daSessao === true
    : p.daSessao === true && !p.workspaceId?.startsWith('demo-');
  const reais = pedidos.filter(ehRealPedido);
  const casoReal = casos.find((c) => (c.proveniencia !== undefined ? c.proveniencia === 'real' : c.daSessao === true) && c.daSessao === true) ?? null;
  const passos = comporPrimeiroUso({
    temPedidoReal: reais.length > 0,
    primeiroPedidoId: reais[0]?.pedidoId ?? null,
    temTransportadoraComContato: temTransportadora === true,
    revisoesPendentes: revisao.filter((i) => i.status === 'pendente').length,
    primeiroCasoId: casoReal?.id ?? null,
  });
  const feitos = passos.filter((p) => p.feito).length;
  const proximo = passos.find((p) => !p.feito) ?? null;
  const [etapasAbertas, setEtapasAbertas] = useState(false);
  const sinteticosNaSessao = useMemo(
    () => pedidos.filter((p) => p.daSessao === true && p.proveniencia === 'demonstracao').length,
    [pedidos],
  );

  const pctFeitos = Math.round((feitos / passos.length) * 100);

  return (
    <section className="primeiro-uso" aria-labelledby="primeiro-uso-t" data-tour="primeiro-uso">
      <div className="primeiro-uso-cab">
        <div className="primeiro-uso-cab-esq">
          <h2 id="primeiro-uso-t">Primeiro uso real</h2>
          <span className="primeiro-uso-cont meta num">
            {feitos} de {passos.length}
          </span>
        </div>
        <button
          type="button"
          className="botao-sutil primeiro-uso-toggle"
          aria-expanded={etapasAbertas}
          aria-controls="primeiro-uso-etapas"
          onClick={() => setEtapasAbertas((a) => !a)}
        >
          {etapasAbertas ? 'Ocultar etapas' : 'Ver etapas'}
        </button>
      </div>

      <div className="primeiro-uso-barra-trilho" aria-hidden="true">
        <span className="primeiro-uso-barra" style={{ width: `${pctFeitos}%` }} />
      </div>

      <p className="meta">
        A demonstração não conta como operação real.
        {sinteticosNaSessao > 0
          ? ` ${sinteticosNaSessao} ${sinteticosNaSessao === 1 ? 'pedido sintético marcado' : 'pedidos sintéticos marcados'} como demonstração.`
          : ''}
      </p>

      {proximo ? (
        <div className="primeiro-uso-proximo">
          <div className="primeiro-uso-proximo-texto">
            <strong className="primeiro-uso-passo-titulo">{proximo.titulo}</strong>
            <p className="meta">{proximo.detalhe}</p>
          </div>
          <button type="button" className="botao-sutil primeiro-uso-acao" onClick={aoEnviarDocumento}>
            Enviar documento
          </button>
        </div>
      ) : (
        <div className="primeiro-uso-proximo primeiro-uso-ok" role="status">
          <span>Primeiro uso real confirmado.</span>
          <button type="button" className="botao-sutil primeiro-uso-acao" onClick={aoEnviarDocumento}>
            Enviar documento
          </button>
        </div>
      )}

      <div
        id="primeiro-uso-etapas"
        className="primeiro-uso-gaveta"
        data-aberto={etapasAbertas ? 'true' : 'false'}
        aria-hidden={!etapasAbertas}
        inert={!etapasAbertas ? true : undefined}
      >
        <div className="primeiro-uso-gaveta-miolo">
          <ol className="primeiro-uso-lista">
            {passos.map((p, i) => (
              <li key={p.id} data-feito={p.feito ? 'true' : 'false'}>
                <span className="primeiro-uso-n num" aria-hidden="true">{i + 1}</span>
                <div>
                  <strong>{p.titulo}</strong>
                  <p className="meta">{p.detalhe}</p>
                </div>
                {p.id === 'documento' && !p.feito ? (
                  <button type="button" className="botao-sutil" onClick={aoEnviarDocumento}>Enviar</button>
                ) : p.href ? (
                  <a className="botao-sutil" href={p.href}>{p.feito ? 'Abrir' : 'Ir'}</a>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
      {temTransportadora === 'erro' && <p className="meta">Confirmação de transportadoras temporariamente indisponível; o passo segue pendente.</p>}
    </section>
  );
}
