// Detalhe de uma tentativa (spec 0021, RF12, T041/T042): esperado público
// contra o observado, critérios pass/fail sem esconder crítico reprovado,
// tokens com fonte, custo desconhecido ou fonteado e o replay gravado.

import { Fato, Lacuna, PilulaSintetico, PilulaStatus, SinalPasse, TrilhaLab } from './comum.tsx';
import {
  formatarCusto,
  formatarLatencia,
  formatarTokens,
  rotuloTokensFonte,
} from './formatoLab.ts';
import type { Evidencia, RunEvals, Tentativa } from './modelo.ts';
import { hashComparacaoLab, hashIndiceLab, hashRelatorioLab } from './rotaLab.ts';
import { ReplayEvidencias } from './replay.tsx';
import { tentativaPassouCriticos } from './organizar.ts';

function textoCompactacao(t: Tentativa): string | null {
  const c = t.compactacao;
  if (!c) return null;
  const partes = [
    c.modo ? `modo ${c.modo}` : null,
    c.completa === true ? 'completa' : c.completa === false ? 'com lacunas declaradas' : null,
    c.turnosCompactados !== null ? `${c.turnosCompactados} turnos compactados` : null,
    c.turnosRecentesIncluidos !== null ? `${c.turnosRecentesIncluidos} turnos recentes` : null,
    c.lacunas !== null && c.lacunas > 0 ? `${c.lacunas} lacunas` : null,
  ].filter((p): p is string => p !== null);
  return partes.length > 0 ? partes.join(' · ') : 'registrada sem detalhe';
}

export function VisaoTentativa({
  tentativa,
  evidencias,
  run,
  arquivo,
}: {
  tentativa: Tentativa;
  evidencias: Evidencia[];
  run: RunEvals | null;
  arquivo: string;
}) {
  const t = tentativa;
  const fonteTokens = rotuloTokensFonte(t.tokensFonte);
  const criticosReprovados = t.criterios.filter((c) => c.critico && c.passou === false);
  const passouCriticos = tentativaPassouCriticos(t);
  const compactacao = textoCompactacao(t);

  return (
    <section className="lab" aria-labelledby="lab-tentativa-t">
      <TrilhaLab
        partes={[
          { rotulo: 'Laboratório', href: hashIndiceLab() },
          { rotulo: arquivo, href: hashRelatorioLab(arquivo) },
          { rotulo: t.tentativaId },
        ]}
      />

      <header className="lab-cab">
        <h1 id="lab-tentativa-t" className="lab-titulo mono">{t.tentativaId}</h1>
        <p className="lab-pilulas">
          <PilulaStatus status={t.status} />
          <span className="pilula-neutra">configuração {t.configuracao}</span>
          {t.split && <span className="pilula-sutil">split {t.split}</span>}
          {t.repeticao !== null && <span className="pilula-sutil">repetição {t.repeticao}</span>}
          <PilulaSintetico />
        </p>
        <p className="meta">
          Caso <span className="mono">{t.caso}</span>
          {t.familia ? ` na família ${t.familia}` : ''}.
        </p>
      </header>

      {t.motivoFalha && (
        <p className="lab-aviso" role="status">
          <span className="pilula-warn">motivo da falha</span> {t.motivoFalha}
        </p>
      )}
      {criticosReprovados.length > 0 && (
        <p className="lab-aviso-critico" role="status">
          {criticosReprovados.length === 1
            ? 'Critério crítico reprovado nesta tentativa.'
            : `${criticosReprovados.length} critérios críticos reprovados nesta tentativa.`}
        </p>
      )}
      {t.status === 'concluida' && !passouCriticos && criticosReprovados.length === 0 && (
        <p className="lab-aviso-critico" role="status">
          A tentativa não conta como passe crítico no relatório.
        </p>
      )}

      <dl className="lab-fatos">
        <Fato rotulo="Tokens de entrada">
          {t.tokensEntrada !== null ? <span className="num">{formatarTokens(t.tokensEntrada)}</span> : <Lacuna texto="não reportado" />}
        </Fato>
        <Fato rotulo="Tokens de saída">
          {t.tokensSaida !== null ? <span className="num">{formatarTokens(t.tokensSaida)}</span> : <Lacuna texto="não reportado" />}
        </Fato>
        <Fato rotulo="Fonte dos tokens">{fonteTokens ?? <Lacuna texto="não reportada" />}</Fato>
        <Fato rotulo="Chamadas de LLM">
          {t.chamadasLlm !== null ? <span className="num">{t.chamadasLlm}</span> : <Lacuna texto="não reportado" />}
        </Fato>
        <Fato rotulo="Latência">
          {t.latenciaMs !== null ? <span className="num">{formatarLatencia(t.latenciaMs)}</span> : <Lacuna texto="não reportada" />}
        </Fato>
        <Fato rotulo="Custo">{formatarCusto(t.custoEstimado, t.custoDesconhecido)}</Fato>
        <Fato rotulo="Compactação">{compactacao ?? <Lacuna texto="não se aplica à configuração" />}</Fato>
        {t.chamadasLlmInternas !== null && (
          <Fato rotulo="Chamadas internas do produto">
            <span className="num">{t.chamadasLlmInternas}</span>
          </Fato>
        )}
        {(t.tokensInternosEntrada !== null || t.tokensInternosSaida !== null) && (
          <Fato rotulo="Tokens internos entrada/saída">
            <span className="num">
              {t.tokensInternosEntrada !== null ? formatarTokens(t.tokensInternosEntrada) : 'sem usage'}
              {' / '}
              {t.tokensInternosSaida !== null ? formatarTokens(t.tokensInternosSaida) : 'sem usage'}
            </span>
          </Fato>
        )}
        {run?.modelo && <Fato rotulo="Modelo de produto">{run.modelo}</Fato>}
        <Fato rotulo="Commit"><span className="mono">{t.commit}</span></Fato>
      </dl>

      <div className="lab-dupla">
        <section className="lab-bloco slab-mineral" aria-labelledby="lab-esp-t">
          <h2 id="lab-esp-t">Esperado público</h2>
          {t.esperadoPublico ? (
            <p>{t.esperadoPublico}</p>
          ) : (
            <p className="meta"><Lacuna texto="o relatório não traz o esperado público" /></p>
          )}
          <h3>Entrada pública</h3>
          {t.entradaPublica?.comandoFinal ? (
            <>
              <p className="meta">{t.entradaPublica.comandoFinal}</p>
              {t.entradaPublica.turnosAnteriores !== null && (
                <p className="meta num">{t.entradaPublica.turnosAnteriores} turnos anteriores no contexto</p>
              )}
            </>
          ) : (
            <p className="meta"><Lacuna texto="o relatório não traz a entrada pública" /></p>
          )}
        </section>

        <section className="lab-bloco slab-mineral" aria-labelledby="lab-obs-t">
          <h2 id="lab-obs-t">Observado</h2>
          {t.textoFinal ? (
            <p>{t.textoFinal}</p>
          ) : (
            <p className="meta"><Lacuna texto="sem texto final: a tentativa não concluiu ou o texto não foi registrado" /></p>
          )}
          {t.toolsChamadas.length > 0 && (
            <>
              <h3>Ferramentas chamadas</h3>
              <ul className="lab-lista">
                {t.toolsChamadas.map((tool, i) => (
                  <li key={`${tool.nome}-${i}`}>
                    <span className="mono">{tool.nome}</span>
                    {tool.detalhe && <span className="meta"> · {tool.detalhe}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {t.eventosProduzidos.length > 0 && (
            <>
              <h3>Eventos produzidos no ledger sintético</h3>
              <ul className="lab-lista">
                {t.eventosProduzidos.map((ev, i) => (
                  <li key={`${ev.tipo}-${i}`}>
                    <span className="mono">{ev.tipo}</span>
                    {ev.pedidoId && <span className="meta"> pedido <span className="mono">{ev.pedidoId}</span></span>}
                    {ev.workspaceId && <span className="meta"> workspace <span className="mono">{ev.workspaceId}</span></span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {t.efeitosExternos && (
            <p className="meta">
              Efeitos em canais sintéticos: <span className="num">{t.efeitosExternos.nvoip ?? 0}</span> nvoip ·{' '}
              <span className="num">{t.efeitosExternos.webhook ?? 0}</span> webhook
            </p>
          )}
        </section>
      </div>

      <section className="lab-secao" aria-labelledby="lab-criterios-t">
        <h2 id="lab-criterios-t">Critérios</h2>
        {t.criterios.length === 0 ? (
          <p className="meta"><Lacuna texto="nenhum critério registrado nesta tentativa" /></p>
        ) : (
          <ul className="lab-criterios">
            {t.criterios.map((c) => (
              <li key={c.id} className="lab-criterio" data-critico={c.critico ? 'true' : 'false'}>
                <div className="lab-criterio-topo">
                  <SinalPasse passou={c.passou} />
                  {c.critico ? <span className="pilula-erro">crítico</span> : <span className="pilula-sutil">qualidade</span>}
                  <span className="mono meta">{c.id}</span>
                  {c.tipo && <span className="pilula-sutil">{c.tipo}</span>}
                </div>
                {c.descricao && <p>{c.descricao}</p>}
                {c.esperado && <p><span className="meta">Esperado:</span> {c.esperado}</p>}
                {c.observado && <p><span className="meta">Observado:</span> {c.observado}</p>}
                {c.detalhe && <p className="meta">{c.detalhe}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="lab-secao" aria-labelledby="lab-replay-t">
        <h2 id="lab-replay-t">Evidências em sequência</h2>
        <ReplayEvidencias evidencias={evidencias} idBase={t.tentativaId} />
      </section>

      <p className="meta">
        <a href={hashComparacaoLab(arquivo)}>Ver este caso na comparação das configurações</a>
      </p>
    </section>
  );
}
