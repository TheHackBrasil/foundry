import { useCallback, useEffect, useState } from 'react';
import type { DossieCaso as DossieCasoTipo } from '../../../shared/dossie.ts';
import { formatarMomento, formatarMomentoCompleto } from '../format.ts';
import { criarCompartilhamentoDossie, obterDossieCaso } from '../valor/api.ts';

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');
const hashValido = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

function EstadoEntregaBloco({ entrega }: { entrega: DossieCasoTipo['entrega'] }) {
  const linha = (rotulo: string, ativo: boolean, em: string | null, explicacao: string) => (
    <li data-ativo={ativo ? 'true' : 'false'}>
      <strong>{rotulo}</strong>
      <span>{ativo ? (em ? formatarMomentoCompleto(em) : 'registrado') : 'não registrado'}</span>
      <small>{explicacao}</small>
    </li>
  );
  return (
    <div className="dossie-entrega" aria-label="Estado probatório da entrega">
      <h4>Declarada, ciência e comprovada são fatos distintos</h4>
      <ul>
        {linha('Entrega declarada', entrega.declarada, entrega.declaradaEm, 'Declaração de status não é prova documental.')}
        {linha('Ciência registrada', entrega.ciencia, entrega.cienciaEm, 'Ciência nunca conclui a entrega.')}
        {linha('Entrega comprovada', entrega.comprovada, entrega.comprovadaEm, 'Só um comprovante válido comprova.')}
      </ul>
      {entrega.comprovantePendente && <p className="dossie-alerta" role="status">Entrega declarada com comprovante pendente.</p>}
      {entrega.evidenciaHash && <p className="meta">Evidência: <code>{entrega.evidenciaHash}</code></p>}
    </div>
  );
}

export function DossieCaso({ casoId, autorInicial, somenteLeitura }: { casoId: string; autorInicial: string; somenteLeitura: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [dossie, setDossie] = useState<DossieCasoTipo | null>(null);
  const [estado, setEstado] = useState<'fechado' | 'carregando' | 'erro' | 'ok'>('fechado');
  const [erro, setErro] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [autor, setAutor] = useState(autorInicial);
  const [compartilhando, setCompartilhando] = useState(false);
  const [erroCompartilhar, setErroCompartilhar] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    setEstado('carregando');
    setErro(null);
    try {
      const r = await obterDossieCaso(casoId);
      setDossie(r.dossie);
      setEstado('ok');
    } catch (e) {
      setErro(mensagemDe(e));
      setEstado('erro');
    }
  }, [casoId]);

  useEffect(() => {
    if (aberto && estado === 'fechado') void carregar();
  }, [aberto, estado, carregar]);

  const compartilhar = useCallback(async () => {
    if (!autor.trim()) {
      setErroCompartilhar('Informe quem cria o compartilhamento.');
      return;
    }
    setErroCompartilhar(null);
    setCompartilhando(true);
    try {
      const r = await criarCompartilhamentoDossie(casoId, { criadoPor: autor.trim() });
      setLink(r.url);
      setCopiado(false);
    } catch (e) {
      setErroCompartilhar(mensagemDe(e));
    } finally {
      setCompartilhando(false);
    }
  }, [autor, casoId]);

  const copiar = useCallback(async () => {
    if (!link) return;
    const absoluto = link.startsWith('http') ? link : `${window.location.origin}${link.startsWith('/') ? '' : '/'}${link}`;
    try {
      await navigator.clipboard.writeText(absoluto);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }, [link]);

  return (
    <section className="op-dossie" aria-labelledby={`dossie-${casoId}`}>
      <details open={aberto} onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)}>
        <summary>
          <span id={`dossie-${casoId}`}>Dossiê legível do caso</span>
          <span className="meta">narrativa, trilha e compartilhamento somente leitura</span>
        </summary>
        {estado === 'carregando' && <p className="meta" role="status"><span className="cmd-spinner" aria-hidden="true" /> Montando o dossiê…</p>}
        {estado === 'erro' && (
          <p className="op-erro" role="alert">
            Não foi possível montar o dossiê. {erro}{' '}
            <button type="button" className="botao-sutil" onClick={() => void carregar()}>Tentar de novo</button>
          </p>
        )}
        {estado === 'ok' && dossie && (
          <div className="dossie-corpo">
            <div className="dossie-acoes">
              <button type="button" className="botao-sutil" onClick={() => setVerificando((v) => !v)}>
                Verificar integridade
              </button>
              <button type="button" className="botao-sutil" onClick={() => window.print()}>
                Imprimir ou salvar em PDF
              </button>
            </div>

            {verificando && (
              <div className={dossie.integridade.cadeia.valida ? 'dossie-integridade ok' : 'dossie-integridade falha'} role="status">
                <strong>{dossie.integridade.cadeia.valida ? 'Cadeia íntegra.' : 'Cadeia adulterada ou incompleta.'}</strong>
                <p>
                  {dossie.integridade.cadeia.total} eventos verificados elo a elo.
                  {dossie.integridade.cadeia.indiceFalha !== null && ` Primeira falha no evento ${dossie.integridade.cadeia.indiceFalha + 1}.`}
                </p>
                <p className="meta">{dossie.integridade.explicacao}</p>
              </div>
            )}

            <EstadoEntregaBloco entrega={dossie.entrega} />

            <section aria-label="Narrativa do caso">
              <h4>Narrativa</h4>
              {dossie.narrativa.length === 0 ? <p className="meta">Ainda não há eventos suficientes para narrar.</p> : (
                <ol className="dossie-narrativa">
                  {dossie.narrativa.map((n) => <li key={n}>{n}</li>)}
                </ol>
              )}
            </section>

            <section aria-label="Trilha de eventos">
              <h4>Trilha append-only</h4>
              <ol className="dossie-trilha">
                {dossie.trilha.map((ev) => (
                  <li key={`${ev.seq}-${ev.hash}`}>
                    <div className="dossie-ev-topo">
                      <span>#{ev.seq} {ev.resumo}</span>
                      <time dateTime={ev.ts}>{formatarMomento(ev.ts)}</time>
                    </div>
                    <div className="meta">
                      hash <code>{hashValido(ev.hash) ? `${ev.hash.slice(0, 12)}…${ev.hash.slice(-8)}` : ev.hash}</code>
                      {' · anterior '}
                      <code>{hashValido(ev.prevHash) ? `${ev.prevHash.slice(0, 12)}…${ev.prevHash.slice(-8)}` : ev.prevHash}</code>
                    </div>
                    {ev.payloadOmitido && <p className="meta">Payload omitido por conter dado sensível ou inadequado para compartilhamento.</p>}
                  </li>
                ))}
              </ol>
            </section>

            <section className="dossie-compartilhar" aria-label="Compartilhamento somente leitura">
              <h4>Compartilhamento explícito e somente leitura</h4>
              <p className="meta">O link abre uma versão redigida do dossiê. Ele não autoriza decisão, conclusão, escrita nem acesso ao restante da operação.</p>
              {somenteLeitura ? (
                <p className="meta">Compartilhamento indisponível no workspace de exemplos públicos, que é somente leitura.</p>
              ) : (
                <>
                  <label>
                    Criado por
                    <input value={autor} onChange={(e) => setAutor(e.target.value)} />
                  </label>
                  {erroCompartilhar && <p className="op-erro" role="alert">{erroCompartilhar}</p>}
                  <button type="button" className="botao-sutil" disabled={compartilhando} onClick={() => void compartilhar()}>
                    {compartilhando ? 'Criando link…' : 'Criar link somente leitura'}
                  </button>
                  {link && (
                    <p className="dossie-link">
                      <a href={link}>{link}</a>{' '}
                      <button type="button" className="botao-sutil" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar link'}</button>
                    </p>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </details>
    </section>
  );
}
