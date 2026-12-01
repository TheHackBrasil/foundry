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
import {
  consumoQuota,
  estadoInternoDemo,
  ORDEM_ETAPAS_DEMO,
  passosDoCenario,
  relogioSimulado,
  rotuloEtapaDemo,
  rotuloPasso,
  rotuloProximaAcao,
} from '../valor/demo.ts';
import { SkeletonLinhas } from './Skeleton.tsx';

const PREVIA_ROTEIRO = [
  'Divergência fiscal',
  'Cobrança e revisão',
  'Caso concluído',
] as const;

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

export function DemoInterativa({
  aoAnunciar,
  aoDadosAlterados,
  aoIniciar,
}: {
  aoAnunciar: (texto: string) => void;
  // O cenário grava eventos no namespace demo: fila, caso, revisão e lista
  // precisam reler o servidor depois de cada passo, conclusão ou reset.
  aoDadosAlterados?: () => void;
  // Tour guiado entre telas (spec 0034): dispara ao iniciar ou reiniciar.
  aoIniciar?: () => void;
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
      setEstado(c === null ? 'sem_cenario' : 'ok');
    } catch (e) {
      if (e instanceof ErroApi && e.status === 403) setEstado('sem_cenario');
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
      aoIniciar?.();
    } catch (e) {
      setErro(mensagemDe(e));
      setEstado('erro');
      aoAnunciar('Não foi possível iniciar a demonstração.');
    } finally {
      setOcupado(null);
    }
  }, [aoAnunciar, aoDadosAlterados, aoIniciar]);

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
      aoIniciar?.();
    } catch (e) {
      setErro(mensagemDe(e));
      aoAnunciar('Não foi possível reiniciar a demonstração.');
    } finally {
      setOcupado(null);
    }
  }, [aoAnunciar, aoDadosAlterados, aoIniciar]);

  const passos = passosDoCenario(cenario);
  const estadoInterno = estadoInternoDemo(cenario);
  const quota = consumoQuota(sessao?.quota, cenario?.estado);
  const concluida = estadoInterno?.['concluida'] === true;
  const etapaAtual = typeof cenario?.proximaAcao === 'object' && cenario.proximaAcao !== null
    ? String(cenario.proximaAcao.etapa ?? '')
    : '';
  const passoPorEtapa = new Map(passos.map((p) => [String(p.etapa ?? ''), p]));
  const passoConclusao = passoPorEtapa.get('conclusao');
  const casosEvidencia = Array.isArray(passoConclusao?.evidencias?.['casos'])
    ? (passoConclusao.evidencias['casos'] as Array<Record<string, unknown>>)
    : [];
  const casoConcluidoId = typeof casosEvidencia[0]?.['id'] === 'string' ? String(casosEvidencia[0]['id']) : null;
  const pedidoDemoId = typeof estadoInterno?.['pedidoId'] === 'string' ? String(estadoInterno['pedidoId']) : null;

  const totalEtapas = ORDEM_ETAPAS_DEMO.length;
  const etapasConcluidas = concluida ? totalEtapas : Math.min(passos.length, totalEtapas);
  const etapaEmCurso = concluida ? totalEtapas : Math.min(etapasConcluidas + 1, totalEtapas);
  const pctProgresso = Math.round((etapasConcluidas / totalEtapas) * 100);

  return (
    <section className="demo-interativa" id="demo-interativa" tabIndex={-1} aria-labelledby="demo-t" data-tour="demo">
      <div className="demo-cab">
        <div className="demo-cab-texto">
          <div className="demo-titulo-linha">
            <h2 id="demo-t">Demonstração interativa</h2>
            <span className="demo-tag">Ambiente simulado</span>
          </div>
          <p className="meta">Cenário guiado e isolado da operação real, sem usar contatos pessoais.</p>
        </div>
      </div>

      {estado === 'verificando' && (
        <SkeletonLinhas linhas={3} rotulo="Verificando cenário da demonstração…" />
      )}
      {estado === 'sem_cenario' && (
        <div className="demo-inicio">
          <ol className="demo-previa" aria-label="Roteiro da demonstração">
            {PREVIA_ROTEIRO.map((titulo, i) => (
              <li key={titulo}>
                <span className="demo-previa-n num" aria-hidden="true">{i + 1}</span>
                <span>{titulo}</span>
              </li>
            ))}
          </ol>
          <div className="demo-rodape-inicio">
            <button type="button" className="botao mesa-cta-primario" disabled={ocupado !== null} onClick={() => void iniciar()}>
              {ocupado === 'iniciar' ? 'Preparando…' : 'Iniciar demonstração'}
            </button>
          </div>
        </div>
      )}
      {estado === 'erro' && (
        <div role="alert" className="op-erro">
          Não foi possível falar com a demonstração. {erro}{' '}
          <button type="button" className="botao-sutil" onClick={() => void verificar()}>Verificar de novo</button>
        </div>
      )}
      {estado === 'ok' && cenario && (
        <div className="demo-corpo">
          <div className="demo-progresso">
            <div className="demo-progresso-cab">
              <span className="meta num">Etapa {etapaEmCurso} de {totalEtapas}</span>
              <span className="meta num">{pctProgresso}%</span>
            </div>
            <div className="demo-progresso-trilho" aria-hidden="true">
              <span className="demo-progresso-barra" style={{ width: `${pctProgresso}%` }} />
            </div>
          </div>
          <div className="demo-proxima">
            <strong>{rotuloProximaAcao(cenario.proximaAcao)}</strong>
            <div className="demo-acoes">
              {cenario.proximaAcao && (
                <button type="button" className="botao mesa-cta-primario" disabled={ocupado !== null} onClick={() => void avancar()}>
                  {ocupado === 'avancar' ? `${rotuloProximaAcao(cenario.proximaAcao)}…` : rotuloProximaAcao(cenario.proximaAcao)}
                </button>
              )}
              <button type="button" className="botao-sutil" disabled={ocupado !== null} onClick={() => void resetar()}>
                {ocupado === 'resetar' ? 'Reiniciando…' : 'Reiniciar demonstração'}
              </button>
            </div>
          </div>
          <ol className="demo-passos demo-trilha" aria-label="Etapas da demonstração">
            {ORDEM_ETAPAS_DEMO.map((etapa, i) => {
              const executado = passoPorEtapa.get(etapa);
              const atual = !concluida && etapa === etapaAtual;
              return (
                <li
                  key={etapa}
                  data-ok={executado?.ok === true ? 'true' : executado?.ok === false ? 'false' : undefined}
                  data-atual={atual ? 'true' : undefined}
                >
                  <span>{rotuloEtapaDemo(etapa) ?? `Etapa ${i + 1} da demonstração`}</span>
                  <small className="meta">
                    {executado
                      ? `${rotuloPasso(executado, i)} · ${executado.rotulo ?? 'dado sintético de demonstração'}${relogioSimulado(executado) ? ` · ${relogioSimulado(executado)}` : ''}`
                      : atual
                        ? 'etapa atual'
                        : 'aguardando as etapas anteriores'}
                  </small>
                </li>
              );
            })}
          </ol>
          {concluida && (
            <section className="demo-resultado" aria-labelledby="demo-resultado-t">
              <h3 id="demo-resultado-t">Demonstração concluída</h3>
              <p>
                Cobrança respondida, revisão zerada e caso concluído pelo motor. Os dados continuam marcados como sintéticos e fora das métricas reais.
              </p>
              <div className="demo-acoes">
                {casoConcluidoId && <a className="botao" href={`#/casos/caso/${encodeURIComponent(casoConcluidoId)}`}>Ver caso</a>}
                {pedidoDemoId && <a className="botao-sutil" href={`#/pedido/${encodeURIComponent(pedidoDemoId)}`}>Ver evidências</a>}
              </div>
            </section>
          )}
          <details className="demo-tecnicas">
            <summary>Detalhes técnicos</summary>
            <dl className="op-fatos demo-fatos">
              <div><dt>Namespace isolado</dt><dd><code>{sessao?.namespace ?? String(estadoInterno?.['namespace'] ?? cenario.estado.namespace ?? 'informado na sessão')}</code></dd></div>
              {typeof estadoInterno?.['pedidoId'] === 'string' && <div><dt>Pedido sintético</dt><dd><code>{String(estadoInterno['pedidoId'])}</code></dd></div>}
              {quota && <div><dt>Quota</dt><dd>{quota}</dd></div>}
            </dl>
          </details>
        </div>
      )}
    </section>
  );
}
