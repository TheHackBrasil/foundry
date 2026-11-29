// Próxima ação da área persistente do caso (spec 0023, RF9). Deriva uma
// decisão curta da projeção real do pedido; não cria um segundo fluxo de
// caso nem inventa prioridade fora dos fatos projetados.

import type { AlvoFocoGenUI, ProjecaoPedido } from '../../../../shared/model.ts';
import { formatarValor, rotuloCampo, rotuloFonte, rotuloParte } from '../../format.ts';

export type TomAcaoCaso = 'atencao' | 'acao' | 'estavel';

export interface AcaoCasoPedido {
  tipo: 'execucao_incerta' | 'divergencia' | 'tarefa' | 'estavel';
  titulo: string;
  diagnostico: string;
  rotuloAcao: string;
  alvo: AlvoFocoGenUI | null;
  tom: TomAcaoCaso;
}

const plural = (n: number, um: string, varios: string): string => (n === 1 ? um : varios);

export function proximaAcaoPedido(dados: ProjecaoPedido): AcaoCasoPedido {
  const pendente = dados.intencoesNotificacao.find((i) => i.estado === 'pendente');
  if (pendente) {
    return {
      tipo: 'execucao_incerta',
      titulo: 'Verificar execução pendente',
      diagnostico:
        `Há uma intenção aprovada para ${rotuloParte(pendente.parte)} sem recibo no ledger. ` +
        'Não repita o envio antes de verificar o estado do caso.',
      rotuloAcao: 'Abrir registro do pedido',
      alvo: null,
      tom: 'atencao',
    };
  }

  const divergencia = dados.divergencias[0];
  if (divergencia) {
    const alvo: AlvoFocoGenUI = {
      tipo: 'divergencia',
      campo: divergencia.campo,
      fonteA: divergencia.fonteA,
      fonteB: divergencia.fonteB,
    };
    const total = dados.divergencias.length;
    return {
      tipo: 'divergencia',
      titulo: `Revisar ${rotuloCampo(divergencia.campo)}`,
      diagnostico:
        `${rotuloFonte(divergencia.fonteA)} declara ${formatarValor(divergencia.campo, divergencia.valorA)}; ` +
        `${rotuloFonte(divergencia.fonteB)} declara ${formatarValor(divergencia.campo, divergencia.valorB)}. ` +
        `${total} ${plural(total, 'campo diverge', 'campos divergem')} neste pedido.`,
      rotuloAcao: 'Revisar divergência',
      alvo,
      tom: 'acao',
    };
  }

  const tarefa = dados.tarefas[0];
  if (tarefa) {
    const alvo: AlvoFocoGenUI = { tipo: 'parte', parte: tarefa.parte };
    const total = dados.tarefas.length;
    return {
      tipo: 'tarefa',
      titulo: `Acionar ${rotuloParte(tarefa.parte)}`,
      diagnostico:
        `${tarefa.titulo}. ${total} ${plural(total, 'tarefa aberta', 'tarefas abertas')} aguardam encaminhamento.`,
      rotuloAcao: 'Ver ação do setor',
      alvo,
      tom: 'acao',
    };
  }

  return {
    tipo: 'estavel',
    titulo: 'Nenhuma ação pendente',
    diagnostico: 'As fontes projetadas estão em acordo e não há tarefa operacional aberta neste pedido.',
    rotuloAcao: 'Abrir registro do pedido',
    alvo: null,
    tom: 'estavel',
  };
}
