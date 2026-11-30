// Página do laboratório (spec 0021, T040-T044): superfície estática de
// leitura. A única ação é recarregar os artefatos locais já publicados;
// nenhum controle executa benchmark, grava ledger ou aciona canal externo.

import { IconeSeta } from '../components/icones.tsx';
import { formatarMomento } from '../format.ts';
import { useLaboratorio, type Carga } from './carregar.ts';
import { VisaoComparacao } from './comparacao.tsx';
import { PilulaSintetico } from './comum.tsx';
import type { EntradaIndice, ParseRelatorio } from './modelo.ts';
import { organizarEvals, organizarOperacional, organizarRecuperacao } from './organizar.ts';
import { VisaoRecuperacao } from './recuperacao.tsx';
import { AvisoLinhasIgnoradas, TrilhaRelatorio, VisaoOperacional, VisaoRelatorioEvals } from './relatorio.tsx';
import { lerRotaLab, hashIndiceLab, hashRelatorioLab } from './rotaLab.ts';
import { VisaoTentativa } from './tentativa.tsx';
import './laboratorio.css';

function Carregando({ texto }: { texto: string }) {
  return (
    <div className="lab-carregando" role="status" aria-busy="true">
      <span className="lab-esqueleto" />
      <span className="lab-esqueleto curta" />
      <span className="meta">{texto}</span>
    </div>
  );
}

function ErroRecuperavel({ mensagem, aoTentar }: { mensagem: string; aoTentar: () => void }) {
  return (
    <div className="lab-erro slab-mineral" role="alert">
      <h2>Não deu para ler este artefato</h2>
      <p>{mensagem}</p>
      <p className="meta">Nada foi gravado e nenhuma execução foi disparada. Você pode reler os arquivos locais.</p>
      <button type="button" className="botao" onClick={aoTentar}>Reler artefatos locais</button>
    </div>
  );
}

function dadosRelatorio(carga: Carga<ParseRelatorio> | undefined): ParseRelatorio | null {
  return carga?.estado === 'ok' ? carga.dados : null;
}

function conteudoIndex(_entrada: EntradaIndice, carga: Carga<ParseRelatorio> | undefined) {
  if (!carga || carga.estado === 'carregando') return <span className="meta">lendo arquivo local…</span>;
  if (carga.estado === 'erro') return <span className="pilula-erro">falha de leitura: {carga.mensagem}</span>;
  const d = carga.dados;
  if (d.totalLinhas === 0) return <span className="meta">arquivo vazio</span>;
  if (d.linhas.length === 0) return <span className="pilula-erro">inválido: nenhuma linha reconhecida</span>;
  if (d.formato === 'evals') {
    const tentativas = d.linhas.filter((l) => l.tipo === 'tentativa').length;
    const evidencias = d.linhas.filter((l) => l.tipo === 'evidencia').length;
    return <span className="meta num">{tentativas} tentativas · {evidencias} evidências · {d.erros.length} linhas ignoradas</span>;
  }
  if (d.formato === 'operacional') {
    const verificacoes = d.linhas.filter((l) => l.tipo === 'verificacao').length;
    return <span className="meta num">{verificacoes} verificações operacionais · {d.erros.length} linhas ignoradas</span>;
  }
  if (d.formato === 'recuperacao') {
    const cenarios = d.linhas.filter((l) => l.tipo === 'cenario_recuperacao').length;
    const evidencias = d.linhas.filter((l) => l.tipo === 'evidencia_recuperacao').length;
    return <span className="meta num">{cenarios} cenários de recuperação · {evidencias} evidências · {d.erros.length} linhas ignoradas</span>;
  }
  return <span className="meta">formato não reconhecido</span>;
}

function VisaoIndice({ relatorios, estado, aoRecarregar }: {
  relatorios: EntradaIndice[];
  estado: ReturnType<typeof useLaboratorio>;
  aoRecarregar: () => void;
}) {
  if (relatorios.length === 0) {
    return (
      <div className="lab-vazio slab-mineral">
        <h2>Nenhum relatório publicado</h2>
        <p>O índice respondeu, mas não traz arquivos. Quando a integração publicar relatórios revisados, eles aparecem aqui.</p>
      </div>
    );
  }
  return (
    <ul className="lab-lista-relatorios">
      {relatorios.map((entrada) => {
        const carga = estado.relatorios.get(entrada.arquivo);
        const pronto = carga?.estado === 'ok' && carga.dados.linhas.length > 0;
        return (
          <li key={entrada.arquivo} className="lab-item-relatorio">
            {pronto ? (
              <a className="lab-cartao-relatorio" href={hashRelatorioLab(entrada.arquivo)}>
                <div className="lab-cartao-texto">
                  <h2>{entrada.rotulo ?? entrada.arquivo}</h2>
                  <p className="lab-cartao-meta meta">
                    <span className="mono">{entrada.arquivo}</span>
                    {entrada.tipo ? ` · ${entrada.tipo}` : ''}
                    {' · '}
                    {conteudoIndex(entrada, carga)}
                  </p>
                </div>
                <span className="lab-cartao-acao">
                  <span>Abrir</span>
                  <IconeSeta />
                </span>
              </a>
            ) : (
              <div className="lab-cartao-relatorio lab-cartao-estatico">
                <div className="lab-cartao-texto">
                  <h2>{entrada.rotulo ?? entrada.arquivo}</h2>
                  <p className="lab-cartao-meta meta">
                    <span className="mono">{entrada.arquivo}</span>
                    {entrada.tipo ? ` · ${entrada.tipo}` : ''}
                    {' · '}
                    {conteudoIndex(entrada, carga)}
                  </p>
                </div>
                {carga?.estado === 'erro' && (
                  <button type="button" className="botao-sutil" onClick={aoRecarregar}>Tentar ler de novo</button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RelatorioPorArquivo({ arquivo, estado }: { arquivo: string; estado: ReturnType<typeof useLaboratorio> }) {
  const carga = estado.relatorios.get(arquivo);
  if (!carga) {
    return (
      <div className="lab-vazio slab-mineral">
        <h2>Arquivo fora do índice</h2>
        <p><span className="mono">{arquivo}</span> não está publicado em <span className="mono">/laboratorio/index.json</span>.</p>
        <p><a href={hashIndiceLab()}>Voltar ao laboratório</a></p>
      </div>
    );
  }
  if (carga.estado === 'carregando') return <Carregando texto={`Lendo ${arquivo}…`} />;
  if (carga.estado === 'erro') return <ErroRecuperavel mensagem={carga.mensagem} aoTentar={estado.recarregar} />;
  const d = carga.dados;
  if (d.totalLinhas === 0) {
    return <div className="lab-vazio slab-mineral"><h2>Arquivo vazio</h2><p>O arquivo existe, mas não tem linhas de relatório.</p></div>;
  }
  if (d.linhas.length === 0) {
    return (
      <div className="lab-vazio slab-mineral">
        <h2>Arquivo inválido</h2>
        <p>Nenhuma linha foi reconhecida nos formatos suportados.</p>
        <TrilhaRelatorio arquivo={arquivo} />
        <VisaoOperacional cenarios={[]} errosParse={d.erros} />
      </div>
    );
  }
  if (d.formato === 'operacional') {
    return <VisaoOperacional cenarios={organizarOperacional(d.linhas)} errosParse={d.erros} />;
  }
  if (d.formato === 'recuperacao') {
    return (
      <>
        <AvisoLinhasIgnoradas erros={d.erros} />
        <VisaoRecuperacao runs={organizarRecuperacao(d.linhas)} />
      </>
    );
  }
  const runs = organizarEvals(d.linhas);
  if (runs.length === 0) {
    return <div className="lab-vazio slab-mineral"><h2>Sem execuções reconhecidas</h2><p>O arquivo foi lido, mas não traz linhas de evals organizáveis.</p></div>;
  }
  return <>{runs.map((run) => <VisaoRelatorioEvals key={run.runId} run={run} arquivo={arquivo} errosParse={d.erros} />)}</>;
}

function TentativaPorArquivo({ arquivo, tentativaId, estado }: { arquivo: string; tentativaId: string; estado: ReturnType<typeof useLaboratorio> }) {
  const dados = dadosRelatorio(estado.relatorios.get(arquivo));
  const carga = estado.relatorios.get(arquivo);
  if (!carga || carga.estado === 'carregando') return <Carregando texto={`Lendo ${arquivo}…`} />;
  if (carga.estado === 'erro') return <ErroRecuperavel mensagem={carga.mensagem} aoTentar={estado.recarregar} />;
  if (!dados) return null;
  for (const run of organizarEvals(dados.linhas)) {
    const tentativa = run.tentativas.find((t) => t.tentativaId === tentativaId);
    if (tentativa) {
      return <VisaoTentativa tentativa={tentativa} evidencias={run.evidenciasPorTentativa.get(tentativaId) ?? []} run={run.run} arquivo={arquivo} />;
    }
  }
  return (
    <div className="lab-vazio slab-mineral">
      <h1>Tentativa não encontrada</h1>
      <p><span className="mono">{tentativaId}</span> não aparece em <span className="mono">{arquivo}</span>.</p>
      <p><a href={hashRelatorioLab(arquivo)}>Voltar ao relatório</a></p>
    </div>
  );
}

function ComparacaoPorArquivo({ arquivo, estado }: { arquivo: string; estado: ReturnType<typeof useLaboratorio> }) {
  const dados = dadosRelatorio(estado.relatorios.get(arquivo));
  const carga = estado.relatorios.get(arquivo);
  if (!carga || carga.estado === 'carregando') return <Carregando texto={`Lendo ${arquivo}…`} />;
  if (carga.estado === 'erro') return <ErroRecuperavel mensagem={carga.mensagem} aoTentar={estado.recarregar} />;
  if (!dados) return null;
  const run = organizarEvals(dados.linhas)[0];
  if (!run) {
    return <div className="lab-vazio slab-mineral"><h1>Comparação indisponível</h1><p>Este arquivo não traz tentativas de evals comparáveis.</p><p><a href={hashRelatorioLab(arquivo)}>Voltar ao relatório</a></p></div>;
  }
  return <VisaoComparacao run={run} arquivo={arquivo} />;
}

export function PaginaLaboratorio({ hash }: { hash: string }) {
  const estado = useLaboratorio();
  const rota = lerRotaLab(hash);

  if (rota.tela === 'tentativa') {
    return <TentativaPorArquivo arquivo={rota.arquivo} tentativaId={rota.tentativaId} estado={estado} />;
  }
  if (rota.tela === 'comparacao') {
    return <ComparacaoPorArquivo arquivo={rota.arquivo} estado={estado} />;
  }
  if (rota.tela === 'relatorio') {
    return (
      <section className="lab" aria-labelledby="lab-relatorio-t">
        <TrilhaRelatorio arquivo={rota.arquivo} />
        <header className="lab-cab">
          <h1 id="lab-relatorio-t" className="lab-titulo mono">{rota.arquivo}</h1>
          <p className="meta">Relatório estático do laboratório. <PilulaSintetico /></p>
        </header>
        <RelatorioPorArquivo arquivo={rota.arquivo} estado={estado} />
      </section>
    );
  }

  return (
    <section className="lab" aria-labelledby="lab-index-t">
      <header className="lab-cab lab-cab-index">
        <div>
          <h1 id="lab-index-t" className="lab-titulo">Laboratório de evals</h1>
          <p className="meta">
            Relatórios sintéticos publicados como arquivos estáticos. Esta tela só lê evidências: não executa benchmark, não grava ledger e não aciona canal externo. <PilulaSintetico />
          </p>
        </div>
        <button type="button" className="botao-sutil" onClick={estado.recarregar}>Reler artefatos locais</button>
      </header>

      {estado.indice.estado === 'carregando' && <Carregando texto="Lendo o índice do laboratório…" />}
      {estado.indice.estado === 'erro' && <ErroRecuperavel mensagem={estado.indice.mensagem} aoTentar={estado.recarregar} />}
      {estado.indice.estado === 'ok' && (
        <>
          <p className="meta">
            Índice gerado {estado.indice.dados.geradoEm ? <>em <span className="num">{formatarMomento(estado.indice.dados.geradoEm)}</span></> : 'sem data'}
            {estado.indice.dados.commit && <> · commit <span className="mono">{estado.indice.dados.commit}</span></>}
          </p>
          {estado.indice.dados.entradasDescartadas > 0 && (
            <p className="lab-aviso" role="status"><span className="pilula-warn">índice revisado</span> {estado.indice.dados.entradasDescartadas} entrada malformada foi descartada antes da leitura.</p>
          )}
          <VisaoIndice relatorios={estado.indice.dados.relatorios} estado={estado} aoRecarregar={estado.recarregar} />
        </>
      )}
    </section>
  );
}
