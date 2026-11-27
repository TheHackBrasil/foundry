import { useEffect, useState } from 'react';
import type { DossieCaso } from '../../../shared/dossie.ts';
import { ErroApi } from '../api.ts';
import { formatarMomentoCompleto } from '../format.ts';

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

async function carregarDossie(token: string): Promise<DossieCaso> {
  let r: Response;
  try {
    r = await fetch(`/api/dossie-compartilhado/${encodeURIComponent(token)}`);
  } catch {
    throw new ErroApi('Sem conexão com o servidor.', 0);
  }
  if (!r.ok) {
    const corpo = (await r.json().catch(() => null)) as { erro?: string; mensagem?: string } | null;
    throw new ErroApi(corpo?.mensagem ?? corpo?.erro ?? `O servidor respondeu ${r.status}.`, r.status);
  }
  const corpo = (await r.json()) as { dossie: DossieCaso };
  return corpo.dossie;
}

function hashCurto(hash: string): string {
  return /^[0-9a-f]{64}$/.test(hash) ? `${hash.slice(0, 12)}…${hash.slice(-8)}` : hash;
}

export function PaginaDossieCompartilhado({ token }: { token: string }) {
  const [dossie, setDossie] = useState<DossieCaso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    carregarDossie(token)
      .then((d) => {
        if (!vivo) return;
        setDossie(d);
        setErro(null);
      })
      .catch((e) => {
        if (!vivo) return;
        setErro(mensagemDe(e));
      })
      .finally(() => {
        if (vivo) setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [token]);

  const entregaLinha = (rotulo: string, ativo: boolean, em: string | null, nota: string) => (
    <li data-ativo={ativo ? 'true' : 'false'}>
      <strong>{rotulo}</strong>
      <span>{ativo ? (em ? formatarMomentoCompleto(em) : 'registrado') : 'não registrado'}</span>
      <small>{nota}</small>
    </li>
  );

  return (
    <article className="op-dossie dossie-publico" aria-labelledby="dossie-publico-t">
      <header className="dossie-publico-cab">
        <div>
          <p className="pilula-sutil">compartilhamento somente leitura</p>
          <h1 id="dossie-publico-t">Dossiê do caso</h1>
          <p className="meta">Esta versão é redigida para leitura. Ela não autoriza decisão, contestação, conclusão ou acesso ao restante da operação.</p>
        </div>
        <button type="button" className="botao-sutil" onClick={() => window.print()}>Imprimir ou salvar em PDF</button>
      </header>

      {carregando && <p className="meta" role="status"><span className="cmd-spinner" aria-hidden="true" /> Abrindo dossiê compartilhado…</p>}
      {erro && <p className="op-erro" role="alert">Não foi possível abrir o dossiê compartilhado. {erro}</p>}
      {dossie && (
        <div className="dossie-corpo">
          <section aria-label="Resumo do caso">
            <h2>Resumo</h2>
            <dl className="op-fatos">
              <div><dt>Pedido</dt><dd><code>{dossie.caso.pedidoId}</code></dd></div>
              <div><dt>Status do caso</dt><dd>{dossie.caso.status}</dd></div>
              {dossie.caso.donoPapel && <div><dt>Setor responsável</dt><dd>{dossie.caso.donoPapel}</dd></div>}
            </dl>
          </section>

          <div className="dossie-entrega" aria-label="Estado probatório da entrega">
            <h2>Declarada, ciência e comprovada são fatos distintos</h2>
            <ul>
              {entregaLinha('Entrega declarada', dossie.entrega.declarada, dossie.entrega.declaradaEm, 'Declaração de status não é prova documental.')}
              {entregaLinha('Ciência registrada', dossie.entrega.ciencia, dossie.entrega.cienciaEm, 'Ciência nunca conclui a entrega.')}
              {entregaLinha('Entrega comprovada', dossie.entrega.comprovada, dossie.entrega.comprovadaEm, 'Só um comprovante válido comprova.')}
            </ul>
            {dossie.entrega.comprovantePendente && <p className="dossie-alerta" role="status">Entrega declarada com comprovante pendente.</p>}
          </div>

          <section aria-label="Narrativa do caso">
            <h2>Narrativa</h2>
            {dossie.narrativa.length === 0 ? <p className="meta">Ainda não há eventos suficientes para narrar.</p> : (
              <ol className="dossie-narrativa">
                {dossie.narrativa.map((linha) => <li key={linha}>{linha}</li>)}
              </ol>
            )}
          </section>

          <section aria-label="Decisões e ações">
            <h2>Decisões e ações</h2>
            {dossie.decisoes.length === 0 && dossie.acoes.length === 0 ? <p className="meta">Nenhuma decisão operacional registrada neste caso.</p> : (
              <ol className="dossie-narrativa">
                {dossie.decisoes.map((d) => <li key={d.id}><strong>{d.autor}</strong> registrou {d.tipo.replaceAll('_', ' ')}: {d.motivo}</li>)}
                {dossie.acoes.map((a) => <li key={a.id}>Ação para {a.setor}: {a.motivo}. Estado: {a.estado}.</li>)}
              </ol>
            )}
          </section>

          <section aria-label="Integridade da trilha" className={dossie.integridade.cadeia.valida ? 'dossie-integridade ok' : 'dossie-integridade falha'}>
            <h2>Verificar integridade</h2>
            <p><strong>{dossie.integridade.cadeia.valida ? 'Cadeia íntegra.' : 'Cadeia adulterada ou incompleta.'}</strong> {dossie.integridade.cadeia.total} eventos verificados elo a elo.</p>
            <p className="meta">{dossie.integridade.explicacao}</p>
          </section>

          <section aria-label="Trilha de eventos">
            <h2>Trilha append-only</h2>
            <ol className="dossie-trilha">
              {dossie.trilha.map((ev) => (
                <li key={`${ev.seq}-${ev.hash}`}>
                  <div className="dossie-ev-topo">
                    <span>#{ev.seq} {ev.resumo}</span>
                    <time dateTime={ev.ts}>{formatarMomentoCompleto(ev.ts)}</time>
                  </div>
                  <div className="meta">hash <code>{hashCurto(ev.hash)}</code> · anterior <code>{hashCurto(ev.prevHash)}</code></div>
                  {ev.payloadOmitido && <p className="meta">Payload omitido por conter dado sensível ou inadequado para compartilhamento.</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </article>
  );
}
