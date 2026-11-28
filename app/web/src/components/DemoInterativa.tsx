import { useCallback, useEffect, useState } from 'react';
import { ErroApi } from '../api.ts';
import {
  avancarCenarioDemo,
  criarCenarioDemo,
  criarSessaoDemo,
  obterCenarioDemo,
  resetarDemo,
  type DemoCenarioResposta,
  type DemoSessaoResposta,
} from '../valor/api.ts';
import { consumoQuota, estadoInternoDemo, passosDoCenario, relogioSimulado, rotuloPasso, rotuloProximaAcao } from '../valor/demo.ts';

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

export function DemoInterativa({
  aoAnunciar,
  aoDadosAlterados,
}: {
  aoAnunciar: (texto: string) => void;
  // O cenário grava eventos no namespace demo: fila, caso, revisão e lista
  // precisam reler o servidor depois de cada passo, conclusão ou reset.
  aoDadosAlterados?: () => void;
}) {
  const [sessao, setSessao] = useState<DemoSessaoResposta | null>(null);
  const [cenario, setCenario] = useState<DemoCenarioResposta | null>(null);
  const [estado, setEstado] = useState<'verificando' | 'sem_cenario' | 'ok' | 'erro'>('verificando');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<'iniciar' | 'avancar' | 'resetar' | null>(null);

  const verificar = useCallback(async () => {
    try {
      const c = await obterCenarioDemo();
      setCenario(c);
      setEstado('ok');
    } catch (e) {
      if (e instanceof ErroApi && (e.status === 404 || e.status === 403)) setEstado('sem_cenario');
      else {
        setErro(mensagemDe(e));
        setEstado('erro');
      }
    }
  }, []);

  useEffect(() => { void verificar(); }, [verificar]);

  const iniciar = useCallback(async () => {
    setOcupado('iniciar');
    setErro(null);
    try {
      const s = await criarSessaoDemo();
      setSessao(s);
      const c = await criarCenarioDemo();
      setCenario(c);
      setEstado('ok');
      aoAnunciar('Demonstração sintética iniciada.');
      aoDadosAlterados?.();
    } catch (e) {
      setErro(mensagemDe(e));
      setEstado('erro');
      aoAnunciar('Não foi possível iniciar a demonstração.');
    } finally {
      setOcupado(null);
    }
  }, [aoAnunciar, aoDadosAlterados]);

  const avancar = useCallback(async () => {
    setOcupado('avancar');
    setErro(null);
    try {
      const r = await avancarCenarioDemo();
      const passosServidor = Array.isArray(r.estado.passos) ? r.estado.passos : passosDoCenario(cenario).concat([r.passo]);
      setCenario({ estado: r.estado, proximaAcao: r.proximaAcao, passos: passosServidor, sintetico: r.sintetico, rotulo: r.rotulo });
      aoAnunciar('Passo da demonstração executado.');
      aoDadosAlterados?.();
    } catch (e) {
      setErro(mensagemDe(e));
      aoAnunciar('Não foi possível avançar a demonstração.');
    } finally {
      setOcupado(null);
    }
  }, [aoAnunciar, aoDadosAlterados, cenario]);

  const resetar = useCallback(async () => {
    setOcupado('resetar');
    setErro(null);
    try {
      const r = await resetarDemo();
      setSessao((s) => (s ? { ...s, namespace: r.namespace } : null));
      const c = await criarCenarioDemo();
      setCenario(c);
      aoAnunciar('Demonstração reiniciada em uma geração nova; o histórico anterior não foi apagado.');
      aoDadosAlterados?.();
    } catch (e) {
      setErro(mensagemDe(e));
      aoAnunciar('Não foi possível reiniciar a demonstração.');
    } finally {
      setOcupado(null);
    }
  }, [aoAnunciar, aoDadosAlterados]);

  const passos = passosDoCenario(cenario);
  const estadoInterno = estadoInternoDemo(cenario);
  const quota = consumoQuota(sessao?.quota, cenario?.estado);

  return (
    <section className="demo-interativa" id="demo-interativa" tabIndex={-1} aria-labelledby="demo-t">
      <div className="demo-cab">
        <div>
          <h2 id="demo-t">Demonstração interativa</h2>
          <p className="meta">Cenário guiado com dados sintéticos, isolado da operação real e sem usar contatos pessoais.</p>
        </div>
        <span className="pilula-sutil">dado sintético de demonstração</span>
      </div>

      {estado === 'verificando' && <p className="meta" role="status"><span className="cmd-spinner" aria-hidden="true" /> Verificando cenário da demonstração…</p>}
      {estado === 'sem_cenario' && (
        <button type="button" className="botao" disabled={ocupado !== null} onClick={() => void iniciar()}>
          {ocupado === 'iniciar' ? 'Preparando…' : 'Experimentar a demonstração'}
        </button>
      )}
      {estado === 'erro' && (
        <div role="alert" className="op-erro">
          Não foi possível falar com a demonstração. {erro}{' '}
          <button type="button" className="botao-sutil" onClick={() => void verificar()}>Verificar de novo</button>
        </div>
      )}
      {estado === 'ok' && cenario && (
        <div className="demo-corpo">
          <dl className="op-fatos demo-fatos">
            <div><dt>Namespace isolado</dt><dd><code>{sessao?.namespace ?? String(estadoInterno?.['namespace'] ?? cenario.estado.namespace ?? 'informado na sessão')}</code></dd></div>
            {typeof estadoInterno?.['pedidoId'] === 'string' && <div><dt>Pedido sintético</dt><dd><code>{String(estadoInterno['pedidoId'])}</code></dd></div>}
            {quota && <div><dt>Quota</dt><dd>{quota}</dd></div>}
          </dl>
          <div className="demo-proxima">
            <strong>{rotuloProximaAcao(cenario.proximaAcao)}</strong>
            <div className="demo-acoes">
              {cenario.proximaAcao && <button type="button" className="botao" disabled={ocupado !== null} onClick={() => void avancar()}>{ocupado === 'avancar' ? 'Executando…' : 'Executar próximo passo'}</button>}
              <button type="button" className="botao-sutil" disabled={ocupado !== null} onClick={() => void resetar()}>{ocupado === 'resetar' ? 'Reiniciando…' : 'Reiniciar demonstração'}</button>
            </div>
          </div>
          {passos.length > 0 && (
            <ol className="demo-passos">
              {passos.map((p, i) => (
                <li key={`${p.etapa ?? 'passo'}-${i}`} data-ok={p.ok === true ? 'true' : p.ok === false ? 'false' : undefined}>
                  <span>{rotuloPasso(p, i)}</span>
                  <small className="meta">{p.rotulo ?? 'dado sintético de demonstração'}{relogioSimulado(p) ? ` · ${relogioSimulado(p)}` : ''}</small>
                </li>
              ))}
            </ol>
          )}
          {estadoInterno?.['concluida'] === true && <p className="mesa-aviso" role="status">Demonstração concluída. Os dados continuam marcados como sintéticos e separados das métricas reais.</p>}
        </div>
      )}
    </section>
  );
}
