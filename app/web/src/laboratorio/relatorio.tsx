// Visão de um relatório aberto (spec 0021, RF12, T041): proveniência do run,
// resumos com denominadores, erros de execução e tentativas agrupadas por
// caso. O formato operacional v1 tem render próprio neste arquivo.

import { formatarMomento } from '../format.ts';
import { IconeConfere, IconeDiverge } from '../components/icones.tsx';
import { Fato, Lacuna, PilulaSintetico, PilulaStatus, TrilhaLab } from './comum.tsx';
import {
  formatarCusto,
  formatarLatencia,
  formatarTokens,
  pluralTentativa,
  rotuloClassificacaoRun,
} from './formatoLab.ts';
import type {
  CenarioOpOrganizado,
  ErroLinha,
  ResumoEvals,
  RunOrganizado,
  Tentativa,
} from './modelo.ts';
import { tentativaPassouCriticos } from './organizar.ts';
import { hashComparacaoLab, hashIndiceLab, hashTentativaLab } from './rotaLab.ts';

export function AvisoLinhasIgnoradas({ erros }: { erros: ErroLinha[] }) {
  if (erros.length === 0) return null;
  return (
    <details className="lab-ignoradas">
      <summary>
        {erros.length === 1
          ? '1 linha ignorada por estrutura inválida'
          : `${erros.length} linhas ignoradas por estrutura inválida`}
      </summary>
      <ul>
        {erros.map((e) => (
          <li key={e.linha}>
            <span className="mono meta">linha {e.linha}</span> {e.motivo}
            {e.trecho && <code className="mono lab-trecho">{e.trecho}</code>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function FaixaRun({ run }: { run: RunOrganizado }) {
  const meta = run.run;
  if (!meta) {
    return (
      <p className="meta">
        <Lacuna texto="o relatório não traz linha de run; a proveniência fica limitada ao que cada linha carrega" />
      </p>
    );
  }
  const classificacao = rotuloClassificacaoRun(meta.classificacao);
  return (
    <dl className="lab-fatos">
      {classificacao && <Fato rotulo="Classificação">{classificacao}</Fato>}
      {meta.llmReal !== null && (
        <Fato rotulo="LLM real">{meta.llmReal ? 'sim' : 'não: cliente estrutural simulado'}</Fato>
      )}
      {meta.modelo && <Fato rotulo="Modelo de produto">{meta.modelo}</Fato>}
      {meta.modeloSwe && <Fato rotulo="Modelo SWE do desenvolvimento">{meta.modeloSwe}</Fato>}
      {meta.provedor && <Fato rotulo="Provedor">{meta.provedor}</Fato>}
      <Fato rotulo="Commit"><span className="mono">{meta.commit}</span></Fato>
      {meta.versaoCorpus && <Fato rotulo="Corpus">{meta.versaoCorpus}</Fato>}
      {meta.hashCorpus && <Fato rotulo="Hash do corpus"><span className="mono">{meta.hashCorpus}</span></Fato>}
      {meta.versaoPrompt && <Fato rotulo="Prompt">{meta.versaoPrompt}</Fato>}
      {meta.promptHash && <Fato rotulo="Hash do prompt"><span className="mono">{meta.promptHash}</span></Fato>}
      {meta.inicioIso && <Fato rotulo="Início"><span className="num">{formatarMomento(meta.inicioIso)}</span></Fato>}
      {meta.fimIso && <Fato rotulo="Fim"><span className="num">{formatarMomento(meta.fimIso)}</span></Fato>}
      {meta.limites && (
        <Fato rotulo="Limites da execução">
          <span className="num">
            {[
              meta.limites.maxChamadas !== null ? `${meta.limites.maxChamadas} chamadas de LLM` : null,
              meta.limites.maxTokensEntrada !== null ? `${formatarTokens(meta.limites.maxTokensEntrada)} tokens de entrada` : null,
              meta.limites.maxTokensSaida !== null ? `${formatarTokens(meta.limites.maxTokensSaida)} de saída` : null,
              meta.limites.maxDuracaoMs !== null ? `${formatarLatencia(meta.limites.maxDuracaoMs)} por tentativa` : null,
              meta.limites.maxDuracaoRunMs !== null ? `${formatarLatencia(meta.limites.maxDuracaoRunMs)} por run` : null,
              meta.limites.concorrencia !== null ? `concorrência ${meta.limites.concorrencia}` : null,
            ].filter(Boolean).join(' · ')}
          </span>
        </Fato>
      )}
      {meta.repeticoes !== null && <Fato rotulo="Repetições por caso"><span className="num">{meta.repeticoes}</span></Fato>}
      {meta.casosPlanejados !== null && <Fato rotulo="Casos planejados"><span className="num">{meta.casosPlanejados}</span></Fato>}
      <Fato rotulo="Preço">
        {meta.custoDesconhecido
          ? 'custo desconhecido: sem tabela de preço com fonte e data'
          : `${meta.precoFonte ?? 'fonte não registrada'}${meta.precoDataIso ? ` em ${meta.precoDataIso}` : ''}`}
      </Fato>
      {meta.motivoIndisponibilidade && <Fato rotulo="Indisponibilidade">{meta.motivoIndisponibilidade}</Fato>}
    </dl>
  );
}

function escopoResumo(resumo: ResumoEvals): string {
  const partes = [resumo.configuracao ?? 'sem configuração'];
  if (resumo.familia) partes.push(`família ${resumo.familia}`);
  if (resumo.split) partes.push(`split ${resumo.split}`);
  return partes.join(' · ');
}

function BlocoResumo({ resumo }: { resumo: ResumoEvals }) {
  return (
    <section className="lab-resumo slab-mineral" aria-label={`Resumo ${escopoResumo(resumo)}`}>
      <h3>{resumo.configuracao ? <>configuração <span className="mono">{resumo.configuracao}</span></> : 'Resumo do relatório'}</h3>
      {(resumo.familia || resumo.split) && <p className="meta">{[resumo.familia && `família ${resumo.familia}`, resumo.split && `split ${resumo.split}`].filter(Boolean).join(' · ')}</p>}
      {resumo.motivoIndisponibilidade && (
        <p className="lab-aviso" role="status"><span className="pilula-warn">indisponibilidade</span> {resumo.motivoIndisponibilidade}</p>
      )}
      <dl className="lab-resumo-grade">
        <div><dt>Tentativas</dt><dd className="num">{resumo.concluidas !== null && resumo.tentativas !== null ? `${resumo.concluidas} de ${resumo.tentativas} concluídas` : resumo.tentativas !== null ? `${resumo.tentativas} ${pluralTentativa(resumo.tentativas)}` : 'não reportado'}</dd></div>
        <div><dt>Passes críticos</dt><dd className="num">{resumo.passesCriticos !== null ? resumo.passesCriticos : 'não reportado'}</dd></div>
        <div><dt>Taxa crítica</dt><dd className="num">{resumo.taxaSucesso !== null ? `${Math.round(resumo.taxaSucesso * 100)}%` : 'não reportada'}</dd></div>
        <div><dt>Critérios</dt><dd className="num">{resumo.criteriosPassaram !== null && resumo.criteriosTotal !== null ? `${resumo.criteriosPassaram} de ${resumo.criteriosTotal}` : 'não reportado'}</dd></div>
        <div><dt>Falhas e limites</dt><dd className="num">{resumo.falhas ?? 0} falhas · {resumo.timeouts ?? 0} timeouts · {resumo.abortadasLimite ?? 0} no limite</dd></div>
        <div><dt>Tokens entrada/saída</dt><dd className="num">{resumo.tokensEntradaTotal !== null ? `${formatarTokens(resumo.tokensEntradaTotal)} / ${formatarTokens(resumo.tokensSaidaTotal ?? 0)}` : 'não reportado'}</dd></div>
        <div><dt>Tokens internos</dt><dd className="num">{resumo.tokensInternosEntradaTotal !== null ? `${formatarTokens(resumo.tokensInternosEntradaTotal)} / ${formatarTokens(resumo.tokensInternosSaidaTotal ?? 0)}` : 'não reportado'}</dd></div>
        <div><dt>Custo</dt><dd className="num">{formatarCusto(resumo.custoTotal, resumo.custoDesconhecido)}</dd></div>
        <div><dt>Latência média</dt><dd className="num">{resumo.latenciaMediaMs !== null ? formatarLatencia(resumo.latenciaMediaMs) : 'não reportada'}</dd></div>
        <div><dt>Variância crítica</dt><dd className="num">{resumo.varianciaCriticos !== null ? resumo.varianciaCriticos : 'não reportada'}</dd></div>
      </dl>
    </section>
  );
}

function LinhaTentativa({ t, arquivo }: { t: Tentativa; arquivo: string }) {
  const passou = tentativaPassouCriticos(t);
  return (
    <li>
      <a className="lab-tentativa" href={hashTentativaLab(arquivo, t.tentativaId)}>
        <span className="lab-tentativa-topo">
          <PilulaStatus status={t.status} />
          <span className="pilula-neutra">{t.configuracao}</span>
          {t.repeticao !== null && <span className="pilula-sutil">repetição {t.repeticao}</span>}
        </span>
        <span className="lab-tentativa-fatos meta">
          {t.status === 'concluida' && (passou ? <span className="pilula-ok"><IconeConfere />passou nos críticos</span> : <span className="pilula-erro"><IconeDiverge />crítico reprovado</span>)}
          {t.tokensEntrada !== null && <span className="num">{formatarTokens(t.tokensEntrada)} tokens ent.</span>}
          {t.latenciaMs !== null && <span className="num">{formatarLatencia(t.latenciaMs)}</span>}
        </span>
        <span className="lab-tentativa-cta">Abrir a tentativa</span>
      </a>
    </li>
  );
}

export function VisaoRelatorioEvals({ run, arquivo, errosParse }: { run: RunOrganizado; arquivo: string; errosParse: ErroLinha[] }) {
  const casos: { caso: string; familia: string | null; split: string | null; esperado: string | null; tentativas: Tentativa[] }[] = [];
  for (const t of run.tentativas) {
    let entrada = casos.find((c) => c.caso === t.caso);
    if (!entrada) {
      entrada = { caso: t.caso, familia: t.familia, split: t.split, esperado: t.esperadoPublico, tentativas: [] };
      casos.push(entrada);
    }
    entrada.tentativas.push(t);
  }
  const configuracoes = run.run?.configuracoes ?? [];
  const resumosGerais = run.resumos.filter((r) => !r.familia && !r.split);
  const resumosRecortes = run.resumos.filter((r) => r.familia || r.split);

  return (
    <>
      <AvisoLinhasIgnoradas erros={errosParse} />
      <section className="lab-secao" aria-labelledby="lab-run-t">
        <h2 id="lab-run-t">Proveniência da execução</h2>
        <p className="meta">Run <span className="mono">{run.runId}</span>. <PilulaSintetico /></p>
        <FaixaRun run={run} />
      </section>

      {run.errosRun.length > 0 && (
        <section className="lab-secao" aria-labelledby="lab-erros-t">
          <h2 id="lab-erros-t">Erros registrados na execução</h2>
          <ul className="lab-erros">
            {run.errosRun.map((e, i) => (
              <li key={`${e.motivo}-${i}`} className="lab-aviso">
                <span className="pilula-warn">erro</span> {e.motivo}
                {e.detalhe && <span className="meta"> · {e.detalhe}</span>}
                {e.caso && <span className="meta"> caso <span className="mono">{e.caso}</span></span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {resumosGerais.length > 0 && (
        <section className="lab-secao" aria-labelledby="lab-resumos-t">
          <h2 id="lab-resumos-t">Resumos por configuração</h2>
          <div className="lab-resumos">{resumosGerais.map((r, i) => <BlocoResumo key={`${escopoResumo(r)}-${i}`} resumo={r} />)}</div>
        </section>
      )}

      {resumosRecortes.length > 0 && (
        <details className="lab-ignoradas">
          <summary>Recortes por família e split ({resumosRecortes.length})</summary>
          <div className="lab-resumos lab-recortes">{resumosRecortes.map((r, i) => <BlocoResumo key={`${escopoResumo(r)}-${i}`} resumo={r} />)}</div>
        </details>
      )}

      {configuracoes.length >= 2 && (
        <p className="lab-comparar-chamada"><a className="botao" href={hashComparacaoLab(arquivo)}>Comparar {configuracoes.join(' e ')}</a></p>
      )}

      <section className="lab-secao" aria-labelledby="lab-casos-t">
        <h2 id="lab-casos-t">Tentativas por caso</h2>
        {casos.length === 0 && <p className="meta"><Lacuna texto="o relatório não traz tentativas" /></p>}
        {casos.map((c) => (
          <section key={c.caso} className="lab-caso" aria-labelledby={`lab-caso-${c.caso}`}>
            <h3 id={`lab-caso-${c.caso}`}><span className="mono">{c.caso}</span>{' '}{c.split && <span className="pilula-sutil">split {c.split}</span>}</h3>
            {c.familia && <p className="meta">família {c.familia}</p>}
            {c.esperado ? <p className="meta lab-esperado-curto">Esperado público: {c.esperado}</p> : <p className="meta"><Lacuna texto="esperado público não gravado no relatório" /></p>}
            <ul className="lab-tentativas">{c.tentativas.map((t) => <LinhaTentativa key={t.tentativaId} t={t} arquivo={arquivo} />)}</ul>
          </section>
        ))}
      </section>
    </>
  );
}

export function VisaoOperacional({ cenarios, errosParse }: { cenarios: CenarioOpOrganizado[]; errosParse: ErroLinha[] }) {
  return (
    <>
      <AvisoLinhasIgnoradas erros={errosParse} />
      <p className="meta">Relatório operacional da harness no formato v1: verificações de cenário, sem avaliação de LLM. <PilulaSintetico /></p>
      {cenarios.map((c) => (
        <section key={c.chave} className="lab-secao" aria-labelledby={`lab-cen-${c.chave}`}>
          <h2 id={`lab-cen-${c.chave}`}>{c.cenario ?? 'cenário sem nome'}</h2>
          <p className="meta">
            Run <span className="mono">{c.runId}</span>
            {c.resumo?.seed && <> · seed <span className="mono">{c.resumo.seed}</span></>}
            {c.resumo?.namespace && <> · namespace <span className="mono">{c.resumo.namespace}</span></>}
            {c.resumo && c.resumo.total !== null && c.resumo.aprovadas !== null && <> · <span className="num">{c.resumo.aprovadas} de {c.resumo.total} verificações aprovadas</span></>}
          </p>
          <ul className="lab-criterios">
            {c.verificacoes.map((v, i) => (
              <li key={`${v.nome}-${i}`} className="lab-criterio" data-critico="false">
                <div className="lab-criterio-topo">
                  {v.ok ? <span className="pilula-ok"><IconeConfere />aprovada</span> : <span className="pilula-erro"><IconeDiverge />reprovada</span>}
                  <strong>{v.nome}</strong>
                </div>
                <p><span className="meta">Esperado:</span> {v.esperado}</p>
                <p><span className="meta">Observado:</span> {v.observado}</p>
                {v.evidencias.length > 0 && (
                  <ul className="lab-lista">{v.evidencias.map((ev, j) => <li key={`${ev.ref}-${j}`}><span className="mono">{ev.ref}</span>{ev.detalhe && <span className="meta"> · {ev.detalhe}</span>}</li>)}</ul>
                )}
              </li>
            ))}
          </ul>
          {c.resumo && c.resumo.eventos.length > 0 && (
            <details className="lab-ignoradas">
              <summary>Trilha da execução ({c.resumo.eventos.length} passos)</summary>
              <ul>{c.resumo.eventos.map((ev, i) => <li key={`${ev.emIso}-${i}`}>{ev.emIso && <span className="mono meta">{formatarMomento(ev.emIso)} </span>}{ev.descricao}</li>)}</ul>
            </details>
          )}
        </section>
      ))}
    </>
  );
}

export function TrilhaRelatorio({ arquivo }: { arquivo: string }) {
  return <TrilhaLab partes={[{ rotulo: 'Laboratório', href: hashIndiceLab() }, { rotulo: arquivo }]} />;
}
