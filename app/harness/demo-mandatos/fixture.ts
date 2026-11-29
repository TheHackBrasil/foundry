// Fixture sintetica do ensaio de mandatos autonomos (brief demo-ensaio,
// spec 0024). A fonte unica dos dados e manifesto.json, versionado nesta
// pasta; este modulo monta os artefatos derivados (CSV do pedido e as duas
// definicoes de mandato) a partir dele e do relogio da execucao. Nada aqui
// toca rede, banco ou disco alem da leitura do proprio manifesto.

import { readFileSync } from 'node:fs';
import type { DefinicaoMandato } from '../../shared/mandate.js';

export interface ContatoFixture {
  parte: string;
  nome: string;
  canal: string;
  destino: string;
}

export interface ManifestoDemo {
  nome: string;
  versao: number;
  fixture: {
    seedDemo: string;
    pedidoId: string;
    documento: { nome: string; cabecalhoCsv: string; status: string; previsaoOffsetDias: number };
    contatos: ContatoFixture[];
    pendenciasEsperadas: string[];
    narrativa: string;
  };
  mandato: {
    versaoSchema: 1;
    objetivo: string;
    acoes: string[];
    canais: string[];
    regraDestinatarios: { tipo: 'destinatarios_explicitos' };
    horasVigencia: number;
    limites: { maxEfeitos: number; maxTentativasPorEfeito: number; tetoCustoBrl: number };
    parada: { pararEmPrimeiroBloqueio: boolean };
  };
  mandatoPausa: {
    objetivo: string;
    segundosAteInicio: number;
    horasVigencia: number;
    limites: { maxEfeitos: number; maxTentativasPorEfeito: number; tetoCustoBrl: number };
  };
  env: Record<string, string>;
}

export interface CasosFixture {
  semAtualizacao: string;
  entregaSemConfirmacao: string;
}

export function lerManifesto(): ManifestoDemo {
  const url = new URL('./manifesto.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as ManifestoDemo;
}

export function dataPrevisao(agora: Date, offsetDias: number): string {
  return new Date(agora.getTime() + offsetDias * 86_400_000).toISOString().slice(0, 10);
}

export function csvDoPedido(manifesto: ManifestoDemo, agora: Date): string {
  const { pedidoId, documento } = manifesto.fixture;
  const linha = [pedidoId, dataPrevisao(agora, documento.previsaoOffsetDias), documento.status].join(',');
  return `${documento.cabecalhoCsv}\n${linha}\n`;
}

function baseMandato(
  manifesto: ManifestoDemo,
  objetivo: string,
  alvos: Array<{ pedidoId: string; casoId: string; destinatario: string }>,
  iniciaEm: string,
  expiraEm: string,
  limites: ManifestoDemo['mandato']['limites'],
): DefinicaoMandato {
  return {
    versaoSchema: manifesto.mandato.versaoSchema,
    objetivo,
    escopo: {
      pedidos: [...new Set(alvos.map((a) => a.pedidoId))],
      casos: [...new Set(alvos.map((a) => a.casoId))],
      destinatarios: [...new Set(alvos.map((a) => a.destinatario))],
      alvos,
    },
    acoes: [...manifesto.mandato.acoes],
    canais: [...manifesto.mandato.canais],
    regraDestinatarios: manifesto.mandato.regraDestinatarios,
    vigencia: { iniciaEm, expiraEm },
    limites: { ...limites },
    parada: { ...manifesto.mandato.parada },
  } as DefinicaoMandato;
}

// Mandato 1 do ensaio: duas tuplas exatas aprovadas, uma por caso. Aprovado
// uma vez, cobre os dois pedidos de status sem nova intervencao.
export function definicaoMandatoPrincipal(manifesto: ManifestoDemo, casos: CasosFixture, agora: Date): DefinicaoMandato {
  const [transportadora, fornecedor] = manifesto.fixture.contatos;
  const alvos = [
    { pedidoId: manifesto.fixture.pedidoId, casoId: casos.semAtualizacao, destinatario: transportadora!.destino },
    { pedidoId: manifesto.fixture.pedidoId, casoId: casos.entregaSemConfirmacao, destinatario: fornecedor!.destino },
  ];
  const iniciaEm = new Date(agora.getTime() - 60_000).toISOString();
  const expiraEm = new Date(agora.getTime() + manifesto.mandato.horasVigencia * 3_600_000).toISOString();
  return baseMandato(manifesto, manifesto.mandato.objetivo, alvos, iniciaEm, expiraEm, manifesto.mandato.limites);
}

// Mandato 2 do ensaio: vigencia futura, para pausa/retomada/revogacao sem
// nenhum efeito. Dois alvos em casos distintos (a politica recusa dois alvos
// no mesmo caso): o primeiro repete o alvo 1 do mandato principal e vai
// deduplicar contra o efeito ja aceito; o segundo e uma tupla nova que vai
// aguardar a vigencia. O escopo declara alem disso o segundo contato, sem
// aprovar as tuplas cruzadas: uma delas e o alvo do teste de bloqueio de
// escopo (combinacao_fora_do_escopo).
export function definicaoMandatoPausa(manifesto: ManifestoDemo, casos: CasosFixture, agora: Date): DefinicaoMandato {
  const [transportadora, fornecedor] = manifesto.fixture.contatos;
  const pedidoId = manifesto.fixture.pedidoId;
  const definicao = baseMandato(
    manifesto,
    manifesto.mandatoPausa.objetivo,
    [
      { pedidoId, casoId: casos.semAtualizacao, destinatario: transportadora!.destino },
      { pedidoId, casoId: casos.entregaSemConfirmacao, destinatario: transportadora!.destino },
    ],
    new Date(agora.getTime() + manifesto.mandatoPausa.segundosAteInicio * 1_000).toISOString(),
    new Date(agora.getTime() + manifesto.mandatoPausa.segundosAteInicio * 1_000 + manifesto.mandatoPausa.horasVigencia * 3_600_000).toISOString(),
    manifesto.mandatoPausa.limites,
  );
  // O escopo declara tudo que a combinacao cruzada de teste vai usar, sem
  // aprovar a tupla: casos e destinatarios dos dois lados.
  definicao.escopo.casos = [casos.semAtualizacao, casos.entregaSemConfirmacao];
  definicao.escopo.destinatarios = [transportadora!.destino, fornecedor!.destino];
  return definicao;
}

// Tupla usada pelo ensaio para provar bloqueio de escopo no mandato 2:
// pedido, caso e destinatario todos declarados, combinacao nao aprovada.
export function alvoForaDoEscopo(manifesto: ManifestoDemo, casos: CasosFixture): { pedidoId: string; casoId: string; destinatario: string } {
  const [, fornecedor] = manifesto.fixture.contatos;
  return { pedidoId: manifesto.fixture.pedidoId, casoId: casos.semAtualizacao, destinatario: fornecedor!.destino };
}
