import type { BlocoGenUI, IntencaoNotificacao, Notificacao, ProjecaoPedido } from '../../../../shared/model.ts';
import { formatarMomento, rotuloCanalContato, rotuloMotivoNotificacao, rotuloParte } from '../../format.ts';
import { IconeAviso, IconeErro, IconeOk } from '../icones.tsx';
import { estiloEntradaBloco } from './helpers.ts';

export interface BlocoExecucaoResultadoProps {
  bloco: Extract<BlocoGenUI, { tipo: 'execucao_resultado' }>;
  indice: number;
  projecao: ProjecaoPedido;
}

function estadoDa(n: Notificacao): { rotulo: string; classe: string; icone: 'ok' | 'aviso' | 'erro' } {
  if (n.status === 'entregue') return { rotulo: 'transporte aceitou', classe: 'pilula-ok', icone: 'ok' };
  if (n.motivo === 'falha_envio') return { rotulo: 'resultado incerto', classe: 'pilula-erro', icone: 'erro' };
  return { rotulo: 'não entregue', classe: 'pilula-warn', icone: 'aviso' };
}

// Recibo persistente da execução: nasce só da projecao do ledger, entao um
// reload remonta o mesmo card sem depender de estado volatil do stream.
export function BlocoExecucaoResultado({ bloco, indice, projecao }: BlocoExecucaoResultadoProps) {
  const notificacoes = projecao.notificacoes
    .filter((n) => !bloco.parte || n.parte === bloco.parte)
    .slice(-4)
    .reverse();
  const comRecibo = new Set(notificacoes.map((n) => n.operacaoId).filter(Boolean));
  const intencoesPendentes = projecao.intencoesNotificacao
    .filter((i) => (!bloco.parte || i.parte === bloco.parte) && !comRecibo.has(i.operacaoId))
    .slice(-3)
    .reverse();

  function estadoIntencao(i: IntencaoNotificacao): { rotulo: string; classe: string } {
    if (i.estado === 'revogada') return { rotulo: 'aprovação revogada', classe: 'pilula-erro' };
    return { rotulo: 'execução pendente ou incerta', classe: 'pilula-warn' };
  }

  return (
    <article
      className="palco-bloco"
      data-bloco-tipo={bloco.tipo}
      data-matriz-bloco={bloco.id}
      data-matriz-idx={indice}
      aria-label={bloco.titulo}
      style={estiloEntradaBloco(indice)}
    >
      <div className="palco-bloco-cab">
        <h3>{bloco.titulo}</h3>
        <span className="pilula-sutil">persistido no ledger</span>
      </div>

      {intencoesPendentes.length > 0 && (
        <ul className="execucao-lista" aria-label="Execuções pendentes">
          {intencoesPendentes.map((i) => {
            const estado = estadoIntencao(i);
            return (
              <li key={`intencao-${i.operacaoId}`} className="execucao-item">
                <div className="domino-no-topo">
                  <strong>{rotuloParte(i.parte)}</strong>
                  <span className={estado.classe}><IconeAviso />{estado.rotulo}</span>
                </div>
                <p className="meta">
                  intenção aprovada registrada{i.em ? ` · ${formatarMomento(i.em)}` : ''}
                </p>
                <details className="execucao-texto">
                  <summary>Texto aprovado na intenção</summary>
                  <p>{i.mensagem}</p>
                </details>
                <p className="meta mono">operação {i.operacaoId}</p>
              </li>
            );
          })}
        </ul>
      )}

      {notificacoes.length === 0 && intencoesPendentes.length === 0 ? (
        <p className="dica">Nenhuma execução registrada neste pedido ainda.</p>
      ) : notificacoes.length === 0 ? null : (
        <ul className="execucao-lista">
          {notificacoes.map((n, idx) => {
            const estado = estadoDa(n);
            const chave = n.operacaoId ?? `${n.em ?? 'sem-data'}-${idx}`;
            return (
              <li key={chave} className="execucao-item">
                <div className="domino-no-topo">
                  <strong>{n.parte ? rotuloParte(n.parte) : 'Parte não identificada'}</strong>
                  <span className={estado.classe}>
                    {estado.icone === 'ok' ? <IconeOk /> : estado.icone === 'erro' ? <IconeErro /> : <IconeAviso />}
                    {estado.rotulo}
                  </span>
                </div>
                <p className="meta">
                  {n.canal ? rotuloCanalContato(n.canal) : 'canal indisponível'}
                  {n.destino ? ` · ${n.destino}` : ''}
                  {n.em ? ` · ${formatarMomento(n.em)}` : ''}
                </p>
                {n.motivo && <p className="meta">{rotuloMotivoNotificacao(n.motivo)}</p>}
                {n.mensagem && (
                  <details className="execucao-texto">
                    <summary>Texto registrado na auditoria</summary>
                    <p>{n.mensagem}</p>
                  </details>
                )}
                {n.operacaoId && <p className="meta mono">operação {n.operacaoId}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
