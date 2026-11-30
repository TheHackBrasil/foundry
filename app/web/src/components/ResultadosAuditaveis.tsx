import { useCallback, useEffect, useState } from 'react';
import type { ResultadoMetricasOperacionais } from '../../../shared/metricas-operacionais.ts';
import { formatarMomentoCompleto } from '../format.ts';
import { obterMetricasOperacionais } from '../valor/api.ts';
import { proporComposicaoVisivel, rotaDrilldownCanonico, rotuloOrigem } from '../valor/metricas.ts';

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

export function ResultadosAuditaveis() {
  const [horas, setHoras] = useState(24 * 7);
  const [incluirDemo, setIncluirDemo] = useState(false);
  const [resultado, setResultado] = useState<ResultadoMetricasOperacionais | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'erro' | 'ok'>('carregando');
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setEstado('carregando');
    try {
      const r = await obterMetricasOperacionais({ horas, incluirDemonstracao: incluirDemo });
      setResultado(r);
      setErro(null);
      setEstado('ok');
    } catch (e) {
      setErro(mensagemDe(e));
      setEstado('erro');
    }
  }, [horas, incluirDemo]);

  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <details className="resultados-auditaveis mesa-sec-recolhivel">
      <summary>
        <span className="mesa-sec-sumario-titulo">Resultados auditáveis</span>
        <span className="meta mesa-sec-nota">unidade, janela, denominador e composição de cada número</span>
      </summary>
      <div className="resultados-corpo">
      <div className="resultados-controles">
        <label className="campo-mineral">
          <span className="meta">Janela</span>
          <select value={horas} onChange={(e) => setHoras(Number(e.target.value))}>
            <option value={24}>últimas 24 horas</option>
            <option value={24 * 7}>últimos 7 dias</option>
            <option value={24 * 30}>últimos 30 dias</option>
          </select>
        </label>
        <label className="op-check meta">
          <input type="checkbox" checked={incluirDemo} onChange={(e) => setIncluirDemo(e.target.checked)} />
          incluir demonstração sintética separadamente
        </label>
      </div>
      {estado === 'carregando' && <p className="meta mesa-carga" role="status"><span className="cmd-spinner" aria-hidden="true" /> Calculando resultados…</p>}
      {estado === 'erro' && <p className="op-erro" role="alert">Não foi possível ler resultados auditáveis. {erro}</p>}
      {estado === 'ok' && resultado && (
        <>
          <p className="meta">
            Gerado em {formatarMomentoCompleto(resultado.geradoEm)}. Janela {resultado.janela.inicio ? `${formatarMomentoCompleto(resultado.janela.inicio)} a ` : 'até '}
            {formatarMomentoCompleto(resultado.janela.fim)}. {resultado.custo.explicacao}
          </p>
          <div className="resultados-grade">
            {resultado.metricas.map((m) => {
              const { visiveis, restantes } = proporComposicaoVisivel(m);
              return (
                <article key={m.codigo} className="resultado-card">
                  <h3>{m.titulo}</h3>
                  <p className="resultado-valor num">{m.valor} <span>{m.unidade}</span></p>
                  <dl className="op-fatos">
                    <div><dt>Denominador</dt><dd>{m.denominador.descricao}: {m.denominador.valor}</dd></div>
                    <div><dt>Origens</dt><dd>{(['real', 'seed', 'demonstracao'] as const).map((o) => `${rotuloOrigem(o)} ${m.workspace.origens[o]}`).join(' · ')}</dd></div>
                  </dl>
                  <p className="meta">{m.definicao}</p>
                  {m.avisos.map((a) => <p key={a} className="mesa-aviso" role="status">{a}</p>)}
                  <details className="resultado-comp">
                    <summary>Composição auditável ({m.composicao.length})</summary>
                    {m.composicao.length === 0 ? <p className="meta">Nenhum evento compõe este número na janela.</p> : (
                      <ul>
                        {visiveis.map((c) => (
                          <li key={c.id}>
                            <a href={rotaDrilldownCanonico(c.rota)}>evento {c.eventoSeq} do pedido {c.pedidoId}</a>
                            <span className="meta"> · {c.workspaceId} · {formatarMomentoCompleto(c.ts)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {restantes > 0 && <p className="meta">Mais {restantes} eventos ficam no recorte da API; a lista visual é limitada para continuar legível.</p>}
                  </details>
                </article>
              );
            })}
          </div>
        </>
      )}
      </div>
    </details>
  );
}
