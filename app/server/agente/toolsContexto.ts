// Tool interna de releitura autorizada do modo estruturado. Ela nao entra no
// registro estatico do baseline: o motor a adiciona como extra apenas quando
// compoe memoria estruturada, e a autorizacao real fica no callback do
// contexto, que conhece workspace/caso/conversa da execucao.

import type { ToolAgente } from './tipos.js';
import { definirTool, erro, exigirObjeto, textoOpcional } from './validacao.js';

export const NOME_TOOL_LER_REFERENCIA = 'ler_referencia_conversa';

// O envelope role:tool do motor tem teto proprio. O recorte default fica
// abaixo dele para a paginacao nunca depender do truncador generico: turno
// longo continua acessivel por proximoDeslocamento, verbatim e sem quebrar
// o JSON do par assistant/tool.
const LIMITE_RECORTE_REFERENCIA = 6_000;

interface FaixaInteira {
  padrao: number;
  min: number;
  max: number;
}

function inteiroOpcional(obj: Record<string, unknown>, campo: string, faixa: FaixaInteira): number {
  const bruto = obj[campo];
  if (bruto === undefined || bruto === null) return faixa.padrao;
  if (typeof bruto !== 'number' || !Number.isInteger(bruto) || bruto < faixa.min || bruto > faixa.max) {
    throw new Error(`O argumento "${campo}" precisa ser inteiro entre ${faixa.min} e ${faixa.max}.`);
  }
  return bruto;
}

export const TOOL_LER_REFERENCIA_CONVERSA: ToolAgente = definirTool<{
  referencia: string;
  deslocamento: number;
  limite: number;
}>({
  nome: NOME_TOOL_LER_REFERENCIA,
  descricao:
    'Le um turno original desta conversa a partir de uma referencia mem:// citada na memoria estruturada. So resolve referencias do mesmo workspace, caso e conversa autorizados. Use limite/deslocamento para paginar turnos longos; cada recorte e verbatim.',
  schema: {
    type: 'object',
    properties: {
      referencia: {
        type: 'string',
        description: 'Referencia mem:// exata citada por um item da memoria estruturada.',
      },
      deslocamento: {
        type: 'integer',
        minimum: 0,
        description: 'Posicao inicial em caracteres dentro do turno original. Use proximoDeslocamento para continuar.',
      },
      limite: {
        type: 'integer',
        minimum: 1,
        maximum: LIMITE_RECORTE_REFERENCIA,
        description: `Tamanho maximo do recorte verbatim, ate ${LIMITE_RECORTE_REFERENCIA} caracteres.`,
      },
    },
    required: ['referencia'],
  },
  validar: (args) => {
    const obj = exigirObjeto(args);
    const referencia = textoOpcional(obj, 'referencia');
    if (!referencia) throw new Error('O argumento "referencia" e obrigatorio.');
    return {
      referencia,
      deslocamento: inteiroOpcional(obj, 'deslocamento', { padrao: 0, min: 0, max: Number.MAX_SAFE_INTEGER }),
      limite: inteiroOpcional(obj, 'limite', {
        padrao: LIMITE_RECORTE_REFERENCIA,
        min: 1,
        max: LIMITE_RECORTE_REFERENCIA,
      }),
    };
  },
  executar: async (ctx, args) => {
    if (!ctx.lerReferenciaConversa) {
      return erro(
        'referencia_indisponivel',
        'A leitura de referencias da conversa nao esta disponivel neste modo de contexto.',
        'Leitura de referência indisponível',
      );
    }
    const leitura = ctx.lerReferenciaConversa(args.referencia);
    if (!leitura.ok) {
      // Nao distinguir inexistente de fora de escopo na resposta ao modelo:
      // os dois significam "nao autorizado aqui" e evitam oraculo de refs.
      return erro(
        'referencia_nao_autorizada',
        'Essa referência não está autorizada neste workspace, caso e conversa.',
        'Referência fora do escopo autorizado',
      );
    }
    const totalCaracteres = leitura.texto.length;
    if (args.deslocamento > totalCaracteres) {
      return erro(
        'deslocamento_fora_do_turno',
        `O deslocamento ${args.deslocamento} passa do fim do turno (${totalCaracteres} caracteres).`,
        'Deslocamento de releitura fora do turno',
      );
    }
    const fim = Math.min(totalCaracteres, args.deslocamento + args.limite);
    const truncado = fim < totalCaracteres;
    return {
      ok: true,
      dados: {
        referencia: leitura.referencia,
        indice: leitura.indice,
        papel: leitura.papel,
        texto: leitura.texto.slice(args.deslocamento, fim),
        escopoConferido: true,
        deslocamento: args.deslocamento,
        limite: args.limite,
        totalCaracteres,
        truncado,
        ...(truncado ? { proximoDeslocamento: fim } : {}),
      },
      resumo: `Recorte ${args.deslocamento}-${fim} do turno original ${leitura.indice} lido por referência autorizada`,
    };
  },
});
