// Comparação baseline/candidato (spec 0021, RF11/RF12): truncamento é a
// baseline do produto e estruturado o candidato declarado pelo runner. As
// diferenças são descritivas; com poucas repetições a tela não fala em
// significância estatística.

import { IconeConfere, IconeDiverge } from '../components/icones.tsx';
import { Lacuna, PilulaStatus, TrilhaLab } from './comum.tsx';
import { formatarCusto, formatarLatencia, formatarTokens } from './formatoLab.ts';
import type { RunOrganizado, Tentativa } from './modelo.ts';
import { agregarTentativas, tentativaPassouCriticos } from './organizar.ts';
import { hashIndiceLab, hashRelatorioLab, hashTentativaLab } from './rotaLab.ts';

const BASELINE = 'truncamento';
const CANDIDATO = 'estruturado';

function resumoGeral(run: RunOrganizado, configuracao: string) {
  return run.resumos.find((r) => r.configuracao === configuracao && !r.familia && !r.split) ?? null;
}

function numeroOuFallback(a: number | null, b: number): number {
  return a ?? b;
}

function diffTexto(valor: number | null, formato: (n: number) => string, invertido = false): string {
  if (valor === null) return 'não medido';
  if (valor === 0) return 'sem diferença';
  const sinal = valor > 0 ? '+' : '-';
  const abs = Math.abs(valor);
  const texto = `${sinal}${formato(abs)}`;
  return invertido ? texto : texto;
}

function BlocoConfiguracao({
  run,
  arquivo,
  configuracao,
  papel,
}: {
  run: RunOrganizado;
  arquivo: string;
  configuracao: string;
  papel: string;
}) {
  const tentativas = run.tentativas.filter((t) => t.configuracao === configuracao);
  const agregado = agregarTentativas(tentativas);
  const resumo = resumoGeral(run, configuracao);
  const total = numeroOuFallback(resumo?.tentativas ?? null, agregado.tentativas);
  const concluidas = numeroOuFallback(resumo?.concluidas ?? null, agregado.concluidas);
  const passes = numeroOuFallback(resumo?.passesCriticos ?? null, agregado.passesCriticos);
  const taxa = resumo?.taxaSucesso ?? (total > 0 ? passes / total : null);
  const tokensEntrada = resumo?.tokensEntradaTotal ?? agregado.tokensEntradaTotal;
  const tokensSaida = resumo?.tokensSaidaTotal ?? agregado.tokensSaidaTotal;
  const custo = resumo?.custoTotal ?? agregado.custoTotal;
  const custoDesconhecido = resumo?.custoDesconhecido ?? agregado.custoDesconhecido;
  const latencia = resumo?.latenciaMediaMs ?? agregado.latenciaMediaMs;

  return (
    <section className="lab-cmp-config slab-mineral" aria-labelledby={`cmp-${configuracao}`}>
      <h3 id={`cmp-${configuracao}`}><span className="mono">{configuracao}</span> <span className="pilula-sutil">{papel}</span></h3>
      {tentativas.length === 0 ? (
        <p className="meta"><Lacuna texto="sem tentativas desta configuração no relatório" /></p>
      ) : (
        <dl className="lab-resumo-grade">
          <div><dt>Denominador</dt><dd className="num">{concluidas} de {total} concluídas</dd></div>
          <div><dt>Passes críticos</dt><dd className="num">{passes} de {total}</dd></div>
          <div><dt>Taxa crítica</dt><dd className="num">{taxa !== null ? `${Math.round(taxa * 100)}%` : 'não reportada'}</dd></div>
          <div><dt>Tokens entrada/saída</dt><dd className="num">{tokensEntrada !== null ? `${formatarTokens(tokensEntrada)} / ${formatarTokens(tokensSaida ?? 0)}` : 'não reportado'}</dd></div>
          <div><dt>Latência média</dt><dd className="num">{latencia !== null ? formatarLatencia(latencia) : 'não reportada'}</dd></div>
          <div><dt>Custo</dt><dd className="num">{formatarCusto(custo, custoDesconhecido)}</dd></div>
        </dl>
      )}
      {resumo === null && tentativas.length > 0 && (
        <p className="meta">Resumo calculado na tela porque o relatório não trouxe a linha agregada desta configuração.</p>
      )}
      {tentativas.length > 0 && (
        <p className="meta"><a href={hashRelatorioLab(arquivo)}>Ver as {tentativas.length} tentativas no relatório</a></p>
      )}
    </section>
  );
}

function SinalCriticoTentativa({ t }: { t: Tentativa }) {
  if (t.status !== 'concluida') return null;
  return tentativaPassouCriticos(t)
    ? <span className="pilula-ok"><IconeConfere />passou nos críticos</span>
    : <span className="pilula-erro"><IconeDiverge />crítico reprovado</span>;
}

function ColunaCaso({ tentativas, arquivo, configuracao }: { tentativas: Tentativa[]; arquivo: string; configuracao: string }) {
  if (tentativas.length === 0) {
    return <div className="lab-cmp-caso-col"><h4 className="mono">{configuracao}</h4><p className="meta"><Lacuna texto="sem tentativa" /></p></div>;
  }
  return (
    <div className="lab-cmp-caso-col">
      <h4 className="mono">{configuracao}</h4>
      <ul className="lab-cmp-tentativas">
        {tentativas.map((t) => {
          const falhas = t.criterios.filter((c) => c.critico && c.passou === false);
          return (
            <li key={t.tentativaId}>
              <a className="lab-cmp-tentativa" href={hashTentativaLab(arquivo, t.tentativaId)}>
                <span className="lab-tentativa-topo">
                  <PilulaStatus status={t.status} />
                  {t.repeticao !== null && <span className="pilula-sutil">repetição {t.repeticao}</span>}
                  <SinalCriticoTentativa t={t} />
                </span>
                {t.textoFinal && <span className="lab-cmp-observado">{t.textoFinal}</span>}
                <span className="meta lab-cmp-mini">
                  {t.latenciaMs !== null && <span className="num">{formatarLatencia(t.latenciaMs)}</span>}
                  {t.tokensEntrada !== null && <span className="num">{formatarTokens(t.tokensEntrada)} tokens ent.</span>}
                  {t.custoDesconhecido && <span>custo desconhecido</span>}
                </span>
                {falhas.length > 0 && (
                  <span className="lab-cmp-falhas">Críticos reprovados: {falhas.map((c) => c.id).join(', ')}</span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function VisaoComparacao({ run, arquivo }: { run: RunOrganizado; arquivo: string }) {
  const base = run.tentativas.filter((t) => t.configuracao === BASELINE);
  const cand = run.tentativas.filter((t) => t.configuracao === CANDIDATO);
  const resumoBase = resumoGeral(run, BASELINE);
  const resumoCand = resumoGeral(run, CANDIDATO);
  const agBase = agregarTentativas(base);
  const agCand = agregarTentativas(cand);
  const taxaBase = resumoBase?.taxaSucesso ?? (base.length > 0 ? agBase.passesCriticos / base.length : null);
  const taxaCand = resumoCand?.taxaSucesso ?? (cand.length > 0 ? agCand.passesCriticos / cand.length : null);
  const tokBase = resumoBase?.tokensEntradaTotal ?? agBase.tokensEntradaTotal;
  const tokCand = resumoCand?.tokensEntradaTotal ?? agCand.tokensEntradaTotal;
  const latBase = resumoBase?.latenciaMediaMs ?? agBase.latenciaMediaMs;
  const latCand = resumoCand?.latenciaMediaMs ?? agCand.latenciaMediaMs;
  const diffTaxa = taxaBase !== null && taxaCand !== null ? taxaCand - taxaBase : null;
  const diffTokens = tokBase !== null && tokCand !== null ? tokCand - tokBase : null;
  const diffLat = latBase !== null && latCand !== null ? latCand - latBase : null;

  const casos: { caso: string; familia: string | null; esperado: string | null; base: Tentativa[]; cand: Tentativa[] }[] = [];
  for (const t of run.tentativas) {
    let c = casos.find((x) => x.caso === t.caso);
    if (!c) {
      c = { caso: t.caso, familia: t.familia, esperado: t.esperadoPublico, base: [], cand: [] };
      casos.push(c);
    }
    if (t.configuracao === BASELINE) c.base.push(t);
    if (t.configuracao === CANDIDATO) c.cand.push(t);
  }

  return (
    <section className="lab" aria-labelledby="lab-cmp-t">
      <TrilhaLab partes={[{ rotulo: 'Laboratório', href: hashIndiceLab() }, { rotulo: arquivo, href: hashRelatorioLab(arquivo) }, { rotulo: 'comparação' }]} />
      <header className="lab-cab">
        <h1 id="lab-cmp-t" className="lab-titulo">Comparação baseline e candidato</h1>
        <p className="meta">
          Baseline <span className="mono">{BASELINE}</span> contra candidato <span className="mono">{CANDIDATO}</span> no run <span className="mono">{run.runId}</span>. Diferenças descritivas, sem alegação estatística.
        </p>
      </header>

      {(base.length === 0 || cand.length === 0) && (
        <p className="lab-aviso" role="status"><span className="pilula-warn">lacuna</span> Um dos lados da comparação não tem tentativas neste relatório.</p>
      )}

      <section className="lab-secao" aria-labelledby="cmp-dif-t">
        <h2 id="cmp-dif-t">Diferença medida</h2>
        <dl className="lab-dif-grade">
          <div><dt>Taxa crítica do candidato menos baseline</dt><dd className="num">{diffTaxa !== null ? `${diffTaxa > 0 ? '+' : ''}${Math.round(diffTaxa * 100)} pontos percentuais` : 'não medida'}</dd></div>
          <div><dt>Tokens de entrada do candidato menos baseline</dt><dd className="num">{diffTokens !== null ? diffTexto(diffTokens, formatarTokens) : 'não medida'}</dd></div>
          <div><dt>Latência do candidato menos baseline</dt><dd className="num">{diffLat !== null ? diffTexto(diffLat, formatarLatencia) : 'não medida'}</dd></div>
        </dl>
      </section>

      <div className="lab-cmp-configs">
        <BlocoConfiguracao run={run} arquivo={arquivo} configuracao={BASELINE} papel="baseline" />
        <BlocoConfiguracao run={run} arquivo={arquivo} configuracao={CANDIDATO} papel="candidato" />
      </div>

      <section className="lab-secao" aria-labelledby="cmp-casos-t">
        <h2 id="cmp-casos-t">Casos lado a lado</h2>
        {casos.length === 0 && <p className="meta"><Lacuna texto="o relatório não traz tentativas comparáveis" /></p>}
        {casos.map((c) => (
          <article key={c.caso} className="lab-cmp-caso slab-mineral">
            <header>
              <h3 className="mono">{c.caso}</h3>
              {c.familia && <p className="meta">família {c.familia}</p>}
              {c.esperado ? <p className="meta"><strong>Esperado público:</strong> {c.esperado}</p> : <p className="meta"><Lacuna texto="esperado público não gravado no relatório" /></p>}
            </header>
            <div className="lab-cmp-caso-grade">
              <ColunaCaso tentativas={c.base} arquivo={arquivo} configuracao={BASELINE} />
              <ColunaCaso tentativas={c.cand} arquivo={arquivo} configuracao={CANDIDATO} />
            </div>
          </article>
        ))}
      </section>
    </section>
  );
}
