// Cenario interativo da demonstracao (spec 0020, T021 a T023). O passo a
// passo usa portas reais da app nas bordas: cobranca SMTP no sink loopback,
// parser .eml real, pipeline de resposta real, fila de revisao real e
// projecao de casos real. Os doubles ficam na borda e sao declarados: a
// transportadora sintetica e o extrator deterministico anti-LLM.

import { createLiteDb, type Db } from '../server/db.js';
import { verificarWorkspace } from '../server/pendencia.js';
import { ingerir } from '../server/pipeline.js';
import { CanalSSE } from '../server/sse.js';
import type { SmtpConfig } from '../server/smtp.js';
import { LedgerStore } from '../server/store.js';
import type { ItemRevisao } from '../shared/model.js';
import { criarAdaptadorEmail, type AdaptadorEmailTeste } from './adaptadores.js';
import { criarCenario, type Cenario } from './cenarios.js';
import { extratorDeterministicoDemo } from './extrator-demo.js';
import { HORA_MS } from './dominio.js';
import {
  analisarNamespaceDemo,
  criarControladorNamespacesDemo,
  criarNamespaceDemo,
  ROTULO_SINTETICO_DEMO,
  type EstadoNamespaceDemo,
} from './namespace-demo.js';
import { criarPortasDemonstracao, type PortasDemonstracao } from './portas-demo.js';
import { usoRelogioDemo, type UsoRelogioDemo } from './relogio-demo.js';
import { criarServidorSmtp, type ServidorSmtp } from './servidor-smtp.js';

export const PEDIDO_DEMO_INTERATIVA = '35261111111111000111550010000000011000000019';

export type EtapaDemo =
  | 'cobranca'
  | 'resposta_insuficiente'
  | 'retorno_prometido'
  | 'revisao'
  | 'conclusao';

const ORDEM_ETAPAS: readonly EtapaDemo[] = [
  'cobranca',
  'resposta_insuficiente',
  'retorno_prometido',
  'revisao',
  'conclusao',
];

const TITULOS: Record<EtapaDemo, string> = {
  cobranca: 'Enviar cobrança sintética pelo SMTP local',
  resposta_insuficiente: 'Receber promessa sem posição e abrir revisão',
  retorno_prometido: 'Avançar o relógio da demo e receber o retorno',
  revisao: 'Descartar a promessa superada e aprovar a posição recebida',
  conclusao: 'Conferir cobrança respondida e caso concluído',
};

export interface ResultadoEtapaDemo {
  etapa: EtapaDemo;
  ok: boolean;
  resumo: string;
  evidencias: Record<string, unknown>;
  sintetico: true;
  rotulo: typeof ROTULO_SINTETICO_DEMO;
  relogio?: UsoRelogioDemo;
}

export interface EstadoDemoInterativa {
  namespace: string;
  seed: string;
  pedidoId: string;
  etapaAtual: EtapaDemo | null;
  concluida: boolean;
  passos: ResultadoEtapaDemo[];
  sintetico: true;
  rotulo: typeof ROTULO_SINTETICO_DEMO;
}

export interface DemonstracaoInterativa {
  estado(): EstadoDemoInterativa;
  proximaAcao(): { etapa: EtapaDemo; titulo: string } | null;
  executarProxima(): Promise<ResultadoEtapaDemo | null>;
  encerrar(): Promise<void>;
  readonly cenario: Cenario;
  readonly portas: PortasDemonstracao;
  readonly smtp: ServidorSmtp;
  readonly email: AdaptadorEmailTeste;
  namespaceEstado(): EstadoNamespaceDemo;
}

function camposDoItem(item: ItemRevisao): Record<string, unknown> {
  const campos = item.payload['campos'];
  return typeof campos === 'object' && campos !== null ? (campos as Record<string, unknown>) : {};
}

function ehPromessaSemCampos(item: ItemRevisao): boolean {
  const campos = camposDoItem(item);
  return Object.values(campos).every((v) => v === undefined || v === null);
}

export async function criarDemonstracaoInterativa(o: {
  seed: string;
  namespace?: string;
  db?: Db;
  fatorRelogio?: number;
  pedidoId?: string;
  // API server-side compartilha um sink loopback entre sessoes demo. Sem ele,
  // a CLI cria e fecha um sink exclusivo como antes.
  smtpExterno?: ServidorSmtp;
}): Promise<DemonstracaoInterativa> {
  const namespace = o.namespace ?? criarNamespaceDemo(o.seed);
  const controleNamespace = criarControladorNamespacesDemo();
  controleNamespace.adotar(namespace);
  const analise = analisarNamespaceDemo(namespace);
  if (!analise.valido) {
    throw new RangeError(`namespace demo invalido: ${analise.motivos.join(', ')}`);
  }
  const pedidoId = o.pedidoId ?? PEDIDO_DEMO_INTERATIVA;
  const db = o.db ?? (await createLiteDb());
  const dbProprio = o.db === undefined;
  const store = new LedgerStore(db, namespace);
  await store.init();
  const canal = new CanalSSE();
  const cenario = criarCenario('retorno_prometido', {
    seed: o.seed,
    namespace,
    t0Iso: new Date().toISOString(),
  });
  const dominio = cenario.transportadora.dominio;
  const previsao = dominio.fato.previsaoIso;
  if (!previsao) throw new Error('cenario retorno_prometido sem previsao fisica');

  // Planilha sintetica local. A previsao e a mesma que a transportadora
  // aprendera depois: a conclusao prova fechamento, nao uma divergencia.
  const [ano, mes, dia] = previsao.split('-');
  const csv = `chave_nf,data_prevista,status\n${pedidoId},${dia}/${mes}/${ano},em_transito`;
  await ingerir(store, canal, 'carteira-demo.csv', Buffer.from(csv, 'utf8'));
  controleNamespace.consumir(namespace, 'documentos');
  await store.upsertContato({
    parte: 'transportadora',
    nome: 'Ops Transportadora Sintetica',
    canal: 'email',
    destino: 'ops@transp-sim.dev',
    fonte: 'manual',
  });

  const smtp = o.smtpExterno ?? (await criarServidorSmtp({ porta: 0 }));
  const smtpProprio = o.smtpExterno === undefined;
  const smtpCfg: SmtpConfig = {
    host: '127.0.0.1',
    port: smtp.porta(),
    from: 'sistema@forseti.local',
    dominio: 'forseti.local',
    timeoutMs: 5_000,
  };
  const email = criarAdaptadorEmail({ transportadora: cenario.transportadora, remetente: cenario.remetente });
  const portas = criarPortasDemonstracao({
    store,
    canal,
    smtpCfg,
    depsResposta: { extrator: extratorDeterministicoDemo },
  });

  // Documento velho abre somente sem_atualizacao: a previsao ainda esta no
  // futuro, entao nao nasce entrega_sem_confirmacao nem divergencia.
  const pendenciasAbertas = await verificarWorkspace(store, canal, new Date(Date.now() + 3 * HORA_MS), { horasSemAtualizacao: 1 });
  if (pendenciasAbertas > 0) controleNamespace.consumir(namespace, 'eventos', pendenciasAbertas);

  const passos: ResultadoEtapaDemo[] = [];
  let indice = 0;
  let cobrancaId: number | null = null;
  let messageIdCobranca: string | null = null;
  let fechado = false;

  // Com o sink SMTP compartilhado da API, a ultima mensagem pode ser de outra
  // sessao demo. O envelope certo e o da thread gravada na cobranca.
  const envelopeDaCobranca = () => {
    if (!messageIdCobranca) return undefined;
    return smtp.recebidas.find((env) => env.raw.toString('utf8').includes(messageIdCobranca!));
  };

  const estado = (): EstadoDemoInterativa => ({
    namespace,
    seed: o.seed,
    pedidoId,
    etapaAtual: ORDEM_ETAPAS[indice] ?? null,
    concluida: indice >= ORDEM_ETAPAS.length,
    passos: [...passos],
    sintetico: true,
    rotulo: ROTULO_SINTETICO_DEMO,
  });

  const registrar = (r: ResultadoEtapaDemo): ResultadoEtapaDemo => {
    controleNamespace.consumir(namespace, 'passos');
    passos.push(r);
    indice += 1;
    return r;
  };

  const executar: Record<EtapaDemo, () => Promise<ResultadoEtapaDemo>> = {
    async cobranca() {
      const envio = await portas.cobranca.enviar(pedidoId);
      cobrancaId = envio.cobrancaId;
      messageIdCobranca = envio.messageId ?? null;
      const envelope = envelopeDaCobranca();
      const ok = envio.ok && envelope !== undefined;
      return registrar({
        etapa: 'cobranca',
        ok,
        resumo: ok
          ? 'Cobrança enviada ao sink SMTP local da transportadora sintética.'
          : `Cobrança não saiu: ${envio.motivo ?? ' envelope ausente'}`,
        evidencias: {
          cobrancaId: envio.cobrancaId,
          messageId: envio.messageId ?? null,
          envelopeSmtp: envelope ? { de: envelope.de, para: envelope.para } : null,
        },
        sintetico: true,
        rotulo: ROTULO_SINTETICO_DEMO,
      });
    },

    async resposta_insuficiente() {
      const envelope = envelopeDaCobranca();
      if (!envelope) throw new Error('sem cobranca capturada no SMTP local');
      const resp = await email.responderCobranca(envelope);
      if (!resp) throw new Error('persona retorno_prometido ficou em silencio inesperadamente');
      const processada = await portas.resposta.processarEml(resp.raw);
      const pendentes = await portas.revisao.pendentes();
      const promessa = pendentes.find(ehPromessaSemCampos);
      const eventos = await portas.projecao.eventos(pedidoId);
      const classe = eventos.at(-1)?.tipo === 'resposta_cobranca'
        ? (eventos.at(-1)?.payload as { classe?: unknown }).classe
        : undefined;
      const ok = processada.aceita && promessa !== undefined && classe === 'retorno_prometido';
      return registrar({
        etapa: 'resposta_insuficiente',
        ok,
        resumo: ok
          ? 'A resposta prometeu retorno, não trouxe posição e ficou pendente de revisão.'
          : 'A resposta insuficiente não produziu a revisão esperada.',
        evidencias: {
          messageId: resp.messageId,
          revisaoPromessaId: promessa?.id ?? null,
          classe: classe ?? null,
          camposDaPromessa: promessa ? Object.keys(camposDoItem(promessa)).filter((k) => camposDoItem(promessa)[k] !== undefined) : null,
        },
        sintetico: true,
        rotulo: ROTULO_SINTETICO_DEMO,
      });
    },

    async retorno_prometido() {
      const avancoMs = 13 * HORA_MS;
      dominio.avancar(avancoMs);
      const relogio = usoRelogioDemo(avancoMs, o.fatorRelogio ?? 10_000);
      const envelope = envelopeDaCobranca();
      if (!envelope) throw new Error('sem thread de cobranca para o retorno');
      const resp = await email.responderCobranca(envelope);
      if (!resp) throw new Error('retorno prometido nao foi composto');
      const processada = await portas.resposta.processarEml(resp.raw);
      const previsaoLivro = dominio.conhecimento.previsaoIso;
      const pendentes = await portas.revisao.pendentes();
      const declaracao = pendentes.find((item) => camposDoItem(item)['previsaoEntrega'] === previsaoLivro);
      const ok = processada.aceita && declaracao !== undefined;
      return registrar({
        etapa: 'retorno_prometido',
        ok,
        resumo: ok
          ? 'Depois do avanço visível do relógio, a transportadora retornou com a posição na mesma thread.'
          : 'O retorno não chegou com a previsão do livro de conhecimento.',
        evidencias: {
          messageId: resp.messageId,
          revisaoDeclaracaoId: declaracao?.id ?? null,
          previsaoDeclarada: previsaoLivro,
        },
        sintetico: true,
        rotulo: ROTULO_SINTETICO_DEMO,
        relogio,
      });
    },

    async revisao() {
      const pendentesAntes = await portas.revisao.pendentes();
      const promessa = pendentesAntes.find(ehPromessaSemCampos);
      const previsaoLivro = dominio.conhecimento.previsaoIso;
      const declaracao = pendentesAntes.find((item) => camposDoItem(item)['previsaoEntrega'] === previsaoLivro);
      if (!declaracao) throw new Error('revisao da declaracao de retorno nao encontrada');
      const descartada = promessa ? await portas.revisao.descartar(promessa.id) : true;
      const aprovados = await portas.revisao.aprovar(declaracao.id);
      const eventos = await portas.projecao.eventos(pedidoId);
      const ok = descartada && aprovados !== null && eventos.some((ev) => ev.tipo === 'status_declarado');
      return registrar({
        etapa: 'revisao',
        ok,
        resumo: ok
          ? 'A promessa superada foi descartada e a posição recebida foi aprovada na revisão.'
          : 'A revisão não gravou a declaração esperada.',
        evidencias: {
          revisaoPromessaDescartada: promessa?.id ?? null,
          revisaoDeclaracaoAprovada: declaracao.id,
          eventosAprovacao: aprovados?.map((ev) => ev.tipo) ?? [],
        },
        sintetico: true,
        rotulo: ROTULO_SINTETICO_DEMO,
      });
    },

    async conclusao() {
      if (cobrancaId === null) throw new Error('cobranca da demo nao identificada');
      const cobranca = await portas.cobranca.cobrancaPorId(cobrancaId);
      const casos = await portas.projecao.casos(pedidoId);
      const pendentes = await portas.revisao.pendentes();
      const eventos = await portas.projecao.eventos(pedidoId);
      const fechamentos = eventos.filter((ev) => ev.tipo === 'caso_resolvido');
      const ok =
        cobranca?.status === 'respondida' &&
        casos.length > 0 &&
        casos.every((caso) => caso.status === 'resolvido') &&
        pendentes.length === 0;
      return registrar({
        etapa: 'conclusao',
        ok,
        resumo: ok
          ? 'Cobrança respondida, revisão zerada e caso de atualização concluído pelo motor.'
          : 'A conclusão ficou incompleta; veja cobrança, casos e revisão nas evidências.',
        evidencias: {
          cobrancaStatus: cobranca?.status ?? null,
          casos: casos.map((caso) => ({ id: caso.id, motivo: caso.pendencia?.motivo ?? caso.origem, status: caso.status })),
          revisoesPendentes: pendentes.map((item) => item.id),
          fechamentos: fechamentos.map((ev) => ev.payload),
        },
        sintetico: true,
        rotulo: ROTULO_SINTETICO_DEMO,
      });
    },
  };

  return {
    cenario,
    portas,
    smtp,
    email,
    estado,
    namespaceEstado() {
      const estadoNs = controleNamespace.estado(namespace);
      if (!estadoNs) throw new Error('estado de namespace demo ausente');
      return estadoNs;
    },
    proximaAcao() {
      const etapa = ORDEM_ETAPAS[indice];
      return etapa ? { etapa, titulo: TITULOS[etapa] } : null;
    },
    async executarProxima() {
      const etapa = ORDEM_ETAPAS[indice];
      if (!etapa) return null;
      return executar[etapa]();
    },
    async encerrar() {
      if (fechado) return;
      fechado = true;
      if (smtpProprio) await smtp.encerrar();
      if (dbProprio) await db.close();
    },
  };
}
