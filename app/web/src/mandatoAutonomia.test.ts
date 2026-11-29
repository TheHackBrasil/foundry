import { describe, expect, it } from 'vitest';
import type { Contato } from '../../shared/model.ts';
import type { PedidoResumo } from './api.ts';
import type { CasoLista } from './operacao/dominio.ts';
import {
  RESOLUCAO_VAZIA,
  avisoModoExecucao,
  classeEstadoIntencao,
  classeEstadoMandato,
  contatoResolvido,
  destinatarioDeDemonstracao,
  montarResolucaoNomes,
  nomePedido,
  rotuloAcaoCoberta,
  rotuloAtor,
  rotuloCanalMandato,
  rotuloEstadoIntencao,
  rotuloEstadoMandato,
  rotuloMotivoDecisao,
  rotuloMotivos,
  rotuloTipoDecisao,
  rotuloTransicao,
  sugerirAlvos,
  tituloCasoResolvido,
  transicoesDisponiveis,
} from './mandatoAutonomia.ts';

const caso = (id: string, pedidoId: string, daSessao = false): CasoLista =>
  ({
    id,
    pedidoId,
    origem: 'pendencia',
    origemSeq: 1,
    status: 'aberto',
    pendencia: { motivo: 'sem_atualizacao' },
    abertoEm: '2026-11-29T10:00:00Z',
    ciclos: 0,
    daSessao,
  }) as CasoLista;

const contato = (nome: string, destino: string, canal: Contato['canal'] = 'email'): Contato => ({
  parte: 'transportadora',
  nome,
  canal,
  destino,
  fonte: 'manual',
});

const pedido = (pedidoId: string, emitente: string | null): PedidoResumo => ({
  pedidoId,
  totalEventos: 3,
  criadoEm: '2026-11-29T10:00:00Z',
  ultimoEm: '2026-11-29T10:00:00Z',
  emitente,
});

describe('rotulos de estado', () => {
  it('rotula estados do mandato e desconhecidos sem quebrar', () => {
    expect(rotuloEstadoMandato('proposto')).toBe('Proposto');
    expect(rotuloEstadoMandato('ativo')).toBe('Ativo');
    expect(rotuloEstadoMandato('estado_novo')).toBe('estado novo');
  });

  it('distingue espera, processamento, aceite simulado, falha e incerteza', () => {
    // Verificação: cada estado diz o que é verdade, nunca "entregue".
    expect(rotuloEstadoIntencao('aguardando')).toBe('Em espera');
    expect(rotuloEstadoIntencao('despachando')).toContain('transporte simulado');
    expect(rotuloEstadoIntencao('aceito')).toContain('transporte simulado');
    expect(rotuloEstadoIntencao('aceito')).not.toContain('entregue');
    expect(rotuloEstadoIntencao('falhou')).toBe('Falhou sem efeito');
    expect(rotuloEstadoIntencao('incerto')).toBe('Resultado incerto');
    expect(rotuloEstadoIntencao('bloqueado')).toBe('Bloqueado pela regra');
  });

  it('marca ação e canal do recorte sem chamar loopback de e-mail real', () => {
    expect(rotuloAcaoCoberta('solicitar_status')).toBe('pedido de status');
    expect(rotuloCanalMandato('email_loopback')).toContain('simulado');
    expect(rotuloCanalMandato('email_loopback')).not.toBe('E-mail');
  });

  it('usa classes de pílula existentes para cada faixa de estado', () => {
    expect(classeEstadoMandato('ativo')).toBe('pilula-ok');
    expect(classeEstadoMandato('proposto')).toBe('pilula-coord');
    expect(classeEstadoMandato('pausado')).toBe('pilula-warn');
    expect(classeEstadoMandato('desconhecido')).toBe('pilula-sutil');
    expect(classeEstadoIntencao('falhou')).toBe('pilula-erro');
    expect(classeEstadoIntencao('aceito')).toBe('pilula-ok');
  });
});

describe('transicoesDisponiveis', () => {
  it('espelha a máquina do servidor para habilitar só o que é decidível', () => {
    expect(transicoesDisponiveis('proposto')).toEqual(['aprovar', 'revogar']);
    expect(transicoesDisponiveis('ativo')).toEqual(['pausar', 'revogar']);
    expect(transicoesDisponiveis('pausado')).toEqual(['retomar', 'revogar']);
    expect(transicoesDisponiveis('revogado')).toEqual([]);
    expect(transicoesDisponiveis('concluido')).toEqual([]);
  });
});

describe('motivos e decisões', () => {
  it('traduz motivos internos e divide lista separada por vírgula', () => {
    expect(rotuloMotivoDecisao('caso_fora_do_escopo')).toBe('caso fora do escopo');
    expect(rotuloMotivoDecisao('limite_efeitos')).toBe('teto de efeitos atingido');
    expect(rotuloMotivos('fora_da_janela,vigencia_nao_iniciada')).toBe(
      'fora da janela autorizada, vigência ainda não iniciada',
    );
  });

  it('mantém texto livre e código desconhecido legíveis', () => {
    expect(rotuloMotivoDecisao('motivo_livre')).toBe('motivo livre');
    expect(rotuloMotivoDecisao('SMTP recusou')).toBe('SMTP recusou');
    expect(rotuloMotivos(null)).toBe('');
  });

  it('rotula tipo de decisão, transição e ator', () => {
    expect(rotuloTipoDecisao('permitir')).toBe('Permitida');
    expect(rotuloTipoDecisao('propor_ampliacao')).toBe('Ampliação proposta');
    expect(rotuloTransicao('aprovar')).toBe('Aprovação');
    expect(rotuloAtor('solicitante_workspace')).toBe('proposta do workspace');
  });
});

describe('avisoModoExecucao', () => {
  it('só avisa fora do modo durável e sem maquiar', () => {
    expect(avisoModoExecucao('duravel')).toBeNull();
    expect(avisoModoExecucao(undefined)).toBeNull();
    expect(avisoModoExecucao('local_degradado')).toContain('degradado');
    expect(avisoModoExecucao('sem_executor')).toContain('Sem executor');
  });
});

describe('resolução de nomes', () => {
  const resolucao = montarResolucaoNomes(
    [pedido('PED-1', 'Krona Eletrônicos'), pedido('PED-SEM-NOME', null)],
    [caso('PED-1:c1', 'PED-1'), caso('PED-1:c2', 'PED-1')],
    [contato('Marina Express', ' marina@Loopback.test '), contato('Sem nome', '   ')],
  );

  it('resolve emitente do pedido, título do caso e nome do contato', () => {
    expect(nomePedido(resolucao, 'PED-1')).toBe('Krona Eletrônicos');
    expect(tituloCasoResolvido(resolucao, 'PED-1:c1')).toBe('Pedido sem atualização além do limite');
    const c = contatoResolvido(resolucao, 'marina@loopback.test');
    expect(c.nome).toBe('Marina Express');
    expect(c.endereco).toBe('marina@loopback.test');
  });

  it('cai em fallback curto e honesto quando a API não tem nome', () => {
    expect(nomePedido(resolucao, 'PED-SEM-NOME')).toBe('Pedido PED-SEM-NOME');
    expect(nomePedido(resolucao, 'PED-AUSENTE-DE-TUDO')).toBe('Pedido PED-…E-TUDO');
    expect(tituloCasoResolvido(resolucao, 'PED-9:c9')).toBe('Caso PED-9:c9');
    expect(contatoResolvido(resolucao, 'desconhecido@loopback.test').nome).toBeNull();
    expect(contatoResolvido(RESOLUCAO_VAZIA, 'x@loopback.test').nome).toBeNull();
  });
});

describe('destinatarioDeDemonstracao', () => {
  it('aceita só os domínios controlados do transporte simulado', () => {
    expect(destinatarioDeDemonstracao('a@loopback.test')).toBe(true);
    expect(destinatarioDeDemonstracao('a@x.loopback.test')).toBe(true);
    expect(destinatarioDeDemonstracao('a@example.test')).toBe(true);
    expect(destinatarioDeDemonstracao('pessoa@gmail.com')).toBe(false);
  });
});

describe('sugerirAlvos', () => {
  it('sugere duas tuplas do mesmo pedido com destinatários de demonstração', () => {
    const casos = [caso('P:c1', 'P'), caso('P:c2', 'P'), caso('Q:c1', 'Q')];
    const contatos = [contato('Um', 'um@loopback.test'), contato('Dois', 'dois@loopback.test')];

    const sugestao = sugerirAlvos(casos, contatos);

    expect(sugestao).toEqual([
      { pedidoId: 'P', casoId: 'P:c1', destinatario: 'um@loopback.test' },
      { pedidoId: 'P', casoId: 'P:c2', destinatario: 'dois@loopback.test' },
    ]);
  });

  it('prioriza casos da sessão e reutiliza o primeiro destinatário se faltar', () => {
    const casos = [
      caso('SEED:c1', 'SEED'),
      caso('SEED:c2', 'SEED'),
      caso('P:c1', 'P', true),
      caso('P:c2', 'P', true),
    ];
    const sugestao = sugerirAlvos(casos, [contato('Um', 'um@loopback.test')]);

    expect(sugestao?.[0]?.pedidoId).toBe('P');
    expect(sugestao?.[1]?.destinatario).toBe('um@loopback.test');
  });

  it('não sugere sem dois casos no mesmo pedido ou sem destinatário controlado', () => {
    expect(sugerirAlvos([caso('P:c1', 'P'), caso('Q:c1', 'Q')], [contato('Um', 'um@loopback.test')])).toBeNull();
    expect(sugerirAlvos([caso('P:c1', 'P'), caso('P:c2', 'P')], [contato('Real', 'pessoa@provedor.com.br')])).toBeNull();
    expect(sugerirAlvos([caso('P:c1', 'P'), caso('P:c2', 'P')], [])).toBeNull();
  });

  it('ignora caso resolvido e contato marcado para não contato pela IA', () => {
    const resolvido = { ...caso('P:c1', 'P'), status: 'resolvido' as const };
    expect(sugerirAlvos([resolvido, caso('P:c2', 'P')], [contato('Um', 'um@loopback.test')])).toBeNull();
    const bloqueado = { ...contato('Um', 'um@loopback.test'), naoContatarIa: true };
    expect(sugerirAlvos([caso('P:c1', 'P'), caso('P:c2', 'P')], [bloqueado])).toBeNull();
  });
});
