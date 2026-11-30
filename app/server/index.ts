// API Fastify (spec 0004): ingest, pedidos, audit, SSE, simulate, anchor, revisao.
// Sessao: cookie foundry_ws isola o workspace do visitante (regulamento 6.9);
// WORKSPACE_SEED e o conteudo compartilhado, gravado so por seed.ts e IMAP. Pela
// API a seed e somente leitura (P-010).

import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { OutgoingHttpHeaders } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { simularHipotese } from '../shared/divergence.js';
import { raizMerkle } from '../shared/merkle.js';
import { propagarTodas } from '../shared/rules.js';
import {
  CAMPOS_VIGIADOS,
  PARTES,
  type CamposObservados,
  type CampoVigiado,
  type EventoStreamMandato,
  type MandatoParseado,
  type Notificacao,
  type Parte,
  type ProjecaoPedido,
  type RespostaMandato,
  type ResultadoAgente,
  type TurnoConversa,
  type ViewSpecV2,
} from '../shared/model.js';
import { projetar } from '../shared/projection.js';
import { validarCorrecaoExtracao } from '../shared/correcaoExtracao.js';
import { metricasDosCasos, projetarCasos, tokenDoCaso } from '../shared/casos.js';
import { projetarExcecoes } from '../shared/excecoes.js';
import { estimarCusto } from '../shared/custo.js';
import { analisarNamespaceDemo, ehWorkspaceDemonstracao, origemWorkspace } from '../shared/namespaces.js';
import { montarComprovante } from '../shared/comprovante.js';
import type { Caso } from '../shared/model.js';
import { executarAgente } from './agente/motor.js';
import { ancorar, configAncoraDoEnv } from './anchor.js';
import { configDoEnv, inteiroDoEnv, type ConfigServidor } from './config.js';
import { listarAgenda, validarContato } from './contatos.js';
import { registrarRotaControle } from './controle.js';
import { mimeDocumentoEvidencia } from './evidencia-mime.js';
import { createDb, type Db } from './db.js';
import { imapConfigDoEnv, iniciarPolling } from './ingest/imap.js';
import { ErroLlm, llmConfigDoEnv } from './llm.js';
import {
  ErroMandato,
  executarMandato,
  interpretarMandato,
  normalizarFiltros,
  normalizarValorHipotese,
  type ResultadoExecucao,
} from './mandatos.js';
import { notificarTarefa } from './nvoip.js';
import { ErroParser, aprovarRevisao, avisarOperador, decidirComprovanteRevisao, ingerir, ouvirSinaisOperador, responderImap } from './pipeline.js';
import { assuntoECorpo, configCobrancaDoEnv, dentroDaJanela, enviarCobranca } from './cobranca.js';
import { DemoService, registrarRotasDemo } from './demo.js';
import { DemoStore } from './demo-store.js';
import { configPendenciaDoEnv, detectarPendencias, iniciarTickPendencias } from './pendencia.js';
import { assumirCasosPendentes, configOperadorDoEnv, registrarOperador, type AlvoOperador, type ModuloOperador } from '../operador/index.js';
import { criarCanalEmail } from '../operador/canais/email.js';
import { clienteLLMDoEnv } from '../operador/agente/provedores.js';
import { decidirProximaAcao, type ContextoDecisao } from '../operador/agente/decisor.js';
import { calcularMemoria, TIPOS_MEMORIA } from '../operador/memoria.js';
import { extrairDeclaracaoEmail } from '../operador/agente/extracao.js';
import { ConfigBackoffice, registrarRotasBackoffice } from './backoffice.js';
import {
  calcularResumo,
  emitirExcecao,
  inicioDoDiaSaoPaulo,
  MOTIVOS_ESCALADA,
  ouvirExcecoes,
  textoAvisoExcecao,
  textoResumoDiario,
  TIPOS_RESUMO,
} from './resumo.js';
import { criarRemetente, smtpConfigDoEnv } from './smtp.js';
import { efeitoBloqueado, efeitoImediatoOperador, portaDedupeWebhookDoStore, portaEvidenciasDoStore, portasDoServidor, portasWebhookDoStore, programarRetornoOperador } from './portas-operador.js';
import type { PortasFluxo } from '../operador/fluxo/caso.js';
import { registrarWebhooksEntrada } from './rotas-webhooks.js';
import {
  aoFimDaLigacaoRetell,
  CAMINHO_WEBHOOK_RETELL,
  configRetellDoEnv,
  configWebhookRetell,
  criarCanalLigacaoRetell,
  sincronizarWebhookRetell,
} from '../operador/canais/voz/retell.js';
import { configWhatsappDoEnv, criarCanalWhatsappCloud, criarResponderWhatsappMeta } from '../operador/canais/whatsapp.js';
import { configWhatsappTwilioDoEnv, criarCanalWhatsappTwilio, criarResponderWhatsappTwilio } from '../operador/canais/whatsapp-twilio.js';
import { criarConversasWhatsapp, concluirConversaNoStore, portaConversasDoKV, type ResponderWhatsapp } from '../operador/canais/conversa-whatsapp.js';
import {
  CHAVE_SESSAO_WA_BAILEYS,
  configWhatsappBaileysDoEnv,
  criarCanalWhatsappBaileys,
  iniciarSocketBaileys,
  type SocketBaileys,
} from '../operador/canais/whatsapp-baileys.js';
import {
  efeitoWhatsapp,
  registrarWebhookWhatsapp,
  webhookWhatsappDoEnv,
  workspacesWhatsappDoEnv,
} from './rotas-webhook-whatsapp.js';
import { registrarWebhookTwilio, webhookTwilioDoEnv } from './rotas-webhook-twilio.js';
import { lerRoteiroGuardado } from '../operador/roteiro.js';
import { registrarRotaWebhook, tokensEntradaDoTexto } from '../operador/webhooks.js';
import { acionarCaso, registrarRotasOperador } from './rotas-operador.js';
import { registrarRotasMandatos } from './mandateRoutes.js';
import { EffectExecutorMandato } from './effectExecutor.js';
import { destinatarioLocalControlado } from '../shared/mandate.js';
import { custoAutoritativoBrl, type OrdemEfeitoMandato } from '../shared/mandatePolicy.js';
import { MandateStore } from './mandateStore.js';
import { registrarRotasValor } from './rotas-valor.js';
import { ValorStore } from './valor-store.js';
import { ehProcessoPrincipal } from './processo.js';
import { ErroRequisicao, GuardaEspaco, JanelaFixa, mensagens } from './protecao.js';
import { carregarSeed } from './seed.js';
import { CanalSSE } from './sse.js';
import { LedgerStore } from './store.js';
import { comporViewSpecV2, comporViewSpecV2Deterministico, gerarViewSpec, viewSpecPadrao } from './viewspec.js';

const AQUI = dirname(fileURLToPath(import.meta.url));

declare module 'fastify' {
  interface FastifyRequest {
    workspace: string;
  }
}

const COOKIE_WS = 'foundry_ws';
const REGEX_WS = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BuildOpts {
  // Testes fixam o workspace sem precisar de cookie; producao nunca usa.
  workspacePadrao?: string;
  // Modo local (WORKSPACE_LOCAL no .env): todo navegador da propria maquina
  // cai no mesmo workspace, para quem testa sozinho. So vale para conexao de
  // loopback sem cabecalho de proxy: quem chega pelo tunel (cloudflared manda
  // cf-connecting-ip) ou por outro host continua com o workspace do cookie.
  workspaceLocal?: string;
  // Padrao: configDoEnv(process.env). Testes injetam limites pequenos.
  config?: ConfigServidor;
  // Modulo do operador ja montado (testes das rotas); sem ele, o servidor
  // registra o operador do env, desligado sem OPERADOR_ATIVO=1.
  operador?: AlvoOperador;
  // Cliente do decisor da rota consultiva (spec 0032, RF4). Padrao: o
  // cliente LLM do env; testes injetam um falso sem rede.
  decisorCliente?: import('../operador/agente/claude.js').ClienteClaude;
  // Portas do fluxo para a rota de canais do caso (testes injetam falsas);
  // sem ela a rota le o que o registrador do operador montou, quando ha.
  portasFluxo?: () => PortasFluxo | null;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const CABECALHOS_PROXY = ['cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'forwarded'];

export function ehLocalDireto(req: { socket: { remoteAddress?: string | undefined }; headers: Record<string, unknown> }): boolean {
  return LOOPBACK.has(req.socket.remoteAddress ?? '') && CABECALHOS_PROXY.every((h) => req.headers[h] === undefined);
}

function dataIsoParaUtcMs(valor: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const ms = Date.UTC(ano, mes - 1, dia);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return ms;
}

function calcularAtrasoDias(proj: ProjecaoPedido): number | null {
  const porFonte = new Map<string, number>();
  for (const v of proj.versoes) {
    const prev = v.campos.previsaoEntrega;
    if (!prev) continue;
    const ms = dataIsoParaUtcMs(prev);
    if (ms !== null) porFonte.set(v.fonte, ms);
  }
  const datas = [...porFonte.values()];
  if (datas.length < 2) return null;
  return Math.round((Math.max(...datas) - Math.min(...datas)) / 86_400_000);
}

function validarCorpoMandato(body: { texto?: unknown; pedidoId?: unknown } | undefined): { texto: string; pedidoId?: string } {
  const bruto = body?.texto;
  if (typeof bruto !== 'string' || !bruto.trim()) {
    throw new ErroRequisicao(400, 'texto é obrigatório');
  }
  const texto = bruto.trim();
  if (texto.length > 1_000) throw new ErroRequisicao(400, 'texto é longo demais');
  const pidBruto = body?.pedidoId;
  if (pidBruto !== undefined && pidBruto !== null && typeof pidBruto !== 'string') {
    throw new ErroRequisicao(400, 'pedidoId inválido');
  }
  if (typeof pidBruto === 'string' && pidBruto.length > 120) {
    throw new ErroRequisicao(400, 'pedidoId é longo demais');
  }
  const pedidoId = typeof pidBruto === 'string' && pidBruto.trim() ? pidBruto.trim() : undefined;
  return pedidoId ? { texto, pedidoId } : { texto };
}

// Corpo do stream conversacional (spec 0009): 'comando' e o nome do campo,
// 'texto' segue aceito como alias do contrato anterior. historico traz os
// ultimos turnos da conversa; o servidor saneia formato, teto e tamanho —
// nada dele e persistido.
function validarCorpoConversa(
  body: { comando?: unknown; texto?: unknown; pedidoId?: unknown; historico?: unknown } | undefined,
): { texto: string; pedidoId?: string; historico?: TurnoConversa[] } {
  const bruto = body?.comando ?? body?.texto;
  if (typeof bruto !== 'string' || !bruto.trim()) {
    throw new ErroRequisicao(400, 'comando é obrigatório');
  }
  const texto = bruto.trim();
  if (texto.length > 1_000) throw new ErroRequisicao(400, 'texto é longo demais');
  const pidBruto = body?.pedidoId;
  if (pidBruto !== undefined && pidBruto !== null && typeof pidBruto !== 'string') {
    throw new ErroRequisicao(400, 'pedidoId inválido');
  }
  if (typeof pidBruto === 'string' && pidBruto.length > 120) {
    throw new ErroRequisicao(400, 'pedidoId é longo demais');
  }
  const pedidoId = typeof pidBruto === 'string' && pidBruto.trim() ? pidBruto.trim() : undefined;
  const histBruto = body?.historico;
  if (histBruto !== undefined && !Array.isArray(histBruto)) {
    throw new ErroRequisicao(400, 'historico inválido');
  }
  const historico = Array.isArray(histBruto)
    ? (histBruto as Array<Record<string, unknown>>)
        .filter(
          (t) =>
            typeof t === 'object' &&
            t !== null &&
            (t['papel'] === 'usuario' || t['papel'] === 'assistente') &&
            typeof t['texto'] === 'string' &&
            (t['texto'] as string).trim() !== '',
        )
        .slice(-20)
        .map((t) => ({ papel: t['papel'] as TurnoConversa['papel'], texto: (t['texto'] as string).trim() }))
    : undefined;
  return {
    texto,
    ...(pedidoId ? { pedidoId } : {}),
    ...(historico && historico.length > 0 ? { historico } : {}),
  };
}

// Erro 4xx do Fastify ou dos plugins vira mensagem em portugues; o texto
// original fica no log.
function mensagem4xx(err: FastifyError): string {
  switch (err.code) {
    case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
      return 'Tipo de conteúdo não suportado: envie o arquivo como multipart/form-data ou JSON.';
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
      return 'Corpo JSON vazio.';
    case 'FST_FILES_LIMIT':
    case 'FST_PARTS_LIMIT':
    case 'FST_FIELDS_LIMIT':
      return 'Envie um arquivo por vez.';
    case 'FST_INVALID_MULTIPART_CONTENT_TYPE':
      return 'Formulário multipart inválido.';
    default:
      return err instanceof SyntaxError || /JSON/i.test(err.message) ? 'Corpo JSON inválido.' : 'Requisição inválida.';
  }
}

export async function buildServer(dbInjetado?: Db, opts: BuildOpts = {}) {
  const cfg = opts.config ?? configDoEnv();
  const { seedWs, limites } = cfg;
  const app = Fastify({ logger: true });

  // Atras do proxy da hospedagem o socket e o do proxy; o IP do visitante vem
  // no cabecalho que o proxy sobrescreve (CLIENT_IP_HEADER).
  const ipDoCliente = (req: FastifyRequest): string => {
    if (cfg.ipHeader) {
      const bruto = req.headers[cfg.ipHeader];
      const valor = (Array.isArray(bruto) ? bruto[0] : bruto)?.split(',')[0]?.trim();
      if (valor) return valor;
    }
    return req.ip;
  };

  // Sem CORS_ORIGIN nenhum cabecalho CORS sai, e o navegador so deixa a propria
  // origem ler a API. O cookie da sessao exige credenciais, entao nunca "*".
  if (cfg.corsOrigens.length > 0) {
    await app.register(cors, { origin: cfg.corsOrigens, credentials: true });
  }
  await app.register(multipart, {
    limits: { fileSize: limites.bytesPorArquivo, files: 1, fields: 4, fieldSize: 1024, parts: 5 },
  });
  // Por rota (global: false): so escrita, ancora e revisao contam; leitura,
  // stream e healthcheck ficam livres.
  await app.register(rateLimit, {
    global: false,
    keyGenerator: ipDoCliente,
    errorResponseBuilder: (req, ctx) =>
      new ErroRequisicao(
        429,
        req.routeOptions.url === '/api/anchor'
          ? mensagens.muitasAncoras(Math.ceil(ctx.ttl / 1000))
          : mensagens.muitasEscritas(Math.ceil(ctx.ttl / 1000)),
      ),
  });

  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (err instanceof ErroRequisicao) return reply.code(err.status).send({ erro: err.message });
    if (err instanceof ErroParser) return reply.code(422).send({ erro: err.message, tipo: 'parser' });
    const status = typeof err.statusCode === 'number' ? err.statusCode : 500;
    if (status === 413 && !['FST_FILES_LIMIT', 'FST_PARTS_LIMIT', 'FST_FIELDS_LIMIT'].includes(err.code)) {
      return reply.code(413).send({ erro: mensagens.arquivoGrande(limites.bytesPorArquivo) });
    }
    if (status >= 400 && status < 500) {
      req.log.info({ err }, 'requisicao recusada');
      return reply.code(status).send({ erro: mensagem4xx(err) });
    }
    // 5xx: o detalhe (SQL, caminho, pilha) fica no log, nunca na resposta publica.
    req.log.error({ err }, 'erro interno');
    return reply.code(500).send({ erro: 'Erro interno do servidor. Tente de novo em instantes.' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ erro: 'Rota não encontrada.' }));

  const db = dbInjetado ?? (await createDb());
  const store = new LedgerStore(db, seedWs, seedWs);
  await store.init();
  const valorStore = new ValorStore(db, seedWs);
  await valorStore.init();
  const mandateStore = new MandateStore(db, seedWs);
  await mandateStore.init();
  const demoStore = new DemoStore(db);
  await demoStore.init();
  const demoService = new DemoService(db, demoStore);
  // Backoffice (/#/admin): numeros liberados e aprovacao sem senha, no banco
  // e por cima do env. Le uma vez no boot; muda pela rota de admin.
  const opEnv = configOperadorDoEnv();
  const backoffice = new ConfigBackoffice(
    (process.env['OPERADOR_DESTINOS_PERMITIDOS'] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    process.env['OPERADOR_APROVACAO_ABERTA']?.trim() === '1',
    {
      prazoEmailMin: Math.round(opEnv.prazos.emailH * 60),
      prazoWhatsappMin: Math.round(opEnv.prazos.whatsappH * 60),
      validadeAprovacaoMin: opEnv.prazos.aprovacaoValidadeMin,
      tentativasDia: opEnv.politica.tentativasPorDestinoDia,
      tetoCasoBrl: opEnv.politica.tetoCasoBrl,
      tetoDiaBrl: opEnv.politica.tetoDiaBrl,
      janelaInicio: opEnv.politica.janela.inicioHora,
      janelaFim: opEnv.politica.janela.fimHora,
      janelaTodosDias: false,
      nivelAutonomia: opEnv.politica.nivelAutonomia ?? 2,
      horaResumo: ((h) => (Number.isInteger(h) && h >= 0 && h <= 23 ? h : 18))(Number(process.env['OPERADOR_HORA_RESUMO'] ?? 18)),
      emailAnalista: (process.env['OPERADOR_EMAIL_ANALISTA'] ?? '').trim().toLowerCase(),
    },
  );
  await backoffice.carregar(store);
  const canal = new CanalSSE(seedWs, cfg.sse);
  const guarda = new GuardaEspaco(db, limites.bytesBanco, (e) =>
    app.log.error({ err: e }, 'guarda de espaco: falha ao medir o banco'),
  );
  const pdfs = new JanelaFixa(cfg.rateLimit.pdfsPor10Min, 10 * 60_000);
  const mandatosJanela = new JanelaFixa(cfg.rateLimit.mandatosPor10Min, 10 * 60_000);
  const viewSpecJanela = new JanelaFixa(cfg.rateLimit.viewspecPor10Min, 10 * 60_000);
  const sessoesNovas = new JanelaFixa(cfg.rateLimit.sessoesNovasPor10Min, 10 * 60_000);
  const limiteEscrita = { rateLimit: { max: cfg.rateLimit.escritasPorMinuto, timeWindow: 60_000, groupId: 'escrita' } };
  const limiteAncora = { rateLimit: { max: cfg.rateLimit.ancorasPor10Min, timeWindow: 10 * 60_000, groupId: 'ancora' } };
  // Base64 cresce 4/3; a folga cobre o resto do JSON. Acima disso o Fastify
  // responde 413 antes de montar o corpo na memoria.
  const corpoJsonMax = Math.ceil((limites.bytesPorArquivo * 4) / 3) + 64 * 1024;

  // Sessao: workspace vem so do cookie emitido pelo servidor, nunca do body.
  // UUID operacional vale pelo formato; namespace demo vale pelo formato estrito
  // e pelo registro de sessao criado pelo servidor. Um namespace apenas bem
  // formado ou forjado cai numa sessao UUID nova, nunca vira workspace valido.
  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    const caminho = req.url.split('?')[0];
    if (caminho === '/api/health' || caminho === '/api/demo/estado') return; // leitura operacional: sem sessao
    const cookie = req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE_WS}=([^;]+)`))?.[1];
    const uuidValido = cookie !== undefined && REGEX_WS.test(cookie) && cookie !== seedWs;
    const demoValido = cookie !== undefined &&
      analisarNamespaceDemo(cookie).valido &&
      (await demoStore.sessaoCriada(cookie));
    const valido = uuidValido || demoValido;
    const local = opts.workspaceLocal && ehLocalDireto(req) ? opts.workspaceLocal : undefined;
    const ws = local ?? (valido ? cookie : (opts.workspacePadrao ?? randomUUID()));
    req.workspace = ws;
    const criaSessaoDemo = req.method === 'POST' && req.url.split('?')[0] === '/api/demo/sessoes';
    if (cookie !== ws && !criaSessaoDemo) {
      const https = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0]?.trim() === 'https';
      reply.header('set-cookie', `${COOKIE_WS}=${ws}; Path=/; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}`);
    }
  });

  // Toda escrita pela API passa aqui com o workspace que ela alteraria.
  const exigirGravavel = (ws: string, acao: string): void => {
    if (ws === seedWs) throw new ErroRequisicao(403, mensagens.seedSomenteLeitura(acao));
  };

  // Store do pedido: sessao do chamador ou workspace dono do pedido (seed).
  async function storeDoPedido(sessao: LedgerStore, pedidoId: string): Promise<LedgerStore | null> {
    const dono = await sessao.wsDoPedido(pedidoId);
    return dono === null ? null : store.paraWorkspace(dono);
  }

  // Compoe ViewSpecV2 deterministico enriquecido com o resumo ja produzido
  // por executarMandato (zero chamada LLM extra).
  async function montarViewSpecDoMandato(
    sessao: LedgerStore,
    texto: string,
    mandato: MandatoParseado,
    exec: ResultadoExecucao,
  ): Promise<ViewSpecV2 | undefined> {
    const alvoPrincipal = exec.alvos[0];
    if (!alvoPrincipal) return undefined;
    const s = await storeDoPedido(sessao, alvoPrincipal);
    if (!s) return undefined;
    const proj = projetar(await s.eventosDoPedido(alvoPrincipal));
    const porPedido = Array.isArray(exec.resultado['porPedido'])
      ? (exec.resultado['porPedido'] as Array<Record<string, unknown>>)
      : [];
    const primeiro = porPedido[0];
    const resumoTexto = typeof primeiro?.['resumo'] === 'string' ? primeiro['resumo'] : undefined;
    const viaBruta = primeiro?.['via'];
    const resumoVia = viaBruta === 'llm' || viaBruta === 'deterministico' ? viaBruta : undefined;
    const f = normalizarFiltros(mandato);
    const campoSimulado = exec.acao === 'simular' ? f.campo : undefined;
    const valorSimulado =
      exec.acao === 'simular' && f.campo && f.valor !== undefined
        ? normalizarValorHipotese(f.campo, f.valor)
        : undefined;

    return comporViewSpecV2Deterministico(proj, {
      ...(f.parte ? { papel: f.parte } : {}),
      pergunta: texto,
      acao: exec.acao,
      ...(resumoTexto ? { resumoTexto } : {}),
      ...(resumoVia ? { resumoVia } : {}),
      ...(campoSimulado ? { campoSimulado } : {}),
      ...(valorSimulado !== undefined ? { valorSimulado } : {}),
    });
  }

  // Estado público mínimo da demo para a UI avisar o kill-switch sem criar
  // sessão. Não expõe contadores nem configuração além do booleano necessário.
  app.get('/api/demo/estado', async () => ({ escritaDesabilitada: limites.workspacesComEscrita === 0 }));

  // Healthcheck do deploy: 200 so com o banco respondendo.
  app.get('/api/health', async (req, reply) => {
    try {
      await db.query('SELECT 1');
      return { ok: true };
    } catch (e) {
      req.log.error({ err: e }, 'health: banco indisponivel');
      return reply.code(503).send({ ok: false, erro: 'Banco de dados indisponível.' });
    }
  });

  // Ingestao: multipart (arquivo) ou JSON {nome, conteudoBase64|conteudo}. O
  // corpo e lido antes das recusas: responder com upload pela metade pode
  // virar conexao resetada no navegador em vez da mensagem.
  app.post('/api/ingest', { config: limiteEscrita, bodyLimit: corpoJsonMax }, async (req, reply) => {
    let nome: string | undefined;
    let conteudo: Buffer | undefined;

    if (req.isMultipart()) {
      const file = await req.file();
      if (!file) return reply.code(400).send({ erro: 'arquivo ausente' });
      nome = file.filename;
      conteudo = await file.toBuffer(); // acima do limite: 413 no tratador de erro
      // Invariante: arquivo truncado pelo teto do busboy nunca chega ao parser
      // (sem este check ele cairia como 422 se throwFileSizeLimit mudasse).
      if (file.file.truncated) {
        throw new ErroRequisicao(413, mensagens.arquivoGrande(limites.bytesPorArquivo));
      }
    } else {
      const body = req.body as { nome?: string; conteudo?: string; conteudoBase64?: string } | undefined;
      nome = body?.nome;
      if (body?.conteudoBase64) conteudo = Buffer.from(body.conteudoBase64, 'base64');
      else if (body?.conteudo) conteudo = Buffer.from(body.conteudo, 'utf8');
    }
    if (!nome || !conteudo || conteudo.length === 0) {
      return reply.code(400).send({ erro: 'nome e conteúdo obrigatórios' });
    }
    if (conteudo.length > limites.bytesPorArquivo) {
      throw new ErroRequisicao(413, mensagens.arquivoGrande(limites.bytesPorArquivo));
    }

    exigirGravavel(req.workspace, 'enviar arquivos para eles');
    await guarda.exigirEspaco();
    const sessao = store.paraWorkspace(req.workspace);
    const uso = await sessao.uso();
    if (uso.documentos >= limites.documentosPorWorkspace || uso.eventos >= limites.eventosPorWorkspace) {
      throw new ErroRequisicao(429, mensagens.sessaoCheia(limites));
    }
    const ip = ipDoCliente(req);
    // Primeira escrita deste workspace: sem cota por IP e teto global, trocar
    // de cookie renovava a cota de graca. Sessao que ja gravou nao reconta.
    if (uso.documentos === 0 && uso.eventos === 0) {
      if (!sessoesNovas.consumir(ip)) {
        throw new ErroRequisicao(429, mensagens.sessoesNovasDemais());
      }
      if (await store.workspacesComEscrita() >= limites.workspacesComEscrita) {
        throw new ErroRequisicao(429, mensagens.demoLotada());
      }
    }
    const r = await ingerir(sessao, canal, nome, conteudo, {
      limites,
      uso,
      antesDoPdf: () => {
        if (!pdfs.consumir(ip)) throw new ErroRequisicao(429, mensagens.muitosPdfs());
      },
    });
    return { ok: true, ...r, eventos: r.eventos.length };
  });

  app.get('/api/pedidos', async (req) => {
    const sessao = store.paraWorkspace(req.workspace);
    const lista = await sessao.listarPedidos();
    const pedidos = [];
    for (const item of lista) {
      const dono = store.paraWorkspace(item.workspaceId);
      const proj = projetar(await dono.eventosDoPedido(item.pedidoId));
      const ancora = await dono.ultimoAncora(item.pedidoId);
      pedidos.push({
        ...item,
        daSessao: item.workspaceId === req.workspace,
        proveniencia: origemWorkspace(item.workspaceId, seedWs),
        ...(proj.pedido ? { emitente: proj.pedido.emitente.nome, destinatario: proj.pedido.destinatario.nome } : {}),
        ...(proj.pedido?.campos.status !== undefined ? { status: proj.pedido.campos.status } : {}),
        ...(proj.pedido?.campos.previsaoEntrega !== undefined
          ? { previsaoEntrega: proj.pedido.campos.previsaoEntrega }
          : {}),
        atrasoDias: calcularAtrasoDias(proj),
        divergencias: new Set(proj.divergencias.map((d) => d.campo)).size,
        tarefas: new Set(proj.tarefas.map((t) => `${t.parte}|${t.titulo}`)).size,
        ancorado: ancora !== null,
      });
    }
    return { pedidos, workspace: req.workspace };
  });

  app.get<{ Params: { id: string } }>('/api/pedidos/:id', async (req, reply) => {
    const s = await storeDoPedido(store.paraWorkspace(req.workspace), req.params.id);
    if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
    return projetar(await s.eventosDoPedido(req.params.id));
  });

  app.get<{ Params: { id: string } }>('/api/pedidos/:id/versoes', async (req, reply) => {
    const s = await storeDoPedido(store.paraWorkspace(req.workspace), req.params.id);
    if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
    return { versoes: projetar(await s.eventosDoPedido(req.params.id)).versoes };
  });

  // rootConfere: Merkle root sobre os eventos que a ancora cobriu
  // (seq < seq do evento 'ancora'). Eventos novos nao o invalidam (RF15).
  app.get<{ Params: { id: string } }>('/api/pedidos/:id/audit', async (req, reply) => {
    const s = await storeDoPedido(store.paraWorkspace(req.workspace), req.params.id);
    if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
    const eventos = await s.eventosDoPedido(req.params.id);
    const verificacao = await s.auditar(req.params.id);
    const ancora = await s.ultimoAncora(req.params.id);
    const rootAtual = raizMerkle(eventos.map((e) => e.hash));
    const seqAncora = [...eventos].reverse().find((e) => e.tipo === 'ancora')?.seq;
    const rootHistorico = seqAncora === undefined
      ? null
      : raizMerkle(eventos.filter((e) => e.seq !== undefined && e.seq < seqAncora).map((e) => e.hash));
    const rootConfere = ancora && rootHistorico !== null ? rootHistorico === ancora['root'] : null;
    return {
      ...verificacao,
      ancora,
      rootAtual,
      rootHistorico,
      rootConfere,
      eventosAncorados: seqAncora === undefined ? null : seqAncora - 1,
    };
  });

  // SSE: fluxo ao vivo do workspace da sessao + seed; reconexao reidrata via GET.
  // Passa pelo mesmo onRequest das outras rotas: um stream aberto antes de
  // qualquer outra requisicao recebe o cookie e fica no workspace dele.
  app.get('/api/stream', async (req, reply) => {
    const r = canal.registrar(reply, req.workspace, ipDoCliente(req));
    if (r === 'ok') return reply;
    return reply.code(503).header('retry-after', '30').send({
      erro: r === 'lotado'
        ? 'O servidor está com muitas conexões ao vivo agora. Recarregue a página em instantes.'
        : 'Há conexões ao vivo demais abertas a partir deste endereço. Feche abas antigas da demonstração.',
    });
  });

  // "E se?" deterministico: nada e gravado (RF12). A comparacao e a mesma de
  // divergence.ts, com tolerancia de peso; fonteA e a fonte real do valor
  // atual (a ultima que declarou o campo) e fonteB e 'manual' (spec 0007).
  // pendenciaHoras (spec 0010, T431) adianta o relogio da deteccao de
  // pendencia: mostra o caso + a cobranca que o verificador abriria.
  app.post<{ Body: { pedidoId?: string; campos?: CamposObservados; pendenciaHoras?: number } }>(
    '/api/simulate',
    async (req, reply) => {
      const { pedidoId, campos, pendenciaHoras } = req.body ?? {};
      const temCampos = !!campos && Object.keys(campos).length > 0;
      const temPendencia =
        typeof pendenciaHoras === 'number' && Number.isFinite(pendenciaHoras) && pendenciaHoras > 0;
      if (!pedidoId || (!temCampos && !temPendencia)) {
        return reply.code(400).send({ erro: 'pedidoId e campos ou pendenciaHoras obrigatórios' });
      }
      if (pendenciaHoras !== undefined && !temPendencia) {
        return reply.code(400).send({ erro: 'pendenciaHoras deve ser um número positivo' });
      }
      const s = await storeDoPedido(store.paraWorkspace(req.workspace), pedidoId);
      if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
      const eventos = await s.eventosDoPedido(pedidoId);
      const proj = projetar(eventos);
      const divs = temCampos ? simularHipotese(proj.versoes, campos!) : [];
      const r: Record<string, unknown> = { divergencias: divs, tarefas: propagarTodas(divs), simulacao: true };
      if (temPendencia) {
        const agoraFuturo = new Date(Date.now() + pendenciaHoras! * 3_600_000);
        const detectadas = detectarPendencias(
          eventos,
          agoraFuturo,
          configPendenciaDoEnv().horasSemAtualizacao,
        );
        const novas: Array<{ motivo: string; detalhe: string }> = [];
        for (const p of detectadas) {
          if (!(await s.pendenciaExiste(pedidoId, p.motivo))) novas.push(p);
        }
        r['pendencias'] = novas;
        if (novas.length > 0) {
          const email = await s.contatoDaParte('transportadora', 'email');
          const { assunto } = assuntoECorpo(pedidoId);
          r['cobrancaSugerida'] = { assunto, destinatario: email?.destino ?? null };
        }
      }
      return r;
    },
  );

  // Mandato (spec 0007, RF4): texto em pt-BR vira acao tipada; a LLM so
  // traduz e a execucao e so do motor deterministico. Sem LLM configurada a
  // resposta e 503 declarativo; recusas do mandato sao 422 com motivo.
  app.post<{ Body: { texto?: unknown; pedidoId?: unknown } }>(
    '/api/mandatos',
    { config: limiteEscrita },
    async (req, reply) => {
      const { texto, pedidoId } = validarCorpoMandato(req.body);
      if (!llmConfigDoEnv()) {
        return reply.code(503).send({ erro: 'indisponivel', mensagem: mensagens.llmIndisponivel() });
      }
      if (!mandatosJanela.consumir(ipDoCliente(req))) {
        throw new ErroRequisicao(429, mensagens.muitosMandatos());
      }
      // O mandato grava eventos: a seed, que e leitura para todos, recusa.
      exigirGravavel(req.workspace, 'executar comandos');
      await guarda.exigirEspaco();
      const sessao = store.paraWorkspace(req.workspace);
      try {
        const mandato = await interpretarMandato(texto);
        const exec = await executarMandato(sessao, texto, mandato, {
          maxAlvos: cfg.mandatos.maxAlvos,
          ...(pedidoId ? { pedidoIdPadrao: pedidoId } : {}),
        });
        for (const e of exec.eventos) canal.evento(e, sessao.workspace);
        const viewSpec = await montarViewSpecDoMandato(sessao, texto, mandato, exec);
        const resposta: RespostaMandato = {
          acao: exec.acao,
          alvos: exec.alvos,
          filtros: mandato.filtros,
          ...(mandato.alvo !== undefined ? { alvo: mandato.alvo } : {}),
          resultado: exec.resultado,
          ...(viewSpec ? { viewSpec } : {}),
        };
        return reply.send(resposta);
      } catch (err) {
        if (err instanceof ErroLlm) {
          if (err.tipo === 'indisponivel') {
            return reply.code(503).send({ erro: 'indisponivel', mensagem: mensagens.llmIndisponivel() });
          }
          return reply.code(422).send({ erro: 'invalido', motivo: 'parse_falhou', mensagem: mensagens.llmInvalida() });
        }
        if (err instanceof ErroMandato) {
          return reply.code(422).send({ erro: 'invalido', motivo: err.motivo, mensagem: err.message });
        }
        throw err;
      }
    },
  );

  // Stream SSE do agente conversacional (spec 0009): o comando em pt-BR
  // entra num loop ReAct onde a LLM escolhe tools sobre o motor
  // deterministico; a trilha sai por etapa/tool/texto_delta, blocos GenUI
  // chegam quando tools visuais rodam, 'fim' carrega o ResultadoAgente e
  // 'concluido' fecha com o RespostaMandato sintetizado do contrato antigo.
  app.post<{ Body: { comando?: unknown; texto?: unknown; pedidoId?: unknown; historico?: unknown } }>(
    '/api/mandatos/stream',
    { config: limiteEscrita },
    async (req, reply) => {
      const { texto, pedidoId, historico } = validarCorpoConversa(req.body);
      if (!llmConfigDoEnv()) {
        return reply.code(503).send({ erro: 'indisponivel', mensagem: mensagens.llmIndisponivel() });
      }
      if (!mandatosJanela.consumir(ipDoCliente(req))) {
        throw new ErroRequisicao(429, mensagens.muitosMandatos());
      }
      // Tools de escrita gravam eventos: a seed, leitura para todos, recusa.
      exigirGravavel(req.workspace, 'executar comandos');
      await guarda.exigirEspaco();

      const sessao = store.paraWorkspace(req.workspace);
      const cabecalhos: OutgoingHttpHeaders = {};
      for (const [nome, valor] of Object.entries(reply.getHeaders())) {
        if (valor !== undefined) cabecalhos[nome] = valor;
      }
      reply.hijack();
      reply.raw.writeHead(200, {
        ...cabecalhos,
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });

      const emitir = (evento: EventoStreamMandato): void => {
        if (reply.raw.writableEnded || reply.raw.destroyed) return;
        try {
          reply.raw.write(`data: ${JSON.stringify(evento)}\n\n`);
        } catch {
          // cliente encerrou a conexao antes do fim do stream
        }
      };

      try {
        // Cliente que fecha o socket aborta as chamadas LLM do loop (o
        // sinal e combinado com o timeout por chamada dentro de llm.ts).
        const ctrl = new AbortController();
        reply.raw.on('close', () => ctrl.abort());
        const saida = await executarAgente({
          pergunta: texto,
          ...(pedidoId ? { pedidoId } : {}),
          ...(historico ? { historico } : {}),
          sessao,
          store,
          seedWs,
          onEvento: emitir,
          signal: ctrl.signal,
          acionarOperador: (casoId) => acionarCaso({ store, seedWs, operador }, sessao.workspace, casoId),
          // Spec 0021 (RF8): efeito imediato e retorno agendado usam as
          // mesmas portas do fluxo; sem operador no ar, bloqueado declarado.
          enviarEmailOperador: (pedido) =>
            portasFluxoOperador
              ? efeitoImediatoOperador(portasFluxoOperador, pedido)
              : Promise.resolve({ tipo: 'bloqueado', motivos: ['operador_indisponivel'] }),
          agendarRetornoOperador: (pedido) =>
            Promise.resolve(
              programarRetornoOperador(
                (ws, pedidoId) => operador.fluxo()?.acordarPedido(ws, pedidoId) ?? Promise.resolve(0),
                pedido,
              ),
            ),
        });
        for (const e of saida.eventos) canal.evento(e, sessao.workspace);
        const resultado: ResultadoAgente = {
          textoFinal: saida.textoFinal,
          toolsExecutadas: saida.toolsExecutadas,
          ...(saida.pedidoIdResolvido ? { pedidoIdResolvido: saida.pedidoIdResolvido } : {}),
          ...(saida.viewSpec ? { viewSpec: saida.viewSpec } : {}),
          ...(saida.resultado ? { resultado: saida.resultado } : {}),
        };
        emitir({ tipo: 'fim', resultado });
        emitir({ tipo: 'concluido', resposta: saida.respostaCompat });
      } catch (err) {
        if (err instanceof ErroLlm) {
          const indisponivel = err.tipo === 'indisponivel';
          emitir({
            tipo: 'erro',
            status: indisponivel ? 503 : 422,
            motivo: indisponivel ? 'indisponivel' : 'parse_falhou',
            mensagem: indisponivel ? mensagens.llmIndisponivel() : mensagens.llmInvalida(),
          });
        } else if (err instanceof ErroRequisicao) {
          emitir({ tipo: 'erro', status: err.status, mensagem: err.message });
        } else {
          req.log.error({ err }, 'erro interno no stream do agente');
          emitir({ tipo: 'erro', status: 500, mensagem: 'Erro interno do servidor. Tente de novo em instantes.' });
        }
      } finally {
        if (!reply.raw.writableEnded) reply.raw.end();
      }
      return reply;
    },
  );

  // Notificacao deterministica direta (sem consumo de cota LLM). O ato
  // humano vira primeiro um evento duravel de intencao; o efeito externo e o
  // recibo acontecem depois do commit. Se o processo cair entre os dois, a
  // repeticao conservadora responde pendencia incerta em vez de duplicar um
  // transporte que nao oferece exactly-once universal.
  app.post<{
    Body: {
      pedidoId?: unknown;
      parte?: unknown;
      campo?: unknown;
      mensagem?: unknown;
      versao?: unknown;
      operacaoId?: unknown;
    };
  }>('/api/notificar', { config: limiteEscrita }, async (req, reply) => {
    // Modo mandatado (spec 0024, RF7/RF8/RF16): so existe quando o corpo traz
    // o objeto mandato. Nenhum campo e inferido de cartao, cookie ou texto; a
    // rota nunca cria nem aprova mandato. Neste modo a ordem segue o executor
    // de mandatos e notificarTarefa jamais e chamada. A fronteira de modo vem
    // antes de qualquer validacao de dominio: sem executor duravel a recusa e
    // 503 sem intencao nem efeito, seja qual for o conteudo do corpo.
    const mandatoBruto = (req.body as Record<string, unknown> | undefined)?.['mandato'];
    if (mandatoBruto !== undefined) {
      if (fluxoMandatosDaLideranca() === null && !fallbackLocalMandatos) {
        return reply.code(503).send({ erro: 'executor durável indisponível no momento', codigo: 'sem_executor', modo: 'mandato' });
      }
      const m = typeof mandatoBruto === 'object' && mandatoBruto !== null && !Array.isArray(mandatoBruto) ? (mandatoBruto as Record<string, unknown>) : null;
      const mandatoId = typeof m?.['id'] === 'string' ? (m['id'] as string).trim() : '';
      const mandatoVersao = m?.['versao'];
      const mandatoCasoId = typeof m?.['casoId'] === 'string' ? (m['casoId'] as string).trim() : '';
      const mandatoDestinatario = typeof m?.['destinatario'] === 'string' ? (m['destinatario'] as string).trim().toLowerCase() : '';
      const mandatoEpisodio = m?.['episodio'];
      if (!m || !mandatoId || !Number.isInteger(mandatoVersao) || !mandatoCasoId || !mandatoDestinatario) {
        return reply.code(400).send({ erro: 'modo mandatado exige mandato completo: id, versao, casoId e destinatario', codigo: 'mandato_parcial' });
      }
      const pedidoIdMandatadoBruto = req.body?.pedidoId;
      if (typeof pedidoIdMandatadoBruto !== 'string' || !pedidoIdMandatadoBruto.trim()) {
        return reply.code(400).send({ erro: 'pedidoId obrigatório', codigo: 'pedido_invalido' });
      }
      const pedidoIdMandatado = pedidoIdMandatadoBruto.trim();
      if (mandatoEpisodio !== undefined && (typeof mandatoEpisodio !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(mandatoEpisodio))) {
        return reply.code(400).send({ erro: 'episodio inválido', codigo: 'episodio_invalido' });
      }
      // Corpos mistos nao executam: campos do fluxo legado ou de outra acao e
      // canal sao recusados explicitamente em vez de ignorados. operacaoId e
      // chave do fluxo legado; no modo mandatado a operacao e deterministica
      // por mandato, efeito e tentativa, entao o campo e proibido.
      if (req.body?.operacaoId !== undefined) {
        return reply.code(400).send({ erro: 'operacaoId não existe no modo mandatado; a operação é determinística no servidor', codigo: 'operacao_proibida_modo_mandato' });
      }
      if (req.body?.mensagem !== undefined) {
        return reply.code(422).send({ erro: 'mensagem editada não existe no modo mandatado; use o fluxo legado sem o objeto mandato', codigo: 'mensagem_proibida_modo_mandato' });
      }
      const acaoBruta = (req.body as Record<string, unknown>)['acao'];
      const canalBruto = (req.body as Record<string, unknown>)['canal'];
      if (acaoBruta !== undefined && acaoBruta !== 'solicitar_status') {
        return reply.code(400).send({ erro: 'acao divergente do par executável mandatado', codigo: 'acao_divergente_modo_mandato' });
      }
      if (canalBruto !== undefined && canalBruto !== 'email_loopback') {
        return reply.code(400).send({ erro: 'canal divergente do par executável mandatado', codigo: 'canal_divergente_modo_mandato' });
      }
      if (req.body?.parte !== 'transportadora') {
        return reply.code(400).send({ erro: 'parte precisa ser transportadora no modo mandatado', codigo: 'parte_invalida_modo_mandato' });
      }
      if (!destinatarioLocalControlado(mandatoDestinatario)) {
        return reply.code(400).send({ erro: 'destinatario fora dos domínios sintéticos controlados', codigo: 'destinatario_nao_sintetico' });
      }
      exigirGravavel(req.workspace, 'enviar notificações sob mandato');
      const scopedMandatos = mandateStore.paraWorkspace(req.workspace);
      const mandato = await scopedMandatos.obter(mandatoId);
      if (!mandato) {
        return reply.code(404).send({ erro: 'mandato não encontrado', codigo: 'mandato_inexistente', modo: 'mandato' });
      }
      if (mandato.versao !== (mandatoVersao as number)) {
        return reply.code(409).send({ erro: 'mandato mudou depois da leitura; recarregue antes de ordenar', codigo: 'mandato_versao_divergente', versaoAtual: mandato.versao, modo: 'mandato' });
      }
      const custoMandatado = custoAutoritativoBrl('solicitar_status', 'email_loopback');
      if (custoMandatado === null) return reply.code(500).send({ erro: 'tabela autoritativa de custo incompleta' });
      const ordemMandatada: OrdemEfeitoMandato = {
        acao: 'solicitar_status',
        canal: 'email_loopback',
        pedidoId: pedidoIdMandatado,
        casoId: mandatoCasoId,
        destinatario: mandatoDestinatario,
        ...(typeof mandatoEpisodio === 'string' ? { episodio: mandatoEpisodio } : {}),
        custoEstimadoBrl: custoMandatado,
        tentativa: 1,
      };
      // Precondicao operacional minima do recorte loopback: destinatario fora
      // do dominio sintetico nunca executa, mesmo que a tupla esteja no mandato.
      const executorMandatado = new EffectExecutorMandato(scopedMandatos, {}, {
        precondicoes: async (o) => (destinatarioLocalControlado(o.destinatario) ? null : 'destinatario_nao_sintetico'),
      });
      const resultadoMandatado = await executorMandatado.processarOrdem(mandatoId, ordemMandatada);
      const baseMandatada = {
        modo: 'mandato' as const,
        pedidoId: pedidoIdMandatado,
        operacaoId: resultadoMandatado.operacaoId,
        efeitoKey: resultadoMandatado.efeitoKey,
        resultado: resultadoMandatado.tipo,
        ...(resultadoMandatado.decisao ? { decisao: { tipo: resultadoMandatado.decisao.tipo, motivos: resultadoMandatado.decisao.motivos } } : {}),
        ...(resultadoMandatado.intencao ? { intencao: { estado: resultadoMandatado.intencao.estado, tentativa: resultadoMandatado.intencao.tentativa, idExterno: resultadoMandatado.intencao.idExterno } } : {}),
      };
      if (resultadoMandatado.tipo === 'bloqueada') return reply.code(403).send(baseMandatada);
      if (resultadoMandatado.tipo === 'ampliacao_proposta') return reply.code(409).send(baseMandatada);
      return reply.send(baseMandatada);
    }

    const pedidoIdBruto = req.body?.pedidoId;
    const parteBruta = req.body?.parte;
    const campoBruto = req.body?.campo;
    const mensagemBruta = req.body?.mensagem;
    const versaoBruta = req.body?.versao;
    const operacaoBruta = req.body?.operacaoId;
    if (typeof pedidoIdBruto !== 'string' || !pedidoIdBruto.trim()) {
      return reply.code(400).send({ erro: 'pedidoId obrigatório' });
    }
    if (typeof parteBruta !== 'string' || !(PARTES as readonly string[]).includes(parteBruta)) {
      return reply.code(400).send({ erro: `parte inválida; use uma das partes: ${PARTES.join(', ')}` });
    }
    if (campoBruto !== undefined && (typeof campoBruto !== 'string' || !(CAMPOS_VIGIADOS as readonly string[]).includes(campoBruto))) {
      return reply.code(400).send({ erro: `campo inválido; use um dos campos: ${CAMPOS_VIGIADOS.join(', ')}` });
    }
    let mensagem: string | undefined;
    if (mensagemBruta !== undefined) {
      if (typeof mensagemBruta !== 'string' || !mensagemBruta.trim()) {
        return reply.code(422).send({ erro: 'mensagem editada não pode ser vazia', codigo: 'mensagem_vazia' });
      }
      if (mensagemBruta.length > 300) {
        return reply.code(422).send({ erro: 'mensagem editada excede 300 caracteres', codigo: 'mensagem_longa' });
      }
      if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(mensagemBruta)) {
        return reply.code(422).send({ erro: 'mensagem editada contém caractere de controle', codigo: 'mensagem_invalida' });
      }
      mensagem = mensagemBruta;
    }
    if (versaoBruta !== undefined && (!Number.isInteger(versaoBruta) || (versaoBruta as number) < 0)) {
      return reply.code(400).send({ erro: 'versao deve ser inteiro não negativo' });
    }
    if (
      operacaoBruta !== undefined &&
      (typeof operacaoBruta !== 'string' || !/^[A-Za-z0-9:_-]{8,80}$/.test(operacaoBruta))
    ) {
      return reply.code(400).send({ erro: 'operacaoId inválido' });
    }
    if (mensagem !== undefined && operacaoBruta === undefined) {
      return reply.code(400).send({
        erro: 'operacaoId obrigatório no envio de texto editado',
        codigo: 'operacao_obrigatoria',
      });
    }
    const pedidoId = pedidoIdBruto.trim();
    const parte = parteBruta as Parte;
    const campo = campoBruto as CampoVigiado | undefined;
    const versao = versaoBruta as number | undefined;
    const operacaoIdInformado = operacaoBruta as string | undefined;

    exigirGravavel(req.workspace, 'enviar notificações');
    const s = await storeDoPedido(store.paraWorkspace(req.workspace), pedidoId);
    if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
    exigirGravavel(s.workspace, 'notificar sobre um pedido de exemplo');
    await guarda.exigirEspaco();

    const preparado = await s.transaction(async (tx) => {
      await tx.travarPedido(pedidoId);
      const eventos = await tx.eventosDoPedido(pedidoId);
      const proj = projetar(eventos);
      const operacaoId =
        operacaoIdInformado ?? `srv-${randomUUID().replaceAll('-', '').slice(0, 24)}`;
      // Impressão completa da operação: o operacaoId representa uma intenção
      // humana específica (parte/campo/texto/versão), não uma chave solta.
      // Reuso com carga divergente é conflito; retry da mesma carga é idempotente.
      const mesmaCarga = (payload: Record<string, unknown>): boolean =>
        payload['parte'] === parte &&
        (payload['campo'] ?? undefined) === campo &&
        payload['mensagem'] === (mensagem ?? payload['mensagem']) &&
        (mensagem === undefined || payload['mensagem'] === mensagem) &&
        (versao === undefined || payload['versaoObservada'] === undefined || payload['versaoObservada'] === versao);
      const intencaoExistente = operacaoIdInformado
        ? eventos.find((ev) => ev.tipo === 'notificacao_intencao' && ev.payload['operacaoId'] === operacaoId)
        : undefined;
      const resultadoExistente = operacaoIdInformado
        ? [...eventos].reverse().find((ev) => {
            if (ev.tipo !== 'notificacao') return false;
            const n = ev.payload as unknown as Notificacao;
            return n.operacaoId === operacaoId;
          })
        : undefined;
      if (resultadoExistente) {
        const carga = intencaoExistente?.payload ?? resultadoExistente.payload;
        if (!mesmaCarga(carga)) {
          return { tipo: 'conflitante' as const, versaoAtual: proj.totalEventos, operacaoId };
        }
        return { tipo: 'repetida' as const, ev: resultadoExistente, versaoAtual: proj.totalEventos, operacaoId };
      }
      const revogada = operacaoIdInformado
        ? eventos.some((ev) => ev.tipo === 'notificacao_revogada' && ev.payload['operacaoId'] === operacaoId)
        : false;
      if (revogada) return { tipo: 'revogada' as const, versaoAtual: proj.totalEventos, operacaoId };
      if (intencaoExistente) {
        if (!mesmaCarga(intencaoExistente.payload)) {
          return { tipo: 'conflitante' as const, versaoAtual: proj.totalEventos, operacaoId };
        }
        return { tipo: 'pendente_incerta' as const, versaoAtual: proj.totalEventos, operacaoId };
      }
      // Versao obsoleta: so conta mudanca factual posterior a decisao.
      // Eventos 'mandato' sao registros do proprio comando humano (inclusive
      // o que abriu este cartao), nunca alteracao de fatos do pedido —
      // sem este recorte, o primeiro confirm apos a emissao ja caia em 409.
      if (
        versao !== undefined &&
        versao !== proj.totalEventos &&
        (versao > eventos.length || eventos.slice(versao).some((ev) => ev.tipo !== 'mandato'))
      ) {
        return { tipo: 'obsoleto' as const, versaoAtual: proj.totalEventos, operacaoId };
      }
      const tarefa =
        [...proj.tarefas].reverse().find((t) => t.parte === parte && (!campo || t.divergencia.campo === campo)) ??
        null;
      const intencao = await tx.append(pedidoId, 'notificacao_intencao', {
        operacaoId,
        parte,
        ...(campo ? { campo } : {}),
        mensagem: mensagem ?? '',
        versaoObservada: versao ?? proj.totalEventos,
        estado: 'pendente',
      });
      return { tipo: 'pronta' as const, intencao, tarefa, versaoAtual: proj.totalEventos, operacaoId };
    });

    if (preparado.tipo === 'obsoleto') {
      return reply.code(409).send({
        erro: 'pedido mudou depois que o card foi aberto; recarregue antes de enviar',
        codigo: 'versao_obsoleta',
        versaoAtual: preparado.versaoAtual,
      });
    }
    if (preparado.tipo === 'revogada') {
      return reply.code(409).send({
        erro: 'aprovação revogada; crie uma nova operação depois de revisar o texto',
        codigo: 'aprovacao_revogada',
        operacaoId: preparado.operacaoId,
      });
    }
    if (preparado.tipo === 'pendente_incerta') {
      return reply.code(409).send({
        erro: 'execução anterior ficou pendente ou incerta; verifique o recibo no caso antes de qualquer nova tentativa',
        codigo: 'execucao_pendente_incerta',
        operacaoId: preparado.operacaoId,
      });
    }
    if (preparado.tipo === 'conflitante') {
      return reply.code(409).send({
        erro: 'operacaoId já representa outra decisão (parte, campo, texto ou versão divergem); crie uma operação nova após revisar',
        codigo: 'operacao_conflitante',
        operacaoId: preparado.operacaoId,
      });
    }

    let ev = preparado.tipo === 'repetida' ? preparado.ev : null;
    if (preparado.tipo === 'pronta') {
      canal.evento(preparado.intencao, s.workspace);
      ev = await notificarTarefa(s, pedidoId, preparado.tarefa, {
        registrarSempre: true,
        parte,
        mensagem,
        operacaoId: preparado.operacaoId,
      });
      if (ev) canal.evento(ev, s.workspace);
    }
    const n = ev?.payload as unknown as Notificacao | undefined;
    return reply.send({
      pedidoId,
      parte,
      operacaoId: preparado.operacaoId,
      status: n?.status ?? 'nao_entregue',
      versao: preparado.versaoAtual,
      repetida: preparado.tipo === 'repetida',
      ...(n?.motivo !== undefined ? { motivo: n.motivo } : {}),
      ...(n?.canal !== undefined && n.canal !== null ? { canal: n.canal } : {}),
      ...(n?.destino !== undefined && n.destino !== null ? { destino: n.destino } : {}),
      ...(n?.mensagem ? { mensagem: n.mensagem } : {}),
    });
  });

  // Revoga uma intenção que ainda não produziu recibo. O caso normal e
  // síncrono executa rápido demais para cancelamento posterior; este endpoint
  // cobre falha entre intenção e recibo e impede retomada acidental.
  app.post<{ Body: { pedidoId?: unknown; operacaoId?: unknown; motivo?: unknown } }>(
    '/api/notificar/revogar',
    { config: limiteEscrita },
    async (req, reply) => {
      const pedidoId = typeof req.body?.pedidoId === 'string' ? req.body.pedidoId.trim() : '';
      const operacaoId = req.body?.operacaoId;
      const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.slice(0, 300) : undefined;
      if (!pedidoId) return reply.code(400).send({ erro: 'pedidoId obrigatório' });
      if (typeof operacaoId !== 'string' || !/^[A-Za-z0-9:_-]{8,80}$/.test(operacaoId)) {
        return reply.code(400).send({ erro: 'operacaoId inválido' });
      }
      exigirGravavel(req.workspace, 'revogar notificações');
      const s = await storeDoPedido(store.paraWorkspace(req.workspace), pedidoId);
      if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
      exigirGravavel(s.workspace, 'revogar notificação de exemplo');
      const r = await s.transaction(async (tx) => {
        await tx.travarPedido(pedidoId);
        const eventos = await tx.eventosDoPedido(pedidoId);
        const intencao = eventos.find((ev) => ev.tipo === 'notificacao_intencao' && ev.payload['operacaoId'] === operacaoId);
        if (!intencao) return { tipo: 'ausente' as const };
        const resultado = eventos.find((ev) => ev.tipo === 'notificacao' && (ev.payload as unknown as Notificacao).operacaoId === operacaoId);
        if (resultado) return { tipo: 'executada' as const };
        const anterior = eventos.find((ev) => ev.tipo === 'notificacao_revogada' && ev.payload['operacaoId'] === operacaoId);
        if (anterior) return { tipo: 'repetida' as const, ev: anterior };
        const ev = await tx.append(pedidoId, 'notificacao_revogada', {
          operacaoId,
          parte: intencao.payload['parte'],
          ...(motivo ? { motivo } : {}),
        });
        return { tipo: 'revogada' as const, ev };
      });
      if (r.tipo === 'ausente') return reply.code(404).send({ erro: 'intenção não encontrada' });
      if (r.tipo === 'executada') {
        return reply.code(409).send({ erro: 'execução já possui recibo; revogação não altera efeito externo', codigo: 'execucao_ja_registrada' });
      }
      if (r.tipo === 'revogada') canal.evento(r.ev, s.workspace);
      return reply.send({ ok: true, operacaoId, repetida: r.tipo === 'repetida' });
    },
  );

  // Agenda de contatos (RF7): a sessao le a sua com a seed como fallback.
  app.get('/api/contatos', async (req) => listarAgenda(store.paraWorkspace(req.workspace)));

  app.put<{ Body: { parte?: string; nome?: string; canal?: string; destino?: string; naoContatarIa?: boolean } }>(
    '/api/contatos',
    { config: limiteEscrita },
    async (req, reply) => {
      // validarContato lanca ErroRequisicao(400) com o campo errado na mensagem.
      const contato = validarContato(req.body ?? {});
      exigirGravavel(req.workspace, 'alterar a agenda de exemplo');
      await guarda.exigirEspaco();
      const sessao = store.paraWorkspace(req.workspace);
      await sessao.upsertContato(contato);
      return reply.send(contato);
    },
  );

  // View-spec por papel (RF9): v1 (padrao) ou v2 (?v=2, compositor GenUI).
  // LLM gera/refina, servidor valida, padrao deterministico cobre qualquer falha.
  app.get<{ Params: { id: string }; Querystring: { papel?: string; v?: string; pergunta?: string } }>(
    '/api/pedidos/:id/view-spec',
    async (req, reply) => {
      const versao2 = req.query.v === '2';
      const papel = req.query.papel;
      if (versao2) {
        if (papel !== undefined && papel !== '' && papel !== 'operacao' && !(PARTES as readonly string[]).includes(papel)) {
          return reply.code(400).send({ erro: `papel inválido; use uma das partes: ${PARTES.join(', ')}` });
        }
      } else if (!papel || !(PARTES as readonly string[]).includes(papel)) {
        return reply.code(400).send({ erro: `papel inválido; use uma das partes: ${PARTES.join(', ')}` });
      }
      const s = await storeDoPedido(store.paraWorkspace(req.workspace), req.params.id);
      if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
      const proj = projetar(await s.eventosDoPedido(req.params.id));
      const parteValida = papel && papel !== 'operacao' ? (papel as Parte) : undefined;
      const pergunta = typeof req.query.pergunta === 'string' && req.query.pergunta.trim() ? req.query.pergunta.trim() : undefined;
      if (!proj.pedido) {
        return reply.send(
          versao2
            ? comporViewSpecV2Deterministico(proj, { ...(parteValida ? { papel: parteValida } : {}), ...(pergunta ? { pergunta } : {}) })
            : viewSpecPadrao(papel as Parte),
        );
      }
      // Cada GET com LLM ligada e uma chamada paga: cota por IP como no
      // mandato. Sem LLM (ou no padrao acima) a rota nao tem custo e nao
      // conta a janela.
      if (llmConfigDoEnv() && !viewSpecJanela.consumir(ipDoCliente(req))) {
        throw new ErroRequisicao(429, mensagens.muitasVisoes());
      }
      if (versao2) {
        return reply.send(
          await comporViewSpecV2(proj, { ...(parteValida ? { papel: parteValida } : {}), ...(pergunta ? { pergunta } : {}) }),
        );
      }
      return reply.send(await gerarViewSpec(proj, papel as Parte));
    },
  );

  // Ancora Merkle root na Base Sepolia (T025). Falha declarada, ledger segue.
  // Pedido da seed e recusado antes de tocar a rede: o 403 nao se confunde com
  // o 503 de ancoragem nao configurada.
  app.post<{ Body: { pedidoId?: string } }>('/api/anchor', { config: limiteAncora }, async (req, reply) => {
    const { pedidoId } = req.body ?? {};
    if (!pedidoId) return reply.code(400).send({ erro: 'pedidoId obrigatório' });
    const s = await storeDoPedido(store.paraWorkspace(req.workspace), pedidoId);
    if (!s) return reply.code(404).send({ erro: 'pedido não encontrado' });
    exigirGravavel(s.workspace, 'ancorar um pedido de exemplo');
    await guarda.exigirEspaco();
    const r = await ancorar(s, pedidoId, configAncoraDoEnv(), (e) => req.log.error(e, 'ancoragem'));
    if (r.ok) canal.enviar('ancora', r, s.workspace);
    return r.ok ? r : reply.code(503).send(r);
  });

  // Kill switch do operador (spec 0017, RF10): so com credencial de aprovador.
  registrarRotaControle(app, { store, token: cfg.operadorAprovadorToken });

  // Operador (spec 0017, T724): sobe so com OPERADOR_ATIVO=1, OPERADOR_VERSAO
  // e DATABASE_URL, e so executa fluxos na instancia lider. Desligado, as
  // rotas respondem e o acionamento devolve 503. Portas reais: kill switch
  // lido do banco antes de cada efeito, contadores do ledger, degrau de
  // e-mail sobre a cobranca da spec 0010 e eventos do fluxo no SSE.
  const retell = opts.operador ? null : configRetellDoEnv();
  // Specs 0024-0026: TWILIO_* configurado seleciona o sandbox Twilio e
  // vence os demais; WA_BAILEYS=1 vence o da Meta; sem nenhum, sem_canal.
  const whatsappTwilio = opts.operador ? null : configWhatsappTwilioDoEnv();
  const whatsappBaileys = opts.operador || whatsappTwilio ? null : configWhatsappBaileysDoEnv();
  const whatsapp = opts.operador || whatsappTwilio || whatsappBaileys ? null : configWhatsappDoEnv();
  // O socket sobe depois do mapa de canais; o adaptador o le por getter.
  let socketWhatsappBaileys: SocketBaileys | null = null;
  // Spec 0027: a conversa do WhatsApp sobe junto de qualquer motor. O
  // responder sai por getter: o socket do Baileys so abre depois; Twilio
  // e Meta respondem com texto livre na janela aberta pelo inbound.
  const responderWhatsappFixo: ResponderWhatsapp | null = whatsappTwilio
    ? criarResponderWhatsappTwilio({ config: whatsappTwilio })
    : whatsapp
      ? criarResponderWhatsappMeta({ config: whatsapp })
      : null;
  const conversaWhatsapp =
    opts.operador || !(whatsapp || whatsappTwilio || whatsappBaileys)
      ? null
      : criarConversasWhatsapp({
          conversas: portaConversasDoKV({
            ler: (k) => store.lerConfigOperador(k),
            gravar: (k, v) => store.gravarConfigOperador(k, v),
          }),
          cliente: clienteLLMDoEnv(process.env, 'agente'),
          responder: () =>
            socketWhatsappBaileys?.pronto()
              ? async (destino, texto) => ({ idExterno: (await socketWhatsappBaileys!.mensageria.enviarTexto(destino.replace(/^\+/, ''), texto)).id })
              : responderWhatsappFixo,
          podeResponder: async (ws) => !(await efeitoBloqueado(store, ws)),
          destinosPermitidos: () => backoffice.destinos(),
          avisos: {
            ler: (k) => store.lerConfigOperador(k),
            gravar: (k, v) => store.gravarConfigOperador(k, v),
          },
          concluir: concluirConversaNoStore({
            raiz: store,
            evidencias: portaEvidenciasDoStore(store),
            extracao: clienteLLMDoEnv(process.env, 'extracao'),
            aoEvento: (ev, ws) => canal.evento(ev, ws),
            acordarPedido: (ws, pedidoId) => operador.fluxo()?.acordarPedido(ws, pedidoId) ?? Promise.resolve(0),
          }),
          log: (msg, extra) => app.log.info({ extra }, msg),
        });
  // Portas do fluxo guardadas para as tools do Assistente (spec 0021, RF8):
  // o efeito imediato usa exatamente as mesmas portas que o caso usa.
  let portasFluxoOperador: PortasFluxo | null = null;
  // Adaptadores de canal do operador num so lugar: o mesmo mapa alimenta
  // as portas do fluxo e a leitura de GET /api/casos/:id/canais, que so
  // declara disponivel o canal que o fluxo executaria (spec 0032, RF5).
  const canaisOperador: PortasFluxo['canais'] = {
    email: criarCanalEmail({
      raiz: store,
      expiraHoras: configCobrancaDoEnv().expiraHoras,
      aoEvento: (ev, ws) => canal.evento(ev, ws),
    }),
    // Ligacao pela Retell (T760): so com RETELL_API_KEY, RETELL_AGENT_ID
    // e RETELL_FROM_NUMBER; sem eles o degrau e pulado, declarado.
    ...(retell
      ? {
          ligacao: criarCanalLigacaoRetell({
            config: retell,
            destinosPermitidos: () => backoffice.destinos(),
            lerRoteiro: async (ws, hash) => {
              const bruto = await store.paraWorkspace(ws).evidencia(hash);
              return bruto ? lerRoteiroGuardado(bruto) : null;
            },
          }),
        }
      : {}),
    // WhatsApp pela Cloud API da Meta (spec 0024): so com META_WA_TOKEN e
    // META_WA_PHONE_NUMBER_ID; sem eles o degrau e pulado, declarado.
    ...(whatsapp
      ? {
          whatsapp: criarCanalWhatsappCloud({
            config: whatsapp,
            destinosPermitidos: () => backoffice.destinos(),
            lerRoteiro: async (ws, hash) => {
              const bruto = await store.paraWorkspace(ws).evidencia(hash);
              return bruto ? lerRoteiroGuardado(bruto) : null;
            },
          }),
        }
      : {}),
    // WhatsApp pelo sandbox Twilio (spec 0026): so com TWILIO_SID e
    // TWILIO_TOKEN; o destinatario precisa do opt-in (join).
    ...(whatsappTwilio
      ? {
          whatsapp: criarCanalWhatsappTwilio({
            config: whatsappTwilio,
            destinosPermitidos: () => backoffice.destinos(),
            lerRoteiro: async (ws, hash) => {
              const bruto = await store.paraWorkspace(ws).evidencia(hash);
              return bruto ? lerRoteiroGuardado(bruto) : null;
            },
          }),
        }
      : {}),
    // WhatsApp por sessao pareada (spec 0025): WA_BAILEYS=1; a mensageria
    // fica nula ate o socket abrir e enviar lanca (incerto, o fluxo
    // retenta) nesse intervalo.
    ...(whatsappBaileys
      ? {
          whatsapp: criarCanalWhatsappBaileys({
            destinosPermitidos: () => backoffice.destinos(),
            lerRoteiro: async (ws, hash) => {
              const bruto = await store.paraWorkspace(ws).evidencia(hash);
              return bruto ? lerRoteiroGuardado(bruto) : null;
            },
            mensageria: () => (socketWhatsappBaileys?.pronto() ? socketWhatsappBaileys.mensageria : null),
          }),
        }
      : {}),
  };
  const operador: AlvoOperador =
    opts.operador ??
    (await registrarOperador(app, {
      db,
      seedWs,
      portas: (base, config) => {
        // A foto da politica de cada caso (destinosHash) sai da mesma lista
        // que o efeito confere: a do backoffice.
        backoffice.aoMudar((e) => {
          const a = e.ajustes;
          Object.assign(config.politica, {
            destinosPermitidos: e.destinos,
            tentativasPorDestinoDia: a.tentativasDia,
            tetoCasoBrl: a.tetoCasoBrl,
            tetoDiaBrl: a.tetoDiaBrl,
            janela: { inicioHora: a.janelaInicio, fimHora: a.janelaFim, todosOsDias: a.janelaTodosDias },
            nivelAutonomia: a.nivelAutonomia,
          });
          Object.assign(config.prazos, {
            emailH: a.prazoEmailMin / 60,
            whatsappH: a.prazoWhatsappMin / 60,
            aprovacaoValidadeMin: a.validadeAprovacaoMin,
          });
        });
        // Spec 0019: o Claude Opus decide a próxima ação; sem chave, a escada.
        // Spec 0022: a decisao passa pela composicao de provedores (ordem
        // OPERADOR_LLM_ORDEM); sem chave de nenhum, nasce degradado igual.
        const clienteAgente = clienteLLMDoEnv(process.env, 'agente');
        const decidir = clienteAgente.disponibilidade.disponivel
          ? {
              decidir: (ctx: ContextoDecisao) => decidirProximaAcao(clienteAgente, ctx),
              // Spec 0020 (RF2): memória dos últimos 30 dias do workspace.
              historico: async (ws: string) =>
                calcularMemoria(
                  await store
                    .paraWorkspace(ws)
                    .eventosDoWorkspaceDesde(new Date(Date.now() - 30 * 86_400_000).toISOString(), TIPOS_MEMORIA),
                ),
            }
          : {};
        const portas = portasDoServidor({
          raiz: store,
          base,
          destinosPermitidos: () => backoffice.destinos(),
          // Spec 0021 (RF6): a sugestao aprovada grava em operador_config;
          // o fluxo le aqui a cada caso, sem depender do snapshot do env.
          preferenciasTransportadora: () => backoffice.ajustes().preferenciasTransportadora ?? null,
          canais: canaisOperador,
          aoEvento: (ev, ws) => {
            canal.evento(ev, ws);
            // Spec 0020 (RF4): o operador devolveu o caso ao analista.
            const motivo = String((ev.payload as { motivo?: unknown }).motivo ?? '');
            if (ev.tipo === 'operador_encerrou' && MOTIVOS_ESCALADA.has(motivo)) {
              const casoId = (ev.payload as { casoId?: unknown }).casoId;
              emitirExcecao({ workspaceId: ws, pedidoId: ev.pedidoId, motivo, ...(typeof casoId === 'string' ? { casoId } : {}) });
            }
            // Spec 0027 (RF1): contato aceito no WhatsApp abre a conversa
            // daquele numero. O roteiro sai do contato_iniciado da mesma
            // chave (a aprovacao ja cobriu ele).
            const p = ev.payload as { canal?: unknown; chave?: unknown; casoId?: unknown };
            if (conversaWhatsapp && ev.tipo === 'contato_aceito' && p.canal === 'whatsapp' && typeof p.chave === 'string' && typeof p.casoId === 'string') {
              void (async () => {
                const eventos = await store.paraWorkspace(ws).eventosDoPedido(ev.pedidoId);
                const daChave = (tipo: string) => eventos.find((e) => e.tipo === tipo && (e.payload as { chave?: unknown }).chave === p.chave);
                if (daChave('conversa_concluida')) return; // ja encerrada: nao reabre
                const iniciado = daChave('contato_iniciado');
                const hash = (iniciado?.payload as { hashRoteiro?: unknown } | undefined)?.hashRoteiro;
                const bruto = typeof hash === 'string' ? await store.paraWorkspace(ws).evidencia(hash) : null;
                const roteiro = bruto ? lerRoteiroGuardado(bruto) : null;
                if (roteiro) await conversaWhatsapp.abrir({ chave: p.chave as string, workspace: ws, pedidoId: ev.pedidoId, casoId: p.casoId as string, roteiro });
              })().catch((e) => app.log.error({ err: e }, 'conversa whatsapp: falha ao abrir'));
            }
          },
        });
        // O objeto retornado e o que o registrarOperador muta (merge do
        // canal portal); capturar ele, nao o `portas` interno, senao o
        // /canais e os efeitos imediatos nao veem o portal.
        const retornado = { ...decidir, ...portas };
        portasFluxoOperador = retornado;
        return retornado;
      },
    }));
  // Fim da ligacao (T762): a Retell avisa por webhook assinado com a chave
  // da API; transcricao e audio viram evidencia e a declaracao vai para a
  // revisao. A URL publica vem do tunel ou da hospedagem.
  if (retell) {
    const clienteExtracao = clienteLLMDoEnv(process.env, 'extracao');
    await registrarRotaWebhook(app, {
      caminho: CAMINHO_WEBHOOK_RETELL,
      config: configWebhookRetell(retell.apiKey),
      portas: portasWebhookDoStore(
        store,
        aoFimDaLigacaoRetell({
          raiz: store,
          evidencias: portaEvidenciasDoStore(store),
          cliente: clienteExtracao,
          config: retell,
          aoEvento: (ev, ws) => canal.evento(ev, ws),
          acordarPedido: (ws, pedidoId) => operador.fluxo()?.acordarPedido(ws, pedidoId) ?? Promise.resolve(0),
          log: (msg) => app.log.warn(msg),
        }),
      ),
    });
  }
  // Declaracao aprovada na revisao acorda o fluxo do pedido (RF18).
  const pararSinais = ouvirSinaisOperador((aviso) => {
    void operador.fluxo()?.acordarPedido(aviso.workspaceId, aviso.pedidoId).catch(() => undefined);
  });
  app.addHook('onClose', async () => {
    pararSinais();
  });
  registrarRotasOperador(app, {
    store,
    canal,
    seedWs,
    token: cfg.operadorAprovadorToken,
    operador,
    portasFluxo: opts.portasFluxo ?? (() => portasFluxoOperador),
    limiteEscrita,
    aprovacaoAberta: () => backoffice.aprovacaoAberta(),
    canaisOperador: Object.keys(canaisOperador),
    destinosPermitidos: () => backoffice.destinos(),
    decisorCliente: () => opts.decisorCliente ?? clienteLLMDoEnv(process.env, 'agente'),
    prazosRespostaMin: () => {
      const a = backoffice.ajustes();
      return { email: a.prazoEmailMin, whatsapp: a.prazoWhatsappMin };
    },
  });
  const operadorComMandatos = operador as Partial<ModuloOperador>;
  const fluxoMandatosDaLideranca = () => (operadorComMandatos.operador?.lider ? (operadorComMandatos.fluxoMandatos?.() ?? null) : null);
  // Fallback local fora do workflow duravel: desenvolvimento e testes o
  // ligam por MANDATOS_FALLBACK_LOCAL=1. Sem lider e sem a chave, nenhum
  // efeito sai por replica ou instancia improvisada (modo degradado).
  const fallbackLocalMandatos = cfg.mandatosFallbackLocal === true;
  if (fallbackLocalMandatos) app.log.warn('mandatos: fallback local habilitado, execucao degradada fora do workflow duravel (somente desenvolvimento/teste)');
  registrarRotasMandatos(app, {
    store: mandateStore,
    seedWs,
    token: cfg.operadorAprovadorToken,
    limiteEscrita,
    duravelDisponivel: () => fluxoMandatosDaLideranca() !== null,
    fallbackLocalPermitido: () => fallbackLocalMandatos,
    iniciarRodada: async (workspace, mandatoId) => {
      const fluxoMandatos = fluxoMandatosDaLideranca();
      if (!fluxoMandatos) return false;
      await fluxoMandatos.rodar({ workspace, mandatoId });
      return true;
    },
    recuperarPendentes: async (workspace) => {
      const fluxoMandatos = fluxoMandatosDaLideranca();
      if (!fluxoMandatos) return false;
      await fluxoMandatos.rodar({ workspace });
      return true;
    },
  });
  // Recuperacao duravel dos mandatos: a aprovacao inicia o primeiro efeito;
  // este varredor local reexecuta o planejamento por workspace, reconcilia
  // incertos e retoma esperas. Fechar a pagina nunca encerra essa execucao.
  let varreduraMandatos = false;
  const varrerMandatos = async (): Promise<void> => {
    if (varreduraMandatos) return;
    varreduraMandatos = true;
    try {
      const workspaces = await db.query<Record<string, unknown>>(
        `SELECT DISTINCT workspace_id FROM mandato_estados WHERE estado IN ('ativo','pausado') UNION
         SELECT DISTINCT workspace_id FROM mandato_intencoes WHERE estado IN ('aguardando','reservada','despachando','incerto')`,
      );
      for (const row of workspaces) {
        const ws = String(row['workspace_id']);
        const scoped = mandateStore.paraWorkspace(ws);
        const fluxoMandatos = fluxoMandatosDaLideranca();
        if (fluxoMandatos) {
          await fluxoMandatos.rodar({ workspace: ws }).catch((e) => app.log.warn({ err: e, workspace: ws }, 'mandatos: recuperacao DBOS falhou'));
        } else if (fallbackLocalMandatos) {
          const executor = new EffectExecutorMandato(scoped);
          await executor.recuperarPendentes().catch((e) => app.log.warn({ err: e, workspace: ws }, 'mandatos: recuperacao falhou'));
        }
        const ativos = (await scoped.listar()).filter((m) => m.estado === 'ativo');
        for (const mandato of ativos) {
          if (fluxoMandatos) {
            await fluxoMandatos.rodar({ workspace: ws, mandatoId: mandato.mandatoId }).catch((e) => app.log.warn({ err: e, workspace: ws, mandato: mandato.mandatoId }, 'mandatos: rodada DBOS falhou'));
          } else if (fallbackLocalMandatos) {
            const executor = new EffectExecutorMandato(scoped);
            await executor.executarMandato(mandato.mandatoId).catch((e) => app.log.warn({ err: e, workspace: ws, mandato: mandato.mandatoId }, 'mandatos: rodada falhou'));
          }
        }
      }
    } catch (e) {
      app.log.warn({ err: e }, 'mandatos: varredura falhou');
    } finally {
      varreduraMandatos = false;
    }
  };
  const timerMandatos = setInterval(() => void varrerMandatos(), 750);
  timerMandatos.unref();
  app.addHook('onClose', async () => {
    clearInterval(timerMandatos);
  });

  registrarRotasBackoffice(app, { store, config: backoffice, senha: cfg.operadorAprovadorToken, limiteEscrita });
  registrarRotasValor(app, { store, valorStore, seedWs, limiteEscrita });
  registrarRotasDemo(app, demoService, limiteEscrita);
  // Spec 0021 (RF6) + 0032: as rotas /api/operador/sugestoes* ficam em
  // rotas-operador — a decisao e por workspace (sugestoes_decididas +
  // preferencias_transportadora no workspace config, numa so tx) e a
  // preferencia aprovada chega ao fluxo pela porta preferenciasTransportadora
  // fundida (base/backoffice + workspace). O registrarSugestoes do backoffice
  // nao sobe aqui: registra os mesmos paths com decisao global em ajustes,
  // que vazaria entre workspaces.
  // Spec 0021: webhooks de entrada (SMS e declaracao de portal). Sem
  // OPERADOR_WEBHOOK_TOKEN os endpoints respondem 503. Await aqui: o
  // register com parser '*' post-ready pode deixar injecoes pendentes.
  const extratorEntrada = extratorEmailDoEnv();
  await registrarWebhooksEntrada(app, {
    store,
    canal,
    tokens: () => tokensEntradaDoTexto(process.env['OPERADOR_WEBHOOK_TOKEN'] ?? ''),
    ...(extratorEntrada ? { extrator: extratorEntrada } : {}),
    limiteEscrita,
  });

  // Spec 0024: webhook do WhatsApp Cloud API. GET de verificacao usa
  // META_WA_VERIFY_TOKEN; POST assinado usa META_WA_APP_SECRET e resolve
  // a workspace pelas candidatas de META_WA_WORKSPACE. Sem nenhuma das
  // duas credenciais a rota nem sobe.
  const cfgWebhookWa = webhookWhatsappDoEnv(process.env);
  if (cfgWebhookWa) {
    await registrarWebhookWhatsapp(app, {
      store,
      canal,
      segredo: cfgWebhookWa.segredo,
      verifyToken: cfgWebhookWa.verifyToken,
      workspaces: cfgWebhookWa.workspaces,
      ...(extratorEntrada ? { extrator: extratorEntrada } : {}),
      ...(conversaWhatsapp ? { conversa: (m) => conversaWhatsapp.receber(m) } : {}),
      limiteEscrita,
    });
  }

  // Spec 0026: webhook do WhatsApp via Twilio sandbox. POST form-
  // urlencoded assinado com o auth token; as candidatas continuam as de
  // META_WA_WORKSPACE (a env nomeia quem pode ser, nao o fornecedor).
  const cfgWebhookTwilio = webhookTwilioDoEnv(process.env);
  if (cfgWebhookTwilio) {
    await registrarWebhookTwilio(app, {
      store,
      canal,
      token: cfgWebhookTwilio.token,
      urlPublica: cfgWebhookTwilio.urlPublica,
      workspaces: workspacesWhatsappDoEnv(process.env),
      ...(extratorEntrada ? { extrator: extratorEntrada } : {}),
      ...(conversaWhatsapp ? { conversa: (m) => conversaWhatsapp.receber(m) } : {}),
    });
  }

  // Spec 0025 (RF5 e RF6): o socket do WhatsApp pareado sobe aqui, com a
  // sessao em operador_config (sobrevive redeploy) e as mensagens de
  // texto entrando pelo mesmo efeito do webhook da Meta (dedupe no
  // espaco 'whatsapp', ids distintos nao colidem). O pareamento sai por
  // codigo de 8 caracteres (WA_BAILEYS_NUMERO) ou QR no log.
  if (whatsappBaileys) {
    const dedupeWa = portaDedupeWebhookDoStore(store);
    const logBaileys = app.log.child({ modulo: 'whatsapp-baileys' });
    logBaileys.level = 'warn';
    socketWhatsappBaileys = await iniciarSocketBaileys({
      config: whatsappBaileys,
      sessao: {
        ler: () => store.lerConfigOperador(CHAVE_SESSAO_WA_BAILEYS),
        gravar: (v) => store.gravarConfigOperador(CHAVE_SESSAO_WA_BAILEYS, v),
      },
      aoMensagem: async (m) => {
        let inedito: boolean;
        try {
          inedito = await dedupeWa.registrarSeInedito('whatsapp', m.id);
        } catch (e) {
          app.log.error({ err: e }, 'whatsapp baileys: dedupe falhou');
          return;
        }
        if (!inedito) return;
        try {
          await efeitoWhatsapp(
            {
              store,
              canal,
              workspaces: workspacesWhatsappDoEnv(process.env),
              ...(extratorEntrada ? { extrator: extratorEntrada } : {}),
              ...(conversaWhatsapp ? { conversa: (m2) => conversaWhatsapp.receber(m2) } : {}),
            },
            { de: m.de, texto: m.texto, wamid: m.id },
          );
        } catch (e) {
          await dedupeWa.esquecer?.('whatsapp', m.id).catch(() => {});
          app.log.error({ err: e }, 'whatsapp baileys: falha interna no inbound');
        }
      },
      log: (msg, extra) => app.log.info({ extra }, msg),
      logger: logBaileys as never,
    });
    app.addHook('onClose', async () => {
      socketWhatsappBaileys?.fechar();
    });
  }

  // Spec 0027 (RF8): varredura de inatividade das conversas abertas, na
  // mesma frequencia do fecho de ligacao.
  if (conversaWhatsapp) {
    const varredura = setInterval(() => {
      void conversaWhatsapp.varrer().catch((e) => app.log.error({ err: e }, 'conversa whatsapp: varredura falhou'));
    }, 60_000);
    varredura.unref();
    app.addHook('onClose', async () => {
      clearInterval(varredura);
      conversaWhatsapp.parar();
      await conversaWhatsapp.ocioso();
    });
  }

  // Spec 0020 (RF5): o painel do operador com o dia da sessão é a rota
  // /api/operador/resumo de rotas-operador (aceita ?desde=), já registrada.
  // Spec 0020 (RF4 e RF7): aviso de exceção e resumo diário por e-mail ao
  // analista do backoffice. Sem SMTP ou sem e-mail, só o painel.
  const linkOperacao = `${(process.env['URL_PUBLICA'] ?? 'http://localhost:5173').replace(/\/$/, '')}/#/operacao`;
  const enviarAoAnalista = async (assunto: string, corpo: string): Promise<void> => {
    const para = backoffice.ajustes().emailAnalista;
    const smtp = smtpConfigDoEnv();
    if (!para || !smtp) return;
    await criarRemetente(smtp).enviar({ para, assunto, corpo, messageId: `<aviso-${randomUUID()}@forseti.local>`, de: smtp.from });
  };
  const pararAvisos = ouvirExcecoes((a) => {
    const t = textoAvisoExcecao(a, linkOperacao);
    void enviarAoAnalista(t.assunto, t.corpo).catch((e) => app.log.warn({ err: e }, 'aviso de exceção não enviado'));
  });
  const resumosEnviados = new Set<string>();
  const tickResumo = setInterval(() => {
    const agora = Date.now();
    const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(new Date(agora)));
    if (hora !== backoffice.ajustes().horaResumo) return;
    const desde = inicioDoDiaSaoPaulo(agora);
    void (async () => {
      for (const ws of await store.workspacesComOperadorDesde(desde)) {
        const chave = `${desde}:${ws}`;
        if (resumosEnviados.has(chave)) continue;
        resumosEnviados.add(chave);
        const r = calcularResumo(await store.paraWorkspace(ws).eventosDoWorkspaceDesde(desde, TIPOS_RESUMO), desde);
        const t = textoResumoDiario(r, linkOperacao);
        await enviarAoAnalista(t.assunto, t.corpo);
      }
    })().catch((e) => app.log.warn({ err: e }, 'resumo diário não enviado'));
  }, 5 * 60_000);
  tickResumo.unref();
  app.addHook('onClose', async () => {
    clearInterval(tickResumo);
    pararAvisos();
  });

  // Fila de revisao (RF7/T035): docs sem pedido ou extracao incerta. A sessao
  // le a propria fila e a da seed, mas so decide os proprios itens.
  app.get('/api/revisao', async (req) => ({
    itens: await store.paraWorkspace(req.workspace).listarRevisao(),
  }));
  app.post<{ Params: { id: string }; Body: { status?: string; camposCorrigidos?: unknown; versaoRevisao?: unknown; justificativa?: unknown } }>(
    '/api/revisao/:id/decisao',
    { config: limiteEscrita },
    async (req, reply) => {
      if (!/^\d+$/.test(req.params.id)) {
        return reply.code(400).send({ erro: 'id deve ser inteiro' });
      }
      const status = req.body?.status;
      if (status !== 'aprovado' && status !== 'descartado') {
        return reply.code(400).send({ erro: 'status deve ser aprovado ou descartado' });
      }
      const id = Number(req.params.id);
      const s = store.paraWorkspace(req.workspace);
      const item = await s.buscarRevisao(id);
      if (!item) return reply.code(404).send({ erro: 'item não encontrado' });
      exigirGravavel(String(item['workspace_id']), 'decidir itens da fila de revisão de exemplo');
      if (status === 'aprovado') {
        await guarda.exigirEspaco();
        let correcaoValidada;
        let metadadosCorrecao: { versaoRevisao: string; justificativa?: string } | undefined;
        if (req.body?.camposCorrigidos !== undefined) {
          const tsItem = item['ts'] instanceof Date ? item['ts'].toISOString() : typeof item['ts'] === 'string' ? item['ts'] : null;
          if (typeof req.body.versaoRevisao !== 'string' || !req.body.versaoRevisao) {
            return reply.code(400).send({ erro: 'versaoRevisao obrigatória para corrigir extração', codigo: 'versao_revisao_obrigatoria' });
          }
          if (!tsItem || req.body.versaoRevisao !== tsItem) {
            return reply.code(409).send({ erro: 'item de revisão mudou; recarregue a fila antes de corrigir', codigo: 'versao_revisao_obsoleta' });
          }
          let justificativa: string | undefined;
          if (req.body.justificativa !== undefined) {
            if (typeof req.body.justificativa !== 'string' || req.body.justificativa.length > 500 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(req.body.justificativa)) {
              return reply.code(422).send({ erro: 'justificativa inválida', codigo: 'justificativa_invalida' });
            }
            justificativa = req.body.justificativa.trim() || undefined;
          }
          const payload = item['payload'] as { campos?: unknown } | undefined;
          const validada = validarCorrecaoExtracao(
            req.body.camposCorrigidos,
            (payload?.campos ?? {}) as CamposObservados,
          );
          if (!validada.ok) return reply.code(422).send({ erro: validada.erro, codigo: 'correcao_invalida' });
          correcaoValidada = validada.correcao;
          metadadosCorrecao = { versaoRevisao: req.body.versaoRevisao, ...(justificativa ? { justificativa } : {}) };
        }
        const eventos = await aprovarRevisao(s, canal, id, correcaoValidada, metadadosCorrecao);
        if (eventos === null) return reply.code(404).send({ erro: 'item não encontrado ou já decidido' });
        return { ok: true, eventos: eventos.length };
      }
      // Item de comprovante: descarte segue a decisao propria, que registra
      // comprovante_revisado no pedido quando ha vinculo — o item nao tem
      // doc para promover nem descartar.
      const decidido =
        item['origem'] === 'comprovante'
          ? (await decidirComprovanteRevisao(s, canal, id, 'descartado')) !== null
          : await s.resolverRevisao(id, 'descartado');
      if (!decidido) {
        return reply.code(404).send({ erro: 'item não encontrado ou já decidido' });
      }
      // RF6 (spec 0019): a rejeicao acorda o operador como resposta nao
      // utilizavel — o fluxo rele o caso e volta a contar o tempo ja
      // decorrido, sem reiniciar prazo nenhum.
      const p = item['payload'] as { pedidoId?: unknown; fonte?: unknown } | undefined;
      if (typeof p?.pedidoId === 'string') {
        avisarOperador({
          workspaceId: String(item['workspace_id']),
          pedidoId: p.pedidoId,
          revisaoId: id,
          fonte: typeof p.fonte === 'string' ? p.fonte : 'desconhecida',
        });
      }
      return { ok: true };
    },
  );

  // Evidencia do item de revisao (spec 0032, RF8): o humano so decide o
  // comprovante conferindo o arquivo — o blob sai pelo docId do payload,
  // lido no workspace dono do item. Item alheio ou da seed responde 404,
  // a mesma porta da decisao; a moldura repete a rota de evidencias do caso.
  app.get<{ Params: { id: string } }>('/api/revisao/:id/evidencia', async (req, reply) => {
    if (!/^\d+$/.test(req.params.id)) return reply.code(400).send({ erro: 'id deve ser inteiro' });
    const s = store.paraWorkspace(req.workspace);
    const item = await s.buscarRevisao(Number(req.params.id));
    const docId = (item?.['payload'] as { docId?: unknown } | undefined)?.['docId'];
    if (!item || item['workspace_id'] !== req.workspace || typeof docId !== 'string' || !/^[0-9a-f]{64}$/.test(docId)) {
      return reply.code(404).send({ erro: 'evidência não encontrada' });
    }
    const ev = await s.evidenciaComTipo(docId);
    if (!ev) return reply.code(404).send({ erro: 'evidência não encontrada' });
    const mime = (item['payload'] as { mimeType?: unknown } | undefined)?.['mimeType'];
    const tipo = mimeDocumentoEvidencia(ev.conteudo, mime);
    return reply
      .header('content-type', tipo)
      .header('cache-control', 'private, no-store')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('x-evidencia-tipo', ev.tipo)
      .send(ev.conteudo);
  });

  // --- Casos de excecao e metricas (spec 0011) ---

  // Casos de todos os pedidos visiveis (sessao + seed), marcados pelo dono.
  async function casosDaSessao(sessao: LedgerStore): Promise<Caso[]> {
    const out: Caso[] = [];
    for (const p of await sessao.listarPedidos()) {
      const evs = await store.paraWorkspace(p.workspaceId).eventosDoPedido(p.pedidoId);
      for (const c of projetarCasos(evs)) out.push({ ...c, workspaceId: p.workspaceId });
    }
    return out;
  }

  // Resolve o dono do pedido a partir do casoId "pedidoId:seq".
  async function storeDoCaso(sessao: LedgerStore, casoId: string) {
    const pedidoId = casoId.split(':')[0] ?? '';
    if (!pedidoId) return null;
    return storeDoPedido(sessao, pedidoId);
  }

  // Agrupamento do caso principal (spec 0019, RF14): cada caso expoe a
  // excecao consolidada a que pertence — identidade canonica, principal e
  // contagens — sem reescrever a lista de casos.
  function excecoesPorCaso(casos: Caso[]): Map<string, Record<string, unknown>> {
    const out = new Map<string, Record<string, unknown>>();
    for (const e of projetarExcecoes(casos)) {
      const resumo = {
        identidade: e.identidade,
        principalId: e.principal.id,
        ocorrencias: e.ocorrencias.length,
        recorrencias: e.recorrencias,
        exigeAcao: e.exigeAcao,
      };
      for (const c of e.ocorrencias) out.set(c.id, resumo);
    }
    return out;
  }

  app.get('/api/casos', async (req) => {
    const sessao = store.paraWorkspace(req.workspace);
    const casos = await casosDaSessao(sessao);
    const excecoes = excecoesPorCaso(casos);
    return {
      casos: casos.map((c) => ({
        ...c,
        daSessao: c.workspaceId === req.workspace,
        proveniencia: origemWorkspace(c.workspaceId ?? req.workspace, seedWs),
        ...(excecoes.get(c.id) ? { excecao: excecoes.get(c.id) } : {}),
      })),
    };
  });

  app.get<{ Params: { id: string } }>('/api/casos/:id', async (req, reply) => {
    const sessao = store.paraWorkspace(req.workspace);
    const s = await storeDoCaso(sessao, req.params.id);
    if (!s) return reply.code(404).send({ erro: 'caso não encontrado' });
    const eventos = await s.eventosDoPedido(req.params.id.split(':')[0]!);
    const casos = projetarCasos(eventos);
    const caso = casos.find((c) => c.id === req.params.id);
    if (!caso) return reply.code(404).send({ erro: 'caso não encontrado' });
    // O link do parceiro so aparece para a sessao dona: visitante nao ve.
    const daSessao = s.workspace === req.workspace;
    return {
      caso: {
        ...caso,
        workspaceId: s.workspace,
        daSessao,
        proveniencia: origemWorkspace(s.workspace, seedWs),
        ...(() => {
          const e = excecoesPorCaso(casos).get(caso.id);
          return e ? { excecao: e } : {};
        })(),
        ...(daSessao ? { tokenParceiro: tokenDoCaso(eventos, caso) } : {}),
      },
      custo: estimarCusto(caso),
      documentos: await s.referenciasDoPedido(caso.pedidoId),
      // RF20: prazo real da promessa de retorno, quando existe. So compromissos
      // abertos saem aqui; cumpridos, vencidos-consumidos e encerrados ficam no
      // banco e na linha do tempo, sem inflar a acao atual.
      compromissosAbertos: await s.compromissosDoCaso(caso.pedidoId, caso.id),
    };
  });

  // Transicoes da sessao dona: assumir, resolver e reabrir gravam caso_*.
  const transicaoCaso = (tipo: 'caso_atribuido' | 'caso_resolvido' | 'caso_reaberto') =>
    async (req: FastifyRequest<{ Params: { id: string }; Body: { parte?: string; texto?: string } }>, reply: FastifyReply) => {
      const sessao = store.paraWorkspace(req.workspace);
      const s = await storeDoCaso(sessao, req.params.id);
      if (!s) return reply.code(404).send({ erro: 'caso não encontrado' });
      exigirGravavel(s.workspace, 'alterar caso de exemplo');
      const eventos = await s.eventosDoPedido(req.params.id.split(':')[0]!);
      const caso = projetarCasos(eventos).find((c) => c.id === req.params.id);
      if (!caso) return reply.code(404).send({ erro: 'caso não encontrado' });
      if (tipo === 'caso_atribuido') {
        const parte = req.body?.parte;
        if (!parte || !PARTES.includes(parte as Parte)) {
          return reply.code(422).send({ erro: 'parte inválida', partes: PARTES });
        }
        if (caso.status === 'resolvido') {
          return reply.code(409).send({ erro: 'caso resolvido: reabra antes de atribuir' });
        }
        const ev = await s.append(caso.pedidoId, tipo, { casoId: caso.id, parte });
        canal.evento(ev, s.workspace);
      } else if (tipo === 'caso_resolvido') {
        if (caso.status === 'resolvido') return reply.code(409).send({ erro: 'caso já resolvido' });
        const texto = typeof req.body?.texto === 'string' ? req.body.texto.slice(0, 2000) : undefined;
        const ev = await s.append(caso.pedidoId, tipo, { casoId: caso.id, ...(texto ? { texto } : {}) });
        canal.evento(ev, s.workspace);
        // O fluxo do operador deste pedido acorda, vê o caso fechado e
        // encerra na hora, em vez de esperar o próximo prazo (spec 0019).
        void operador.fluxo()?.acordarPedido(s.workspace, caso.pedidoId).catch(() => undefined);
      } else {
        if (caso.status !== 'resolvido' && caso.status !== 'contestado') {
          return reply.code(409).send({ erro: 'só se reabre caso resolvido ou contestado' });
        }
        const ev = await s.append(caso.pedidoId, tipo, { casoId: caso.id });
        canal.evento(ev, s.workspace);
      }
      return { ok: true };
    };

  app.post('/api/casos/:id/assumir', transicaoCaso('caso_atribuido'));
  app.post('/api/casos/:id/resolver', transicaoCaso('caso_resolvido'));
  app.post('/api/casos/:id/reabrir', transicaoCaso('caso_reaberto'));

  // Resposta do parceiro pelo link opaco (spec 0011): sem sessao e sem 403
  // de seed — o token do evento de origem e a credencial. So o hash dele
  // vai para a trilha.
  app.post<{ Params: { id: string }; Body: { token?: string; acao?: string; texto?: string } }>(
    '/api/casos/:id/resposta',
    async (req, reply) => {
      const sessao = store.paraWorkspace(req.workspace);
      const s = await storeDoCaso(sessao, req.params.id);
      if (!s) return reply.code(404).send({ erro: 'caso não encontrado' });
      const acao = req.body?.acao;
      if (acao !== 'confirmar' && acao !== 'contestar') {
        return reply.code(422).send({ erro: 'acao deve ser confirmar ou contestar' });
      }
      const eventos = await s.eventosDoPedido(req.params.id.split(':')[0]!);
      const caso = projetarCasos(eventos).find((c) => c.id === req.params.id);
      if (!caso) return reply.code(404).send({ erro: 'caso não encontrado' });
      const token = tokenDoCaso(eventos, caso);
      if (!token || req.body?.token !== token) {
        return reply.code(403).send({ erro: 'token inválido' });
      }
      const texto = typeof req.body?.texto === 'string' ? req.body.texto.slice(0, 2000) : undefined;
      const tokenHash = createHash('sha256').update(token).digest('hex').slice(0, 16);
      const ev = await s.append(caso.pedidoId, 'caso_resposta_parceiro', {
        casoId: caso.id,
        acao,
        ...(texto ? { texto } : {}),
        tokenHash,
      });
      canal.evento(ev, s.workspace);
      return { ok: true };
    },
  );

  // Compromissos abertos da mesa permanente (spec 0019, RF15): mesma
  // visibilidade dos casos e cobrancas, com marcacao explicita da seed.
  app.get('/api/compromissos', async (req) => {
    const sessao = store.paraWorkspace(req.workspace);
    const compromissos = await sessao.listarCompromissosAbertos();
    return {
      compromissos: compromissos.map((c) => ({
        ...c,
        daSessao: c.workspaceId === req.workspace,
        proveniencia: origemWorkspace(c.workspaceId, seedWs),
      })),
    };
  });

  // Cobrancas de status (spec 0010): a fila visivel mostra sessao + seed;
  // o envio e so da sessao dona, com janela anti-spam (RF5).
  app.get('/api/cobrancas', async (req) => {
    const sessao = store.paraWorkspace(req.workspace);
    const cobrancas = await sessao.listarCobrancas();
    return {
      cobrancas: cobrancas.map((c) => ({
        ...c,
        daSessao: c.workspaceId === req.workspace,
        proveniencia: origemWorkspace(c.workspaceId, seedWs),
      })),
    };
  });

  app.post<{ Params: { id: string } }>('/api/cobrancas/:id/enviar', async (req, reply) => {
    const sessao = store.paraWorkspace(req.workspace);
    const id = Number(req.params.id);
    const cobranca = (await sessao.listarCobrancas()).find((c) => c.id === id);
    if (!cobranca) return reply.code(404).send({ erro: 'cobrança não encontrada' });
    // Cobranca de pedido seed: visitante le, nao envia (P-010). Namespace
    // de demonstracao nunca produz efeito real, mesmo habilitado por curinga.
    exigirGravavel(cobranca.workspaceId, 'enviar cobrança de exemplo');
    if (ehWorkspaceDemonstracao(cobranca.workspaceId)) {
      return reply.code(403).send({ erro: 'namespace de demonstração não permite efeito externo real' });
    }
    if (cobranca.status === 'respondida') {
      return reply.code(409).send({ erro: 'cobrança já respondida' });
    }
    if (cobranca.status === 'cancelada') {
      return reply.code(409).send({ erro: 'cobrança cancelada' });
    }
    const dono = store.paraWorkspace(cobranca.workspaceId);
    // RF7 (spec 0019): caso fechado impede contatos novos — a cobranca
    // pendente dele e cancelada pelo tick, mas mesmo uma 'enviada' de um
    // caso resolvido nao dispara reenvio.
    if (cobranca.casoId) {
      const caso = projetarCasos(await dono.eventosDoPedido(cobranca.pedidoId)).find((c) => c.id === cobranca.casoId);
      if (caso && caso.status === 'resolvido') {
        return reply.code(409).send({ erro: 'caso fechado: não permite contato novo' });
      }
    }
    // O bloqueio de canal errado precede ate a janela anti-spam: para carga
    // ligada a viagem, a resposta operacional correta e sempre apontar a
    // solicitacao agrupada, nao sugerir retry individual depois da janela.
    const valorDono = new ValorStore(dono.banco, dono.workspace);
    if (await valorDono.solicitacaoAbertaDaCobranca(cobranca.id)) {
      return reply.code(409).send({
        erro: 'cobrança ligada a uma solicitação de viagem aberta: use a solicitação agrupada da viagem',
        codigo: 'cobranca_em_viagem',
        cobranca,
      });
    }
    const cobCfg = configCobrancaDoEnv();
    if (cobranca.status === 'enviada' && dentroDaJanela(cobranca, cobCfg.intervaloHoras)) {
      return reply.code(409).send({ erro: 'janela anti-spam: aguarde antes de reenviar' });
    }
    const r = await enviarCobranca(dono, cobranca);
    if (r.evento) canal.evento(r.evento, dono.workspace);
    const atual = await dono.cobrancaPorId(cobranca.id);
    if (!r.ok && r.codigo === 'cobranca_em_viagem') {
      return reply.code(409).send({ erro: r.motivo, codigo: r.codigo, cobranca: atual });
    }
    return r.ok ? { ok: true, cobranca: atual } : reply.code(503).send({ erro: r.motivo, cobranca: atual });
  });

  // Metricas da operacao (spec 0011): derivadas so de eventos do escopo.
  app.get('/api/metricas', async (req) => {
    const sessao = store.paraWorkspace(req.workspace);
    const casos = await casosDaSessao(sessao);
    const totalPedidos = (await sessao.listarPedidos()).length;
    return { metricas: metricasDosCasos(casos, totalPedidos) };
  });

  // Comprovante verificavel (spec 0011): link-capacidade por pedido. A
  // assinatura HMAC(workspace|pedidoId) impede enumeracao e forja — sem
  // tabela, rotaciona com COMPROVANTE_SECRET. Sem env, um segredo efemero
  // por processo serve a demo (links morrem no restart).
  const segredoComprovante = process.env['COMPROVANTE_SECRET'] ?? randomBytes(32).toString('hex');
  const assinarComprovante = (workspace: string, pedidoId: string): string =>
    createHmac('sha256', segredoComprovante)
      .update(`${workspace}\n${pedidoId}`)
      .digest('base64url');

  // A sessao dona emite o link; o front monta a URL absoluta.
  app.get<{ Params: { id: string } }>('/api/pedidos/:id/comprovante', async (req, reply) => {
    const sessao = store.paraWorkspace(req.workspace);
    const dono = await sessao.wsDoPedido(req.params.id);
    if (dono === null) return reply.code(404).send({ erro: 'pedido não encontrado' });
    const url =
      `/api/comprovante/${encodeURIComponent(dono)}/${encodeURIComponent(req.params.id)}/` +
      assinarComprovante(dono, req.params.id);
    return { url };
  });

  // O link e a credencial: prova completa, sem sessao, para a terceira parte
  // refazer a cadeia e conferir a raiz ancorada on-chain. Os 3 segmentos
  // ficam abaixo do limite de parametro do roteador.
  app.get<{ Params: { workspace: string; pedidoId: string; assinatura: string } }>(
    '/api/comprovante/:workspace/:pedidoId/:assinatura',
    async (req, reply) => {
      const { workspace, pedidoId, assinatura } = req.params;
      if (assinatura !== assinarComprovante(workspace, pedidoId)) {
        return reply.code(404).send({ erro: 'comprovante inválido' });
      }
      const s = store.paraWorkspace(workspace);
      const eventos = await s.eventosDoPedido(pedidoId);
      if (eventos.length === 0) return reply.code(404).send({ erro: 'comprovante inválido' });
      return montarComprovante(pedidoId, eventos, await s.ultimoAncora(pedidoId));
    },
  );

  // Producao: o mesmo processo serve o build da web e a API na mesma origem.
  const webDist = cfg.webDist ?? join(AQUI, '..', 'web', 'dist');
  if (existsSync(webDist)) {
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: webDist, dotfiles: 'ignore' });
  }

  // Streams abertos impedem o close do servidor de terminar: encerra antes.
  app.addHook('preClose', async () => {
    canal.fechar();
  });
  app.addHook('onClose', async () => {
    await demoService.encerrar();
    await db.close();
  });

  return { app, store, canal, operador, demo: demoService };
}

// IMAP: polling so liga quando IMAP_HOST esta configurado; canal do
// operador. Anexo grava no WORKSPACE_SEED compartilhado (store da seed);
// resposta de cobranca grava no workspace dono da cobranca.
// Resposta de cobranca lida pela composicao de provedores (spec 0022:
// ANTHROPIC_API_KEY e OPENAI_API_KEY na ordem OPERADOR_LLM_ORDEM; spec
// 0017, RF18). Sem provedor configurado, o extrator antigo do pipeline continua.
function extratorEmailDoEnv(): ((corpo: string) => ReturnType<typeof extrairDeclaracaoEmail>) | null {
  const cliente = clienteLLMDoEnv(process.env, 'extracao');
  if (!cliente.disponibilidade.disponivel) return null;
  const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  return (corpo) => extrairDeclaracaoEmail(cliente, corpo, hoje());
}

async function ligarImap(canal: CanalSSE, store: LedgerStore): Promise<void> {
  const extratorEmail = extratorEmailDoEnv();
  const cfg = imapConfigDoEnv();
  if (!cfg) return;
  iniciarPolling(
    cfg,
    (nome, conteudo) =>
      ingerir(store, canal, nome, conteudo).then((r) => {
        console.log(`imap: ${nome} -> pedido ${r.pedidoId ?? 'revisao'}`);
      }),
    (nome, erro) => store.enfileirarRevisao('imap', 'anexo_rejeitado', { nome, erro }),
    (msg) => console.log(msg),
    // spec 0010: mensagem sem anexo elegivel pode ser resposta de cobranca.
    // Spec 0017, RF27: casa cobranca de qualquer workspace so pelo
    // Message-ID (In-Reply-To ou References) e grava no workspace dono.
    (raw: Buffer) => responderImap(store, canal, raw, extratorEmail ? { extrator: extratorEmail } : {}),
  );
  console.log(`imap: polling em ${cfg.host}:${cfg.port} a cada ${cfg.intervaloMs}ms`);
}

export { ehProcessoPrincipal };

// Boot standalone (tsx server/index.ts, ou node --import tsx no container).
if (ehProcessoPrincipal(import.meta.url, process.argv[1])) {
  await import('dotenv/config'); // carrega .env so no boot, nao nos testes
  // Depois do dotenv: PORT do .env vale. Na Railway, PORT vem injetada.
  const porta = inteiroDoEnv(process.env, 'PORT', 3000, 1);
  const host = process.env['HOST']?.trim() || '0.0.0.0';
  const wsLocal = process.env['WORKSPACE_LOCAL']?.trim();
  if (wsLocal && !REGEX_WS.test(wsLocal)) throw new Error('WORKSPACE_LOCAL precisa ser um UUID');
  const { app, store, canal, operador } = await buildServer(undefined, wsLocal ? { workspaceLocal: wsLocal } : {});
  // Seed antes do listen: carregada depois, ela mandaria os eventos da seed a
  // todo stream ja aberto.
  if (process.env['SEED_ON_BOOT'] === '1') {
    const r = await carregarSeed(store, canal, (msg) => app.log.info(msg));
    app.log.info(`seed: ${r.ingeridos} doc(s) processados, ${r.pulados} arquivo(s) sem efeito`);
  }
  await ligarImap(canal, store);
  // Producao: a Retell passa a chamar a URL publica deste servidor. No PC,
  // quem faz isso e o `npm run tunel`.
  const urlPublica = process.env['URL_PUBLICA']?.trim();
  const retellBoot = configRetellDoEnv();
  if (urlPublica && retellBoot) {
    const r = await sincronizarWebhookRetell(retellBoot, urlPublica);
    app.log.info(r.ok ? `retell: webhook em ${r.url}` : `retell: webhook nao atualizado (${r.motivo})`);
  }
  // Tick de pendencias (spec 0011): verifica todos os workspaces a cada
  // PENDENCIA_TICK_MS; so abre 'pendencia_aberta' onde ainda nao existe.
  // Spec 0017, T740: o caso de pendencia aberto num workspace habilitado
  // abre o fluxo do operador (so na instancia lider).
  iniciarTickPendencias(store, canal, (s) => assumirCasosPendentes(operador, s));
  // A hospedagem manda SIGTERM no redeploy: fecha os streams e o pool antes de sair.
  for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sinal, () => {
      app.log.info(`${sinal}: encerrando`);
      app.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }
  try {
    await app.listen({ port: porta, host });
  } catch (e) {
    app.log.error(e);
    process.exit(1);
  }
}
