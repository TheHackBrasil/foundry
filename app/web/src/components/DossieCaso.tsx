import { useCallback, useEffect, useRef, useState } from 'react';
import type { DossieCaso as DossieCasoTipo } from '../../../shared/dossie.ts';
import type { OrigemWorkspace } from '../../../shared/namespaces.ts';
import { criarCompartilhamentoDossie, obterDossieCaso } from '../valor/api.ts';
import { DossieLegivel } from './DossieLegivel.tsx';
import { IconeCopiar, IconeOk } from './icones.tsx';

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

export function DossieCaso({ casoId, autorInicial, somenteLeitura, proveniencia }: { casoId: string; autorInicial: string; somenteLeitura: boolean; proveniencia?: OrigemWorkspace }) {
  const [aberto, setAberto] = useState(false);
  const [dossie, setDossie] = useState<DossieCasoTipo | null>(null);
  const [estado, setEstado] = useState<'fechado' | 'carregando' | 'erro' | 'ok'>('fechado');
  const [erro, setErro] = useState<string | null>(null);
  const [autor, setAutor] = useState(autorInicial);
  const [compartilhando, setCompartilhando] = useState(false);
  const [erroCompartilhar, setErroCompartilhar] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const timeoutCopia = useRef<number | null>(null);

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
      if (timeoutCopia.current !== null) window.clearTimeout(timeoutCopia.current);
      timeoutCopia.current = window.setTimeout(() => {
        setCopiado(false);
        timeoutCopia.current = null;
      }, 1500);
    } catch {
      setCopiado(false);
    }
  }, [link]);

  useEffect(() => () => {
    if (timeoutCopia.current !== null) window.clearTimeout(timeoutCopia.current);
  }, []);

  return (
    <section className="op-dossie" data-dossie-caso={casoId} aria-labelledby={`dossie-${casoId}`}>
      <details open={aberto} onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)}>
        <summary>
          <span id={`dossie-${casoId}`}>Dossiê legível do caso</span>
          <span className="meta">problema, decisões, documentos e compartilhamento somente leitura</span>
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
              <button type="button" className="botao-sutil" onClick={() => window.print()}>
                Imprimir ou salvar em PDF
              </button>
            </div>

            <DossieLegivel dossie={dossie} nivelTitulo="h4" />

            <section className="dossie-compartilhar" aria-label="Compartilhamento somente leitura">
              <h4>Compartilhamento explícito e somente leitura</h4>
              <p className="meta">O link abre uma versão redigida do dossiê. Ele não autoriza decisão, conclusão, escrita nem acesso ao restante da operação.</p>
              {somenteLeitura ? (
                <p className="meta">
                  {proveniencia === 'demonstracao'
                    ? 'Compartilhamento indisponível na demonstração sintética, que é somente leitura.'
                    : 'Compartilhamento indisponível nos exemplos públicos, que são somente leitura.'}
                </p>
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
                      <button type="button" className="botao-sutil" data-copiado={copiado ? 'true' : undefined} onClick={() => void copiar()}>
                        {copiado ? <IconeOk /> : <IconeCopiar />}
                        {copiado ? 'Copiado' : 'Copiar link'}
                      </button>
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
