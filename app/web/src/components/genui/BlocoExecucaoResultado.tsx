import type { BlocoGenUI, Notificacao, ProjecaoPedido } from '../../../../shared/model.ts';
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

      {notificacoes.length === 0 ? (
        <p className="dica">Nenhuma execução registrada neste pedido ainda.</p>
      ) : (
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
