// Painel do operador (spec 0020, RF5): o dia do operador na sessão, com as
// decisões e o motivo de cada uma, as coletas concluídas e os casos que
// voltaram para o analista. Relê quando chega evento novo pelo SSE.

import { useEffect, useRef, useState } from 'react';
import { rotuloDecisao, rotuloMotivoEscalada } from '../../../shared/rotulos-operador.ts';
import { lerResumoOperador, type ResumoOperador } from './api.ts';

interface Props {
  pulso: number;
  aoAbrirCaso: (casoId: string) => void;
}

const hora = (ts: string): string =>
  new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const chaveCurta = (p: string): string => (p.length > 10 ? `…${p.slice(-6)}` : p);

export function PainelOperador({ pulso, aoAbrirCaso }: Props) {
  const [resumo, setResumo] = useState<ResumoOperador | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    // Rajada de eventos vira uma leitura só.
    const t = setTimeout(() => {
      const meu = ++seq.current;
      lerResumoOperador()
        .then((r) => {
          if (meu !== seq.current) return;
          setResumo(r);
          setErro(null);
        })
        .catch((e: unknown) => {
          if (meu === seq.current) setErro(e instanceof Error ? e.message : 'Não deu para ler o resumo do operador.');
        });
    }, pulso === 0 ? 0 : 800);
    return () => clearTimeout(t);
  }, [pulso]);

  if (!resumo) {
    return erro ? <p className="meta op-painel-op-erro">{erro}</p> : null;
  }
  const paraVoce = resumo.escaladas.length;
  const cartoes: Array<{ rotulo: string; valor: string; ajuda?: string }> = [
    { rotulo: 'Casos assumidos', valor: String(resumo.casosAssumidos) },
    { rotulo: 'Decisões', valor: String(resumo.decisoes) },
    { rotulo: 'E-mails', valor: String(resumo.emails) },
    { rotulo: 'Ligações', valor: String(resumo.ligacoes), ajuda: `${resumo.ligacoesAtendidas} atendida(s)` },
    { rotulo: 'Respostas lidas', valor: String(resumo.respostasLidas), ajuda: `${resumo.declaracoesAutomaticas} gravada(s) sem revisão` },
    { rotulo: 'Coletas concluídas', valor: String(resumo.coletasConcluidas) },
    { rotulo: 'Custo estimado', valor: brl(resumo.custoEstimadoBrl), ajuda: 'contato e IA, estimativa' },
  ];

  return (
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

      <div className="op-painel-op-corpo">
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
                    <strong>{rotuloDecisao(d.acao, d.canal)}</strong>
                    {d.racional && <span className="meta"> · {d.racional}</span>}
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
    </details>
  );
}
