import { useEffect, useState } from 'react';
import type { DossieCaso } from '../../../shared/dossie.ts';
import { ErroApi } from '../api.ts';
import { DossieLegivel } from './DossieLegivel.tsx';
import './dossie-publico.css';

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

export function PaginaDossieCompartilhado({ token }: { token: string }) {
  const [dossie, setDossie] = useState<DossieCaso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const tituloAnterior = document.title;
    document.title = 'Dossiê compartilhado | Forseti';
    return () => {
      document.title = tituloAnterior;
    };
  }, []);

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

  return (
    <div className="dossie-publico-shell">
      <a
        className="pular"
        href="#conteudo-dossie"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('conteudo-dossie')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <header className="dossie-publico-topo">
        <span className="dossie-publico-marca">Forseti</span>
        <p className="dossie-publico-escopo">dossiê compartilhado · leitura pública</p>
      </header>

      <main id="conteudo-dossie" tabIndex={-1} className="dossie-publico-main">
        <article className="dossie-publico" aria-labelledby="dossie-publico-t">
          <header className="dossie-publico-cab">
            <div>
              <p className="pilula-sutil">compartilhamento somente leitura</p>
              <h1 id="dossie-publico-t">Dossiê do caso</h1>
              <p className="meta">Esta versão é redigida para leitura. Ela não autoriza decisão, contestação, conclusão ou acesso ao restante da operação.</p>
            </div>
            <div className="dossie-publico-acoes">
              <button type="button" className="botao-sutil" onClick={() => window.print()}>Imprimir ou salvar em PDF</button>
            </div>
          </header>

          {carregando && <p className="meta" role="status"><span className="cmd-spinner" aria-hidden="true" /> Abrindo dossiê compartilhado…</p>}
          {erro && <p className="dossie-publico-erro" role="alert">Não foi possível abrir o dossiê compartilhado. {erro}</p>}
          {dossie && (
            <div className="dossie-corpo">
              <section aria-label="Resumo do caso">
                <h2>Resumo</h2>
                <dl className="dossie-publico-fatos">
                  <div><dt>Pedido</dt><dd><code>{dossie.caso.pedidoId}</code></dd></div>
                  <div><dt>Status do caso</dt><dd>{dossie.caso.status}</dd></div>
                  {dossie.caso.donoPapel && <div><dt>Setor responsável</dt><dd>{dossie.caso.donoPapel}</dd></div>}
                </dl>
              </section>

              <DossieLegivel dossie={dossie} nivelTitulo="h2" />
            </div>
          )}
        </article>
      </main>
    </div>
  );
}
