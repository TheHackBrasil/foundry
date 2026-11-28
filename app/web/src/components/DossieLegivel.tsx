// Leitura do dossie (spec 0020, RF23/RF25): primeiro o que a operacao
// precisa — problema, pendencias, fontes e valores, decisoes com autor,
// acoes e documentos. Hashes, payload e a trilha tecnica ficam na secao
// secundaria de integridade, que quem quer verificar abre explicitamente.

import type { DossieCaso } from '../../../shared/dossie.ts';
import type { FonteDocumento } from '../../../shared/model.ts';
import { formatarMomento, formatarMomentoCompleto, rotuloFonte, rotuloParte } from '../format.ts';
import { DOCUMENTO_PROBATORIO_PENDENTE_VINCULO, situacaoComprovante, textoAlertaComprovantePendente } from './comprovantePendente.ts';
import './dossie-conteudo.css';

const hashValido = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

function hashCurto(hash: string): string {
  return hashValido(hash) ? `${hash.slice(0, 12)}…${hash.slice(-8)}` : hash;
}

function fonteLegivel(fonte: string): string {
  return rotuloFonte(fonte as FonteDocumento);
}

function valorCampo(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (campo === 'status') return String(valor).replaceAll('_', ' ');
  if (campo === 'pesoTotal') return `${String(valor)} kg`;
  if (campo === 'previsaoEntrega') return formatarMomento(String(valor));
  return String(valor);
}

const ROTULO_CAMPO_DECLARADO: Record<string, string> = {
  status: 'status',
  previsaoEntrega: 'previsão de entrega',
  pesoTotal: 'peso total',
  volumes: 'volumes',
};

function linhaEntrega(rotulo: string, ativo: boolean, em: string | null, nota: string, rotuloInativo = 'não registrado') {
  return (
    <li key={rotulo} data-ativo={ativo ? 'true' : 'false'}>
      <strong>{rotulo}</strong>
      <span>{ativo ? (em ? formatarMomentoCompleto(em) : 'registrado') : rotuloInativo}</span>
      <small>{nota}</small>
    </li>
  );
}

const ROTULO_TIPO_DECISAO: Record<string, string> = {
  confirmacao_campo: 'confirmação de campo',
  pedido_correcao: 'pedido de correção',
  solicitacao_comprovante: 'solicitação de comprovante',
  encaminhamento_responsavel: 'encaminhamento ao responsável',
};

export function DossieLegivel({ dossie, nivelTitulo: Nivel = 'h4' }: { dossie: DossieCaso; nivelTitulo?: 'h2' | 'h4' }) {
  const situacaoComprovacao = situacaoComprovante(dossie.entrega);
  const alertaComprovante = textoAlertaComprovantePendente(dossie.entrega);
  return (
    <div className="dossie-legivel">
      <section aria-label="Problema e pendências do caso">
        <Nivel>Problema</Nivel>
        <p className="dossie-problema">{dossie.problema}</p>
        {dossie.pendencias.length === 0 ? (
          <p className="meta">Nenhuma pendência aberta neste caso.</p>
        ) : (
          <ul className="dossie-pendencias">
            {dossie.pendencias.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
      </section>

      <section className="dossie-entrega" aria-label="Estado probatório da entrega">
        <Nivel>Declarada, ciência e comprovada são fatos distintos</Nivel>
        <ul>
          {linhaEntrega('Entrega declarada', dossie.entrega.declarada, dossie.entrega.declaradaEm, 'Declaração de status não é prova documental.')}
          {linhaEntrega('Ciência registrada', dossie.entrega.ciencia, dossie.entrega.cienciaEm, 'Ciência nunca conclui a entrega.')}
          {linhaEntrega(
            'Entrega comprovada',
            dossie.entrega.comprovada,
            dossie.entrega.comprovadaEm,
            'Só um comprovante válido comprova.',
            situacaoComprovacao === 'documento_pendente_vinculo' ? DOCUMENTO_PROBATORIO_PENDENTE_VINCULO : 'não registrado',
          )}
        </ul>
        {alertaComprovante && <p className="dossie-alerta" role="status">{alertaComprovante}</p>}
      </section>

      <section aria-label="Fontes e valores declarados">
        <Nivel>Quem declarou o quê</Nivel>
        {dossie.declaracoes.length === 0 ? <p className="meta">Nenhum documento declarou valores neste pedido ainda.</p> : (
          <ol className="dossie-narrativa">
            {dossie.declaracoes.map((d) => {
              const campos = Object.entries(d.campos).filter(([, v]) => v !== undefined && v !== null);
              return (
                <li key={d.seq}>
                  <strong>{fonteLegivel(d.fonte)}</strong> em <time dateTime={d.ts}>{formatarMomento(d.ts)}</time>
                  {campos.length === 0
                    ? ' — documento recebido sem campos operacionais declarados'
                    : `: ${campos.map(([c, v]) => `${ROTULO_CAMPO_DECLARADO[c] ?? c} ${valorCampo(c, v)}`).join(', ')}`}
                  {d.comprovaEntrega && <span className="meta"> · documento que declara a entrega</span>}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section aria-label="Decisões e ações">
        <Nivel>Decisões e ações</Nivel>
        {dossie.decisoes.length === 0 && dossie.acoes.length === 0 ? <p className="meta">Nenhuma decisão operacional registrada neste caso.</p> : (
          <ol className="dossie-narrativa">
            {dossie.decisoes.map((d) => (
              <li key={d.id}>
                <strong>{d.autor}</strong> registrou {ROTULO_TIPO_DECISAO[d.tipo] ?? d.tipo.replaceAll('_', ' ')}: {d.motivo}
                <span className="meta"> · {rotuloParte(d.setor)} · {d.estado.replaceAll('_', ' ')}{d.prazo ? ` · prazo ${formatarMomento(d.prazo)}` : ''}</span>
              </li>
            ))}
            {dossie.acoes.map((a) => (
              <li key={a.id}>
                Ação para {rotuloParte(a.setor)}: {a.motivo}
                <span className="meta">
                  {' '}· {a.estado === 'concluida' ? `concluída por ${a.concluidoPor ?? 'responsável não informado'}` : a.estado === 'ciente' ? `ciência de ${a.cientePor ?? 'responsável não informado'}; conclusão pendente` : a.estado}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Documentos do pedido">
        <Nivel>Documentos</Nivel>
        {dossie.documentos.length === 0 ? <p className="meta">Nenhum documento recebido neste pedido.</p> : (
          <ol className="dossie-narrativa">
            {dossie.documentos.map((d) => (
              <li key={d.seq}>
                {d.rotulo} · {fonteLegivel(d.fonte)} · <time dateTime={d.ts}>{formatarMomento(d.ts)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Narrativa do caso">
        <Nivel>Narrativa</Nivel>
        {dossie.narrativa.length === 0 ? <p className="meta">Ainda não há eventos suficientes para narrar.</p> : (
          <ol className="dossie-narrativa">
            {dossie.narrativa.map((linha) => <li key={linha}>{linha}</li>)}
          </ol>
        )}
      </section>

      <details className={dossie.integridade.cadeia.valida ? 'dossie-integridade ok' : 'dossie-integridade falha'}>
        <summary>
          Verificar integridade — {dossie.integridade.cadeia.valida ? 'cadeia íntegra' : 'cadeia adulterada ou incompleta'}
        </summary>
        <p>
          {dossie.integridade.cadeia.total} eventos verificados elo a elo.
          {dossie.integridade.cadeia.indiceFalha !== null && ` Primeira falha no evento ${dossie.integridade.cadeia.indiceFalha + 1}.`}
        </p>
        <p className="meta">{dossie.integridade.explicacao}</p>
        <section aria-label="Trilha técnica de eventos">
          <h5>Trilha append-only (detalhe técnico)</h5>
          <ol className="dossie-trilha">
            {dossie.trilha.map((ev) => (
              <li key={`${ev.seq}-${ev.hash}`}>
                <div className="dossie-ev-topo">
                  <span>#{ev.seq} {ev.resumo}</span>
                  <time dateTime={ev.ts}>{formatarMomento(ev.ts)}</time>
                </div>
                <div className="meta">
                  hash <code>{hashCurto(ev.hash)}</code>
                  {' · anterior '}
                  <code>{hashCurto(ev.prevHash)}</code>
                </div>
                {ev.payloadOmitido && <p className="meta">Payload omitido por conter dado sensível ou inadequado para compartilhamento.</p>}
              </li>
            ))}
          </ol>
        </section>
      </details>
    </div>
  );
}
