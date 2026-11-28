// Rotas do valor operacional (spec 0020): fila priorizada, decisoes e acoes,
// transportadoras/viagens, dossie compartilhavel e metricas auditaveis.

import type { FastifyInstance } from 'fastify';
import { calcularMetricasOperacionais, type EventoComWorkspace } from '../shared/metricas-operacionais.js';
import { montarDossie, problemaDoCaso } from '../shared/dossie.js';
import { estadoEntrega } from '../shared/entrega.js';
import { consolidarAvisosConfiguracao, montarFilaOperacional, type EntradaPrioridade } from '../shared/prioridade.js';
import { CAMPOS_OPERACIONAIS, TIPOS_DECISAO, conclusaoExigeEvidencia, isoOpcional, normalizarValorCampoOperacional, textoObrigatorio, validarCampoOperacional, validarTipoDecisao, type NovaDecisaoInput } from '../shared/decisao.js';
import { documentosProbatorios, mensagemErroEvidencia, resolverEvidencia } from '../shared/evidencia.js';
import { cnpjValido, normalizarCnpj } from '../shared/transportadoras.js';
import { ehWorkspaceDemonstracao, origemWorkspace } from '../shared/namespaces.js';
import { projetarCasos } from '../shared/casos.js';
import { projetar } from '../shared/projection.js';
import { PARTES, type CanalContato, type Caso, type Evento, type Parte } from '../shared/model.js';
import { solicitarPosicaoViagem } from './cobranca.js';
import { ErroRequisicao } from './protecao.js';
import { fecharPeloMotor } from './pipeline.js';
import type { LedgerStore } from './store.js';
import type { ValorStore } from './valor-store.js';

interface Ctx {
  store: LedgerStore;
  valorStore: ValorStore;
  seedWs: string;
  limiteEscrita: object;
}

interface CasoLocalizado {
  caso: Caso;
  eventos: Evento[];
  ledger: LedgerStore;
  workspaceId: string;
}

function exigirTexto(v: unknown, campo: string, max = 500): string {
  try {
    return textoObrigatorio(v, campo, max);
  } catch (e) {
    throw new ErroRequisicao(400, (e as Error).message);
  }
}

function exigirParte(v: unknown): Parte {
  if (typeof v === 'string' && PARTES.includes(v as Parte)) return v as Parte;
  throw new ErroRequisicao(400, 'setor invalido');
}

function exigirHash(v: unknown): string {
  if (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)) return v;
  throw new ErroRequisicao(400, 'evidenciaHash invalido');
}

function exigirNaoSeed(ctx: Ctx, workspace: string, acao: string): void {
  if (workspace === ctx.seedWs) throw new ErroRequisicao(403, `seed e somente leitura: nao pode ${acao}`);
}

async function localizarCaso(ctx: Ctx, workspaceSessao: string, casoId: string): Promise<CasoLocalizado | null> {
  const sessao = ctx.store.paraWorkspace(workspaceSessao);
  const pedidos = await sessao.listarPedidos();
  // CasoId é determinístico e pode colidir entre seed e sessão. A cópia da
  // sessão precisa vencer independentemente de qual workspace recebeu o
  // evento mais recente; a seed fica como fallback quando não há cópia local.
  const ordenados = [
    ...pedidos.filter((p) => p.workspaceId === workspaceSessao),
    ...pedidos.filter((p) => p.workspaceId !== workspaceSessao),
  ];
  for (const p of ordenados) {
    const ledger = ctx.store.paraWorkspace(p.workspaceId);
    const eventos = await ledger.eventosDoPedido(p.pedidoId);
    const caso = projetarCasos(eventos).find((c) => c.id === casoId);
    if (caso) return { caso, eventos, ledger, workspaceId: p.workspaceId };
  }
  return null;
}

function valorString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function janelaDoDado(v: unknown): EntradaPrioridade['janelaOperacional'] {
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return { inicio: valorString(o['inicio']), fim: valorString(o['fim']) };
  }
  return null;
}

function toleranciaDoDado(v: unknown): number | null {
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
    const minutos = (v as Record<string, unknown>)['minutos'];
    if (typeof minutos === 'number' && Number.isFinite(minutos) && minutos > 0) return minutos;
  }
  return null;
}

function ctaDoCaso(caso: Caso, entrega: ReturnType<typeof estadoEntrega>, decisaoPendente: boolean): string {
  if (decisaoPendente) return 'decidir_caso';
  if (caso.pendencia?.motivo === 'entrega_sem_confirmacao' && entrega.comprovantePendente) return 'vincular_comprovante';
  if (caso.status === 'aberto') return 'assumir_caso';
  if (caso.status === 'contestado') return 'analisar_contestacao';
  return 'acompanhar_caso';
}

function parseJanelaQuery(v: unknown): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 24 * 90) throw new ErroRequisicao(400, 'horas invalidas');
  return n;
}

function validarNovaDecisao(body: Record<string, unknown> | undefined): NovaDecisaoInput {
  const tipo = validarTipoDecisao(body?.['tipo']);
  const input: NovaDecisaoInput = {
    tipo,
    motivo: exigirTexto(body?.['motivo'], 'motivo'),
    autor: exigirTexto(body?.['autor'], 'autor', 160),
    setor: exigirParte(body?.['setor']),
    prazo: isoOpcional(body?.['prazo'], 'prazo'),
    evidencias: Array.isArray(body?.['evidencias']) ? (body!['evidencias'] as unknown[]).map((x) => exigirHash(x)) : [],
  };
  if (tipo === 'confirmacao_campo') {
    input.campoConfirmado = validarCampoOperacional(body?.['campoConfirmado']);
    // Cada campo operacional tem formato proprio: o servidor normaliza e
    // recusa texto arbitrario no lugar do controle correto (ex.: a janela
    // e um periodo com inicio/fim, nunca uma frase solta).
    input.valorConfirmado = normalizarValorCampoOperacional(input.campoConfirmado, body?.['valorConfirmado']);
  }
  if (Array.isArray(body?.['acoes'])) {
    input.acoes = (body!['acoes'] as Array<Record<string, unknown>>).slice(0, 8).map((a) => ({
      setor: exigirParte(a['setor']),
      motivo: typeof a['motivo'] === 'string' ? a['motivo'].slice(0, 500) : undefined,
      prazo: isoOpcional(a['prazo'], 'prazo da acao') ?? undefined,
    }));
  }
  return input;
}

export function registrarRotasValor(app: FastifyInstance, ctx: Ctx): void {
  const erro400 = (e: unknown): never => {
    if (e instanceof ErroRequisicao) throw e;
    throw new ErroRequisicao(400, e instanceof Error ? e.message : 'requisicao invalida');
  };

  app.get('/api/fila-operacional', async (req) => {
    const sessao = ctx.store.paraWorkspace(req.workspace);
    const agora = Date.now();
    const entradas: EntradaPrioridade[] = [];
    const avisosBrutos: Array<{ codigo: string; detalhe: string; destinoCorrecao: string; pedidoId: string }> = [];
    // A fila é trabalho da sessão. Exemplos da seed seguem visíveis nas
    // páginas de demonstração/casos, mas não viram ação operacional nem
    // contaminam cobrança ou compromisso quando a chave do pedido se repete.
    const cobrancas = (await sessao.listarCobrancas()).filter((c) => c.workspaceId === req.workspace);
    const compromissos = (await sessao.listarCompromissosAbertos()).filter((c) => c.workspaceId === req.workspace);
    for (const p of await sessao.listarPedidos()) {
      if (p.workspaceId !== req.workspace) continue;
      const ledger = ctx.store.paraWorkspace(p.workspaceId);
      const eventos = await ledger.eventosDoPedido(p.pedidoId);
      const proj = projetar(eventos);
      const valorWs = ctx.valorStore.paraWorkspace(p.workspaceId);
      const dados = await valorWs.dadosOperacionais(p.pedidoId);
      const dado = (campo: string) => dados.find((d) => d.campo === campo)?.valor ?? null;
      const casos = projetarCasos(eventos).filter((c) => c.status !== 'resolvido');
      // Exemplos publicos da seed sao somente leitura para o visitante: uma
      // falha de contato neles nao pode virar tarefa de correcao da sessao.
      if (p.workspaceId !== ctx.seedWs) {
        for (const cob of cobrancas.filter((c) => c.pedidoId === p.pedidoId && c.status === 'pendente_envio')) {
          const smtp = /SMTP nao configurado/i.test(cob.motivo ?? '');
          avisosBrutos.push({
            codigo: smtp ? 'smtp_ausente' : 'contato_email_ausente',
            detalhe: cob.motivo ?? 'cobrança pendente de envio',
            destinoCorrecao: smtp ? 'servidor:SMTP_HOST,SMTP_FROM' : '#/parceiros',
            pedidoId: p.pedidoId,
          });
        }
      }
      const provenienciaPedido = origemWorkspace(p.workspaceId, ctx.seedWs);
      for (const caso of casos) {
        const decisoes = await valorWs.decisoesDoCaso(caso.id);
        const pendente = decisoes.some((d) => d.estado === 'registrada' || d.estado === 'em_andamento');
        const entrega = estadoEntrega(eventos, caso.id);
        const compromisso = compromissos.find((c) => c.pedidoId === p.pedidoId && c.casoId === caso.id) ?? compromissos.find((c) => c.pedidoId === p.pedidoId);
        const fontesIncompletas: string[] = [];
        if (!proj.versoes.some((v) => v.fonte === 'cte')) fontesIncompletas.push('cte_ausente');
        if (dado('janelaRecebimento') === null) fontesIncompletas.push('janela_operacional_desconhecida');
        entradas.push({
          id: caso.id,
          casoId: caso.id,
          pedidoId: p.pedidoId,
          identificador: p.pedidoId,
          empresa: proj.pedido?.destinatario.nome ?? proj.pedido?.emitente.nome ?? null,
          destino: proj.pedido?.destinatario.nome ?? null,
          problema: problemaDoCaso(caso),
          prazo: valorString(dado('prazoResposta')) ?? compromisso?.venceEm ?? null,
          responsavel: valorString(dado('responsavel')),
          ultimaAcao: eventos.at(-1)?.tipo ?? null,
          decisaoHumanaPendente: decisoes.length === 0 ? null : pendente,
          janelaOperacional: janelaDoDado(dado('janelaRecebimento')),
          toleranciaMinutos: toleranciaDoDado(dado('tolerancia')),
          // A fila não promete escrita onde o contrato é somente leitura:
          // seed pública e demonstração sintética viram acompanhamento.
          cta: provenienciaPedido === 'real' ? ctaDoCaso(caso, entrega, pendente) : 'acompanhar_caso',
          fontesIncompletas,
          daSessao: true,
          proveniencia: provenienciaPedido,
        });
      }
    }
    return {
      geradoEm: new Date(agora).toISOString(),
      itens: montarFilaOperacional(entradas, agora),
      avisosConfiguracao: consolidarAvisosConfiguracao(avisosBrutos),
    };
  });

  app.get<{ Params: { id: string } }>('/api/pedidos/:id/dados-operacionais', async (req) => {
    const sessao = ctx.store.paraWorkspace(req.workspace);
    const ws = await sessao.wsDoPedido(req.params.id);
    if (!ws) throw new ErroRequisicao(404, 'pedido não encontrado');
    return { dados: await ctx.valorStore.paraWorkspace(ws).dadosOperacionais(req.params.id) };
  });

  app.put<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/pedidos/:id/dados-operacionais/:campo', { config: ctx.limiteEscrita }, async (req) => {
    const sessao = ctx.store.paraWorkspace(req.workspace);
    const ws = await sessao.wsDoPedido(req.params.id);
    if (!ws) throw new ErroRequisicao(404, 'pedido não encontrado');
    exigirNaoSeed(ctx, ws, 'editar dado operacional');
    let campo: ReturnType<typeof validarCampoOperacional>;
    let valor: unknown;
    try {
      campo = validarCampoOperacional((req.params as { campo?: unknown }).campo);
      valor = normalizarValorCampoOperacional(campo, req.body?.valor);
    } catch (e) {
      throw new ErroRequisicao(400, e instanceof Error ? e.message : 'dado operacional inválido');
    }
    const fonte = typeof req.body?.fonte === 'string' && ['documento', 'regra_configurada', 'confirmacao_humana', 'desconhecida'].includes(req.body.fonte)
      ? (req.body.fonte as 'documento' | 'regra_configurada' | 'confirmacao_humana' | 'desconhecida')
      : 'regra_configurada';
    const dado = await ctx.valorStore.paraWorkspace(ws).definirDadoOperacional(req.params.id, {
      campo,
      valor,
      fonte,
      autor: valorString(req.body?.autor),
      confirmadoEm: fonte === 'confirmacao_humana' ? new Date().toISOString() : null,
    });
    return { dado };
  });

  // Documentos probatorios do pedido: a superficie de selecao da UI — nome,
  // tipo, fonte e data, nunca o hash como primeira leitura. O hash viaja
  // porque e a referencia tecnica que o servidor resolve no vinculo.
  app.get<{ Params: { id: string } }>('/api/pedidos/:id/documentos', async (req) => {
    const sessao = ctx.store.paraWorkspace(req.workspace);
    const ws = await sessao.wsDoPedido(req.params.id);
    if (!ws) throw new ErroRequisicao(404, 'pedido não encontrado');
    const eventos = await ctx.store.paraWorkspace(ws).eventosDoPedido(req.params.id);
    return { documentos: documentosProbatorios(eventos) };
  });

  app.get<{ Params: { id: string } }>('/api/casos/:id/decisoes', async (req) => {
    const alvo = await localizarCaso(ctx, req.workspace, req.params.id);
    if (!alvo) throw new ErroRequisicao(404, 'caso não encontrado');
    const valor = ctx.valorStore.paraWorkspace(alvo.workspaceId);
    return {
      decisoes: await valor.decisoesDoCaso(alvo.caso.id),
      acoes: await valor.acoesDoCaso(alvo.caso.id),
      // A UI precisa distinguir "nao existe documento" de "existe no pedido,
      // mas ainda nao foi vinculado/validado neste caso" sem reimplementar a projecao.
      entrega: estadoEntrega(alvo.eventos, alvo.caso.id),
    };
  });

  app.post<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/casos/:id/decisoes', { config: ctx.limiteEscrita }, async (req) => {
    const alvo = await localizarCaso(ctx, req.workspace, req.params.id);
    if (!alvo) throw new ErroRequisicao(404, 'caso não encontrado');
    exigirNaoSeed(ctx, alvo.workspaceId, 'registrar decisão em caso de exemplo');
    let input: NovaDecisaoInput;
    try {
      input = validarNovaDecisao(req.body);
    } catch (e) {
      return erro400(e);
    }
    // Evidencias citadas na decisao precisam existir como documento deste
    // pedido: hash arbitrario ou documento de outro pedido/workspace falha.
    for (const hash of input.evidencias ?? []) {
      const r = resolverEvidencia(alvo.eventos, hash, false);
      if (!r.ok) throw new ErroRequisicao(422, mensagemErroEvidencia(r.erro));
    }
    const valor = ctx.valorStore.paraWorkspace(alvo.workspaceId);
    const criado = await valor.criarDecisao(alvo.caso.pedidoId, alvo.caso.id, input);
    const eventos = [
      {
        tipo: 'decisao_registrada' as const,
        payload: {
          casoId: alvo.caso.id,
          decisaoId: criado.decisao.id,
          tipo: criado.decisao.tipo,
          motivo: criado.decisao.motivo,
          autor: criado.decisao.autor,
          setor: criado.decisao.setor,
          prazo: criado.decisao.prazo,
          evidencias: criado.decisao.evidencias,
        },
      },
      ...criado.acoes.map((a) => ({
        tipo: 'acao_setor' as const,
        payload: { casoId: alvo.caso.id, decisaoId: a.decisaoId, acaoId: a.id, setor: a.setor, autor: a.autor, motivo: a.motivo, prazo: a.prazo },
      })),
    ];
    await alvo.ledger.appendVarios(alvo.caso.pedidoId, eventos);
    return { decisao: criado.decisao, acoes: criado.acoes };
  });

  const finalizarDecisao = async (req: { workspace: string; params: { id: string }; body?: { autor?: unknown; motivo?: unknown } }, destino: 'concluida' | 'cancelada') => {
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    const atual = await valor.decisao(req.params.id);
    if (!atual) throw new ErroRequisicao(404, 'decisão não encontrada');
    exigirNaoSeed(ctx, atual.workspaceId, 'fechar decisão de exemplo');
    const autor = exigirTexto(req.body?.autor, 'autor', 160);
    const motivo = typeof req.body?.motivo === 'string' ? exigirTexto(req.body.motivo, 'motivo') : null;
    const r = await valor.finalizarDecisao(req.params.id, destino);
    if (r.erro) throw new ErroRequisicao(409, r.erro);
    if (!r.decisao) throw new ErroRequisicao(409, 'decisão já está fechada');
    // A decisao operacional fecha o ciclo humano dela, nunca a pendencia
    // fisica do caso: essa continua exigindo a regra probatoria propria.
    await ctx.store.paraWorkspace(atual.workspaceId).append(atual.pedidoId, destino === 'concluida' ? 'decisao_concluida' : 'decisao_cancelada', {
      casoId: atual.casoId,
      decisaoId: atual.id,
      autor,
      ...(motivo ? { motivo } : {}),
      origem: 'humana',
    });
    return { decisao: r.decisao };
  };

  app.post<{ Params: { id: string }; Body: { autor?: unknown; motivo?: unknown } }>('/api/decisoes/:id/concluir', { config: ctx.limiteEscrita }, async (req) => finalizarDecisao(req, 'concluida'));
  app.post<{ Params: { id: string }; Body: { autor?: unknown; motivo?: unknown } }>('/api/decisoes/:id/cancelar', { config: ctx.limiteEscrita }, async (req) => finalizarDecisao(req, 'cancelada'));

  app.post<{ Params: { id: string }; Body: { autor?: unknown } }>('/api/acoes/:id/ciencia', { config: ctx.limiteEscrita }, async (req) => {
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    const atual = await valor.acao(req.params.id);
    if (!atual) throw new ErroRequisicao(404, 'ação não encontrada');
    exigirNaoSeed(ctx, atual.workspaceId, 'registrar ciência em ação de exemplo');
    const autor = exigirTexto(req.body?.autor, 'autor', 160);
    const acao = await valor.cienciaAcao(req.params.id, autor);
    if (!acao) throw new ErroRequisicao(409, 'ação não pode receber ciência neste estado');
    await ctx.store.paraWorkspace(atual.workspaceId).append(atual.pedidoId, 'acao_ciencia', { casoId: atual.casoId, decisaoId: atual.decisaoId, acaoId: atual.id, autor });
    return { acao };
  });

  app.post<{ Params: { id: string }; Body: { autor?: unknown; evidenciaHash?: unknown } }>('/api/acoes/:id/concluir', { config: ctx.limiteEscrita }, async (req) => {
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    const atual = await valor.acao(req.params.id);
    if (!atual) throw new ErroRequisicao(404, 'ação não encontrada');
    exigirNaoSeed(ctx, atual.workspaceId, 'concluir ação de exemplo');
    const autor = exigirTexto(req.body?.autor, 'autor', 160);
    const evidenciaHash = req.body?.evidenciaHash === undefined || req.body.evidenciaHash === null ? null : exigirHash(req.body.evidenciaHash);
    const ledger = ctx.store.paraWorkspace(atual.workspaceId);
    const decisao = await valor.decisao(atual.decisaoId);
    const exigeProvaEntrega = decisao !== null && conclusaoExigeEvidencia(decisao.tipo);
    // O servidor resolve a evidencia de verdade: precisa existir na cadeia
    // deste pedido, ser documento recebido e — quando a decisao pede
    // comprovante de entrega — declarar entrega. Hash arbitrario, evento
    // interno, documento de outro pedido ou correcao fiscal falham aqui.
    let documentoProvaEntrega = false;
    if (evidenciaHash !== null) {
      const trilha = await ledger.eventosDoPedido(atual.pedidoId);
      const r = resolverEvidencia(trilha, evidenciaHash, exigeProvaEntrega);
      if (!r.ok) throw new ErroRequisicao(422, mensagemErroEvidencia(r.erro));
      documentoProvaEntrega = exigeProvaEntrega;
    }
    const r = await valor.concluirAcao(req.params.id, autor, evidenciaHash);
    if (!r.acao) throw new ErroRequisicao(r.erro ? 422 : 409, r.erro ?? 'ação não pode ser concluída neste estado');
    const eventos: Array<{ tipo: Evento['tipo']; payload: Record<string, unknown> }> = [
      { tipo: 'acao_concluida', payload: { casoId: atual.casoId, decisaoId: atual.decisaoId, acaoId: atual.id, autor, evidenciaHash } },
    ];
    if (r.decisaoConcluida) {
      eventos.push({
        tipo: 'decisao_concluida',
        payload: { casoId: atual.casoId, decisaoId: atual.decisaoId, autor, origem: 'acoes' },
      });
    }
    // So a conclusao de uma solicitacao de comprovante com documento que
    // prova entrega vira POD: a validacao humana explicita e o proprio ato
    // de concluir vinculando. Concluir acao generica registra a evidencia na
    // acao, mas nunca vira comprovante de entrega automaticamente.
    if (evidenciaHash && documentoProvaEntrega) {
      eventos.push({ tipo: 'comprovante_vinculado', payload: { casoId: atual.casoId, acaoId: atual.id, evidenciaHash, valido: true, autor } });
    }
    await ledger.appendVarios(atual.pedidoId, eventos);
    // O fechamento segue a mesma regra deterministica do pipeline: entrega
    // declarada + comprovante valido. Ciencia nunca conclui e evidencia sem
    // adequacao probatoria nao fecha pendencia fisica.
    await fecharPeloMotor(ledger, atual.pedidoId);
    return { acao: r.acao };
  });

  app.post<{ Params: { id: string }; Body: { autor?: unknown; evidenciaHash?: unknown; valido?: unknown } }>('/api/casos/:id/comprovante', { config: ctx.limiteEscrita }, async (req) => {
    const alvo = await localizarCaso(ctx, req.workspace, req.params.id);
    if (!alvo) throw new ErroRequisicao(404, 'caso não encontrado');
    exigirNaoSeed(ctx, alvo.workspaceId, 'vincular comprovante em caso de exemplo');
    const autor = exigirTexto(req.body?.autor, 'autor', 160);
    const evidenciaHash = exigirHash(req.body?.evidenciaHash);
    if (req.body?.valido !== true) throw new ErroRequisicao(422, 'somente comprovante validado por humano pode ser vinculado');
    // Comprovante de entrega exige documento recebido deste pedido que
    // declare a entrega: nem hash arbitrario, nem evento interno, nem
    // correcao fiscal, nem a propria declaracao de status servem.
    const resolucao = resolverEvidencia(alvo.eventos, evidenciaHash, true);
    if (!resolucao.ok) throw new ErroRequisicao(422, mensagemErroEvidencia(resolucao.erro));
    await alvo.ledger.append(alvo.caso.pedidoId, 'comprovante_vinculado', { casoId: alvo.caso.id, evidenciaHash, valido: true, autor });
    // Validado por humano e vinculado, o fechamento e a mesma regra
    // deterministica do pipeline (entrega declarada + comprovante valido).
    await fecharPeloMotor(alvo.ledger, alvo.caso.pedidoId);
    return { ok: true, entrega: estadoEntrega(await alvo.ledger.eventosDoPedido(alvo.caso.pedidoId), alvo.caso.id) };
  });

  app.get<{ Params: { id: string } }>('/api/casos/:id/dossie', async (req) => {
    const alvo = await localizarCaso(ctx, req.workspace, req.params.id);
    if (!alvo) throw new ErroRequisicao(404, 'caso não encontrado');
    const valor = ctx.valorStore.paraWorkspace(alvo.workspaceId);
    return { dossie: montarDossie({ caso: alvo.caso, eventos: alvo.eventos, decisoes: await valor.decisoesDoCaso(alvo.caso.id), acoes: await valor.acoesDoCaso(alvo.caso.id) }) };
  });

  app.post<{ Params: { id: string }; Body: { criadoPor?: unknown; expiraEm?: unknown } }>('/api/casos/:id/compartilhamentos', { config: ctx.limiteEscrita }, async (req) => {
    const alvo = await localizarCaso(ctx, req.workspace, req.params.id);
    if (!alvo) throw new ErroRequisicao(404, 'caso não encontrado');
    exigirNaoSeed(ctx, alvo.workspaceId, 'compartilhar caso de exemplo');
    const criadoPor = exigirTexto(req.body?.criadoPor, 'criadoPor', 160);
    const out = await ctx.valorStore.paraWorkspace(alvo.workspaceId).criarCompartilhamento({
      casoId: alvo.caso.id,
      pedidoId: alvo.caso.pedidoId,
      criadoPor,
      expiraEm: isoOpcional(req.body?.expiraEm, 'expiraEm'),
    });
    // url e o link legivel para humanos no cliente web; apiUrl e o JSON
    // bruto do mesmo escopo. O POST nunca vira escrita: o escopo
    // dossie_leitura rejeita qualquer mutacao (rotas abaixo).
    return { id: out.id, token: out.token, escopo: 'dossie_leitura', url: `/#/dossie-compartilhado/${out.token}`, apiUrl: `/api/dossie-compartilhado/${out.token}` };
  });

  const dossieCompartilhado = async (token: string) => {
    const link = await ctx.valorStore.compartilhamentoPorToken(token);
    if (!link) throw new ErroRequisicao(404, 'compartilhamento inválido');
    const ledger = ctx.store.paraWorkspace(link.workspaceId);
    const eventos = await ledger.eventosDoPedido(link.pedidoId);
    const caso = projetarCasos(eventos).find((c) => c.id === link.casoId);
    if (!caso) throw new ErroRequisicao(404, 'compartilhamento inválido');
    const valor = ctx.valorStore.paraWorkspace(link.workspaceId);
    return {
      escopo: 'dossie_leitura',
      dossie: montarDossie({ caso, eventos, decisoes: await valor.decisoesDoCaso(caso.id), acoes: await valor.acoesDoCaso(caso.id), compartilhado: true }),
    };
  };
  app.get<{ Params: { token: string } }>('/api/dossie-compartilhado/:token', async (req) => dossieCompartilhado(req.params.token));
  app.post<{ Params: { token: string } }>('/api/dossie-compartilhado/:token', async () => {
    throw new ErroRequisicao(403, 'escopo dossie_leitura não permite escrever, contestar, aprovar ou resolver');
  });

  app.get('/api/transportadoras', async (req) => {
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    const ts = await valor.transportadoras();
    return { transportadoras: await Promise.all(ts.map(async (t) => ({ ...t, contatos: await valor.contatosTransportadora(t.id) }))) };
  });

  app.post<{ Body: { nome?: unknown; cnpj?: unknown } }>('/api/transportadoras', { config: ctx.limiteEscrita }, async (req) => {
    exigirNaoSeed(ctx, req.workspace, 'cadastrar transportadora');
    const nome = exigirTexto(req.body?.nome, 'nome', 200);
    try {
      return { transportadora: await ctx.valorStore.paraWorkspace(req.workspace).criarTransportadora({ nome, cnpj: typeof req.body?.cnpj === 'string' ? req.body.cnpj : null }) };
    } catch (e) {
      return erro400(e);
    }
  });

  app.patch<{ Params: { id: string }; Body: { nome?: unknown; cnpj?: unknown } }>('/api/transportadoras/:id', { config: ctx.limiteEscrita }, async (req) => {
    exigirNaoSeed(ctx, req.workspace, 'editar transportadora');
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    try {
      const t = await valor.atualizarTransportadora(req.params.id, {
        ...(typeof req.body?.nome === 'string' ? { nome: exigirTexto(req.body.nome, 'nome', 200) } : {}),
        ...(req.body && 'cnpj' in req.body ? { cnpj: typeof req.body.cnpj === 'string' ? req.body.cnpj : null } : {}),
      });
      if (!t) throw new ErroRequisicao(404, 'transportadora não encontrada');
      return { transportadora: t };
    } catch (e) {
      return erro400(e);
    }
  });

  app.post<{ Params: { id: string }; Body: { nome?: unknown; canal?: unknown; destino?: unknown; naoContatarIa?: unknown } }>('/api/transportadoras/:id/contatos', { config: ctx.limiteEscrita }, async (req) => {
    exigirNaoSeed(ctx, req.workspace, 'cadastrar contato de transportadora');
    const canal = typeof req.body?.canal === 'string' && ['email', 'whatsapp', 'ligacao'].includes(req.body.canal) ? (req.body.canal as CanalContato) : null;
    if (!canal) throw new ErroRequisicao(400, 'canal invalido');
    const contato = await ctx.valorStore.paraWorkspace(req.workspace).adicionarContatoTransportadora(req.params.id, {
      nome: exigirTexto(req.body?.nome, 'nome', 200),
      canal,
      destino: exigirTexto(req.body?.destino, 'destino', 200),
      naoContatarIa: req.body?.naoContatarIa === true,
    });
    if (!contato) throw new ErroRequisicao(404, 'transportadora não encontrada');
    return { contato };
  });

  app.get('/api/viagens', async (req) => ({ viagens: await ctx.valorStore.paraWorkspace(req.workspace).viagens() }));

  app.post<{ Body: { transportadoraId?: unknown; codigo?: unknown; tipo?: unknown } }>('/api/viagens', { config: ctx.limiteEscrita }, async (req) => {
    exigirNaoSeed(ctx, req.workspace, 'cadastrar viagem');
    const viagem = await ctx.valorStore.paraWorkspace(req.workspace).criarViagem({
      transportadoraId: exigirTexto(req.body?.transportadoraId, 'transportadoraId', 100),
      codigo: exigirTexto(req.body?.codigo, 'codigo', 100),
      tipo: req.body?.tipo === 'romaneio' ? 'romaneio' : 'viagem',
    });
    if (!viagem) throw new ErroRequisicao(404, 'transportadora não encontrada');
    return { viagem };
  });

  app.post<{ Params: { id: string }; Body: { pedidoId?: unknown; chaveNfe?: unknown } }>('/api/viagens/:id/cargas', { config: ctx.limiteEscrita }, async (req) => {
    exigirNaoSeed(ctx, req.workspace, 'associar carga');
    const pedidoId = exigirTexto(req.body?.pedidoId, 'pedidoId', 120);
    if (!(await ctx.store.paraWorkspace(req.workspace).pedidoExiste(pedidoId))) throw new ErroRequisicao(404, 'pedido não encontrado');
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    if (!(await valor.viagem(req.params.id))) throw new ErroRequisicao(404, 'viagem não encontrada');
    const chaveNfe = valorString(req.body?.chaveNfe);
    if (chaveNfe && !/^\d{44}$/.test(chaveNfe)) throw new ErroRequisicao(422, 'chaveNfe deve ter 44 dígitos para permitir matching forte');
    const ok = await valor.associarCarga(req.params.id, pedidoId, chaveNfe);
    if (!ok) throw new ErroRequisicao(404, 'viagem não encontrada');
    await ctx.store.paraWorkspace(req.workspace).append(pedidoId, 'carga_associada', { viagemId: req.params.id, ...(valorString(req.body?.chaveNfe) ? { chaveNfe: valorString(req.body?.chaveNfe) } : {}) });
    return { ok: true };
  });

  // RF33: uma mensagem logica por viagem. Idempotente: repetir o POST nao
  // duplica cobranca nem envio fora da janela; a resposta traz os eventos
  // gravados para o cliente atualizar sem depender de SSE.
  app.post<{ Params: { id: string } }>('/api/viagens/:id/solicitar-posicao', { config: ctx.limiteEscrita }, async (req) => {
    exigirNaoSeed(ctx, req.workspace, 'solicitar posição de viagem');
    const ledger = ctx.store.paraWorkspace(req.workspace);
    const r = await solicitarPosicaoViagem(ledger, req.params.id);
    if (r.status === 'erro') {
      if (r.motivo === 'envio_em_andamento') throw new ErroRequisicao(409, 'já existe envio desta viagem em andamento; aguarde a confirmação antes de reenviar');
      if (r.motivo === 'carga_sem_chave_nfe') throw new ErroRequisicao(422, 'toda carga da viagem precisa de chave NF-e válida de 44 dígitos antes da solicitação agrupada');
      throw new ErroRequisicao(r.motivo === 'viagem_sem_cargas' ? 422 : 404, r.motivo === 'viagem_sem_cargas' ? 'viagem sem cargas associadas' : 'viagem não encontrada');
    }
    return {
      ok: r.ok,
      criada: r.criada,
      naJanela: r.naJanela,
      ...(r.motivo ? { motivo: r.motivo } : {}),
      solicitacao: r.solicitacao,
      cobrancas: r.cobrancas.map((c) => ({ id: c.id, pedidoId: c.pedidoId, status: c.status })),
      eventos: r.eventos,
    };
  });

  app.get<{ Params: { id: string } }>('/api/viagens/:id/solicitacoes', async (req) => {
    const valor = ctx.valorStore.paraWorkspace(req.workspace);
    if (!(await valor.viagem(req.params.id))) throw new ErroRequisicao(404, 'viagem não encontrada');
    const solicitacoes = await valor.solicitacoesDaViagem(req.params.id);
    const cargas = await valor.cargasDaViagem(req.params.id);
    return { solicitacoes, cargas };
  });

  app.get<{ Querystring: { horas?: string; workspace?: string; incluirDemonstracao?: string } }>('/api/metricas-operacionais', async (req) => {
    const horas = parseJanelaQuery(req.query.horas);
    const sessao = ctx.store.paraWorkspace(req.workspace);
    const pedidos = await sessao.listarPedidos();
    const filtro = typeof req.query.workspace === 'string' && req.query.workspace ? req.query.workspace : null;
    const eventos: EventoComWorkspace[] = [];
    let casos = 0;
    for (const p of pedidos) {
      if (filtro && p.workspaceId !== filtro) continue;
      const ledger = ctx.store.paraWorkspace(p.workspaceId);
      const evs = await ledger.eventosDoPedido(p.pedidoId);
      casos += projetarCasos(evs).length;
      eventos.push(...evs.map((evento) => ({ workspaceId: p.workspaceId, evento })));
    }
    return calcularMetricasOperacionais({
      eventos,
      totalPedidos: filtro ? pedidos.filter((p) => p.workspaceId === filtro).length : pedidos.length,
      totalCasos: casos,
      agoraMs: Date.now(),
      horas,
      workspaceFiltro: filtro,
      seedWorkspace: ctx.seedWs,
      incluirDemonstracao:
        req.query.incluirDemonstracao === '1' || ehWorkspaceDemonstracao(filtro) || ehWorkspaceDemonstracao(req.workspace),
    });
  });
}

export { CAMPOS_OPERACIONAIS, TIPOS_DECISAO, cnpjValido, normalizarCnpj };
