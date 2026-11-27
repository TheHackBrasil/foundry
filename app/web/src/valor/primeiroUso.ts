// Checklist curto do primeiro uso real. Ele reflete fontes observáveis e
// deixa explícito o próximo passo; não é um wizard bloqueante.

export interface PassoPrimeiroUso {
  id: string;
  titulo: string;
  detalhe: string;
  feito: boolean;
  href: string | null;
}

export function comporPrimeiroUso(input: {
  temPedidoReal: boolean;
  primeiroPedidoId: string | null;
  temTransportadoraComContato: boolean;
  revisoesPendentes: number;
  primeiroCasoId: string | null;
}): PassoPrimeiroUso[] {
  return [
    {
      id: 'documento',
      titulo: 'Enviar um documento real',
      detalhe: 'NF-e, CT-e, planilha ou e-mail da operação, não exemplo nem demonstração.',
      feito: input.temPedidoReal,
      href: null,
    },
    {
      id: 'pedido',
      titulo: 'Conferir o pedido identificado',
      detalhe: 'Veja o que cada fonte declarou e o que ainda é desconhecido.',
      feito: input.temPedidoReal,
      href: input.primeiroPedidoId ? `#/pedido/${encodeURIComponent(input.primeiroPedidoId)}` : null,
    },
    {
      id: 'transportadora',
      titulo: 'Cadastrar transportadora e contato',
      detalhe: 'Sem contato, a cobrança fica parada por configuração e a fila avisa.',
      feito: input.temTransportadoraComContato,
      href: '#/parceiros',
    },
    {
      id: 'revisao',
      titulo: 'Revisar declarações ambíguas',
      detalhe: input.revisoesPendentes > 0 ? `${input.revisoesPendentes} declaração(ões) esperando decisão humana.` : 'Nenhuma declaração pendente agora.',
      feito: input.temPedidoReal && input.revisoesPendentes === 0,
      href: '#/revisao',
    },
    {
      id: 'caso',
      titulo: 'Abrir a primeira exceção',
      detalhe: 'O caso mostra próximo passo, decisão humana, ciência e comprovante separados.',
      feito: input.primeiroCasoId !== null,
      href: input.primeiroCasoId ? `#/casos/caso/${encodeURIComponent(input.primeiroCasoId)}` : '#/casos',
    },
  ];
}
