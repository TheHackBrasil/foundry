// Visão do relatório real de recuperação (spec 0021, RF15/RF16): queda e
// retomada DBOS com Postgres local, efeitos observados no sink SMTP e limites
// explícitos. A tela não transforma referência parcial em prova completa.

import { formatarMomento } from '../format.ts';
import { IconeErro, IconeOk, IconeSemComparacao } from '../components/icones.tsx';
import { Fato, Lacuna, PilulaSintetico } from './comum.tsx';
import type { CenarioRecuperacao, EvidenciaRecuperacao, RecuperacaoOrganizada } from './modelo.ts';

function rotuloCenario(id: string): string {
  if (id === 'antes_do_efeito') return 'Queda antes do efeito SMTP';
  if (id === 'depois_do_aceite_antes_do_commit') return 'SMTP aceito antes do commit no banco';
  return id;
}

function rotuloClassificacao(classe: EvidenciaRecuperacao['classificacao']): string {
  if (classe === 'fato_fisico') return 'fato físico simulado';
  if (classe === 'conhecimento_contraparte') return 'conhecimento da contraparte';
  return 'declaração observada';
}

function SinalOk({ ok }: { ok: boolean | null }) {
  if (ok === true) return <span className="pilula-ok"><IconeOk />cenário aprovado</span>;
  if (ok === false) return <span className="pilula-erro"><IconeErro />cenário reprovado</span>;
  return <span className="pilula-sutil"><IconeSemComparacao />resultado não avaliado</span>;
}

function deltaSmtp(c: CenarioRecuperacao): number | null {
  if (c.smtpAntes === null || c.smtpDepois === null) return null;
  return c.smtpDepois - c.smtpAntes;
}

function ListaEvidencias({ evidencias }: { evidencias: EvidenciaRecuperacao[] }) {
  if (evidencias.length === 0) {
    return <p className="meta"><Lacuna texto="sem evidências ligadas a este cenário" /></p>;
  }
  return (
    <ul className="lab-criterios">
      {evidencias.map((ev, i) => (
        <li key={`${ev.cenario ?? 'sem-cenario'}-${ev.origem ?? 'sem-origem'}-${i}`} className="lab-criterio" data-critico="false">
          <div className="lab-criterio-topo">
            <span className="pilula-neutra">{rotuloClassificacao(ev.classificacao)}</span>
            {ev.origem && <span className="pilula-sutil">{ev.origem}</span>}
          </div>
          <p>{ev.dadosResumo}</p>
        </li>
      ))}
    </ul>
  );
}

function CartaoCenario({ cenario, evidencias }: { cenario: CenarioRecuperacao; evidencias: EvidenciaRecuperacao[] }) {
  const delta = deltaSmtp(cenario);
  return (
    <section className="lab-secao" aria-labelledby={`lab-rec-${cenario.cenario}`}>
      <h2 id={`lab-rec-${cenario.cenario}`}>{rotuloCenario(cenario.cenario)}</h2>
      <p className="lab-pilulas"><SinalOk ok={cenario.ok} /><PilulaSintetico /></p>
      <div className="lab-dupla">
        <section className="lab-bloco slab-mineral" aria-labelledby={`lab-rec-esperado-${cenario.cenario}`}>
          <h3 id={`lab-rec-esperado-${cenario.cenario}`}>Esperado</h3>
          <p>{cenario.esperado}</p>
        </section>
        <section className="lab-bloco slab-mineral" aria-labelledby={`lab-rec-obs-${cenario.cenario}`}>
          <h3 id={`lab-rec-obs-${cenario.cenario}`}>Observado</h3>
          <dl className="lab-fatos">
            <Fato rotulo="Resultado do fluxo">{cenario.resultadoMotivo ?? <Lacuna texto="não reportado" />}</Fato>
            <Fato rotulo="SMTP no cenário">
              {delta !== null ? <span className="num">{delta} recebido(s) neste cenário</span> : <Lacuna texto="não reportado" />}
            </Fato>
            <Fato rotulo="Contatos iniciado/aceito/incerto">
              <span className="num">
                {cenario.contatoIniciado ?? '?'} / {cenario.contatoAceito ?? '?'} / {cenario.contatoIncerto ?? '?'}
              </span>
            </Fato>
            <Fato rotulo="Cobrança">
              {cenario.cobrancaStatus ?? <Lacuna texto="status não reportado" />}
              {cenario.cobrancaEnviadaEventos !== null && <span className="meta"> · {cenario.cobrancaEnviadaEventos} evento(s) de envio</span>}
            </Fato>
            {cenario.fluxoId && <Fato rotulo="Fluxo DBOS"><span className="mono">{cenario.fluxoId}</span></Fato>}
          </dl>
        </section>
      </div>

      {cenario.falhas.length > 0 && (
        <div className="lab-aviso-critico" role="status">
          <strong>Falhas registradas:</strong>
          <ul>{cenario.falhas.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}

      {cenario.tiposEventos.length > 0 && (
        <details className="lab-ignoradas">
          <summary>Sequência de eventos do ledger ({cenario.tiposEventos.length})</summary>
          <ol className="lab-lista">
            {cenario.tiposEventos.map((tipo, i) => <li key={`${tipo}-${i}`}><span className="mono">{tipo}</span></li>)}
          </ol>
        </details>
      )}

      <h3>Evidências do cenário</h3>
      <ListaEvidencias evidencias={evidencias} />
    </section>
  );
}

export function VisaoRecuperacao({ runs }: { runs: RecuperacaoOrganizada[] }) {
  return (
    <>
      {runs.map((run) => {
        const cenariosComQueda = new Set(run.cenarios.map((c) => c.cenario));
        const evidenciasAdicionais = [...run.evidenciasPorCenario.entries()]
          .filter(([cenario]) => !cenariosComQueda.has(cenario));
        return (
          <div key={run.runId}>
            <section className="lab-secao" aria-labelledby="lab-rec-proveniencia">
              <h2 id="lab-rec-proveniencia">Proveniência da recuperação</h2>
              <p className="meta">
                Demonstração executada com Postgres local descartável e sink SMTP local. Ela mede recuperação e efeitos de transporte neste ambiente; não promete exactly-once em SMTP nem cobre fornecedores reais. <PilulaSintetico />
              </p>
              <dl className="lab-fatos">
                <Fato rotulo="Run"><span className="mono">{run.runId}</span></Fato>
                <Fato rotulo="Commit"><span className="mono">{run.run?.commit ?? 'não reportado'}</span></Fato>
                {run.run?.iniciadoIso && <Fato rotulo="Início"><span className="num">{formatarMomento(run.run.iniciadoIso)}</span></Fato>}
                {run.run?.database && <Fato rotulo="Banco">{run.run.database}</Fato>}
                {run.run?.transporte && <Fato rotulo="Transporte">{run.run.transporte}</Fato>}
                {run.run?.limite && <Fato rotulo="Limite da garantia">{run.run.limite}</Fato>}
              </dl>
            </section>

            {run.resumo && (
              <section className="lab-secao" aria-labelledby="lab-rec-resumo">
                <h2 id="lab-rec-resumo">Resumo medido</h2>
                <dl className="lab-fatos">
                  <Fato rotulo="Resultado">{run.resumo.ok === true ? 'ok: true' : run.resumo.ok === false ? 'ok: false' : 'não reportado'}</Fato>
                  <Fato rotulo="Cenários aprovados">
                    {run.resumo.passes !== null && run.resumo.cenarios !== null
                      ? <span className="num">{run.resumo.passes} de {run.resumo.cenarios}</span>
                      : <Lacuna texto="não reportado" />}
                  </Fato>
                  <Fato rotulo="SMTP total">{run.resumo.smtpTotal !== null ? <span className="num">{run.resumo.smtpTotal}</span> : <Lacuna texto="não reportado" />}</Fato>
                  <Fato rotulo="Exactly-once SMTP">
                    {run.resumo.exactlyOnceSmtp === false ? 'não garantido pelo transporte' : run.resumo.exactlyOnceSmtp === true ? 'marcado como true no relatório' : 'não reportado'}
                  </Fato>
                </dl>
                {run.resumo.leitura && <p className="meta">{run.resumo.leitura}</p>}
              </section>
            )}

            {run.erros.length > 0 && (
              <section className="lab-secao" aria-labelledby="lab-rec-erros">
                <h2 id="lab-rec-erros">Erros registrados</h2>
                <ul className="lab-erros">
                  {run.erros.map((e, i) => (
                    <li key={`${e.motivo}-${i}`} className="lab-aviso"><span className="pilula-warn">erro</span> {e.motivo}{e.detalhe && <span className="meta"> · {e.detalhe}</span>}</li>
                  ))}
                </ul>
              </section>
            )}

            {run.cenarios.map((cenario) => (
              <CartaoCenario
                key={cenario.cenario}
                cenario={cenario}
                evidencias={run.evidenciasPorCenario.get(cenario.cenario) ?? []}
              />
            ))}

            {evidenciasAdicionais.length > 0 && (
              <section className="lab-secao" aria-labelledby="lab-rec-limites">
                <h2 id="lab-rec-limites">Evidências adicionais de aprovação e recorte</h2>
                <p className="meta">
                  Estas linhas documentam limites ligados ao relatório. Quando a origem é <span className="mono">testes-existentes</span>, ela é uma referência parcial à suíte, não uma nova execução profunda da composição de viagem neste run.
                </p>
                {evidenciasAdicionais.map(([cenario, evidencias]) => (
                  <section key={cenario} className="lab-caso" aria-labelledby={`lab-rec-extra-${cenario}`}>
                    <h3 id={`lab-rec-extra-${cenario}`}><span className="mono">{cenario}</span></h3>
                    <ListaEvidencias evidencias={evidencias} />
                  </section>
                ))}
              </section>
            )}
          </div>
        );
      })}
    </>
  );
}
