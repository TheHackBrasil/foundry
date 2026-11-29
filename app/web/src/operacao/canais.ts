// Canais do caso na tela (spec 0032, RF5): o que o operador consegue usar
// na parte dona. Quando GET /api/casos/:id/canais existe no servidor a
// disponibilidade vem da mesma regra do fluxo (contato, adaptador,
// política de destino e preferência da transportadora). Sem a rota a tela
// deriva da agenda de contatos e da linha do tempo — dados reais da base —
// e o tooltip diz que é o contato da agenda, nunca autorização de contato.

import type { Contato, Parte } from '../../../shared/model.ts';
import type { ItemLinhaTempo, PlanoContatoProjetado } from '../../../shared/casos.ts';
import { propagar } from '../../../shared/rules.ts';
import { rotuloParte } from '../format.ts';
import type { CasoLista } from './dominio.ts';
import { mascararTelefone } from './operador.ts';

// Mesma forma de resposta de GET /api/casos/:id/canais (contrato publicado
// em specs/0032.../contratos-integracao.md da frente de domínio).
// usado/previsto são campos locais: o servidor nunca os envia — a tela os
// lê da linha do tempo e dos planos, que já carrega.
export type MotivoCanal =
  | 'sem_canal'
  | 'sem_contato'
  | 'contato_seed'
  | 'contato_documento'
  | 'nao_contatar_ia'
  | 'destino_nao_permitido';

export interface CanalDoCaso {
  canal: string;
  disponivel: boolean;
  motivo?: MotivoCanal;
  contato?: { nome: string; destino: string };
  usado?: boolean;
  previsto?: boolean;
}

export interface CanaisDoCaso {
  parte: Parte;
  canais: CanalDoCaso[];
  preferido?: string;
}

// Ordem da escada do fluxo (operador/fluxo/escada.ts): e-mail primeiro,
// depois os canais que pedem aprovação. 'portal' não existe nesta base;
// se a rota do servidor trouxer, a faixa mostra (rótulo e ícone cobrem).
const CANAIS_FAIXA: readonly string[] = ['email', 'whatsapp', 'ligacao'];

// Item da linha com canal = tentativa de contato por ele (ou o optout que
// o desligou). Cobrança de status sempre sai por e-mail — o item não traz
// canal, então o mapeamento é por tipo.
const TIPOS_USO_CANAL = new Set([
  'contato_iniciado',
  'contato_aceito',
  'contato_incerto',
  'contato_falhou',
  'ligacao_concluida',
  'contato_optout',
]);
const TIPOS_USO_EMAIL = new Set([
  'cobranca_enviada',
  'resposta_cobranca',
  'cobranca_respondida',
  'cobranca_expirada',
  'cobranca_cancelada',
]);

// Plano vivo aponta para o canal: proposto espera a decisão do analista,
// aprovado espera a execução. Recusado, expirado e cancelado não prevêem.
const canalPrevisto = (planos: readonly PlanoContatoProjetado[], canal: string): boolean =>
  planos.some((p) => p.canal === canal && (p.estado === 'proposto' || p.estado === 'aprovado'));

// Recorte da regra do fluxo que a agenda sustenta sozinha: o que falta ao
// cliente é 'sem_canal' (adaptador ausente) e 'destino_nao_permitido'
// (allowlist), que só o servidor sabe — por isso a faixa derivada nunca diz
// "disponível", diz "contato cadastrado na agenda".
function motivoDoContato(c: Contato | undefined): MotivoCanal | undefined {
  if (!c) return 'sem_contato';
  if (c.fonte === 'seed') return 'contato_seed';
  if (c.fonte === 'documento') return 'contato_documento';
  if (c.naoContatarIa) return 'nao_contatar_ia';
  return undefined;
}

// Parte que o operador cobre no caso: mesma regra do acionamento
// (propagar a divergência; pendência cai no dono marcado ou transportadora).
export function parteDoCaso(caso: Pick<CasoLista, 'divergencia' | 'donoPapel'>): Parte {
  if (caso.divergencia) return propagar(caso.divergencia)[0]?.parte ?? 'transportadora';
  return caso.donoPapel ?? 'transportadora';
}

// Faixa derivada da agenda + linha do tempo + planos: honesta sobre o que
// sabe (contato cadastrado, canal tentado, canal em plano) e sobre o que
// não sabe (política de destino e adaptadores ficam no servidor).
export function derivarCanaisDoCaso(
  caso: Pick<CasoLista, 'divergencia' | 'donoPapel'>,
  contatos: readonly Contato[],
  itens: readonly ItemLinhaTempo[],
  planos: readonly PlanoContatoProjetado[],
): CanaisDoCaso {
  const parte = parteDoCaso(caso);
  const canais: CanalDoCaso[] = CANAIS_FAIXA.map((canal) => {
    const contato = contatos.find((c) => c.parte === parte && c.canal === canal);
    const motivo = motivoDoContato(contato);
    const usado =
      itens.some((i) => i.canal === canal && TIPOS_USO_CANAL.has(i.tipo)) ||
      (canal === 'email' && itens.some((i) => TIPOS_USO_EMAIL.has(i.tipo)));
    const previsto = canalPrevisto(planos, canal);
    return {
      canal,
      disponivel: motivo === undefined,
      ...(motivo ? { motivo } : {}),
      ...(contato ? { contato: { nome: contato.nome, destino: contato.destino } } : {}),
      ...(usado ? { usado } : {}),
      ...(previsto ? { previsto } : {}),
    };
  });
  return { parte, canais };
}

// Resposta da rota vence em disponibilidade, motivo, contato e preferido;
// a leitura local completa com usado/previsto, que o servidor não envia.
export function fundirCanaisDoCaso(derivado: CanaisDoCaso, servidor: CanaisDoCaso): CanaisDoCaso {
  const porCanal = new Map(derivado.canais.map((c) => [c.canal, c]));
  const canais = servidor.canais.map((sc) => {
    const d = porCanal.get(sc.canal);
    return {
      ...sc,
      ...(d?.usado ? { usado: true } : {}),
      ...(d?.previsto ? { previsto: true } : {}),
    };
  });
  return {
    parte: servidor.parte,
    canais,
    ...(servidor.preferido ? { preferido: servidor.preferido } : {}),
  };
}

export const ROTULO_CANAL: Record<string, string> = {
  email: 'e-mail',
  whatsapp: 'WhatsApp',
  ligacao: 'ligação',
  portal: 'portal',
};

export const MOTIVO_CANAL: Record<MotivoCanal, string> = {
  sem_canal: 'canal não configurado neste ambiente',
  sem_contato: 'sem contato na agenda',
  contato_seed: 'contato de exemplo — a política não usa',
  contato_documento: 'só consta em documento — a política não usa',
  nao_contatar_ia: 'pediu para não ser contatado pela IA',
  destino_nao_permitido: 'destino fora da lista permitida',
};

// Texto do chip: canal (com uso/plano quando a linha mostra), contato com
// telefone mascarado ou o motivo do bloqueio. Na leitura derivada o texto
// diz "contato cadastrado": cadastro não é autorização de contato — a
// política decide na hora. O canal preferido avisa que o operador começa
// por ele (só chega quando a rota do servidor responde).
export function dicaDoCanal(c: CanalDoCaso, preferido?: string, derivada = false): string {
  const rotulo = ROTULO_CANAL[c.canal] ?? c.canal;
  const nome = c.usado ? `${rotulo} usado` : c.previsto ? `${rotulo} previsto` : rotulo;
  if (!c.disponivel) return `${nome} — ${c.motivo ? MOTIVO_CANAL[c.motivo] : 'indisponível'}`;
  const partes = [nome];
  if (c.contato) {
    const destino =
      c.canal === 'ligacao' || c.canal === 'whatsapp' ? mascararTelefone(c.contato.destino) : c.contato.destino;
    partes.push(`${c.contato.nome} · ${destino}`);
  }
  if (preferido === c.canal) partes.push('o operador começa por aqui');
  else if (derivada) partes.push('contato cadastrado na agenda — a política decide na hora');
  return partes.join(' — ');
}

// Estado vazio por origem do dado. A faixa derivada só sabe da agenda:
// "nenhum contato usável". A do servidor sabe da disponibilidade: diz
// "nenhum canal disponível" e aponta os motivos — nunca promete escalada,
// porque a rota não a executa.
export function textoFaixaVazia(canais: CanaisDoCaso, derivada: boolean): string {
  const parte = rotuloParte(canais.parte);
  if (derivada) return `a agenda não tem contato usável da parte ${parte}.`;
  const soSemContato = canais.canais.every((c) => c.disponivel || c.motivo === 'sem_contato');
  return soSemContato
    ? `a parte ${parte} não tem canal disponível: nenhum contato cadastrado serve para o operador.`
    : `a parte ${parte} não tem canal disponível — o motivo está em cada canal.`;
}
