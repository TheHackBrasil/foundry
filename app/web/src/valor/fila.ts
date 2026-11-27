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

function detalheDoItem(item: ItemFilaOperacional): string {
  const partes = [`Pedido ${chaveCurta(item.pedidoId)}.`];
  if (item.destino && item.destino !== item.empresa) partes.push(`Destino: ${item.destino}.`);
  if (item.fontesIncompletas.length > 0) {
    partes.push(`Fontes ainda incompletas: ${item.fontesIncompletas.join(', ')}.`);
  }
  return partes.join(' ');
}

export function adaptarItemFilaServidor(item: ItemFilaOperacional): ItemTrabalho {
  const ctaRotulo = ROTULO_CTA[item.cta] ?? 'Abrir o caso';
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
    ultimaAcao: item.ultimaAcao ? `Último evento conhecido: ${item.ultimaAcao}` : null,
    motivoPrioridade: item.motivoPrioridade.length > 0 ? item.motivoPrioridade.join('; ') : 'Prioridade informada pelo servidor sem motivo legível.',
    cta: {
      rotulo: ctaRotulo,
      href: item.casoId ? linkCaso(item.casoId) : `#/pedido/${encodeURIComponent(item.pedidoId)}`,
    },
    nivel: nivelVisual(item),
    exemplo: false,
  };
}

export function adaptarAvisoServidor(aviso: AvisoConfiguracaoConsolidado): AvisoConfig {
  const destinoEhLink = aviso.destinoCorrecao.startsWith('#/');
  const pedidos = aviso.pedidosAfetados.length;
  return {
    titulo: aviso.titulo,
    detalhe: `${aviso.detalhe} ${pedidos} ${pedidos === 1 ? 'pedido afetado' : 'pedidos afetados'}. Correção: ${aviso.destinoCorrecao}.`,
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
