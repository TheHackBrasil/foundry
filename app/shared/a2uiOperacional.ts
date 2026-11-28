// Fronteira A2UI operacional (spec 0023): o servidor/shared transforma o
// cartão estruturado de despacho em mensagens A2UI 1.0. O renderer não
// fabrica contrato nem escolhe ação; ele valida este envelope fechado e
// despacha somente a ação permitida para a API autenticada.

import { CAMPOS_VIGIADOS, PARTES, type BlocoGenUI, type CampoVigiado, type Parte } from './model.js';

export const CATALOGO_A2UI_OPERACIONAL_ID = 'https://forseti.example/catalogs/operacao/v1';
export const ACAO_A2UI_CONFIRMAR_COBRANCA = 'confirmarCobranca';
export const COMPONENTE_A2UI_COBRANCA = 'CobrancaOperacional';

export type MensagemA2uiOperacional = Record<string, unknown>;

export interface SuperficieA2uiCobranca {
  surfaceId: string;
  parte: Parte;
  campo?: CampoVigiado;
  operacaoId: string;
  mensagens: MensagemA2uiOperacional[];
}

export interface EnvelopeA2uiCobranca {
  catalogoId: typeof CATALOGO_A2UI_OPERACIONAL_ID;
  superficies: SuperficieA2uiCobranca[];
}

const PARTES_SET = new Set<string>(PARTES);
const CAMPOS_SET = new Set<string>(CAMPOS_VIGIADOS);
const ID_SEGURO = /^[A-Za-z0-9][A-Za-z0-9:_-]{2,110}$/;
const PATHS_PERMITIDOS = new Set(['/facts', '/form', '/draft', '/status', '/receipt']);
const CHAVES_CONTEXTO = new Set(['draft', 'parte', 'campo', 'versao', 'versaoDecisao', 'operacaoId', 'pedidoId']);

function hashEstavel(texto: string): string {
  // FNV-1a 32 bits: suficiente para formar um id legível e determinístico,
  // não para segurança. A autorização continua no endpoint.
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function operacaoIdCobrancaA2ui(pedidoId: string, parte: Parte, versao: number): string {
  return `a2${parte.slice(0, 3)}${versao.toString(36)}${hashEstavel(`${pedidoId}:${parte}:${versao}`)}`.replaceAll(/[^A-Za-z0-9]/g, '').slice(0, 72);
}

function textoLimpo(v: unknown, max = 300): string {
  return typeof v === 'string' ? v.replaceAll(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, '').slice(0, max) : '';
}

function idSeguro(texto: string): string {
  return texto.replaceAll(/[^A-Za-z0-9:_-]/g, '').slice(0, 96) || 'surface';
}

function dinamico(path: string): Record<string, string> {
  return { '@path': path };
}

export function mensagensCobrancaOperacional(input: {
  surfaceId: string;
  pedidoId: string;
  parte: Parte;
  campo?: CampoVigiado;
  mensagem: string;
  recipient: string;
  versao: number;
  operacaoId: string;
}): MensagemA2uiOperacional[] {
  const surfaceId = idSeguro(input.surfaceId);
  return [
    { version: '1.0', createSurface: { surfaceId, catalogId: CATALOGO_A2UI_OPERACIONAL_ID } },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/facts',
        value: {
          pedidoId: input.pedidoId,
          suggestedDraft: textoLimpo(input.mensagem),
          recipient: textoLimpo(input.recipient, 80),
          versaoAtual: input.versao,
          surfaceId,
        },
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/form',
        value: { editado: 'nao', revisaoObrigatoria: 'nao', versaoConfirmacao: input.versao },
      },
    },
    { version: '1.0', updateDataModel: { surfaceId, path: '/draft', value: textoLimpo(input.mensagem) } },
    { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'rascunho' } },
    { version: '1.0', updateDataModel: { surfaceId, path: '/receipt', value: '' } },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: COMPONENTE_A2UI_COBRANCA,
            draft: dinamico('/draft'),
            recipient: dinamico('/facts/recipient'),
            suggestedDraft: dinamico('/facts/suggestedDraft'),
            versaoFatos: dinamico('/facts/versaoAtual'),
            versaoConfirmacao: dinamico('/form/versaoConfirmacao'),
            revisaoObrigatoria: dinamico('/form/revisaoObrigatoria'),
            dirty: dinamico('/form/editado'),
            surfaceKey: dinamico('/facts/surfaceId'),
            status: dinamico('/status'),
            receipt: dinamico('/receipt'),
            // A versao da decisao fica fixada no momento da emissao. O clique
            // explicito de revisao copia os fatos para /form/versaoConfirmacao;
            // nenhuma reemissao externa faz essa promocao automaticamente.
            versaoDecisao: input.versao,
            onConfirm: {
              event: {
                name: ACAO_A2UI_CONFIRMAR_COBRANCA,
                context: {
                  draft: dinamico('/draft'),
                  parte: input.parte,
                  ...(input.campo ? { campo: input.campo } : {}),
                  versao: dinamico('/form/versaoConfirmacao'),
                  versaoDecisao: input.versao,
                  operacaoId: input.operacaoId,
                  pedidoId: input.pedidoId,
                },
              },
            },
          },
        ],
      },
    },
  ];
}

export function adaptarCartoesDespachoA2ui(
  bloco: Extract<BlocoGenUI, { tipo: 'cartoes_despacho' }>,
  input: {
    pedidoId: string;
    versao: number;
    rotulosParte?: Partial<Record<Parte, string>>;
  },
): EnvelopeA2uiCobranca {
  const superficies: SuperficieA2uiCobranca[] = [];
  for (const parte of [...new Set(bloco.partes)]) {
    if (!PARTES_SET.has(parte)) continue;
    const rascunho = bloco.rascunhos.find((r) => r.parte === parte);
    const campo = rascunho?.campo;
    if (campo !== undefined && !CAMPOS_SET.has(campo)) continue;
    const operacaoId = operacaoIdCobrancaA2ui(input.pedidoId, parte, input.versao);
    const surfaceId = idSeguro(`a2-${bloco.id}-${parte}`);
    const mensagem = textoLimpo(rascunho?.mensagemSugerida ?? `Atualização do pedido para ${parte}.`);
    superficies.push({
      surfaceId,
      parte,
      ...(campo ? { campo } : {}),
      operacaoId,
      mensagens: mensagensCobrancaOperacional({
        surfaceId,
        pedidoId: input.pedidoId,
        parte,
        ...(campo ? { campo } : {}),
        mensagem,
        recipient: input.rotulosParte?.[parte] ?? parte,
        versao: input.versao,
        operacaoId,
      }),
    });
  }
  return { catalogoId: CATALOGO_A2UI_OPERACIONAL_ID, superficies };
}

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function valorJsonSeguro(v: unknown, profundidade = 0): boolean {
  if (profundidade > 8) return false;
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return true;
  if (Array.isArray(v)) return v.length <= 100 && v.every((item) => valorJsonSeguro(item, profundidade + 1));
  if (!ehObjeto(v)) return false;
  const entradas = Object.entries(v);
  if (entradas.length > 100) return false;
  return entradas.every(([chave, valor]) =>
    chave !== '__proto__' && chave !== 'constructor' && chave !== 'prototype' && valorJsonSeguro(valor, profundidade + 1));
}

function valorDinamicoOuPrimitivo(v: unknown): boolean {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return true;
  if (ehObjeto(v) && Object.keys(v).length === 1 && typeof v['@path'] === 'string') return true;
  return false;
}

function contextoAcaoValido(ctx: unknown): boolean {
  if (!ehObjeto(ctx)) return false;
  for (const [chave, valor] of Object.entries(ctx)) {
    if (!CHAVES_CONTEXTO.has(chave) || !valorDinamicoOuPrimitivo(valor)) return false;
  }
  return ctx['operacaoId'] === undefined || (typeof ctx['operacaoId'] === 'string' && ID_SEGURO.test(ctx['operacaoId']));
}

export function validarMensagensA2uiOperacional(mensagens: unknown): { ok: true } | { ok: false; erro: string } {
  if (!Array.isArray(mensagens) || mensagens.length === 0) return { ok: false, erro: 'mensagens A2UI ausentes' };
  let surfaces = 0;
  let components = 0;
  for (const mensagem of mensagens) {
    if (!ehObjeto(mensagem) || mensagem['version'] !== '1.0') return { ok: false, erro: 'mensagem fora da versão A2UI 1.0' };
    const chaves = Object.keys(mensagem).filter((k) => k !== 'version');
    if (chaves.length !== 1) return { ok: false, erro: 'mensagem A2UI com mais de uma operação' };
    const tipo = chaves[0]!;
    if (tipo === 'createSurface') {
      const corpo = mensagem[tipo];
      if (!ehObjeto(corpo) || corpo['catalogId'] !== CATALOGO_A2UI_OPERACIONAL_ID || typeof corpo['surfaceId'] !== 'string' || !ID_SEGURO.test(corpo['surfaceId'])) {
        return { ok: false, erro: 'createSurface fora do catálogo permitido' };
      }
      surfaces += 1;
      continue;
    }
    if (tipo === 'updateDataModel') {
      const corpo = mensagem[tipo];
      if (!ehObjeto(corpo) || typeof corpo['surfaceId'] !== 'string' || typeof corpo['path'] !== 'string' || !PATHS_PERMITIDOS.has(corpo['path'])) {
        return { ok: false, erro: 'updateDataModel em path não permitido' };
      }
      if (!valorJsonSeguro(corpo['value'])) return { ok: false, erro: 'updateDataModel com valor JSON inseguro' };
      continue;
    }
    if (tipo === 'updateComponents') {
      const corpo = mensagem[tipo];
      if (!ehObjeto(corpo) || typeof corpo['surfaceId'] !== 'string' || !Array.isArray(corpo['components'])) {
        return { ok: false, erro: 'updateComponents inválido' };
      }
      for (const componente of corpo['components']) {
        if (!ehObjeto(componente) || componente['component'] !== COMPONENTE_A2UI_COBRANCA || typeof componente['id'] !== 'string') {
          return { ok: false, erro: 'componente fora do catálogo permitido' };
        }
        if ('html' in componente || 'url' in componente || 'tool' in componente || 'script' in componente || 'functionCall' in componente) {
          return { ok: false, erro: 'componente A2UI tentou carregar HTML, URL, script ou ferramenta arbitrária' };
        }
        const acao = componente['onConfirm'];
        if (!ehObjeto(acao) || !ehObjeto(acao['event']) || acao['event']['name'] !== ACAO_A2UI_CONFIRMAR_COBRANCA || !contextoAcaoValido(acao['event']['context'])) {
          return { ok: false, erro: 'ação A2UI desconhecida ou contexto inválido' };
        }
        components += 1;
      }
      continue;
    }
    return { ok: false, erro: `operação A2UI não permitida: ${tipo}` };
  }
  if (surfaces < 1 || components < 1) return { ok: false, erro: 'surface ou componente ausente' };
  return { ok: true };
}
