// Conversa no WhatsApp (spec 0027): validacao do turno, estado na porta
// de config, o motor (sempre responde, rajada, serie, travas, limites,
// encerramento e varredura) e o fecho no store sobre PGlite. Fixtures
// sinteticas (A7): o agente e falso, nunca bate na rede.

import { describe, expect, it } from 'vitest';
import { createLiteDb } from '../../server/db.js';
import { portaEvidenciasDoStore, fimDaConversa } from '../../server/portas-operador.js';
import { LedgerStore } from '../../server/store.js';
import type { Evento } from '../../shared/model.js';
import { falhaClaude, type ClienteClaude } from '../agente/claude.js';
import { montarRoteiro, type RoteiroPlano } from '../roteiro.js';
import {
  criarConversasWhatsapp,
  concluirConversaNoStore,
  fraseEncerramento,
  portaConversasDoKV,
  transcricaoConversa,
  validarTurno,
  variaveisConversa,
  AVISO_INTERVALO_MS,
  AVISO_SEM_CONVERSA,
  INATIVIDADE_MS,
  ABANDONO_MS,
  MAX_RESPOSTAS_AGENTE,
  type ConversaWhatsapp,
  type PortaKV,
} from './conversa-whatsapp.js';
import { textoWhatsapp } from './whatsapp.js';

const CHAVE_NF = '35260211222333000181550010000048211000004821';
const DESTINO = '+5511900000000';
const OUTRO = '+5511900001111';

const roteiro = (destino = DESTINO): RoteiroPlano =>
  montarRoteiro({
    canal: 'whatsapp',
    chaveNota: CHAVE_NF,
    motivo: 'divergencia',
    contato: { nome: 'Transportadora Teste', destino },
    empresa: 'Embarcador Teste',
    pessoa: 'Maria do rastreio',
  });

const kv = (): PortaKV => {
  const m = new Map<string, unknown>();
  return { ler: async (k) => m.get(k) ?? null, gravar: async (k, v) => void (v === null ? m.delete(k) : m.set(k, v)) };
};

const clienteDe = (saida: Record<string, unknown> | null, disponivel = true): ClienteClaude => ({
  disponibilidade: disponivel ? { disponivel: true, modelo: 'teste' } : { disponivel: false, motivo: 'sem_chave' },
  gerarEstruturado: async () => (saida === null ? falhaClaude('indisponivel', 'sem_chave') : { ok: true, valor: saida, modelo: 'teste' }),
});

const RESPOSTA_ABERTA = { resposta: 'Obrigada! Só mais uma dúvida: qual a previsão?', encerrar: false, resultado: 'em_andamento' };

function montar(o: { saida?: Record<string, unknown> | null; disponivel?: boolean; pode?: boolean; permitidos?: string[]; fila?: Record<string, unknown>[] } = {}) {
  const enviadas: string[] = [];
  const concluidas: Array<{ chave: string; resultado: string }> = [];
  let ms = 1_000_000;
  const conversas = portaConversasDoKV(kv());
  const fila = [...(o.fila ?? [o.saida === undefined ? RESPOSTA_ABERTA : o.saida])];
  const cliente = clienteDe(null, o.disponivel);
  if (o.disponivel !== false) cliente.gerarEstruturado = async () => {
    const v = fila.length > 1 ? fila.shift()! : fila[0];
    return v === null || v === undefined ? falhaClaude('indisponivel', 'falha') : { ok: true, valor: v, modelo: 'teste' };
  };
  const motor = criarConversasWhatsapp({
    conversas,
    cliente,
    responder: () => async (_d, texto) => (enviadas.push(texto), { idExterno: `wa-${enviadas.length}` }),
    podeResponder: async () => o.pode ?? true,
    destinosPermitidos: () => o.permitidos ?? [DESTINO],
    concluir: async (c, resultado) => void concluidas.push({ chave: c.chave, resultado }),
    agora: () => ms,
    rajadaMs: 5,
  });
  return { motor, enviadas, concluidas, conversas, andar: (n: number) => void (ms += n) };
}

const abrir = (h: ReturnType<typeof montar>, destino = DESTINO, chave = 'c1') =>
  h.motor.abrir({ chave, workspace: 'ws', pedidoId: CHAVE_NF, casoId: `${CHAVE_NF}:3`, roteiro: roteiro(destino) });

describe('validarTurno', () => {
  it('aceita a saida certa e forca encerrar quando o resultado e final', () => {
    const ok = validarTurno({ resposta: 'Entendi, obrigada!', encerrar: false, resultado: 'respondida' });
    expect(ok).toEqual({ ok: true, turno: { resposta: 'Entendi, obrigada!', encerrar: true, resultado: 'respondida' } });
  });
  it('recusa forma errada, resposta vazia, longa demais e resultado fora da lista', () => {
    expect(validarTurno({ resposta: 'x', encerrar: true }).ok).toBe(false);
    expect(validarTurno({ resposta: '', encerrar: true, resultado: 'respondida' }).ok).toBe(false);
    expect(validarTurno({ resposta: 'x'.repeat(601), encerrar: true, resultado: 'respondida' }).ok).toBe(false);
    expect(validarTurno({ resposta: 'x', encerrar: true, resultado: 'tchau' }).ok).toBe(false);
  });
  it('compromisso na resposta vira trava, nao sai', () => {
    expect(validarTurno({ resposta: 'Prometo que resolvemos até sexta.', encerrar: false, resultado: 'em_andamento' })).toEqual({ ok: false, motivo: 'trava' });
  });
});

describe('porta de conversas (operador_config)', () => {
  it('abrir/ler/fechar e o ponteiro do destino', async () => {
    const p = portaConversasDoKV(kv());
    const c: ConversaWhatsapp = { versao: 1, chave: 'c1', workspace: 'ws', pedidoId: CHAVE_NF, casoId: `${CHAVE_NF}:3`, destino: DESTINO, variaveis: variaveisConversa(roteiro()), falas: [], abertaMs: 1, atualizadaMs: 1 };
    await p.abrir(c);
    expect(await p.ler('c1')).toEqual(c);
    expect(await p.chaveDoDestino(DESTINO)).toBe('c1');
    expect(await p.abertas()).toEqual(['c1']);
    await p.fechar(c);
    expect(await p.ler('c1')).toBeNull();
    expect(await p.chaveDoDestino(DESTINO)).toBeNull();
    expect(await p.abertas()).toEqual([]);
  });
  it('uma conversa por destino: a nova substitui a anterior', async () => {
    const p = portaConversasDoKV(kv());
    const base: Omit<ConversaWhatsapp, 'chave'> = { versao: 1, workspace: 'ws', pedidoId: CHAVE_NF, casoId: 'c', destino: DESTINO, variaveis: variaveisConversa(roteiro()), falas: [], abertaMs: 1, atualizadaMs: 1 };
    await p.abrir({ ...base, chave: 'velha' });
    await p.abrir({ ...base, chave: 'nova' });
    expect(await p.ler('velha')).toBeNull();
    expect(await p.chaveDoDestino(DESTINO)).toBe('nova');
    expect(await p.abertas()).toEqual(['nova']);
  });
});

describe('motor', () => {
  it('abre com a mensagem do roteiro como primeira fala do agente', async () => {
    const h = montar();
    await abrir(h);
    const c = await h.conversas.ler('c1');
    expect(c?.falas).toEqual([{ quem: 'agente', texto: textoWhatsapp(roteiro()), ms: 1_000_000 }]);
    expect(await h.conversas.chaveDoDestino(DESTINO)).toBe('c1');
  });

  it('abrir de novo a mesma chave nao zera a conversa em andamento', async () => {
    const h = montar();
    await abrir(h);
    await h.motor.receber({ de: DESTINO, texto: 'oi' });
    await h.motor.ocioso();
    await abrir(h); // mesmo contato_aceito visto de novo (restart)
    expect((await h.conversas.ler('c1'))?.falas).toHaveLength(3);
  });

  it('numero sem conversa nao entra mas ganha o aviso; com conversa entra e ganha resposta', async () => {
    const h = montar();
    expect(await h.motor.receber({ de: DESTINO, texto: 'oi' })).toBe(false);
    await abrir(h);
    expect(await h.motor.receber({ de: OUTRO, texto: 'oi' })).toBe(false);
    expect(await h.motor.receber({ de: '5511900000000', texto: '  saiu para entrega  ' })).toBe(true);
    await h.motor.ocioso();
    expect(h.enviadas).toEqual([AVISO_SEM_CONVERSA, AVISO_SEM_CONVERSA, RESPOSTA_ABERTA.resposta]);
    const c = await h.conversas.ler('c1');
    expect(c?.falas.map((f) => f.quem)).toEqual(['agente', 'transportadora', 'agente']);
    expect(c?.falas[1]!.texto).toBe('saiu para entrega');
  });

  it('rajada vira um turno so', async () => {
    const h = montar();
    await abrir(h);
    await h.motor.receber({ de: DESTINO, texto: 'parte um' });
    await h.motor.receber({ de: DESTINO, texto: 'parte dois' });
    await h.motor.ocioso();
    expect(h.enviadas).toHaveLength(1);
    const c = await h.conversas.ler('c1');
    expect(c?.falas.filter((f) => f.quem === 'transportadora')).toHaveLength(2);
  });

  it('encerrar=true fecha a conversa depois de responder', async () => {
    const h = montar({ saida: { resposta: 'Perfeito, obrigada!', encerrar: true, resultado: 'respondida' } });
    await abrir(h);
    await h.motor.receber({ de: DESTINO, texto: 'entregue hoje' });
    await h.motor.ocioso();
    expect(h.enviadas).toEqual(['Perfeito, obrigada!']);
    expect(h.concluidas).toEqual([{ chave: 'c1', resultado: 'respondida' }]);
    expect(await h.conversas.ler('c1')).toBeNull();
  });

  it('agente fora, saida invalida e trava: frase padrao e encerra', async () => {
    for (const saida of [null, { errado: 1 }, { resposta: 'vamos pagar o frete', encerrar: false, resultado: 'em_andamento' }]) {
      const h = montar({ saida: saida as Record<string, unknown> });
      await abrir(h);
      await h.motor.receber({ de: DESTINO, texto: 'oi' });
      await h.motor.ocioso();
      expect(h.enviadas).toEqual([fraseEncerramento(variaveisConversa(roteiro()))]);
      expect(h.concluidas).toHaveLength(1);
      expect(await h.conversas.ler('c1')).toBeNull();
    }
    const semChave = montar({ disponivel: false });
    await abrir(semChave);
    await semChave.motor.receber({ de: DESTINO, texto: 'oi' });
    await semChave.motor.ocioso();
    expect(semChave.enviadas).toEqual([fraseEncerramento(variaveisConversa(roteiro()))]);
    expect(semChave.concluidas[0]!.resultado).toBe('agente_indisponivel');
  });

  it('teto de respostas: a ultima e sempre de encerramento', async () => {
    const h = montar(); // sempre em_andamento: o teto forca o fim
    await abrir(h);
    for (let i = 0; i < MAX_RESPOSTAS_AGENTE; i++) {
      await h.motor.receber({ de: DESTINO, texto: `m${i}` });
      await h.motor.ocioso();
    }
    expect(h.enviadas).toHaveLength(MAX_RESPOSTAS_AGENTE);
    expect(h.enviadas.at(-1)).toBe(fraseEncerramento(variaveisConversa(roteiro())));
    expect(h.concluidas).toEqual([{ chave: 'c1', resultado: 'limite' }]);
  });

  it('kill switch e destino removido encerram sem enviar', async () => {
    const ks = montar({ pode: false });
    await abrir(ks);
    await ks.motor.receber({ de: DESTINO, texto: 'oi' });
    await ks.motor.ocioso();
    expect(ks.enviadas).toEqual([]);
    expect(ks.concluidas[0]!.resultado).toBe('kill_switch');

    const fora = montar({ permitidos: [OUTRO] });
    await abrir(fora);
    await fora.motor.receber({ de: DESTINO, texto: 'oi' });
    await fora.motor.ocioso();
    expect(fora.enviadas).toEqual([]);
    expect(fora.concluidas[0]!.resultado).toBe('destino_nao_permitido');
  });

  it('varredura: inatividade encerra, abandono descarta sem evento', async () => {
    const h = montar();
    await abrir(h);
    await h.motor.receber({ de: DESTINO, texto: 'oi' });
    await h.motor.ocioso();
    h.andar(INATIVIDADE_MS + 1);
    await h.motor.varrer();
    expect(h.concluidas).toEqual([{ chave: 'c1', resultado: 'inativa' }]);

    await abrir(h, DESTINO, 'c2'); // nunca respondeu
    h.andar(ABANDONO_MS + 1);
    await h.motor.varrer();
    expect(await h.conversas.ler('c2')).toBeNull();
    expect(h.concluidas).toHaveLength(1); // sem evento no silencio total
  });

  it('fala sem resposta (restart no meio da rajada, socket fora) e respondida na varredura', async () => {
    const h = montar();
    await abrir(h);
    // Outro processo gravou a fala e caiu antes do turno: o estado tem a
    // fala da transportadora por ultimo e este motor nao tem timer dela.
    const c = (await h.conversas.ler('c1'))!;
    c.falas.push({ quem: 'transportadora', texto: 'saiu hoje', ms: 1_000_000 });
    await h.conversas.gravar(c);
    h.andar(10_000);
    await h.motor.varrer();
    expect(h.enviadas).toEqual([RESPOSTA_ABERTA.resposta]);
    expect((await h.conversas.ler('c1'))?.falas.at(-1)?.quem).toBe('agente');
  });

  it('socket fora no turno: adia e a varredura responde quando volta', async () => {
    let fora = true;
    const enviadas: string[] = [];
    let ms = 1_000_000;
    const conversas = portaConversasDoKV(kv());
    const motor = criarConversasWhatsapp({
      conversas,
      cliente: clienteDe(RESPOSTA_ABERTA),
      responder: () => (fora ? null : async (_d, t) => (enviadas.push(t), { idExterno: 'x' })),
      podeResponder: async () => true,
      destinosPermitidos: () => [DESTINO],
      concluir: async () => {},
      agora: () => ms,
      rajadaMs: 5,
    });
    await motor.abrir({ chave: 'c1', workspace: 'ws', pedidoId: CHAVE_NF, casoId: 'c', roteiro: roteiro() });
    await motor.receber({ de: DESTINO, texto: 'oi' });
    await motor.ocioso();
    expect(enviadas).toEqual([]);
    fora = false;
    ms += 60_000;
    await motor.varrer();
    expect(enviadas).toEqual([RESPOSTA_ABERTA.resposta]);
  });

  it('aviso sem conversa: um por numero a cada 24h, melhor esforco', async () => {
    const h = montar();
    expect(await h.motor.receber({ de: DESTINO, texto: 'oi' })).toBe(false);
    expect(await h.motor.receber({ de: DESTINO, texto: 'oi de novo' })).toBe(false);
    expect(await h.motor.receber({ de: OUTRO, texto: 'oi' })).toBe(false);
    expect(h.enviadas).toEqual([AVISO_SEM_CONVERSA, AVISO_SEM_CONVERSA]);
    h.andar(AVISO_INTERVALO_MS + 1);
    expect(await h.motor.receber({ de: DESTINO, texto: 'oi' })).toBe(false);
    expect(h.enviadas).toHaveLength(3);
    // Conversa aberta para o numero: o aviso nao sai, a fala entra.
    await abrir(h);
    expect(await h.motor.receber({ de: DESTINO, texto: 'agora dentro' })).toBe(true);
    await h.motor.ocioso();
    expect(h.enviadas.at(-1)).toBe(RESPOSTA_ABERTA.resposta);
  });

  it('aviso sem conversa: limite persiste na porta kv e envio falho nao marca', async () => {
    const enviadas: string[] = [];
    let ms = 1_000_000;
    let fora = true;
    const avisos = kv();
    const motor = criarConversasWhatsapp({
      conversas: portaConversasDoKV(kv()),
      cliente: clienteDe(RESPOSTA_ABERTA),
      responder: () => (fora ? null : async (_d, t) => (enviadas.push(t), { idExterno: 'x' })),
      podeResponder: async () => true,
      destinosPermitidos: () => [DESTINO],
      avisos,
      concluir: async () => {},
      agora: () => ms,
      rajadaMs: 5,
    });
    // Motor fora: nada sai e o numero nao fica marcado.
    await motor.receber({ de: DESTINO, texto: 'oi' });
    fora = false;
    await motor.receber({ de: DESTINO, texto: 'oi' });
    expect(enviadas).toEqual([AVISO_SEM_CONVERSA]);
    // Segundo processo com o mesmo kv: o limite sobrevive ao restart.
    const outro = criarConversasWhatsapp({
      conversas: portaConversasDoKV(kv()),
      cliente: clienteDe(RESPOSTA_ABERTA),
      responder: () => async (_d, t) => (enviadas.push(t), { idExterno: 'y' }),
      podeResponder: async () => true,
      destinosPermitidos: () => [DESTINO],
      avisos,
      concluir: async () => {},
      agora: () => ms,
    });
    await outro.receber({ de: DESTINO, texto: 'oi' });
    expect(enviadas).toHaveLength(1);
    ms += AVISO_INTERVALO_MS + 1;
    await outro.receber({ de: DESTINO, texto: 'oi' });
    expect(enviadas).toHaveLength(2);
  });

  it('transcricao rotula os lados', async () => {
    const h = montar();
    await abrir(h);
    await h.motor.receber({ de: DESTINO, texto: 'foi entregue' });
    await h.motor.ocioso();
    const c = (await h.conversas.ler('c1'))!;
    expect(transcricaoConversa(c)).toBe(`Agente: ${textoWhatsapp(roteiro())}\nTransportadora: foi entregue\nAgente: ${RESPOSTA_ABERTA.resposta}`);
  });
});

describe('fimDaConversa (RF9)', () => {
  const ev = (tipo: Evento['tipo'], payload: Record<string, unknown>, ts = '2026-11-29T13:00:00.000Z'): Evento =>
    ({ tipo, payload, ts, pedidoId: CHAVE_NF, seq: 1, workspaceId: 'ws' }) as unknown as Evento;
  const aceito = ev('contato_aceito', { casoId: 'caso1', chave: 'c1', canal: 'whatsapp' });

  it('sem aceite whatsapp, nada muda', async () => {
    expect(await fimDaConversa([ev('contato_aceito', { casoId: 'caso1', chave: 'c1', canal: 'email' })], 'caso1', async () => null)).toEqual({});
  });
  it('conversa aberta com fala da transportadora: fluxo espera', async () => {
    const estado = { falas: [{ quem: 'agente' }, { quem: 'transportadora' }] };
    expect(await fimDaConversa([aceito], 'caso1', async () => estado)).toEqual({ fimContatoMs: null });
  });
  it('conversa aberta sem fala dela: prazo corre como hoje', async () => {
    expect(await fimDaConversa([aceito], 'caso1', async () => ({ falas: [{ quem: 'agente' }] }))).toEqual({});
    expect(await fimDaConversa([aceito], 'caso1', async () => null)).toEqual({});
  });
  it('conversa_concluida marca fim e resultado', async () => {
    const fim = ev('conversa_concluida', { casoId: 'caso1', chave: 'c1', canal: 'whatsapp', resultado: 'respondida' }, '2026-11-29T13:30:00.000Z');
    expect(await fimDaConversa([aceito, fim], 'caso1', async () => null)).toEqual({
      fimContatoMs: Date.parse('2026-11-29T13:30:00.000Z'),
      resultadoContato: 'respondida',
    });
  });
});

describe('concluirConversaNoStore (RF7)', () => {
  const WS = 'ws-conversa';
  async function storeNova() {
    const db = await createLiteDb();
    const store = new LedgerStore(db, WS);
    await store.init();
    await store.append(CHAVE_NF, 'nfe', { fonte: 'nfe', campos: { status: 'emitida' }, dados: {} });
    return store;
  }
  const conversaCom = (falas: ConversaWhatsapp['falas']): ConversaWhatsapp => ({
    versao: 1, chave: 'c1', workspace: WS, pedidoId: CHAVE_NF, casoId: `${CHAVE_NF}:3`, destino: DESTINO,
    variaveis: variaveisConversa(roteiro()), falas, abertaMs: 1, atualizadaMs: 2,
  });

  it('grava evento sem texto nem telefone, evidencia, revisao e acorda o fluxo', async () => {
    const raiz = await storeNova();
    const eventos: Evento[] = [];
    let acordado = '';
    const concluir = concluirConversaNoStore({
      raiz,
      evidencias: portaEvidenciasDoStore(raiz),
      extracao: clienteDe(null),
      aoEvento: (e) => void eventos.push(e),
      acordarPedido: async (_ws, pedidoId) => void (acordado = pedidoId),
      hoje: () => '2026-11-29',
      agora: () => Date.UTC(2026, 10, 29),
    });
    const c = conversaCom([
      { quem: 'agente', texto: textoWhatsapp(roteiro()), ms: 1 },
      { quem: 'transportadora', texto: 'saiu para entrega hoje', ms: 2 },
      { quem: 'agente', texto: 'Obrigada, confirmado!', ms: 3 },
    ]);
    await concluir(c, 'respondida');

    const gravado = eventos.find((e) => e.tipo === 'conversa_concluida');
    expect(gravado?.payload).toMatchObject({ casoId: c.casoId, chave: 'c1', canal: 'whatsapp', resultado: 'respondida', mensagensAgente: 2, mensagensTransportadora: 1 });
    expect(String(gravado?.payload['hashTranscricao'])).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(gravado?.payload)).not.toContain('saiu para entrega');

    const itens = await raiz.listarRevisao();
    expect(itens).toHaveLength(1);
    expect(itens[0]!.payload).toMatchObject({ pedidoId: CHAVE_NF, fonte: 'whatsapp_transportadora', docTipo: 'status_declarado' });
    expect(acordado).toBe(CHAVE_NF);
    expect(eventos.some((e) => e.tipo === 'contato_optout')).toBe(false);
  });

  it('optout grava contato_optout; silencio total nao gera evidencia nem revisao', async () => {
    const raiz = await storeNova();
    const eventos: Evento[] = [];
    const concluir = concluirConversaNoStore({
      raiz,
      evidencias: portaEvidenciasDoStore(raiz),
      extracao: clienteDe(null),
      aoEvento: (e) => void eventos.push(e),
      acordarPedido: async () => void 0,
      hoje: () => '2026-11-29',
    });
    const falada = conversaCom([
      { quem: 'agente', texto: 'oi', ms: 1 },
      { quem: 'transportadora', texto: 'para de mandar mensagem', ms: 2 },
    ]);
    await concluir(falada, 'optout');
    expect(eventos.find((e) => e.tipo === 'contato_optout')?.payload).toMatchObject({ casoId: falada.casoId, canal: 'whatsapp' });

    const muda = conversaCom([{ quem: 'agente', texto: 'oi', ms: 1 }]);
    await concluir(muda, 'inativa');
    const fim = eventos.filter((e) => e.tipo === 'conversa_concluida').at(-1);
    expect(fim?.payload['hashTranscricao']).toBeUndefined();
    expect(await raiz.listarRevisao()).toHaveLength(1); // so a do optout anterior
  });
});
