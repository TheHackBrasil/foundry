// Painel do operador (spec 0020, RF5): o dia do operador na sessão, com as
// decisões narradas e o motivo de cada uma, as coletas concluídas, o custo
// por resolução e os casos que voltaram para o analista. Relê quando chega
// evento novo pelo SSE. Spec 0021 (RF8): notificação do navegador quando o
// operador escala ou resolve, com permissão pedida uma vez no clique.

import { useEffect, useRef, useState } from 'react';
import { rotuloMotivoEscalada } from '../../../shared/rotulos-operador.ts';
import { lerResumoOperador, type ResumoOperador } from './api.ts';
import { narrarDecisao } from './operador.ts';
import { briefingTemConteudo } from './briefing.ts';
import { BriefingOperador, jaViuHoje } from './BriefingOperador.tsx';
import { IconeSeta } from '../components/icones.tsx';
import {
  iniciarNotificacoesOperador,
  pedirPermissaoNotificacao,
  permissaoNotificacoes,
  type PermissaoNotificacao,
} from './notificacoes.ts';

interface Props {
  pulso: number;
  aoAbrirCaso: (casoId: string) => void;
  aoAnunciar: (texto: string) => void;
  // Opcional: o slide final do briefing convida para o assistente.
  aoAbrirAssistente?: (comando: string) => void;
}

const hora = (ts: string): string =>
  new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const chaveCurta = (p: string): string => (p.length > 10 ? `…${p.slice(-6)}` : p);

// Linha de controle das notificações (spec 0021): estados do navegador em
// texto honesto; o clique pede a permissão uma única vez.
export function LinhaNotificacoes({ permissao, aoPedir }: { permissao: PermissaoNotificacao; aoPedir: () => void }) {
  if (permissao === 'sem_suporte') return null;
  return (
    <p className="meta op-painel-op-notif">
      {permissao === 'concedida' && 'Notificações do operador ativas: aviso quando ele escala ou resolve um caso.'}
      {permissao === 'negada' && 'O navegador bloqueou as notificações: libere nas configurações do site para ouvir quando o operador precisar de você.'}
      {permissao === 'padrao' && (
        <button type="button" className="botao-sutil" onClick={aoPedir}>
          Ativar notificações do operador
        </button>
      )}
    </p>
  );
}

// Corpo do painel, separado do fetch: o teste renderiza com o resumo que
// quiser, sem rede nem efeito.
export function CorpoPainelOperador({
  resumo,
  aoAbrirCaso,
  permissao,
  aoPedir,
}: {
  resumo: ResumoOperador;
  aoAbrirCaso: (casoId: string) => void;
  permissao: PermissaoNotificacao;
  aoPedir: () => void;
}) {
  const paraVoce = resumo.escaladas.length;
  const cartoes: Array<{ rotulo: string; valor: string; ajuda?: string }> = [
    { rotulo: 'Casos assumidos', valor: String(resumo.casosAssumidos) },
    { rotulo: 'Decisões', valor: String(resumo.decisoes) },
    { rotulo: 'E-mails', valor: String(resumo.emails) },
    { rotulo: 'Ligações', valor: String(resumo.ligacoes), ajuda: `${resumo.ligacoesAtendidas} atendida(s)` },
    { rotulo: 'Respostas lidas', valor: String(resumo.respostasLidas), ajuda: `${resumo.declaracoesAutomaticas} gravada(s) sem revisão` },
    { rotulo: 'Coletas concluídas', valor: String(resumo.coletasConcluidas) },
    {
      rotulo: 'Custo por resolução',
      valor: resumo.custoPorResolucaoBrl === null ? '—' : brl(resumo.custoPorResolucaoBrl),
      ajuda:
        resumo.resolucoes > 0
          ? `${resumo.resolucoes} resolução(ões) do operador`
          : 'o operador ainda não resolveu um caso hoje',
    },
    { rotulo: 'Custo estimado', valor: brl(resumo.custoEstimadoBrl), ajuda: 'contato e IA, estimativa' },
  ];

  return (
    <div className="op-painel-op-corpo">
      <LinhaNotificacoes permissao={permissao} aoPedir={aoPedir} />

      <dl className="op-painel-op-numeros" aria-label="Números do operador hoje">
        {cartoes.map((c) => (
          <div key={c.rotulo} className="op-metrica">
            <dt className="op-metrica-rotulo">{c.rotulo}</dt>
            <dd className="op-metrica-valor num">{c.valor}</dd>
            {c.ajuda && <dd className="meta">{c.ajuda}</dd>}
          </div>
        ))}
      </dl>

      {paraVoce > 0 && (
        <section aria-labelledby="op-painel-esc-t">
          <h3 id="op-painel-esc-t" className="op-painel-op-t">Voltaram para você</h3>
          <ul className="op-painel-op-lista">
            {resumo.escaladas.map((e) => (
              <li key={`${e.casoId}-${e.ts}`}>
                <span className="num meta">{hora(e.ts)}</span>
                <span>
                  Pedido <span className="num">{chaveCurta(e.pedidoId)}</span>: {rotuloMotivoEscalada(e.motivo)}
                </span>
                {e.casoId && (
                  <button type="button" className="botao-sutil op-painel-op-abrir" onClick={() => aoAbrirCaso(e.casoId)}>
                    Abrir caso
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {resumo.ultimasDecisoes.length > 0 && (
        <section aria-labelledby="op-painel-dec-t">
          <h3 id="op-painel-dec-t" className="op-painel-op-t">Últimas decisões</h3>
          <ul className="op-painel-op-lista">
            {resumo.ultimasDecisoes.map((d, i) => (
              <li key={`${d.casoId}-${d.ts}-${i}`}>
                <span className="num meta">{hora(d.ts)}</span>
                <span>
                  <strong>{narrarDecisao({ acao: d.acao, canal: d.canal, racional: d.racional })}</strong>
                </span>
                {d.casoId && (
                  <button type="button" className="botao-sutil op-painel-op-abrir" onClick={() => aoAbrirCaso(d.casoId)}>
                    Abrir caso
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function PainelOperador({ pulso, aoAbrirCaso, aoAnunciar, aoAbrirAssistente }: Props) {
  const [resumo, setResumo] = useState<ResumoOperador | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [permissao, setPermissao] = useState<PermissaoNotificacao>(() => permissaoNotificacoes());
  const [briefingAberto, setBriefingAberto] = useState(false);
  const seq = useRef(0);
  const primeiraLeitura = useRef(true);

  useEffect(() => {
    // Rajada de eventos vira uma leitura só.
    const t = setTimeout(() => {
      const meu = ++seq.current;
      lerResumoOperador()
        .then((r) => {
          if (meu !== seq.current) return;
          setResumo(r);
          setErro(null);
          // Anticipation: com algo para contar e briefing ainda não visto
          // hoje, o overlay abre sozinho — só na chegada. O resumo que
          // chega depois (SSE) atualiza os slides sem interromper.
          const naChegada = primeiraLeitura.current;
          primeiraLeitura.current = false;
          if (naChegada && briefingTemConteudo(r) && !jaViuHoje()) setBriefingAberto(true);
        })
        .catch((e: unknown) => {
          if (meu === seq.current) setErro(e instanceof Error ? e.message : 'Não deu para ler o resumo do operador.');
        });
    }, pulso === 0 ? 0 : 800);
    return () => clearTimeout(t);
  }, [pulso]);

  // Permissão concedida (por clique ou de antes): liga o ouvinte do stream.
  // Sem ela, nenhuma fonte abre — o aviso nunca sai sem OK do analista.
  useEffect(() => {
    if (permissao !== 'concedida') return;
    return iniciarNotificacoesOperador();
  }, [permissao]);

  const aoPedir = () => {
    void pedirPermissaoNotificacao().then(setPermissao);
  };

  if (!resumo) {
    return erro ? <p className="meta op-painel-op-erro">{erro}</p> : null;
  }
  const paraVoce = resumo.escaladas.length;

  return (
    <>
      <details className="op-painel-op slab-mineral">
        <summary>
          <span className="op-summary-texto">
            <span>
              Operador hoje
              {paraVoce > 0 && <span className="pilula-warn op-painel-op-pilula">{paraVoce} para você</span>}
            </span>
            <span className="meta">
              {resumo.decisoes === 0 && resumo.casosAssumidos === 0
                ? 'Nada ainda hoje.'
                : `${resumo.casosAssumidos} caso(s), ${resumo.decisoes} decisão(ões), ${resumo.coletasConcluidas} coleta(s) concluída(s)`}
            </span>
          </span>
        </summary>

        <CorpoPainelOperador
          resumo={resumo}
          aoAbrirCaso={aoAbrirCaso}
          permissao={permissao}
          aoPedir={aoPedir}
        />
      </details>

      {/* Personal recap: fora do <details> para ficar visivel mesmo com o
          acordeao fechado; cartao com a miniatura na identidade da capa,
          kicker e o resumo do dia — reabre o briefing quando quiser. */}
      {briefingTemConteudo(resumo) && (
        <button type="button" className="op-recap" onClick={() => setBriefingAberto(true)}>
          <span className="op-recap-thumb" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="18" height="18" focusable="false">
              <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="8" cy="8" r="2.4" fill="currentColor" />
            </svg>
          </span>
          <span className="op-recap-texto">
            <span className="op-recap-kicker">Seu briefing</span>
            <span className="op-recap-t">O que o operador fez hoje</span>
            <span className="meta">
              {[
                resumo.casosAssumidos > 0 && `${resumo.casosAssumidos} ${resumo.casosAssumidos === 1 ? 'caso' : 'casos'} em cobrança`,
                resumo.decisoes > 0 && `${resumo.decisoes} ${resumo.decisoes === 1 ? 'decisão' : 'decisões'}`,
                resumo.respostasLidas > 0 && `${resumo.respostasLidas} ${resumo.respostasLidas === 1 ? 'resposta lida' : 'respostas lidas'}`,
                resumo.resolucoes > 0 && `${resumo.resolucoes} ${resumo.resolucoes === 1 ? 'resolução' : 'resoluções'}`,
                paraVoce > 0 && `${paraVoce} para você`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <span className="op-recap-cta" aria-hidden="true">
            <IconeSeta />
          </span>
        </button>
      )}

      {/* Fora do <details>: dentro dele o overlay ficaria escondido com o
          acordeão fechado. */}
      <BriefingOperador
        resumo={resumo}
        aberto={briefingAberto}
        aoFechar={() => setBriefingAberto(false)}
        aoAbrirCaso={aoAbrirCaso}
        {...(aoAbrirAssistente ? { aoAbrirAssistente } : {})}
        aoAnunciar={aoAnunciar}
      />
    </>
  );
}
