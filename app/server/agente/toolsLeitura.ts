// Tools de leitura do agente (spec 0009, RF6-RF7): consultam so a projecao
// do ledger e o motor compartilhado; a LLM escolhe a tool, nunca calcula.
// Cada uma sinaliza em blocosSugeridos quais blocos GenUI a resposta pede —
// o compositorGenUI transforma a trilha na visao composta ao fim do loop.

import { linhaDoTempoCaso, projetarCasos, type ItemLinhaTempo } from '../../shared/casos.js';
import { simularHipotese } from '../../shared/divergence.js';
import { raizMerkle } from '../../shared/merkle.js';
import {
  CAMPOS_VIGIADOS,
  CANAIS_CONTATO,
  type CamposObservados,
  type CampoVigiado,
  type Caso,
  type Parte,
} from '../../shared/model.js';
import { camposPorFonte, projetar } from '../../shared/projection.js';
import { propagarTodas } from '../../shared/rules.js';
import { normalizarValorHipotese } from '../mandatos.js';
import { pedidoDaTool } from './resolvedor.js';
import type { ToolAgente } from './tipos.js';
import {
  ENUM_CAMPO,
  ENUM_PARTE,
  PROP_PEDIDO,
  ROTULO_PARTE,
  campoOpcional,
  definirTool,
  destinoParcial,
  exigirObjeto,
  exigirPartes,
  textoOpcional,
} from './validacao.js';

// Blocos que cada leitura sugere: o dominio cobre divergencias, o
// comparador foca o conflito real e a linha do tempo conta a historia do
// pedido. Pedido consistente nao tem cascata nem conflito para mostrar.
const BLOCOS_PEDIDO_DIVERGENTE = ['domino_impacto', 'comparador_conflito', 'linha_tempo_causal', 'resumo_citado'] as const;
const BLOCOS_PEDIDO_CONSISTENTE = ['linha_tempo_causal', 'resumo_citado'] as const;

export const TOOLS_LEITURA: ToolAgente[] = [
  definirTool<{ limite?: number }>({
    nome: 'listar_pedidos',
    descricao:
      'Lista os pedidos visiveis no workspace (sessao do visitante + exemplos) com emitente, status, contagens de divergencias e tarefas.',
    schema: {
      type: 'object',
      properties: {
        limite: { type: 'integer', description: 'Maximo de pedidos a listar (padrao 15)' },
      },
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      const raw = obj['limite'];
      if (raw === undefined || raw === null) return {};
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) {
        throw new Error('O argumento "limite" precisa ser um numero positivo.');
      }
      return { limite: Math.min(30, Math.floor(raw)) };
    },
    executar: async (ctx, args) => {
      const lista = await ctx.sessao.listarPedidos();
      const pedidos = [];
      for (const item of lista.slice(0, args.limite ?? 15)) {
        const leitor = ctx.sessao.paraWorkspace(item.workspaceId);
        const proj = projetar(await leitor.eventosDoPedido(item.pedidoId));
        pedidos.push({
          pedidoId: item.pedidoId,
          chaveCurta: item.pedidoId.slice(-6),
          emitente: proj.pedido?.emitente.nome ?? null,
          destinatario: proj.pedido?.destinatario.nome ?? null,
          status: proj.pedido?.campos.status ?? null,
          divergencias: new Set(proj.divergencias.map((d) => d.campo)).size,
          tarefasAbertas: new Set(proj.tarefas.map((t) => `${t.parte}|${t.titulo}`)).size,
          daSessao: item.workspaceId === ctx.sessao.workspace,
        });
      }
      return {
        ok: true,
        dados: { total: lista.length, pedidos },
        resumo: `${lista.length} ${lista.length === 1 ? 'pedido visível' : 'pedidos visíveis'} no workspace`,
      };
    },
  }),

  definirTool<{ pedido?: string }>({
    nome: 'consultar_pedido',
    descricao:
      'Consulta um pedido: rota emitente-destinatario, itens, valores declarados por fonte, divergencias ativas, tarefas por setor, sinais e integridade da cadeia.',
    schema: { type: 'object', properties: { ...PROP_PEDIDO } },
    validar: (args) => ({ pedido: textoOpcional(exigirObjeto(args), 'pedido') }),
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId, projecao: proj } = r.resolvido;
      const leitor = ctx.sessao.paraWorkspace(workspaceId);
      const porFonte = camposPorFonte(await leitor.eventosDoPedido(pedidoId));
      const tarefasPorParte: Record<string, Array<{ titulo: string; detalhe: string; campo: CampoVigiado }>> = {};
      for (const t of proj.tarefas) {
        const lista = tarefasPorParte[t.parte] ?? [];
        lista.push({ titulo: t.titulo, detalhe: t.detalhe, campo: t.divergencia.campo });
        tarefasPorParte[t.parte] = lista;
      }
      return {
        ok: true,
        dados: {
          pedidoId,
          chaveCurta: pedidoId.slice(-6),
          emitente: proj.pedido?.emitente ?? null,
          destinatario: proj.pedido?.destinatario ?? null,
          itens: proj.pedido?.itens ?? [],
          camposConsolidados: proj.pedido?.campos ?? {},
          valoresPorFonte: proj.versoes.map((v) => ({
            fonte: v.fonte,
            versao: v.versao,
            campos: porFonte.get(v.fonte) ?? v.campos,
          })),
          divergencias: proj.divergencias,
          tarefasPorParte,
          sinais: proj.sinais.map((s) => ({ tipo: s.tipo, fonte: s.fonte, resumo: s.resumo })),
          notificacoes: proj.notificacoes.map((n) => ({ parte: n.parte, status: n.status, motivo: n.motivo ?? null })),
          integridade: { totalEventos: proj.totalEventos },
          daSessao: workspaceId === ctx.sessao.workspace,
        },
        resumo: `Pedido ${pedidoId.slice(-6)}: ${proj.divergencias.length} divergência(s), ${proj.tarefas.length} tarefa(s)`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos:
          proj.divergencias.length > 0 ? [...BLOCOS_PEDIDO_DIVERGENTE] : [...BLOCOS_PEDIDO_CONSISTENTE],
      };
    },
  }),

  definirTool<{ pedido?: string; campo?: CampoVigiado }>({
    nome: 'comparar_fontes',
    descricao:
      'Compara o valor de um campo vigiado entre as fontes do pedido (ou de todos os campos divergentes), com a versao que declarou cada valor.',
    schema: {
      type: 'object',
      properties: { ...PROP_PEDIDO, campo: { ...ENUM_CAMPO, description: 'Campo vigiado a comparar; omita para todos os divergentes' } },
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return { pedido: textoOpcional(obj, 'pedido'), campo: campoOpcional(obj) };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, projecao: proj } = r.resolvido;
      const campos = args.campo ? [args.campo] : [...new Set(proj.divergencias.map((d) => d.campo))];
      const comparacoes = campos.map((campo) => {
        const porFonte = proj.versoes
          .filter((v) => v.campos[campo] !== undefined)
          .map((v) => ({ fonte: v.fonte, versao: v.versao, valor: v.campos[campo] }));
        return {
          campo,
          porFonte,
          divergencias: proj.divergencias.filter((d) => d.campo === campo),
        };
      });
      return {
        ok: true,
        dados: { pedidoId, ...(args.campo ? { campo: args.campo } : {}), comparacoes },
        resumo:
          comparacoes.length === 0
            ? 'Nenhum campo divergente para comparar'
            : `${comparacoes.length} ${comparacoes.length === 1 ? 'campo comparado' : 'campos comparados'} entre fontes`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['comparador_conflito', 'matriz_focada', 'linha_tempo_causal'],
      };
    },
  }),

  definirTool<{ pedido?: string; campo: CampoVigiado; valor: string | number }>({
    nome: 'simular_cenario',
    descricao:
      'Simula um "e se?" sobre um campo vigiado (ex.: outra data de entrega, outro peso) sem gravar nada no ledger. Devolve divergencias e tarefas previstas.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        campo: { ...ENUM_CAMPO, description: 'Campo vigiado a alterar na hipotese' },
        valor: { type: 'string', description: 'Valor hipotetico em texto: data AAAA-MM-DD ou DD/MM/AAAA, numero (ex.: "600", "15") ou status' },
      },
      required: ['campo', 'valor'],
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      const campo = campoOpcional(obj);
      if (!campo) throw new Error(`Falta o campo a simular: use um de ${CAMPOS_VIGIADOS.join(', ')}.`);
      const valor = obj['valor'];
      if (typeof valor !== 'string' && typeof valor !== 'number') {
        throw new Error('Falta o valor da hipotese: texto ou numero (ex.: "2026-02-01", 600, "atrasada").');
      }
      return { pedido: textoOpcional(obj, 'pedido'), campo, valor };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, projecao: proj } = r.resolvido;
      // R-006: simulacao nunca grava. Mesma normalizacao do mandato classico
      // (data BR e numero em texto viram o formato do motor).
      const valor = normalizarValorHipotese(args.campo, args.valor);
      const hipotese = { [args.campo]: valor } as CamposObservados;
      const divergencias = simularHipotese(proj.versoes, hipotese);
      const tarefas = propagarTodas(divergencias);
      const partesImpactadas = [...new Set(tarefas.map((t) => t.parte))];
      return {
        ok: true,
        dados: {
          pedidoId,
          hipotese: { campo: args.campo, valor },
          divergencias,
          tarefas,
          partesImpactadas,
          simulacao: true,
        },
        resumo: `Simulação sem gravação: ${divergencias.length} divergência(s) e ${tarefas.length} tarefa(s) previstas`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['simulador_interativo', 'domino_impacto'],
      };
    },
  }),

  definirTool<{ pedido?: string; partes: Parte[] }>({
    nome: 'listar_tarefas_setor',
    descricao:
      'Lista as tarefas abertas do pedido agrupadas por setor, com o contato da agenda de cada setor pedido.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        partes: { type: 'array', items: { ...ENUM_PARTE }, description: 'Setores a listar (fornecedor, transportadora, cd, fiscal, financeiro)' },
      },
      required: ['partes'],
    },
    validar: (args) => {
      const obj = exigirObjeto(args);
      return { pedido: textoOpcional(obj, 'pedido'), partes: exigirPartes(obj) };
    },
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, projecao: proj } = r.resolvido;
      const setores = [];
      for (const parte of args.partes) {
        // O contato que receberia o aviso da tarefa (notificarTarefa).
        const contato = await ctx.sessao.contatoDaParte(parte, CANAIS_CONTATO);
        setores.push({
          parte,
          tarefas: proj.tarefas
            .filter((t) => t.parte === parte)
            .map((t) => ({ titulo: t.titulo, detalhe: t.detalhe, campo: t.divergencia.campo })),
          contato: contato ? { nome: contato.nome, canal: contato.canal, destino: destinoParcial(contato.destino) } : null,
        });
      }
      const parteFoco = args.partes[0];
      return {
        ok: true,
        // parteFoco orienta a lente do GenUI: o compositor aplica o papel
        // do primeiro setor pedido na visao de decisao.
        dados: { pedidoId, setores, ...(parteFoco ? { parte: parteFoco } : {}) },
        resumo: `Tarefas por setor (${args.partes.map((p) => ROTULO_PARTE[p]).join(', ')}) do pedido ${pedidoId.slice(-6)}`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['checklist_papel', 'domino_impacto', 'cartoes_despacho'],
      };
    },
  }),

  definirTool<{ pedido?: string }>({
    nome: 'consultar_auditoria',
    descricao:
      'Verifica a integridade da cadeia de eventos do pedido: hash elo a elo, total de eventos, raiz Merkle e ultima ancora registrada.',
    schema: { type: 'object', properties: { ...PROP_PEDIDO } },
    validar: (args) => ({ pedido: textoOpcional(exigirObjeto(args), 'pedido') }),
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      const leitor = ctx.sessao.paraWorkspace(workspaceId);
      const eventos = await leitor.eventosDoPedido(pedidoId);
      const verificacao = await leitor.auditar(pedidoId);
      const ancora = await leitor.ultimoAncora(pedidoId);
      return {
        ok: true,
        dados: {
          pedidoId,
          valida: verificacao.valida,
          totalEventos: verificacao.total,
          raizMerkle: raizMerkle(eventos.map((e) => e.hash)),
          ultimoAncora: ancora,
        },
        resumo: `Cadeia ${verificacao.valida ? 'íntegra' : 'com falha'}: ${verificacao.total} evento(s)`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['linha_tempo_causal'],
      };
    },
  }),

  // Spec 0020 (RF6): o que o operador fez nos casos do pedido, com o motivo
  // curto de cada decisão. Sem hash de evidência, telefone ou e-mail.
  definirTool<{ pedido?: string }>({
    nome: 'consultar_operador',
    descricao:
      'Conta o que o operador autonomo fez nos casos de um pedido: decisoes com o motivo, contatos por canal, respostas lidas e como o caso terminou.',
    schema: { type: 'object', properties: { ...PROP_PEDIDO } },
    validar: (args) => ({ pedido: textoOpcional(exigirObjeto(args), 'pedido') }),
    executar: async (ctx, args) => {
      const r = await pedidoDaTool(ctx, args.pedido);
      if ('falha' in r) return r.falha;
      const { pedidoId, workspaceId } = r.resolvido;
      const eventos = await ctx.sessao.paraWorkspace(workspaceId).eventosDoPedido(pedidoId);
      const casos = [];
      for (const caso of projetarCasos(eventos)) {
        const itens = linhaDoTempoCaso(eventos, caso.id).filter((i) => i.categoria !== 'caso');
        if (itens.length === 0) continue;
        casos.push({
          casoId: caso.id,
          origem: caso.origem,
          status: caso.status,
          ...(caso.pendencia?.motivo ? { motivoPendencia: caso.pendencia.motivo } : {}),
          passos: itens.slice(-15).map((i) => ({
            ts: i.ts,
            tipo: i.tipo,
            ...(i.canal ? { canal: i.canal } : {}),
            ...(i.acao ? { acao: i.acao } : {}),
            ...(i.racional ? { motivo: i.racional } : i.motivo ? { motivo: i.motivo } : {}),
            ...(i.resultado ? { resultado: i.resultado } : {}),
            ...(i.classe ? { classe: i.classe } : {}),
          })),
        });
      }
      return {
        ok: true,
        dados: { pedidoId, casos },
        resumo:
          casos.length === 0
            ? `O operador ainda não trabalhou no pedido ${pedidoId.slice(-6)}`
            : `Operador em ${casos.length} caso(s) do pedido ${pedidoId.slice(-6)}`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['linha_tempo_causal'],
      };
    },
  }),

  // Spec 0021 (RF8): a narração do operador em texto corrido. Nada de LLM:
  // a frase é determinística por decisão (verbo em primeira pessoa + o
  // motivo gravado no operador_decidiu), e a mesma composição sai no painel
  // (web/operacao/operador.ts, narrarDecisao — espelhadas de propósito).
  definirTool<{ pedido?: string; caso?: string }>({
    nome: 'narrar_operador',
    descricao:
      'Conta em texto corrido o que o operador fez no caso do pedido: assumiu, decidiu com o motivo gravado, contatos e como terminou. Determinística por decisão, sem LLM.',
    schema: {
      type: 'object',
      properties: {
        ...PROP_PEDIDO,
        caso: { type: 'string', description: 'Id do caso (pedido:seq); opcional quando um so caso tem operador' },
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
      const falha = (codigo: string, mensagem: string, resumo: string) => ({
        ok: false,
        dados: { erro: codigo, mensagem },
        resumo,
        pedidoIdResolvido: pedidoId,
      });
      const eventos = await ctx.sessao.paraWorkspace(workspaceId).eventosDoPedido(pedidoId);
      const casos = projetarCasos(eventos);
      let caso: Caso | undefined;
      if (args.caso) {
        caso = casos.find((c) => c.id === args.caso);
        if (!caso) return falha('caso_nao_encontrado', `Não encontrei o caso ${args.caso} neste pedido.`, 'Caso não encontrado');
      } else {
        const comOperador = casos.filter((c) => linhaDoTempoCaso(eventos, c.id).some((i) => i.categoria !== 'caso'));
        if (comOperador.length === 0) {
          return falha('sem_operador', 'O operador ainda nao trabalhou em nenhum caso deste pedido.', 'Sem operador no pedido');
        }
        if (comOperador.length > 1) {
          return falha(
            'caso_ambiguo',
            `O pedido tem ${comOperador.length} casos com operador: diga qual (${comOperador.map((c) => c.id).join(', ')}).`,
            'Mais de um caso com operador',
          );
        }
        caso = comOperador[0]!;
      }
      const itens = linhaDoTempoCaso(eventos, caso.id).filter((i) => i.categoria !== 'caso' || i.tipo === 'caso_resolvido');
      const passos = itens.map(narrarPassoOperador).filter((s): s is string => s !== null);
      return {
        ok: true,
        dados: { pedidoId, casoId: caso.id, passos, narracao: passos.join(' ') },
        resumo: `Narração do operador no caso ${caso.id.split(':').pop()} (${passos.length} passo(s))`,
        pedidoIdResolvido: pedidoId,
        blocosSugeridos: ['linha_tempo_causal'],
      };
    },
  }),
];

// --- Narração determinística do operador (spec 0021) ----------------------

// Verbo em primeira pessoa por ação e canal da decisão. Código novo cai no
// default legível (snake_case vira palavras) em vez de sumir da narração.
function verboDaAcao(acao: string | undefined, canal: string | undefined): string {
  switch (acao) {
    case 'cobrar':
      switch (canal) {
        case 'ligacao':
          return 'liguei';
        case 'whatsapp':
          return 'mandei WhatsApp';
        case 'portal':
          return 'consultei o portal';
        case 'email':
          return 'mandei e-mail';
        default:
          return 'cobrei';
      }
    case 'aguardar':
      return 'esperei';
    case 'escalar':
      return 'devolvi o caso para o analista';
    case 'responder':
      return 'respondi';
    case 'consultar_portal':
      return 'consultei o portal';
    case 'escada':
      return 'segui a escada padrão';
    case undefined:
      return 'agi';
    default:
      return acao.replaceAll('_', ' ');
  }
}

// Frase da decisão do operador (spec 0021, RF8): "mandei e-mail porque o
// caso estava recém-aberto". O motivo sai como foi gravado — a frase nunca
// inventa um. Motivo omitido por citar contato fica fora do "porque".
export function narrarDecisaoOperador(decisao: { acao?: string; canal?: string; racional?: string }): string {
  const verbo = verboDaAcao(decisao.acao, decisao.canal);
  const r = decisao.racional?.trim();
  if (!r) return verbo;
  if (r.startsWith('Motivo omitido')) return `${verbo}. ${r}`;
  return `${verbo} porque ${r.charAt(0).toLowerCase()}${r.slice(1)}`;
}

const FMT_HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

const rotuloCodigoNarracao = (codigo: string): string => codigo.replaceAll('_', ' ');

// Um passo da linha do tempo vira uma frase com hora. O que não diz nada
// sobre a decisão (checkpoint de plano, evidência) sai da narração.
function narrarPassoOperador(item: ItemLinhaTempo): string | null {
  let frase: string;
  switch (item.tipo) {
    case 'operador_assumiu':
      frase = 'assumi o caso';
      break;
    case 'operador_decidiu':
      frase = narrarDecisaoOperador({ acao: item.acao, canal: item.canal, racional: item.racional });
      break;
    case 'operador_escalou':
      frase = `subi um degrau${item.motivo ? ` porque ${rotuloCodigoNarracao(item.motivo)}` : ''}`;
      break;
    case 'operador_encerrou':
      frase = `encerrei o caso${item.motivo ? ` porque ${rotuloCodigoNarracao(item.motivo)}` : ''}`;
      break;
    case 'contato_iniciado':
      frase = `marquei a intenção de contato${item.canal ? ` por ${rotuloCodigoNarracao(item.canal)}` : ''}`;
      break;
    case 'contato_aceito':
      frase = `o contato${item.canal ? ` por ${rotuloCodigoNarracao(item.canal)}` : ''} foi aceito`;
      break;
    case 'contato_incerto':
      frase = 'o contato ficou incerto';
      break;
    case 'contato_falhou':
      frase = 'o contato falhou';
      break;
    case 'contato_planejado':
      frase = 'propus um plano de contato';
      break;
    case 'contato_aprovado':
      frase = 'o analista aprovou o plano';
      break;
    case 'contato_recusado':
      frase = 'o analista recusou o plano';
      break;
    case 'resposta_classificada':
      frase = `li a resposta da transportadora${item.classe ? ` como ${rotuloCodigoNarracao(item.classe)}` : ''}`;
      break;
    case 'status_declarado':
      frase = 'entrou uma declaração da transportadora';
      break;
    case 'caso_resolvido':
      frase = 'o caso foi marcado resolvido';
      break;
    default:
      return null;
  }
  const pontuada = /[.!?]$/.test(frase) ? frase : `${frase}.`;
  return `Às ${FMT_HORA.format(new Date(item.ts))}, ${pontuada}`;
}
