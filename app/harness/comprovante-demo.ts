// Invariante de prova fisica usada nos testes de contrato da demo (spec
// 0020): ciencia ou declaracao de entrega nunca supre a falta de comprovante.
// A implementacao operacional desta regra pertence a frente valor-dominio;
// aqui ela fica explicita para impedir que a demo apresente conclusao sem
// evidencia como aceite.

export interface EstadoProvaEntrega {
  entregaDeclarada?: boolean;
  cienciaSetor?: boolean;
  comprovanteValidoVinculado?: boolean;
}

export interface AvaliacaoConclusaoEntrega {
  permitida: boolean;
  motivos: string[];
}

export function avaliarConclusaoEntrega(estado: EstadoProvaEntrega): AvaliacaoConclusaoEntrega {
  if (estado.comprovanteValidoVinculado === true) return { permitida: true, motivos: [] };
  const motivos = ['pendencia_comprovante_sem_evidencia_vinculada'];
  if (estado.entregaDeclarada === true) motivos.push('declaracao_nao_substitui_comprovante');
  if (estado.cienciaSetor === true) motivos.push('ciencia_nao_conclui_fato_fisico');
  return { permitida: false, motivos };
}
