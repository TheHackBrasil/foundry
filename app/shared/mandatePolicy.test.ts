import { describe, expect, it } from 'vitest';
import { estadoAoTransicionar, hashDefinicaoMandato, validarDefinicaoMandato, type DefinicaoMandato } from './mandate.js';
import { avaliarMandato, planejarOrdensDoMandato, type OrdemEfeitoMandato } from './mandatePolicy.js';

export function definicaoMandatoTeste(inicio = '2026-01-01T00:00:00.000Z', fim = '2099-01-01T00:00:00.000Z'): DefinicaoMandato {
  const bruta = {
    versaoSchema: 1,
    objetivo: 'Acompanhar status de dois casos locais',
    escopo: {
      pedidos: ['pedido-local-1', 'pedido-local-2'],
      casos: ['caso-local-1', 'caso-local-2'],
      destinatarios: ['parceiro1@loopback.test', 'parceiro2@loopback.test'],
      alvos: [
        { pedidoId: 'pedido-local-1', casoId: 'caso-local-1', destinatario: 'parceiro1@loopback.test' },
        { pedidoId: 'pedido-local-2', casoId: 'caso-local-2', destinatario: 'parceiro2@loopback.test' },
      ],
    },
    acoes: ['solicitar_status'],
    canais: ['email_loopback'],
    regraDestinatarios: { tipo: 'destinatarios_explicitos' },
    vigencia: { iniciaEm: inicio, expiraEm: fim },
    limites: { maxEfeitos: 2, maxTentativasPorEfeito: 1, tetoCustoBrl: 1 },
    parada: { pararEmPrimeiroBloqueio: true },
  };
  const r = validarDefinicaoMandato(bruta);
  if (!r.ok) throw new Error(`fixture inválida: ${r.erros.join(',')}`);
  return r.definicao;
}

function ordem(alvo = 1): OrdemEfeitoMandato {
  return {
    acao: 'solicitar_status',
    canal: 'email_loopback',
    pedidoId: `pedido-local-${alvo}`,
    casoId: `caso-local-${alvo}`,
    destinatario: `parceiro${alvo}@loopback.test`,
    custoEstimadoBrl: 0.01,
    tentativa: 1,
  };
}

describe('schema e transições do mandato', () => {
  it('aceita definição explícita e hash estável', () => {
    const d = definicaoMandatoTeste();
    expect(hashDefinicaoMandato(d)).toBe(hashDefinicaoMandato({ ...d, escopo: { ...d.escopo, alvos: [...d.escopo.alvos] } }));
  });

  it('recusa escopo omitido, ação desconhecida e destinatário não controlado', () => {
    const valido = definicaoMandatoTeste();
    expect(validarDefinicaoMandato({ ...valido, escopo: { ...valido.escopo, pedidos: [] } }).ok).toBe(false);
    expect(validarDefinicaoMandato({ ...valido, acoes: ['enviar_qualquer_coisa'] }).ok).toBe(false);
    const ruim = structuredClone(valido);
    ruim.escopo.destinatarios = ['pessoa@empresa-real.com'];
    ruim.escopo.alvos[0]!.destinatario = 'pessoa@empresa-real.com';
    const r = validarDefinicaoMandato(ruim);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erros).toContain('destinatario_nao_controlado');
  });

  it('máquina de estados não sai de terminal nem pula aprovação', () => {
    expect(estadoAoTransicionar('proposto', 'aprovar')).toBe('ativo');
    expect(estadoAoTransicionar('proposto', 'concluir')).toBeNull();
    expect(estadoAoTransicionar('revogado', 'retomar')).toBeNull();
    expect(estadoAoTransicionar('concluido', 'revogar')).toBeNull();
  });
});

describe('decisão determinística do mandato', () => {
  const uso = { efeitosReservadosOuIniciados: 0, custoReservadoBrl: 0 };
  const agora = Date.parse('2026-06-01T15:00:00.000Z');

  it('permite ordem coberta e planeja os dois passos aprovados', () => {
    const d = definicaoMandatoTeste();
    expect(avaliarMandato({ definicao: d, estado: 'ativo', uso, ordem: ordem(), agoraMs: agora }).tipo).toBe('permitir');
    expect(planejarOrdensDoMandato(d, 0.01)).toHaveLength(2);
  });

  it('propõe ampliação fora do escopo sem autorizar efeito', () => {
    const d = definicaoMandatoTeste();
    const r = avaliarMandato({ definicao: d, estado: 'ativo', uso, ordem: { ...ordem(), destinatario: 'outro@loopback.test' }, agoraMs: agora });
    expect(r.tipo).toBe('propor_ampliacao');
    expect(r.motivos).toContain('destinatario_fora_da_regra');
  });

  it('bloqueia revogado, expirado e limite de efeitos', () => {
    const d = definicaoMandatoTeste();
    expect(avaliarMandato({ definicao: d, estado: 'revogado', uso, ordem: ordem(), agoraMs: agora }).motivos).toContain('mandato_revogado');
    expect(avaliarMandato({ definicao: d, estado: 'ativo', uso, ordem: ordem(), agoraMs: Date.parse('2100-01-01T00:00:00.000Z') }).motivos).toContain('mandato_expirado');
    const r = avaliarMandato({ definicao: d, estado: 'ativo', uso: { efeitosReservadosOuIniciados: 2, custoReservadoBrl: 0.02 }, ordem: ordem(), agoraMs: agora });
    expect(r.tipo).toBe('bloquear');
    expect(r.motivos).toContain('limite_efeitos');
  });

  it('aguarda vigência futura e janela fechada com retomarEm determinístico', () => {
    const futura = definicaoMandatoTeste('2026-06-02T00:00:00.000Z');
    const r = avaliarMandato({ definicao: futura, estado: 'ativo', uso, ordem: ordem(), agoraMs: agora });
    expect(r).toMatchObject({ tipo: 'aguardar', motivos: ['vigencia_nao_iniciada'], retomarEm: '2026-06-02T00:00:00.000Z' });
    const comJanela = definicaoMandatoTeste();
    comJanela.limites.janela = { inicioHora: 9, fimHora: 18, todosOsDias: true };
    const noite = Date.parse('2026-06-02T03:00:00.000Z');
    const w = avaliarMandato({ definicao: comJanela, estado: 'ativo', uso, ordem: ordem(), agoraMs: noite });
    expect(w.tipo).toBe('aguardar');
    if (w.tipo === 'aguardar') expect(Date.parse(w.retomarEm)).toBeGreaterThan(noite);
  });
});
