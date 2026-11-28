// Adaptação da fila priorizada pelo servidor para a anatomia visual já
// existente. A regra de prioridade não é recalculada aqui: motivo, fatores,
// CTA e campos desconhecidos chegam prontos de GET /api/fila-operacional.

import type { AvisoConfiguracaoConsolidado, ItemFilaOperacional } from '../../../shared/prioridade.ts';
import { chaveCurta } from '../format.ts';
import { linkCaso } from '../operacao/dominio.ts';
import type { AvisoConfig, ItemTrabalho, NivelPrioridade } from '../prioridade.ts';

export interface FilaServidorAdaptada {
  itens: ItemTrabalho[];
  avisos: AvisoConfig[];
}

const ROTULO_CTA: Record<string, string> = {
  decidir_caso: 'Decidir o caso',
  vincular_comprovante: 'Vincular comprovante',
  assumir_caso: 'Assumir o caso',
  analisar_contestacao: 'Analisar a contestação',
  acompanhar_caso: 'Acompanhar o caso',
};

function nivelVisual(item: ItemFilaOperacional): NivelPrioridade {
  const codigos = new Set(item.prioridade.fatores.map((f) => f.codigo));
  const decisao = codigos.has('decisao_humana_pendente');
  const vencido = codigos.has('prazo_vencido') || codigos.has('janela_vencida');
  if (decisao && vencido) return 'decisao_vencida';
  if (vencido) return 'prazo_vencido';
  return 'decisao';
}


const ROTULO_FONTE_INCOMPLETA: Record<string, string> = {
  cte_ausente: 'CT-e ainda não recebido',
  janela_operacional_desconhecida: 'janela de recebimento ainda não informada',
};

function fontesIncompletasLegiveis(fontes: readonly string[]): string[] {
  const vistos = new Set<string>();
  for (const fonte of fontes) {
    // Fallback seguro: codigo novo do servidor nunca vaza como enum na fila.
    vistos.add(ROTULO_FONTE_INCOMPLETA[fonte] ?? 'uma fonte operacional ainda não informada');
  }
  return [...vistos];
}

const ROTULO_ULTIMA_ACAO: Record<string, string> = {
  divergencia: 'divergência registrada',
  pendencia_aberta: 'pendência aberta',
  status_declarado: 'declaração de status recebida',
  cobranca_enviada: 'cobrança enviada',
  resposta_cobranca: 'resposta da transportadora recebida',
  retorno_vencido: 'retorno prometido vencido',
  decisao_registrada: 'decisão operacional registrada',
  acao_setor: 'ação operacional criada',
  acao_ciencia: 'ciência registrada',
  acao_concluida: 'ação concluída',
  comprovante_vinculado: 'comprovante vinculado',
  caso_resolvido: 'caso concluído',
  carga_associada: 'carga associada à viagem',
  nfe: 'NF-e recebida',
  cte: 'CT-e recebido',
  cce: 'carta de correção recebida',
  planilha: 'planilha recebida',
  pdf: 'documento PDF recebido',
};

function ultimaAcaoLegivel(tipo: string): string {
  return ROTULO_ULTIMA_ACAO[tipo] ?? 'atualização operacional registrada';
}

function detalheDoItem(item: ItemFilaOperacional): string {
  const partes = [`Pedido ${chaveCurta(item.pedidoId)}.`];
  if (item.destino && item.destino !== item.empresa) partes.push(`Destino: ${item.destino}.`);
  if (item.fontesIncompletas.length > 0) {
    partes.push(`Fontes ainda incompletas: ${fontesIncompletasLegiveis(item.fontesIncompletas).join('; ')}.`);
  }
  return partes.join(' ');
}

export function adaptarItemFilaServidor(item: ItemFilaOperacional): ItemTrabalho {
  const somenteLeitura = item.proveniencia !== undefined && item.proveniencia !== 'real';
  const ctaRotulo = somenteLeitura ? 'Ver caso' : (ROTULO_CTA[item.cta] ?? 'Abrir o caso');
  return {
    id: `servidor-${item.id}`,
    casoId: item.casoId,
    pedidoId: item.pedidoId,
    titulo: item.problema,
    detalhe: detalheDoItem(item),
    empresa: item.empresa,
    prazo: item.prazo
      ? {
          rotulo: 'Prazo operacional até',
          em: item.prazo,
          vencido: item.prioridade.prazoEstado === 'vencido',
          proximo: item.prioridade.prazoEstado === 'proximo',
        }
      : null,
    responsavel: item.responsavel,
    ultimaAcao: item.ultimaAcao ? `Última atualização: ${ultimaAcaoLegivel(item.ultimaAcao)}` : null,
    motivoPrioridade: item.motivoPrioridade.length > 0 ? item.motivoPrioridade.join('; ') : 'Prioridade informada pelo servidor sem motivo legível.',
    cta: {
      rotulo: ctaRotulo,
      href: item.casoId ? linkCaso(item.casoId) : `#/pedido/${encodeURIComponent(item.pedidoId)}`,
    },
    nivel: nivelVisual(item),
    exemplo: somenteLeitura,
    ...(item.proveniencia ? { proveniencia: item.proveniencia } : {}),
  };
}

function correcaoLegivel(destino: string): string {
  if (destino === 'servidor:SMTP_HOST,SMTP_FROM') return 'Corrija SMTP_HOST e SMTP_FROM no servidor.';
  if (destino === '#/parceiros') return 'Cadastre ou revise o contato da transportadora em Parceiros.';
  return 'Abra a superfície de correção indicada.';
}

export function adaptarAvisoServidor(aviso: AvisoConfiguracaoConsolidado): AvisoConfig {
  const destinoEhLink = aviso.destinoCorrecao.startsWith('#/');
  const pedidos = aviso.pedidosAfetados.length;
  return {
    titulo: aviso.titulo,
    detalhe: `${aviso.detalhe} ${pedidos} ${pedidos === 1 ? 'pedido afetado' : 'pedidos afetados'}. ${correcaoLegivel(aviso.destinoCorrecao)}`,
    quantas: aviso.ocorrencias,
    cta: {
      rotulo: destinoEhLink ? 'Abrir correção' : 'Ver cobranças afetadas',
      href: destinoEhLink ? aviso.destinoCorrecao : '#/casos',
    },
  };
}

export function adaptarFilaServidor(itens: readonly ItemFilaOperacional[], avisos: readonly AvisoConfiguracaoConsolidado[]): FilaServidorAdaptada {
  return {
    itens: itens.map(adaptarItemFilaServidor),
    avisos: avisos.map(adaptarAvisoServidor),
  };
}
