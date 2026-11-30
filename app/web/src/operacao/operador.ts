// Domínio da parte do operador na #/operacao (spec 0017, T752 e T771):
// rótulos dos planos e da linha do tempo, máscara de telefone e leitura
// tolerante do roteiro guardado em evidência. Funções puras, testáveis sem DOM.

import type { CategoriaLinhaTempo, ItemLinhaTempo, PlanoContatoProjetado } from '../../../shared/casos.ts';
import type { EstadoPlanoContato } from '../../../shared/model.ts';
import type { CamposRoteiro } from './api.ts';

const ROTULO_ESTADO_PLANO: Record<EstadoPlanoContato, string> = {
  proposto: 'Aguardando decisão',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
  expirado: 'Expirou sem decisão',
  iniciado: 'Em andamento',
  aceito: 'Aceito pelo fornecedor',
  incerto: 'Resultado incerto',
  falhou: 'Falhou',
};

const CLASSE_ESTADO_PLANO: Record<EstadoPlanoContato, string> = {
  proposto: 'pilula-warn',
  aprovado: 'pilula-ok',
  recusado: 'pilula-sutil',
  expirado: 'pilula-sutil',
  iniciado: 'pilula-neutra',
  aceito: 'pilula-ok',
  incerto: 'pilula-warn',
  falhou: 'pilula-erro',
};

export const rotuloEstadoPlano = (e: EstadoPlanoContato): string => ROTULO_ESTADO_PLANO[e] ?? e;
export const classeEstadoPlano = (e: EstadoPlanoContato): string => CLASSE_ESTADO_PLANO[e] ?? 'pilula-sutil';

export const rotuloCanalOperador = (canal: string | undefined): string => {
  switch (canal) {
    case 'whatsapp':
      return 'WhatsApp';
    case 'ligacao':
      return 'Ligação';
    case 'email':
      return 'E-mail';
    case 'sms':
      return 'SMS';
    case undefined:
      return '';
    default:
      return rotuloCodigo(canal);
  }
};

// Código snake_case vira texto legível; o resto passa como veio.
export const rotuloCodigo = (codigo: string): string => codigo.replaceAll('_', ' ');

const FMT_BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatarBrl = (valor: number): string => FMT_BRL.format(Number.isFinite(valor) ? valor : 0);

// Motivo pelo qual um caso do operador voltou para o analista (spec 0032):
// rótulos do resumo diário e do slide "precisa de você" do briefing. O
// espelho no servidor mora na frente de domínio — aqui é só leitura.
const ROTULO_MOTIVO_ESCALADA: Record<string, string> = {
  escalado_pelo_operador: 'o operador decidiu escalar',
  escada_esgotada: 'acabaram os canais',
  politica: 'a política barrou o contato',
  contato_incerto: 'o fornecedor não confirmou o envio',
  contato_falhou: 'o contato falhou',
  sem_aprovacao: 'o plano não foi aprovado no prazo',
  optout: 'a transportadora pediu para não ser contatada',
  alerta: 'a transportadora relatou um alerta (avaria, sinistro, recusa ou retenção)',
  pedido_de_compromisso: 'a transportadora pediu um compromisso (prazo, multa ou pagamento)',
  documento_diverge: 'o comprovante não confirma a declaração',
};

export function rotuloMotivoEscalada(motivo: string): string {
  return ROTULO_MOTIVO_ESCALADA[motivo] ?? rotuloCodigo(motivo);
}

// Mostra só DDI, DDD e os 4 últimos dígitos: "+55 11 •••••-0002".
export function mascararTelefone(destino: string): string {
  const digitos = destino.replace(/\D/g, '');
  if (digitos.length < 4) return '••••';
  const fim = digitos.slice(-4);
  if (digitos.length >= 12 && digitos.startsWith('55')) {
    return `+55 ${digitos.slice(2, 4)} •••••-${fim}`;
  }
  if (digitos.length >= 10) return `(${digitos.slice(0, 2)}) •••••-${fim}`;
  return `•••• ${fim}`;
}

// Faixa de canais do caso (spec 0021): o que o operador consegue usar na
// parte dona. O servidor calcula a disponibilidade com a mesma regra do
// fluxo; aqui só vira texto de tooltip, honesto sobre o motivo do bloqueio.
export const ROTULO_CANAL: Record<string, string> = {
  email: 'e-mail',
  whatsapp: 'WhatsApp',
  ligacao: 'ligação',
  portal: 'portal',
};

const MOTIVO_CANAL: Record<string, string> = {
  sem_canal: 'canal não configurado neste ambiente',
  sem_contato: 'sem contato na agenda',
  contato_seed: 'contato de exemplo — a política não usa',
  contato_documento: 'só consta em documento — a política não usa',
  nao_contatar_ia: 'pediu para não ser contatado pela IA',
  destino_nao_permitido: 'destino fora da lista permitida',
};

export interface CanalDisponivel {
  canal: string;
  disponivel: boolean;
  motivo?: string;
  contato?: { nome: string; destino: string };
}

// Texto do tooltip do ícone: canal + contato (telefone mascarado) ou o
// motivo do bloqueio. O canal preferido avisa que o operador começa por ele.
export function dicaDoCanal(c: CanalDisponivel, preferido?: string): string {
  const rotulo = ROTULO_CANAL[c.canal] ?? c.canal;
  if (!c.disponivel) return `${rotulo} — ${MOTIVO_CANAL[c.motivo ?? ''] ?? 'indisponível'}`;
  const partes = [rotulo];
  if (c.contato) {
    const destino =
      c.canal === 'ligacao' || c.canal === 'whatsapp' ? mascararTelefone(c.contato.destino) : c.contato.destino;
    partes.push(`${c.contato.nome} · ${destino}`);
  }
  if (preferido === c.canal) partes.push('o operador começa por aqui');
  return partes.join(' — ');
}

// Roteiro preenchido, lido da evidência pelo hash do plano (RF16 e RF25). Só
// os campos tipados entram como editáveis; as perguntas são fechadas.
export interface RoteiroLido {
  campos: CamposRoteiro;
  perguntas: string[];
  motivo?: string;
  destino?: string;
  nomeContato?: string;
}

const textoCurto = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= 500 ? v.trim() : undefined;

export function lerRoteiro(conteudo: unknown): RoteiroLido | null {
  if (!conteudo || typeof conteudo !== 'object' || Array.isArray(conteudo)) return null;
  const r = conteudo as Record<string, unknown>;
  const campos: CamposRoteiro = {};
  const brutos = r['campos'];
  if (brutos && typeof brutos === 'object' && !Array.isArray(brutos)) {
    for (const [k, v] of Object.entries(brutos as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
        campos[k] = v;
      }
    }
  }
  const perguntas = Array.isArray(r['perguntas'])
    ? (r['perguntas'] as unknown[]).map((p) =>
        typeof p === 'string' ? p : textoCurto((p as Record<string, unknown> | null)?.['texto']),
      ).filter((p): p is string => typeof p === 'string' && p.length > 0)
    : [];
  const contato = (r['contato'] && typeof r['contato'] === 'object' ? r['contato'] : {}) as Record<string, unknown>;
  const motivo = textoCurto(r['motivo']);
  const destino = textoCurto(r['destino']) ?? textoCurto(r['telefone']) ?? textoCurto(contato['destino']);
  const nomeContato = textoCurto(contato['nome']) ?? textoCurto(r['nomeContato']);
  return {
    campos,
    perguntas,
    ...(motivo ? { motivo } : {}),
    ...(destino ? { destino } : {}),
    ...(nomeContato ? { nomeContato } : {}),
  };
}

// Espelho do contrato de app/operador/roteiro.ts (aquele módulo usa
// node:crypto e não entra no bundle): só estes campos aceitam ajuste, e a
// pergunta é uma lista fechada.
export const CAMPOS_AJUSTAVEIS: readonly string[] = ['pergunta', 'empresa'];
export const MAX_EMPRESA = 80;
export const OPCOES_PERGUNTA: ReadonlyArray<readonly [string, string]> = [
  ['status_entrega', 'Status atual da entrega'],
  ['previsao_entrega', 'Previsão de entrega'],
  ['confirmar_valor', 'Confirmar o valor informado'],
];

export const rotuloPergunta = (codigo: string): string =>
  OPCOES_PERGUNTA.find(([c]) => c === codigo)?.[1] ?? rotuloCodigo(codigo);

const ROTULO_CAMPO_ROTEIRO: Record<string, string> = {
  chaveNota: 'Chave da nota',
  pergunta: 'Pergunta',
  empresa: 'Empresa dita pelo agente',
};

// Rótulo de campo do roteiro: conhecido pelo nome; o resto, camelCase e
// snake_case viram palavras.
export function rotuloCampoRoteiro(chave: string): string {
  const conhecido = ROTULO_CAMPO_ROTEIRO[chave];
  if (conhecido) return conhecido;
  const s = chave.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Só os campos que mudaram vão no ajuste.
export function camposAlterados(originais: CamposRoteiro, editados: CamposRoteiro): CamposRoteiro {
  const out: CamposRoteiro = {};
  for (const [k, v] of Object.entries(editados)) {
    if (k in originais && originais[k] !== v) out[k] = v;
  }
  return out;
}

// Motivo do plano: vem como código no contato_planejado da linha do tempo.
export function motivoDoPlano(plano: PlanoContatoProjetado, linha: readonly ItemLinhaTempo[]): string | undefined {
  const item = [...linha]
    .reverse()
    .find((i) => i.tipo === 'contato_planejado' && i.planoId === plano.planoId && i.motivo);
  return item?.motivo ? rotuloCodigo(item.motivo) : undefined;
}

export const planoPedeDecisao = (plano: PlanoContatoProjetado): boolean => plano.estado === 'proposto';

// Planos abertos primeiro, depois os mais recentes.
export function ordenarPlanos(planos: readonly PlanoContatoProjetado[]): PlanoContatoProjetado[] {
  return [...planos].sort(
    (a, b) =>
      Number(planoPedeDecisao(b)) - Number(planoPedeDecisao(a)) || b.atualizadoEm.localeCompare(a.atualizadoEm),
  );
}


export interface ComparacaoPlano {
  planoId: string;
  canal: string;
  versao: number;
  custoEstimadoBrl: number;
  prazo: string;
  efeitoAprovacao: string;
  limite: string;
}

// Comparação de planos de contato (spec 0023, RF17): só fatos do plano
// projetado e efeitos que a aprovação realmente tem no operador. Não há
// recomendação automática nem score: custo é estimativa e prazo é limite de
// decisão humana.
export function compararPlanosContato(planos: readonly PlanoContatoProjetado[]): ComparacaoPlano[] {
  return planos.filter(planoPedeDecisao).map((plano) => ({
    planoId: plano.planoId,
    canal: rotuloCanalOperador(plano.canal),
    versao: plano.versao,
    custoEstimadoBrl: plano.custoEstimadoBrl,
    prazo: plano.prazo,
    efeitoAprovacao:
      plano.canal === 'ligacao'
        ? 'Aprovar inicia a ligação roteirizada; aceite, incerteza ou falha voltam à linha do tempo.'
        : 'Aprovar envia o WhatsApp roteirizado; aceite, resposta, incerteza ou falha voltam à linha do tempo.',
    limite: 'Custo é estimativa; a decisão exige credencial e a versão atual do plano.',
  }));
}

const ROTULO_CATEGORIA: Record<CategoriaLinhaTempo, string> = {
  caso: 'Caso',
  operador: 'Operador',
  aprovacao: 'Aprovação',
  tentativa: 'Tentativa',
  evidencia: 'Evidência',
  declaracao: 'Declaração',
};

export const rotuloCategoria = (c: CategoriaLinhaTempo): string => ROTULO_CATEGORIA[c] ?? c;

// Record<string> de propósito: os tipos novos do contrato 0032
// (documento_lido, entrega_conferida, comprovante_revisado) chegam na
// integração antes de entrar na união TipoEvento da base — o rótulo já
// espera por eles em vez de cair no fallback de código cru.
const ROTULO_TIPO: Record<string, string> = {
  divergencia: 'Caso aberto por divergência',
  pendencia_aberta: 'Caso aberto por pendência',
  caso_atribuido: 'Caso assumido',
  caso_resolvido: 'Caso resolvido',
  caso_reaberto: 'Caso reaberto',
  caso_recorrencia: 'Mesma exceção voltou',
  caso_resposta_parceiro: 'Resposta do parceiro',
  operador_assumiu: 'Operador assumiu o caso',
  operador_escalou: 'Operador subiu de degrau',
  operador_encerrou: 'Operador encerrou a escada',
  operador_decidiu: 'Operador decidiu',
  resposta_classificada: 'Resposta da transportadora lida',
  contato_optout: 'Pedido para não ser contatado pela IA',
  contato_planejado: 'Plano de contato proposto',
  contato_aprovado: 'Plano aprovado',
  contato_recusado: 'Plano recusado',
  contato_expirado: 'Plano expirou sem decisão',
  cobranca_enviada: 'Cobrança por e-mail enviada',
  cobranca_expirada: 'Cobrança sem resposta no prazo',
  cobranca_respondida: 'Cobrança respondida',
  cobranca_cancelada: 'Cobrança cancelada',
  resposta_cobranca: 'Resposta da transportadora recebida',
  retorno_vencido: 'Retorno prometido venceu',
  contato_iniciado: 'Contato iniciado',
  contato_aceito: 'Fornecedor aceitou o contato',
  contato_incerto: 'Resultado do contato incerto',
  contato_falhou: 'Contato falhou',
  ligacao_concluida: 'Ligação concluída',
  conversa_concluida: 'Conversa no WhatsApp concluída',
  status_declarado: 'Declaração extraída',
  // Veredito humano e leitura de comprovante (contrato 0032, RF3/RF8).
  documento_lido: 'Documento lido por visão',
  entrega_conferida: 'Entrega conferida no comprovante',
  comprovante_revisado: 'Comprovante revisado pelo analista',
};

export const rotuloItemLinha = (item: ItemLinhaTempo): string => ROTULO_TIPO[item.tipo] ?? rotuloCodigo(item.tipo);

// --- Narração da decisão e selo da conferência (spec 0021) ----------------

// Verbo em primeira pessoa por ação e canal da decisão. Espelhado no
// servidor (agente/toolsLeitura.ts, verboDaAcao): mesma entrada, mesma
// frase — a decisão não pode sair contada de dois jeitos.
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

// Frase narrada da decisão (spec 0021, RF3): "Liguei porque 2 e-mails sem
// resposta". O motivo sai como foi gravado; motivo omitido por citar
// contato fica fora do "porque". Determinística, sem LLM.
export function narrarDecisao(decisao: { acao?: string; canal?: string; racional?: string }): string {
  const verbo = verboDaAcao(decisao.acao, decisao.canal);
  const r = decisao.racional?.trim();
  const frase = !r ? verbo : r.startsWith('Motivo omitido') ? `${verbo}. ${r}` : `${verbo} porque ${r.charAt(0).toLowerCase()}${r.slice(1)}`;
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

// Título do item na linha do tempo: a decisão sai narrada; o resto segue o
// rótulo do tipo de evento.
export const tituloItemLinha = (item: ItemLinhaTempo): string =>
  item.tipo === 'operador_decidiu'
    ? narrarDecisao({ acao: item.acao, canal: item.canal, racional: item.racional })
    : rotuloItemLinha(item);

// Campos divergentes da conferência da entrega. A projeção do item ainda
// não publica o campo (projeção no ledger é de outra frente): leitura
// tolerante, lista de strings ou vazio.
export function divergenciasDoItem(item: ItemLinhaTempo): string[] {
  const v = (item as unknown as Record<string, unknown>)['divergencias'];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export interface SeloConferencia {
  texto: string;
  classe: string;
}

// Selo do entrega_conferida (spec 0021, T117): 'diverge' quando o
// comprovante não confirma a declaração (lista de campos ou resultado que
// diz diverge), 'conferida' quando bate — o evento só existe depois da
// conferência rodar.
export function seloConferencia(item: ItemLinhaTempo): SeloConferencia | null {
  if (item.tipo !== 'entrega_conferida') return null;
  const divs = divergenciasDoItem(item);
  const resultado = `${item.resultado ?? ''} ${item.motivo ?? ''}`;
  const diverge = divs.length > 0 || /diverg/i.test(resultado);
  return diverge
    ? { texto: divs.length > 0 ? `Diverge da declaração (${divs.length} campo(s))` : 'Diverge da declaração', classe: 'pilula-warn' }
    : { texto: 'Confere com a declaração', classe: 'pilula-ok' };
}
