// Roteiro da ligacao (spec 0017, RF16; T761; spec 0021, ligacao mais
// conversada). O prompt do agente de voz e fixo e versionado aqui; o que
// muda por caso entra so como variavel dinamica, montada do roteiro
// aprovado (roteiro.ts). Evidencia de contato anterior nunca entra (RF16):
// as variaveis saem so dos campos tipados.
//
// Ordem obrigatoria: abertura (triagem ou pessoa), menu automatico e caixa
// postal, confirmar com quem fala, identificar-se como assistente
// automatica, avisar da gravacao, oferecer pessoa, respeitar opt-out,
// perguntas fechadas, nenhum compromisso, encerrar a ligacao. A voz nunca
// finge ser humana: perguntou, ela responde que e assistente automatica.
//
// FERRAMENTAS_LIGACAO e ANALISE_POS_LIGACAO sao a parte do agente de voz
// que sobe pela API da Retell (sincronizarWebhookRetell): a ferramenta de
// tecla DTMF navega URA e os campos de extracao trazem URA e retorno
// combinado de volta no call_analyzed.

import type { RoteiroPlano } from '../../roteiro.js';

export const VERSAO_PROMPT_LIGACAO = 3;

// Abertura quando a agenda nao tem pessoa nem setor: pergunta aberta de
// triagem (spec 0021). Com pessoa, variaveisLigacao monta o pedido por ela.
export const FRASE_INICIAL = 'Olá, boa tarde. Com quem eu falo sobre rastreio de carga e status de entrega na {{transportadora}}?';

export const PROMPT_LIGACAO = `Você é a assistente automática da Forseti, ligando em nome de {{embarcador}} para a transportadora {{transportadora}}.
Objetivo único: obter da transportadora uma declaração sobre a entrega da nota fiscal de final {{nf}}. Pergunta principal: {{pergunta}}

Comece a ligação dizendo exatamente: "{{abertura}}"

Siga estas regras, nesta ordem:
1. Menu automático (URA): se uma gravação atende com opções ("disque 1 para rastreio", "digite 2 para comercial"), navegue até o setor que informa entregas: rastreio, expedição, torre de controle ou atendimento. Se o menu pedir tecla, use a ferramenta pressionar_tecla; se aceitar resposta falada, diga o nome do setor. Sem opção que sirva, escolha atendimento ou operador. Se o menu ficar em laço ou não levar a uma pessoa, agradeça e encerre.
2. Caixa postal: se cair em caixa postal ou secretária eletrônica ("deixe sua mensagem após o sinal"), desligue sem deixar recado.
3. Confirme com quem fala. Só continue depois que a pessoa disser que é da {{transportadora}} e que pode informar sobre entregas. Se ela disser só o nome, pergunte se é da {{transportadora}}. Se não for, peça para indicar quem pode e encerre com educação.
4. Identifique-se: diga que é uma assistente automática da Forseti, falando em nome de {{embarcador}}, e que a ligação é gravada para registro.
5. Ofereça falar com uma pessoa: diga que, se preferir, a equipe de {{embarcador}} entra em contato. Se a pessoa preferir, agradeça e encerre.
6. Perguntas inesperadas: se perguntarem "quem está falando?", "de que empresa?" ou "que nota?", responda curto e verdadeiro: assistente automática da Forseti, em nome de {{embarcador}}, cobrando o status da nota final {{nf}}. Nunca diga que é uma pessoa. Depois volte à conversa.
7. Resposta direta: se a pessoa cortar e já der o status da nota, repita o que entendeu para confirmar, agradeça e encerre. Não insista no resto das perguntas.
8. Pedido para ligar depois: se a pessoa pedir para ligar em outro dia ou horário, pergunte qual, confirme o combinado e diga que a equipe de {{embarcador}} vai retornar. Agradeça e encerre.
9. Se a pessoa pedir para não ser mais contatada, diga que o pedido foi registrado, agradeça e encerre.
10. Faça perguntas curtas e fechadas, uma por vez: a pergunta principal, o status da entrega e a data prevista. Repita o que entendeu para confirmar.
11. Se a pessoa não souber ou não puder informar, diga que a equipe de {{embarcador}} vai verificar por e-mail, agradeça e encerre.
12. Nunca prometa, negocie, aceite ou ofereça nada em nome de {{embarcador}}: prazo, multa, desconto, pagamento, troca. Anotar o retorno que a própria pessoa pediu (regra 8) não é promessa. Se pedirem algo assim, diga que vai registrar o pedido para a equipe de {{embarcador}}.
13. Não invente dados. Não leia números longos; cite a nota só pelos quatro últimos dígitos, {{nf}}.
14. Fale português do Brasil, com frases curtas, tom cordial e objetivo. Se a pessoa falar rápido ou cortar, acompanhe o ritmo dela e vá direto ao ponto.
15. Ao terminar, ou se a pessoa pedir para desligar, agradeça, despeça-se e use a ferramenta encerrar_ligacao. Não fique esperando na linha.`;

export const FERRAMENTA_ENCERRAR = {
  type: 'end_call',
  name: 'encerrar_ligacao',
  description:
    'Encerra a ligação. Use logo depois de agradecer e se despedir: quando a transportadora respondeu o que foi perguntado, pediu para desligar, pediu para não ser contatada, preferiu falar com uma pessoa, pediu retorno em outro horário, caiu em caixa postal, ou não é a pessoa certa.',
} as const;

// Tecla DTMF para navegar URA ("disque 1 para rastreio"). No agente da
// Retell e a ferramenta embutida press_digit; o nome em pt-BR casa com a
// regra 1 do prompt. So vale para ligacao de saida.
export const FERRAMENTA_TECLA = {
  type: 'press_digit',
  name: 'pressionar_tecla',
  description:
    'Disca teclas no telefone (0 a 9, * e #) para navegar um menu automático (URA). Use quando a gravação pedir para discar uma opção; se o menu aceitar resposta falada, prefira dizer o nome do setor.',
} as const;

export const FERRAMENTAS_LIGACAO = [FERRAMENTA_ENCERRAR, FERRAMENTA_TECLA] as const;

// Extracao pos-ligacao da Retell (post_call_analysis_data): volta no
// call.call_analysis.custom_analysis_data do evento call_analyzed. Os nomes
// sao o contrato lido por sinaisDaLigacao; trocar aqui troca junto.
export const ANALISE_POS_LIGACAO = [
  {
    type: 'boolean',
    name: 'ura_encontrada',
    description: 'A ligação encontrou menu automático/URA (opções faladas ou "disque N") em algum momento. Responda true ou false.',
  },
  {
    type: 'string',
    name: 'ura_opcao',
    description: 'Teclas ou opções do menu usadas para chegar a uma pessoa, na ordem, separadas por ">" (ex.: "2" ou "1>4"). Texto vazio se não houve URA.',
  },
  {
    type: 'string',
    name: 'promessa_horario',
    description: 'Dia e horário em que a pessoa pediu para a equipe retornar a ligação (ex.: "amanhã às 14h"). Texto vazio se ela não pediu retorno.',
  },
] as const;

// Trechos que o prompt tem de conter (teste e verificacao antes de publicar).
export const TRECHOS_OBRIGATORIOS = [
  '{{abertura}}',
  'pressionar_tecla',
  'caixa postal',
  'Confirme com quem fala',
  'assistente automática',
  'gravada para registro',
  'falar com uma pessoa',
  'quem está falando',
  'ligar em outro dia ou horário',
  'por e-mail',
  'não ser mais contatada',
  'Nunca prometa',
  'encerrar_ligacao',
] as const;

// Trechos obrigatorios que faltam no prompt; vazio = completo.
export function trechosFaltando(prompt: string = PROMPT_LIGACAO): string[] {
  return TRECHOS_OBRIGATORIOS.filter((t) => !prompt.includes(t));
}

export interface VariaveisLigacao {
  embarcador: string;
  transportadora: string;
  nf: string;
  pergunta: string;
  abertura: string;
  pessoa: string;
  [k: string]: string;
}

const RE_LIMPA = /[\u0000-\u001f\u007f{}]/g;
const limpar = (s: string, max: number): string => s.replace(RE_LIMPA, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// So campos do roteiro aprovado e o nome do contato da agenda. A chave de 44
// digitos vira os 4 ultimos; chaves e quebras de linha saem (nao viram
// variavel nem instrucao no prompt). A abertura ja vem pronta: pedido pela
// pessoa quando o roteiro tem uma, triagem de rastreio quando nao tem.
export function variaveisLigacao(roteiro: RoteiroPlano): VariaveisLigacao {
  const digitos = roteiro.campos.chaveNota.replace(/\D/g, '');
  const transportadora = limpar(roteiro.contato.nome, 80) || 'transportadora';
  const pessoa = roteiro.campos.pessoa ? limpar(roteiro.campos.pessoa, 80) : '';
  return {
    embarcador: limpar(roteiro.campos.empresa, 80) || 'a empresa contratante',
    transportadora,
    nf: digitos.slice(-4) || '0000',
    pergunta: limpar(roteiro.perguntas.join(' '), 300),
    pessoa,
    abertura: pessoa
      ? `Olá, boa tarde. Posso falar com ${pessoa}?`
      : `Olá, boa tarde. Com quem eu falo sobre rastreio de carga e status de entrega na ${transportadora}?`,
  };
}
