// Tools de escrita do agente (spec 0009, RF8-RF10): rascunho deterministico
// e escritas reais por notificarTarefa e pelo motor de propagacao, dentro
// de transacao e so sobre pedido gravavel da sessao. Pedido da seed volta
// seed_somente_leitura estruturado — o GenUI do exemplo ainda compoe, e o
// modelo explica o bloqueio sem quebrar o loop.

import { projetarCasos } from '../../shared/casos.js';
import { divergenciasDaNovaFonte } from '../../shared/divergence.js';
import { CANAIS_CONTATO, type CampoVigiado, type Caso, type Divergencia, type Evento, type Notificacao, type Parte } from '../../shared/model.js';
import { camposPorFonte } from '../../shared/projection.js';
import { propagarTodas } from '../../shared/rules.js';
import { filtrarCompromisso } from '../../operador/agente/filtro-compromisso.js';
import type { SnapshotPolitica } from '../../operador/fluxo/caso.js';
import { canalEntrega, notificarTarefa } from '../nvoip.js';
import type { LedgerStore } from '../store.js';
import { pedidoDaTool, recusaSeedSomenteLeitura } from './resolvedor.js';
import type { CanalAcionamento, ResultadoTool, ToolAgente } from './tipos.js';
import {
  ENUM_CAMPO,
  ENUM_PARTE,
  PARTES_SET,
  PROP_PEDIDO,
  ROTULO_PARTE,
  campoOpcional,
  definirTool,
  destinoParcial,
  exigirObjeto,
  exigirParte,
  textoOpcional,
} from './validacao.js';

// Canais que o Assistente aceita pedir no acionamento (spec 0021, RF8): os
// três do operador hoje e o portal, que entra junto na implantação.
export const CANAIS_ACIONAMENTO = ['email', 'ligacao', 'whatsapp', 'portal'] as const;

function canalOpcional(obj: Record<string, unknown>): CanalAcionamento | undefined {
  const v = obj['canal'];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string' || !(CANAIS_ACIONAMENTO as readonly string[]).includes(v)) {
    throw new Error(`O canal precisa ser um destes: ${CANAIS_ACIONAMENTO.join(', ')}.`);
  }
  return v as CanalAcionamento;
}

function parteOpcional(obj: Record<string, unknown>): Parte | undefined {
  return obj['parte'] === undefined || obj['parte'] === null ? undefined : exigirParte(obj);
}

// Orientação livre do analista para o operador: promessa, pagamento ou
// retorno é compromisso, e quem promete é o analista (spec 0019, RF9).
function mensagemOpcional(obj: Record<string, unknown>): string | undefined {
  const mensagem = textoOpcional(obj, 'mensagem');
  if (!mensagem) return undefined;
  if (mensagem.length > 500) throw new Error('A mensagem pode ter no máximo 500 caracteres.');
  const f = filtrarCompromisso(mensagem);
  if (!f.ok) {
    throw new Error('A mensagem pede um compromisso (prazo, pagamento, desconto ou retorno): quem promete é o analista, não o operador.');
  }
  return mensagem;
}

// Fábrica de recusa estruturada já com o pedido resolvido.
const falhaNoPedido =
  (pedidoId: string) =>
  (codigo: string, mensagem: string, resumo: string): ResultadoTool => ({
    ok: false,
    dados: { erro: codigo, mensagem },
    resumo,
    pedidoIdResolvido: pedidoId,
  });

type ResolucaoCaso = { ok: true; caso: Caso; eventos: Evento[] } | { ok: false; falha: ResultadoTool };

// Caso da tool: o id dado (precisa existir no pedido) ou a única
// divergência aberta. Devolve também os eventos já lidos, para quem
// continua olhando a trilha do caso.
async function casoDoPedido(
  sessao: LedgerStore,
  workspaceId: string,
  pedidoId: string,
  casoArg: string | undefined,
): Promise<ResolucaoCaso> {
  const falha = falhaNoPedido(pedidoId);
  const eventos = await sessao.paraWorkspace(workspaceId).eventosDoPedido(pedidoId);
  const casos = projetarCasos(eventos);
  if (casoArg) {
    const caso = casos.find((c) => c.id === casoArg);
    return caso
      ? { ok: true, caso, eventos }
      : { ok: false, falha: falha('caso_nao_encontrado', `Não encontrei o caso ${casoArg} neste pedido.`, 'Caso não encontrado') };
  }
  const abertas = casos.filter((c) => c.origem === 'divergencia' && c.status !== 'resolvido');
  if (abertas.length === 1) return { ok: true, caso: abertas[0]!, eventos };
  return {
    ok: false,
    falha: falha(
      abertas.length === 0 ? 'sem_divergencia_aberta' : 'caso_ambiguo',
      abertas.length === 0
        ? 'O pedido nao tem divergencia aberta para o operador cobrar.'
        : `O pedido tem ${abertas.length} divergencias abertas: diga qual caso (${abertas.map((c) => c.id).join(', ')}).`,
      abertas.length === 0 ? 'Sem divergência aberta' : 'Mais de uma divergência aberta',
    ),
  };
}

// operador_assumiu mais recente do caso: carrega o fluxoId, a parte e a
// foto da política usada pela escada dele.
function assumiuDoCaso(eventos: readonly Evento[], casoId: string): Evento | undefined {
  return [...eventos]
    .reverse()
    .find((e) => e.tipo === 'operador_assumiu' && (e.payload as { casoId?: unknown }).casoId === casoId);
}

export const TOOLS_ESCRITA: ToolAgente[] = [
  definirTool<{ pedido?: string; parte: Parte }>({
    nome: 'preparar_notificacao',
    descricao:
      'Prepara o rascunho de aviso para um setor a partir da tarefa real do pedido (campo divergente e valores das fontes), conferindo contato e canal na agenda. Nao envia nada.',
    schema: {
      type: 'object',
      properties: { ...PROP_PEDIDO, parte: { ...ENUM_PARTE, description: 'Setor a avisar' } },
      required: ['parte'],
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return { pedido: textoOpcional(obj, 'pedido'), parte: exigirParte(obj) };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, projecao: proj } = r.resolvido;
      const tarefa = [...proj.tarefas].reverse().find((t) => t.parte === args.parte) ?? null;
      // Mesmo contato que enviar_notificacao usaria (notificarTarefa).
      const contato = await ctx.sessao.contatoDaParte(args.parte, CANAIS_CONTATO);
      const canalOk = contato !== null && canalEntrega(contato.canal);
      const podeEnviar = tarefa !== null && canalOk;
      const motivoBloqueio = tarefa === null ? 'sem_tarefa' : contato === null ? 'sem_contato' : !canalOk ? 'canal_incompativel' : undefined;
      return {
        ok: true,
        dados: {
          pedidoId,
          parte: args.parte,
          rascunho: tarefa
            ? {
                parte: args.parte,
                campo: tarefa.divergencia.campo,
                mensagemSugerida: `${tarefa.titulo}: ${tarefa.detalhe}`.slice(0, 220),
                via: 'deterministico',
              }
            : null,
          contato: contato ? { nome: contato.nome, canal: contato.canal, destino: destinoParcial(contato.destino) } : null,
          podeEnviar,
          ...(motivoBloqueio ? { motivoBloqueio } : {}),
        },
        resumo:
          tarefa === null
            ? `Sem tarefa aberta para ${ROTULO_PARTE[args.parte]} no pedido ${pedidoId.slice(-6)}`
            : `Rascunho para ${ROTULO_PARTE[args.parte]} pronto${canalOk ? '' : ' (sem canal de envio)'}`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['cartoes_despacho', 'checklist_papel'],
      };
    },
  }),

  definirTool<{ pedido?: string; parte: Parte }>({
    nome: 'enviar_notificacao',
    descricao:
      'Envia de verdade o aviso da ultima tarefa do setor pela provedora configurada e grava o evento de notificacao no pedido. So funciona em pedido da sessao, nunca nos exemplos.',
    schema: {
      type: 'object',
      properties: { ...PROP_PEDIDO, parte: { ...ENUM_PARTE, description: 'Setor a avisar' } },
      required: ['parte'],
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return { pedido: textoOpcional(obj, 'pedido'), parte: exigirParte(obj) };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      // A9: pedido do exemplo compartilhado e somente leitura para todos.
      // A recusa carrega a parte pedida: o GenUI ainda monta os cartoes de
      // despacho do exemplo para ilustrar o que seria enviado.
      if (workspaceId === ctx.seedWs) {
        return recusaSeedSomenteLeitura({ pedidoId, parte: args.parte, blocos: ['cartoes_despacho'] });
      }
      // Tarefa projetada fora do lock: textoParaTarefa (LLM) e o POST da
      // provedora ja ocupam a transacao tempo demais para carregar tambem
      // a leitura+projecao do pedido (a projecao resolvida ja veio da
      // tool). A tx segura o lock so para a sequencia enviar->registrar.
      const tarefa = [...r.resolvido.projecao.tarefas].reverse().find((t) => t.parte === args.parte) ?? null;
      const exec = await ctx.sessao.transaction(async (tx) => {
        await tx.travarPedido(pedidoId);
        const ev = await notificarTarefa(tx, pedidoId, tarefa, { registrarSempre: true, parte: args.parte });
        const n = ev?.payload as unknown as Notificacao | undefined;
        const gravados: Evento[] = ev ? [ev] : [];
        const evMandato = await tx.append(pedidoId, 'mandato', {
          ator: 'workspace',
          texto: (ctx.texto ?? '').slice(0, 500),
          acao: 'notificar',
          filtros: { parte: args.parte },
          resultado: { status: n?.status ?? 'nao_entregue', ...(n?.motivo ? { motivo: n.motivo } : {}) },
        });
        gravados.push(evMandato);
        return { n, gravados };
      });
      const n = exec.n;
      return {
        ok: true,
        dados: {
          pedidoId,
          parte: args.parte,
          status: n?.status ?? 'nao_entregue',
          ...(n?.motivo !== undefined ? { motivo: n.motivo } : {}),
          ...(n?.canal !== undefined && n.canal !== null ? { canal: n.canal } : {}),
          ...(n?.mensagem ? { mensagem: n.mensagem } : {}),
        },
        resumo:
          n?.status === 'entregue'
            ? `Aviso entregue para ${ROTULO_PARTE[args.parte]}${n.canal ? ` por ${n.canal}` : ''}`
            : `Aviso não entregue para ${ROTULO_PARTE[args.parte]}${n?.motivo ? ` (${n.motivo})` : ''}`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['cartoes_despacho', 'checklist_papel'],
        eventos: exec.gravados,
      };
    },
  }),

  definirTool<{ pedido?: string; campo?: CampoVigiado }>({
    nome: 'propagar_divergencias',
    descricao:
      'Repropaga as divergencias do pedido pelo motor deterministico e grava so o que ainda nao existe na cadeia (divergencias e tarefas novas). So funciona em pedido da sessao.',
    schema: {
      type: 'object',
      properties: { ...PROP_PEDIDO, campo: { ...ENUM_CAMPO, description: 'Restringe a propagacao a um campo vigiado' } },
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return { pedido: textoOpcional(obj, 'pedido'), campo: campoOpcional(obj) };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      if (workspaceId === ctx.seedWs) {
        return recusaSeedSomenteLeitura({ pedidoId, blocos: ['domino_impacto'] });
      }
      // Mesmo caminho do propagarPedido do mandato classico: recomputa pelo
      // motor e grava so o que falta, dentro de transacao com lock do pedido.
      const exec = await ctx.sessao.transaction(async (tx) => {
        await tx.travarPedido(pedidoId);
        const eventos = await tx.eventosDoPedido(pedidoId);
        const fontes = [...camposPorFonte(eventos).entries()].map(([fonte, campos]) => ({ fonte, campos }));
        const vistos = new Set<string>();
        const divs: Divergencia[] = [];
        for (let i = 1; i < fontes.length; i++) {
          for (const d of divergenciasDaNovaFonte(fontes[i]!, fontes.slice(0, i))) {
            const chave = `${d.campo}|${d.fonteA}|${d.fonteB}`;
            if (vistos.has(chave) || (args.campo && d.campo !== args.campo)) continue;
            vistos.add(chave);
            divs.push(d);
          }
        }
        const tarefas = propagarTodas(divs);
        const gravados: Evento[] = [];
        for (const d of divs) {
          if (!(await tx.eventoExiste(pedidoId, 'divergencia', { ...d }))) {
            gravados.push(await tx.append(pedidoId, 'divergencia', { ...d }));
          }
        }
        for (const t of tarefas) {
          if (!(await tx.eventoExiste(pedidoId, 'tarefa', { ...t }))) {
            gravados.push(await tx.append(pedidoId, 'tarefa', { ...t }));
          }
        }
        const evMandato = await tx.append(pedidoId, 'mandato', {
          ator: 'workspace',
          texto: (ctx.texto ?? '').slice(0, 500),
          acao: 'propagar',
          filtros: { ...(args.campo ? { campo: args.campo } : {}) },
          resultado: { divergencias: divs.length, tarefas: tarefas.length, eventosNovos: gravados.length },
        });
        gravados.push(evMandato);
        return { divs, tarefas, gravados };
      });
      return {
        ok: true,
        dados: {
          pedidoId,
          divergencias: exec.divs.length,
          tarefas: exec.tarefas.length,
          eventosNovos: exec.gravados.length - 1, // fora o evento mandato
        },
        resumo: `Propagação concluída: ${exec.gravados.length - 1} evento(s) novo(s) no pedido ${pedidoId.slice(-6)}`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['domino_impacto', 'checklist_papel'],
        eventos: exec.gravados,
      };
    },
  }),

  // Spec 0020 (RF6): aciona o operador pela mesma regra e política da rota.
  // Spec 0021 (RF8): aceita o canal preferido e a orientação do analista
  // (sem promessa de prazo, pagamento ou retorno). Sem caso informado, usa
  // a única divergência aberta do pedido.
  definirTool<{ pedido?: string; caso?: string; canal?: CanalAcionamento; mensagem?: string }>({
    nome: 'acionar_operador',
    descricao:
      'Aciona o operador autonomo numa divergencia aberta do pedido: ele cobra a transportadora sozinho dentro da politica (horario, tentativas, teto de custo). Aceita "canal" (email, ligacao, whatsapp, portal) para o primeiro degrau preferido e "mensagem" com a orientacao do analista, sem prometer prazo, pagamento ou retorno. So em pedido da sessao.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        caso: { type: 'string', description: 'Id do caso (pedido:seq); opcional quando ha uma so divergencia aberta' },
        canal: { type: 'string', enum: [...CANAIS_ACIONAMENTO], description: 'Canal preferido para o primeiro contato do operador' },
        mensagem: { type: 'string', description: 'Orientacao do analista para o operador; nao pode prometer prazo, pagamento ou retorno' },
      },
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return {
        pedido: textoOpcional(obj, 'pedido'),
        caso: textoOpcional(obj, 'caso'),
        canal: canalOpcional(obj),
        mensagem: mensagemOpcional(obj),
      };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      if (workspaceId === ctx.seedWs) return recusaSeedSomenteLeitura({ pedidoId });
      const falha = falhaNoPedido(pedidoId);
      if (!ctx.acionarOperador) return falha('operador_indisponivel', 'O operador nao esta disponivel nesta conversa.', 'Operador indisponível');
      const rc = await casoDoPedido(ctx.sessao, workspaceId, pedidoId, args.caso);
      if (!rc.ok) return rc.falha;
      const res = await ctx.acionarOperador(
        rc.caso.id,
        args.canal || args.mensagem ? { canal: args.canal, mensagem: args.mensagem } : undefined,
      );
      if (!res.ok) return falha(res.motivo ?? 'recusado', res.erro, `Operador não acionado: ${res.erro}`);
      return {
        ok: true,
        dados: {
          pedidoId,
          casoId: rc.caso.id,
          parte: res.parte,
          canalPedido: args.canal,
          mensagemEnviada: args.mensagem !== undefined,
        },
        resumo: `Operador acionado no caso ${rc.caso.id.split(':').pop()} do pedido ${pedidoId.slice(-6)}`,
        pedidoIdResolvido: pedidoId,
      };
    },
  }),

  // Spec 0021 (RF8): e-mail imediato do operador no caso. Nao chama o canal
  // direto: o efeito sai pelo mesmo caminho do fluxo (kill switch, politica,
  // limites e a marca de intencao), com a foto de quem o assumiu.
  definirTool<{ pedido?: string; caso?: string }>({
    nome: 'enviar_email_operador',
    descricao:
      'Manda ja o e-mail do operador no caso (a unica divergencia aberta ou o caso informado): sai pela politica e pelos limites do fluxo que assumiu, com a marca de intencao antes do envio — nunca direto no canal. O texto sai no modelo padrao da cobranca de status. O caso precisa ter operador (acionar_operador antes). So em pedido da sessao.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        caso: { type: 'string', description: 'Id do caso com operador; opcional quando ha uma so divergencia aberta' },
      },
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return { pedido: textoOpcional(obj, 'pedido'), caso: textoOpcional(obj, 'caso') };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      if (workspaceId === ctx.seedWs) return recusaSeedSomenteLeitura({ pedidoId });
      const falha = falhaNoPedido(pedidoId);
      if (!ctx.enviarEmailOperador) return falha('operador_indisponivel', 'O operador nao esta disponivel nesta conversa.', 'Operador indisponível');
      const rc = await casoDoPedido(ctx.sessao, workspaceId, pedidoId, args.caso);
      if (!rc.ok) return rc.falha;
      const { caso, eventos } = rc;
      const assumiu = assumiuDoCaso(eventos, caso.id);
      if (!assumiu) {
        return falha('operador_nao_acionado', 'O operador ainda nao foi acionado neste caso: acione antes de mandar e-mail.', 'Operador não acionado no caso');
      }
      const pa = assumiu.payload as { fluxoId?: unknown; parte?: unknown; politica?: unknown };
      const fluxoId = typeof pa.fluxoId === 'string' ? pa.fluxoId : undefined;
      const parte = typeof pa.parte === 'string' && PARTES_SET.has(pa.parte as Parte) ? (pa.parte as Parte) : undefined;
      const politica = pa.politica as SnapshotPolitica | undefined;
      if (!fluxoId || !parte || !politica) {
        return falha('assumiu_incompleto', 'O operador_assumiu do caso nao traz fluxoId, parte e politica.', 'Assumiu incompleto no caso');
      }
      // Tentativa livre na chave do contato_iniciado do caso: continua a
      // contagem das que o fluxo ja iniciou por e-mail.
      const tentativasEmail = eventos
        .filter(
          (e) =>
            e.tipo === 'contato_iniciado' &&
            (e.payload as { casoId?: unknown }).casoId === caso.id &&
            (e.payload as { canal?: unknown }).canal === 'email',
        )
        .map((e) => Number((e.payload as { tentativa?: unknown }).tentativa) || 0);
      const tentativa = tentativasEmail.length ? Math.max(...tentativasEmail) + 1 : 1;
      const res = await ctx.enviarEmailOperador({
        workspace: workspaceId,
        pedidoId,
        casoId: caso.id,
        parte,
        fluxoId,
        tentativa,
        politica,
      });
      const dadosBase = { pedidoId, casoId: caso.id, canal: 'email' };
      if (res.tipo === 'bloqueado') {
        return {
          ok: false,
          dados: { ...dadosBase, erro: 'politica', motivos: res.motivos },
          resumo: `A politica barrou o e-mail do caso ${caso.id}: ${res.motivos.join(', ')}`,
          pedidoIdResolvido: pedidoId,
        };
      }
      if (res.tipo === 'incerto') {
        return {
          ok: false,
          dados: { ...dadosBase, erro: 'incerto', chave: res.chave, motivo: res.motivo },
          resumo: `O e-mail do caso ${caso.id} ficou gravado sem confirmacao de envio: confira a cobranca antes de reenviar.`,
          pedidoIdResolvido: pedidoId,
        };
      }
      if (res.tipo === 'falhou') {
        return {
          ok: false,
          dados: { ...dadosBase, erro: res.motivo },
          resumo: `O e-mail do caso ${caso.id} falhou: ${res.motivo}.`,
          pedidoIdResolvido: pedidoId,
        };
      }
      const evMandato = await ctx.sessao.append(pedidoId, 'mandato', {
        acao: 'email_operador',
        resposta: `assistente: ${ctx.texto ?? 'enviar_email_operador'}`,
        resultado: { casoId: caso.id, canal: 'email', idExterno: res.idExterno, consultado: res.consultado },
      });
      return {
        ok: true,
        dados: { ...dadosBase, idExterno: res.idExterno, consultado: res.consultado },
        resumo: `E-mail do operador enviado no caso ${caso.id}${res.consultado ? ' (ja constava enviado)' : ''}`,
        pedidoIdResolvido: pedidoId,
        eventos: [evMandato],
      };
    },
  }),

  // Spec 0021 (RF8): tarefa do operador na divergencia do caso (ou na
  // primeira aberta do pedido). Entra na linha do tempo e na agenda do setor.
  definirTool<{ pedido?: string; caso?: string; parte?: Parte; titulo: string; detalhe?: string }>({
    nome: 'criar_tarefa_operador',
    descricao:
      'Grava uma tarefa no pedido para o setor escolhido (padrao: transportadora), ligada a divergencia do caso ou a primeira aberta do pedido. Entra na linha do tempo do caso e na agenda do setor. So em pedido da sessao.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        caso: { type: 'string', description: 'Id do caso; a tarefa nasce ligada a divergencia dele' },
        parte: { ...ENUM_PARTE, description: 'Setor dono da tarefa (padrao: transportadora)' },
        titulo: { type: 'string', description: 'O que a tarefa pede, em uma frase' },
        detalhe: { type: 'string', description: 'Contexto opcional para quem executa' },
      },
      required: ['titulo'],
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      const titulo = textoOpcional(obj, 'titulo');
      if (!titulo) throw new Error('A tarefa precisa de um titulo.');
      if (titulo.length > 200) throw new Error('O titulo pode ter no maximo 200 caracteres.');
      const detalhe = textoOpcional(obj, 'detalhe');
      if (detalhe && detalhe.length > 500) throw new Error('O detalhe pode ter no maximo 500 caracteres.');
      return {
        pedido: textoOpcional(obj, 'pedido'),
        caso: textoOpcional(obj, 'caso'),
        parte: parteOpcional(obj),
        titulo,
        detalhe,
      };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      if (workspaceId === ctx.seedWs) return recusaSeedSomenteLeitura({ pedidoId });
      const falha = falhaNoPedido(pedidoId);
      const eventos = await ctx.sessao.paraWorkspace(workspaceId).eventosDoPedido(pedidoId);
      const casos = projetarCasos(eventos);
      let caso: Caso | undefined;
      if (args.caso) {
        caso = casos.find((c) => c.id === args.caso);
        if (!caso) return falha('caso_nao_encontrado', `Não encontrei o caso ${args.caso} neste pedido.`, 'Caso não encontrado');
      }
      // A tarefa precisa de uma divergencia real: a do caso ou a primeira
      // aberta do pedido (o modelo exige o campo).
      const divergencia = caso?.divergencia ?? r.resolvido.projecao.divergencias[0];
      if (!divergencia) {
        return falha('sem_divergencia', 'O pedido nao tem divergencia para ligar a tarefa.', 'Sem divergência no pedido');
      }
      const parte = args.parte ?? 'transportadora';
      const payload = { parte, titulo: args.titulo, detalhe: args.detalhe, divergencia };
      const gravados = await ctx.sessao.transaction(async (tx) => {
        await tx.travarPedido(pedidoId);
        const evs: Evento[] = [];
        if (!(await tx.eventoExiste(pedidoId, 'tarefa', payload))) {
          evs.push(await tx.append(pedidoId, 'tarefa', payload));
        }
        evs.push(
          await tx.append(pedidoId, 'mandato', {
            acao: 'criar_tarefa',
            resposta: `assistente: ${ctx.texto ?? 'criar_tarefa_operador'}`,
            resultado: { casoId: caso?.id, titulo: args.titulo, parte },
          }),
        );
        return evs;
      });
      const evTarefa = gravados.length === 2 ? gravados[0] : undefined;
      return {
        ok: true,
        dados: {
          pedidoId,
          casoId: caso?.id,
          criada: evTarefa !== undefined,
          parte,
          tarefa: { titulo: args.titulo, detalhe: args.detalhe, divergencia },
        },
        resumo: evTarefa === undefined ? 'A tarefa ja constava no pedido (sem repeticao)' : `Tarefa criada para ${ROTULO_PARTE[parte]}: ${args.titulo}`,
        pedidoIdResolvido: pedidoId,
        eventos: gravados,
      };
    },
  }),

  // Spec 0021 (RF8): hora marcada para o operador voltar ao caso. O acordar
  // vale para o pedido inteiro; a hora sai em "em" (ISO) ou "daqui_a".
  definirTool<{ pedido?: string; caso?: string; em?: string; daqui_a?: string | number }>({
    nome: 'agendar_retorno_operador',
    descricao:
      'Agenda a hora em que o operador volta a olhar o caso do pedido: "em" com data/hora ISO ou "daqui_a" ("30m", "2h", "1d" ou minutos em numero). O acordar vale para o pedido inteiro. So em pedido da sessao.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        caso: { type: 'string', description: 'Id do caso; serve de contexto no registro do retorno' },
        em: { type: 'string', description: 'Data/hora ISO do retorno (ex.: 2026-11-29T14:00:00-03:00)' },
        daqui_a: { type: 'string', description: 'Retorno relativo: "30m", "2h", "1d" ou numero de minutos em texto ("90")' },
      },
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      const em = textoOpcional(obj, 'em');
      let daquiA: string | number | undefined;
      const d = obj['daqui_a'];
      if (typeof d === 'number') {
        if (!Number.isFinite(d)) throw new Error('O daqui_a precisa ser numero finito de minutos.');
        daquiA = d;
      } else if (d !== undefined && d !== null) {
        if (typeof d !== 'string') throw new Error('O daqui_a precisa ser texto ("30m") ou numero de minutos.');
        daquiA = d;
      }
      if ((em === undefined) === (daquiA === undefined)) {
        throw new Error('Diga um so: "em" com data/hora ou "daqui_a" com o intervalo.');
      }
      return { pedido: textoOpcional(obj, 'pedido'), caso: textoOpcional(obj, 'caso'), em, daqui_a: daquiA };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      if (workspaceId === ctx.seedWs) return recusaSeedSomenteLeitura({ pedidoId });
      const falha = falhaNoPedido(pedidoId);
      let emMs: number;
      if (args.em !== undefined) {
        emMs = Date.parse(args.em);
      } else {
        const minutos = minutosDaquiA(args.daqui_a!);
        if (!Number.isFinite(minutos) || minutos < 1 || minutos > 10080) {
          return falha('data_invalida', 'O daqui_a vale "30m", "2h", "1d" ou 1 a 10080 minutos.', 'Intervalo inválido');
        }
        emMs = Date.now() + minutos * 60_000;
      }
      if (!Number.isFinite(emMs)) {
        return falha('data_invalida', 'Nao entendi a hora do retorno: use ISO em "em" ou "30m"/"2h"/"1d"/minutos em "daqui_a".', 'Data inválida');
      }
      let caso: Caso | undefined;
      if (args.caso) {
        const rc = await casoDoPedido(ctx.sessao, workspaceId, pedidoId, args.caso);
        if (!rc.ok) return rc.falha;
        caso = rc.caso;
      }
      if (!ctx.agendarRetornoOperador) {
        return falha('operador_indisponivel', 'O operador nao esta disponivel nesta conversa.', 'Operador indisponível');
      }
      const res = await ctx.agendarRetornoOperador({ workspace: workspaceId, pedidoId, casoId: caso?.id, emMs });
      if (!res.ok) {
        return falha(res.erro, `Não consegui agendar o retorno: ${res.erro}.`, 'Retorno não agendado');
      }
      const iso = new Date(emMs).toISOString();
      const evMandato = await ctx.sessao.append(pedidoId, 'mandato', {
        acao: 'agendar_retorno',
        resposta: `assistente: ${ctx.texto ?? 'agendar_retorno_operador'}`,
        resultado: { casoId: caso?.id, em: iso },
      });
      return {
        ok: true,
        dados: { pedidoId, casoId: caso?.id, em: iso },
        resumo: `Retorno do operador agendado para ${iso}${caso ? ` no caso ${caso.id}` : ''}`,
        pedidoIdResolvido: pedidoId,
        eventos: [evMandato],
      };
    },
  }),
];

// "30m", "2h", "1d" ou numero de minutos em texto -> minutos.
function minutosDaquiA(v: string | number): number {
  if (typeof v === 'number') return v;
  const m = /^(\d{1,4})\s*([mhd])$/i.exec(v.trim());
  if (!m) return Number.NaN;
  const fator = m[2]!.toLowerCase() === 'd' ? 1440 : m[2]!.toLowerCase() === 'h' ? 60 : 1;
  return Number(m[1]) * fator;
}
