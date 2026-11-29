// Executor duravel de efeitos autorizados por mandato (spec 0024). O modulo
// segue o protocolo do operador: intencao persistida antes do efeito, lock na
// autorizacao, revalidacao imediata, nenhum retry cego e recibo separado do
// transporte. O recorte executa o canal local persistido; outros canais
// continuam fora do mandato.

import { createHash, randomUUID } from 'node:crypto';
import { avaliarMandato, custoAutoritativoBrl, planejarOrdensDoMandato, type OrdemEfeitoMandato, type DecisaoMandato, type MotivoDecisaoMandato } from '../shared/mandatePolicy.js';
import { estadoEfetivoMandato, type AcaoCobertaMandato, type CanalAutorizadoMandato } from '../shared/mandate.js';
import { MandateStore, type IntencaoMandato } from './mandateStore.js';
import type { Db } from './db.js';
import { LedgerStore } from './store.js';

// Motivos de bloqueio que podem virar permissao sem mudar o mandato: pausa e
// kill switch sao chaves transitorias. Revalidacao que so encontra esses
// motivos recua a intencao para espera em vez de cancelar o trabalho ainda
// nao iniciado; qualquer outro motivo de bloqueio e terminal para a operacao.
const MOTIVOS_BLOQUEIO_TRANSITORIO: ReadonlySet<MotivoDecisaoMandato> = new Set(['mandato_pausado', 'kill_switch_global', 'kill_switch_workspace']);

export interface ResultadoEnvioMandato {
  idExterno: string;
  aceitoEm: string;
  detalhe?: Record<string, unknown>;
}

export type ConsultaTransporteMandato =
  | { resultado: 'aceito'; idExterno: string; aceitoEm: string; detalhe?: Record<string, unknown> }
  | { resultado: 'ausente' }
  | { resultado: 'desconhecido' };

export interface AdaptadorCanalMandato {
  canal: CanalAutorizadoMandato;
  enviar(intencao: IntencaoMandato): Promise<ResultadoEnvioMandato>;
  consultar(intencao: IntencaoMandato): Promise<ConsultaTransporteMandato>;
}

// Recusa definitiva que o adaptador sabe ter acontecido antes de qualquer
// transporte (validacao local, contato malformado, recusa sincrona do
// provedor sem aceite). Nunca usar depois de possivel contato com o mundo
// externo: nesse caso a excecao comum classifica a intencao como incerta e o
// efeito nunca e retentado automaticamente.
export class FalhaDefinitivaAdapter extends Error {
  readonly definitivaAntesDoTransporte = true as const;
}

export function ehFalhaDefinitivaAdapter(e: unknown): boolean {
  return e instanceof FalhaDefinitivaAdapter || (typeof e === 'object' && e !== null && (e as { definitivaAntesDoTransporte?: unknown }).definitivaAntesDoTransporte === true);
}

export interface ResultadoOrdemMandato {
  tipo: 'executada' | 'aguardando' | 'bloqueada' | 'ampliacao_proposta' | 'repetida' | 'deduplicada' | 'falhou' | 'incerta';
  operacaoId: string;
  efeitoKey: string;
  decisao?: DecisaoMandato;
  intencao?: IntencaoMandato | null;
  erro?: string;
}

function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (typeof valor === 'object' && valor !== null) {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonico(v)]),
    );
  }
  return valor;
}

function sha256Texto(v: string): string {
  return createHash('sha256').update(v).digest('hex');
}

// Identidade v2 do efeito de negocio: o episodio explicito entra na chave e a
// tentativa fica fora. Duas tentativas do mesmo episodio sao o mesmo efeito;
// dois episodios autorizados do mesmo caso sao efeitos distintos e nao se
// deduplicam entre si. O payload nunca entra na chave: payload divergente
// para o mesmo efeito vivo e conflito, nunca duplicata silenciosa.
export function chaveEfeitoMandato(ordem: Pick<OrdemEfeitoMandato, 'acao' | 'canal' | 'pedidoId' | 'casoId' | 'destinatario' | 'episodio'>): string {
  return sha256Texto([ordem.pedidoId, ordem.casoId, ordem.acao, ordem.canal, ordem.destinatario, ordem.episodio ?? ''].join(':')).slice(0, 40);
}

export function conteudoSolicitacaoStatus(ordem: OrdemEfeitoMandato): Record<string, unknown> {
  const assunto = `Status do caso ${ordem.casoId}`;
  const corpo = [
    'Solicitação operacional de status.',
    `Pedido: ${ordem.pedidoId}`,
    `Caso: ${ordem.casoId}`,
    'Responda com a posição atual e a próxima janela prevista.',
    'Mensagem gerada por mandato autorizado em demonstração local.',
  ].join('\n');
  return { assunto, corpo };
}

function ordemDaIntencao(i: IntencaoMandato): OrdemEfeitoMandato {
  return {
    acao: i.acao as AcaoCobertaMandato,
    canal: i.canal as CanalAutorizadoMandato,
    pedidoId: i.pedidoId,
    casoId: i.casoId,
    destinatario: i.destinatario,
    custoEstimadoBrl: i.custoEstimadoBrl,
    tentativa: i.tentativa,
    ...(i.episodio ? { episodio: i.episodio } : {}),
  };
}

// Adaptador local persistido. A captura e o retorno de aceite sao atomicos na
// tabela efeitos_capturados; hooks de falha existem so para testes induzidos.
export class AdaptadorLoopbackPersistido implements AdaptadorCanalMandato {
  readonly canal = 'email_loopback' as const;

  constructor(
    private store: MandateStore,
    private falhaAposCaptura: (i: IntencaoMandato) => boolean = () => false,
  ) {}

  async enviar(intencao: IntencaoMandato): Promise<ResultadoEnvioMandato> {
    const assunto = String(intencao.conteudo['assunto'] ?? '');
    const corpo = String(intencao.conteudo['corpo'] ?? '');
    await this.store.paraWorkspace(intencao.workspaceId).capturarEfeito({
      efeitoKey: intencao.efeitoKey,
      operacaoId: intencao.operacaoId,
      destinatario: intencao.destinatario,
      assunto,
      corpo,
      payload: { simulacao: true, canal: this.canal, conteudo: intencao.conteudo },
    });
    if (this.falhaAposCaptura(intencao)) throw new Error('falha induzida após captura local');
    return { idExterno: `loopback:${intencao.efeitoKey}`, aceitoEm: new Date().toISOString(), detalhe: { transporte: 'loopback_persistido', simulacao: true } };
  }

  async consultar(intencao: IntencaoMandato): Promise<ConsultaTransporteMandato> {
    const captura = await this.store.paraWorkspace(intencao.workspaceId).consultarEfeito(intencao.efeitoKey);
    if (!captura) return { resultado: 'ausente' };
    return { resultado: 'aceito', idExterno: `loopback:${intencao.efeitoKey}`, aceitoEm: captura.capturadoEm, detalhe: { transporte: 'loopback_persistido', simulacao: true } };
  }
}

export interface EstadoKillSwitchLido {
  global: boolean;
  workspaces: string[];
}

export interface OpcoesExecutorMandato {
  agora?: () => number;
  registrarNoLedger?: boolean;
  // Porta do kill switch (operador_controle), lida na fronteira de decisao e
  // na revalidacao imediata antes de cada despacho. Sem injecao, o executor
  // le a tabela pelo proprio banco do store; testes injetam estado mutavel.
  killSwitch?: () => Promise<EstadoKillSwitchLido>;
  // Porta minima de precondicoes operacionais (spec 0024, RF5/RF6): avaliada
  // na decisao inicial e na revalidacao imediata antes do despacho. Retorna
  // null quando o efeito ainda e adequado ou um motivo curto quando a
  // precondicao falhou (caso fechado, episodio divergente, opt-out,
  // destinatario substituido). A falha e terminal para a intencao: cancela
  // com zero efeito, nunca retry automatico cego. Sem injecao, o executor
  // aceita o par sintetico loopback ja validado pela decisao de escopo.
  precondicoes?: (ordem: OrdemEfeitoMandato, workspaceId: string) => Promise<string | null>;
}

export class EffectExecutorMandato {
  private readonly agora: () => number;
  private readonly registrarNoLedger: boolean;
  private readonly killSwitchPorta: (() => Promise<EstadoKillSwitchLido>) | null;
  private precondicoesPorta: ((ordem: OrdemEfeitoMandato, workspaceId: string) => Promise<string | null>) | null = null;

  constructor(
    private store: MandateStore,
    private adaptadores: Partial<Record<CanalAutorizadoMandato, AdaptadorCanalMandato>> = {},
    opcoes: OpcoesExecutorMandato = {},
  ) {
    this.agora = opcoes.agora ?? (() => Date.now());
    this.registrarNoLedger = opcoes.registrarNoLedger !== false;
    this.killSwitchPorta = opcoes.killSwitch ?? null;
    this.precondicoesPorta = opcoes.precondicoes ?? null;
    if (!this.adaptadores['email_loopback']) this.adaptadores['email_loopback'] = new AdaptadorLoopbackPersistido(store);
  }

  // Leitura de fronteira: falha aqui aborta a transacao antes de qualquer
  // efeito, o que e a direcao segura para uma chave de emergencia. Dentro de
  // transacao a leitura usa o proprio handle para enxergar o mesmo instante.
  private async lerKillSwitch(db: Db = this.store.banco): Promise<{ global: boolean; workspace: boolean }> {
    const estado = this.killSwitchPorta
      ? await this.killSwitchPorta()
      : await new LedgerStore(db, this.store.workspace).lerKillSwitch();
    return { global: estado.global, workspace: estado.workspaces.includes(this.store.workspace) };
  }

  private async ledgerAppend(pedidoId: string, tipo: 'contato_iniciado' | 'contato_aceito' | 'contato_incerto' | 'contato_falhou', payload: Record<string, unknown>): Promise<void> {
    if (!this.registrarNoLedger) return;
    try {
      await new LedgerStore(this.store.banco, this.store.workspace).append(pedidoId, tipo, payload);
    } catch {
      // O efeito autorizado nao depende da cadeia do pedido existir. A trilha
      // operacional permanece nas tabelas do mandato; a falha de anexo nao
      // pode virar motivo para repetir transporte.
    }
  }

  private payloadHash(conteudo: Record<string, unknown>): string {
    return sha256Texto(JSON.stringify(canonico(conteudo)));
  }

  async processarOrdem(mandatoId: string, ordemBruta: OrdemEfeitoMandato, operacaoId?: string): Promise<ResultadoOrdemMandato> {
    // O custo que vale e o da tabela autoritativa do servidor por acao e
    // canal. Qualquer valor que chegue de fora e substituido aqui, antes da
    // decisao e da reserva, entao custo zero ou divergente nao abre o teto.
    const custoTabela = custoAutoritativoBrl(ordemBruta.acao, ordemBruta.canal);
    const ordem: OrdemEfeitoMandato = custoTabela === null ? ordemBruta : { ...ordemBruta, custoEstimadoBrl: custoTabela };
    const efeitoKey = chaveEfeitoMandato(ordem);
    const conteudo = conteudoSolicitacaoStatus(ordem);
    const payloadHash = this.payloadHash(conteudo);
    const opIdFallback = operacaoId ?? `op_${sha256Texto(`${mandatoId}:${efeitoKey}:${ordem.tentativa}`).slice(0, 32)}`;
    const preparada = await this.store.banco.transaction(async (tx) => {
      await tx.query(`SELECT 1 FROM mandato_estados WHERE workspace_id=$1 AND mandato_id=$2 FOR UPDATE`, [this.store.workspace, mandatoId]);
      const mandato = await this.store.obter(mandatoId, tx);
      if (!mandato) {
        const decisao: DecisaoMandato = { tipo: 'bloquear', motivos: ['mandato_inexistente'] };
        return { tipo: 'bloqueada' as const, operacaoId: opIdFallback, efeitoKey, decisao };
      }
      // Tentativa numerada da identidade v2: repeticoes da mesma tentativa sao
      // idempotentes; terminal sem efeito (falhou/bloqueado/cancelado) libera
      // a tentativa seguinte ate o teto do mandato. Intencao viva ou incerta
      // nunca passa por aqui como retry: vira dedupe auditavel mais abaixo.
      const anteriores = await this.store.intencoesPorEfeito(efeitoKey, tx);
      const ESTADOS_VIVOS = ['aguardando', 'reservada', 'despachando', 'incerto', 'aceito'];
      const vivoAnterior = anteriores.find((i) => ESTADOS_VIVOS.includes(i.estado)) ?? null;
      // Tentativas e teto contam por mandato: um terminal sem efeito de um
      // mandato nunca consome o maxTentativasPorEfeito de outro. O dedupe por
      // efeito vivo continua global no workspace, porque a protecao contra
      // transporte duplo independe de quem pediu.
      const anterioresMesmoMandato = anteriores.filter((i) => i.mandatoId === mandatoId);
      const vivoMesmoMandato = anterioresMesmoMandato.find((i) => ESTADOS_VIVOS.includes(i.estado)) ?? null;
      const maxTentativaAnterior = anterioresMesmoMandato.reduce((acc, i) => Math.max(acc, i.tentativa), 0);
      // Com efeito vivo ou realizado do mesmo mandato, a submissao repetida
      // cai na mesma operacao deterministica e responde repetida antes de
      // qualquer vinculo. So terminal sem efeito numera tentativa nova.
      const tentativaEfetiva =
        anterioresMesmoMandato.length === 0 ? ordem.tentativa : vivoMesmoMandato ? vivoMesmoMandato.tentativa : maxTentativaAnterior + 1;
      const ordemEfetiva: OrdemEfeitoMandato = { ...ordem, tentativa: tentativaEfetiva };
      const opId = operacaoId ?? `op_${sha256Texto(`${mandatoId}:${efeitoKey}:${tentativaEfetiva}`).slice(0, 32)}`;
      const existenteMesmaOp = await this.store.intencaoPorOperacao(opId, tx);
      if (existenteMesmaOp) {
        if (existenteMesmaOp.payloadHash !== payloadHash) {
          return { tipo: 'bloqueada' as const, operacaoId: opId, efeitoKey, decisao: { tipo: 'bloquear', motivos: ['ordem_invalida'] }, intencao: existenteMesmaOp, erro: 'conflito_payload_operacao' };
        }
        return { tipo: 'repetida' as const, operacaoId: opId, efeitoKey, decisao: undefined, intencao: existenteMesmaOp };
      }
      const killSwitch = await this.lerKillSwitch(tx);
      const uso = await this.store.usoDoMandato(mandatoId, tx);
      const decisao = avaliarMandato({ definicao: mandato.definicao, estado: mandato.estado, uso, ordem: ordemEfetiva, agoraMs: this.agora(), killSwitch });
      // Ordem explicita das fronteiras (spec 0024, RF11/RF12):
      // 1. ampliacao de escopo vale mais que tudo: ordem fora da tupla nao
      //    pode reclamar cobertura sob este mandato;
      // 2. bloqueio duro (revogacao, pausa, kill switch, ordem invalida)
      //    domina dedupe, porque nenhuma escrita nova e permitida;
      // 3. dedupe de cobertura factual precede limites de reserva: vinculo
      //    nao consome custo nem efeito novo, entao teto hipotetico nao pode
      //    esconder cobertura real ja existente;
      // 4. sem efeito vivo, os limites bloqueiam normalmente.
      const MOTIVOS_LIMITE_RESERVA = new Set(['limite_efeitos', 'limite_custo', 'limite_tentativas']);
      const bloqueioSomenteLimites = decisao.tipo === 'bloquear' && decisao.motivos.length > 0 && decisao.motivos.every((m) => MOTIVOS_LIMITE_RESERVA.has(m));
      if (decisao.tipo === 'propor_ampliacao' || (decisao.tipo === 'bloquear' && !bloqueioSomenteLimites)) {
        await this.store.registrarDecisao(mandatoId, opId, decisao, { ordem, versao: mandato.versao }, tx);
        return decisao.tipo === 'bloquear'
          ? { tipo: 'bloqueada' as const, operacaoId: opId, efeitoKey, decisao }
          : { tipo: 'ampliacao_proposta' as const, operacaoId: opId, efeitoKey, decisao };
      }
      const deduplicar = async (vivo: IntencaoMandato): Promise<{ tipo: 'deduplicada'; operacaoId: string; efeitoKey: string; decisao: DecisaoMandato; intencao: IntencaoMandato }> => {
        // Efeito real, incerto ou ativo equivalente ja cobre o pedido: nada
        // de segundo transporte. O vinculo no mandato solicitante registra a
        // cobertura de forma auditavel; a decisao so se grava na primeira vez.
        const insercaoVinculo = await this.store.registrarVinculo(
          { mandatoId, mandatoVersao: mandato.versao, operacaoId: opId, efeitoKey, operacaoOrigem: vivo.operacaoId, mandatoOrigem: vivo.mandatoId },
          tx,
        );
        if (insercaoVinculo === 'inserido') {
          await this.store.registrarDecisao(mandatoId, opId, decisao, { ordem, versao: mandato.versao, dedupe: { efeitoKey, operacaoOrigem: vivo.operacaoId, mandatoOrigem: vivo.mandatoId } }, tx);
        }
        return { tipo: 'deduplicada' as const, operacaoId: vivo.operacaoId, efeitoKey, decisao, intencao: vivo };
      };
      // Dedupe vem antes dos tetos de tentativa e das precondicoes: efeito
      // vivo ou realizado ja cobre o pedido sem transporte novo, entao nada
      // aqui produz efeito e a cobertura auditavel e factual.
      const vivoMesmoEfeito = vivoAnterior ?? (await this.store.intencaoVivaPorEfeito(efeitoKey, tx));
      if (vivoMesmoEfeito) return deduplicar(vivoMesmoEfeito);
      if (decisao.tipo === 'bloquear') {
        // Limite de reserva batido sem cobertura viva: bloqueio normal.
        await this.store.registrarDecisao(mandatoId, opId, decisao, { ordem, versao: mandato.versao }, tx);
        return { tipo: 'bloqueada' as const, operacaoId: opId, efeitoKey, decisao };
      }
      // Teto de tentativas: so vale quando houve terminais sem efeito, porque
      // efeito vivo ou aceito ja teria saido pelo caminho de dedupe.
      if (anterioresMesmoMandato.length > 0 && maxTentativaAnterior >= mandato.definicao.limites.maxTentativasPorEfeito) {
        const decisaoLimite: DecisaoMandato = { tipo: 'bloquear', motivos: ['limite_tentativas'] };
        await this.store.registrarDecisao(mandatoId, opId, decisaoLimite, { ordem: ordemEfetiva, versao: mandato.versao }, tx);
        return { tipo: 'bloqueada' as const, operacaoId: opId, efeitoKey, decisao: decisaoLimite };
      }
      // Precondicoes operacionais do dominio na fronteira da decisao inicial:
      // caso fechado, episodio divergente, opt-out ou destinatario substituido
      // viram bloqueio terminal com zero intencao e zero efeito.
      if (this.precondicoesPorta) {
        const falhaPrecondicao = await this.precondicoesPorta(ordemEfetiva, this.store.workspace);
        if (falhaPrecondicao !== null) {
          const decisaoPre: DecisaoMandato = { tipo: 'bloquear', motivos: ['precondicao_operacional'] };
          await this.store.registrarDecisao(mandatoId, opId, decisaoPre, { ordem: ordemEfetiva, versao: mandato.versao, precondicao: falhaPrecondicao }, tx);
          return { tipo: 'bloqueada' as const, operacaoId: opId, efeitoKey, decisao: decisaoPre };
        }
      }
      await this.store.registrarDecisao(mandatoId, opId, decisao, { ordem: ordemEfetiva, versao: mandato.versao }, tx);
      const estado = decisao.tipo === 'aguardar' ? 'aguardando' : 'reservada';
      const insercao = await this.store.inserirIntencao(
        {
          operacaoId: opId,
          efeitoKey,
          mandatoId,
          mandatoVersao: mandato.versao,
          acao: ordem.acao,
          canal: ordem.canal,
          pedidoId: ordem.pedidoId,
          casoId: ordem.casoId,
          destinatario: ordem.destinatario,
          conteudo,
          payloadHash,
          custoEstimadoBrl: ordem.custoEstimadoBrl,
          tentativa: tentativaEfetiva,
          episodio: ordem.episodio ?? '',
          estado,
          idExterno: null,
          recibo: null,
          motivo: decisao.tipo === 'aguardar' ? decisao.motivos.join(',') : null,
          retomarEm: decisao.tipo === 'aguardar' ? decisao.retomarEm : null,
        },
        tx,
      );
      if (insercao === 'existente') {
        // A corrida pode vir de outro mandato que mirou o mesmo efeito
        // canonico. O indice parcial decide uma vez; aqui recuperamos o
        // recibo ou a intencao viva sem tentar um segundo transporte.
        const mesmaOperacao = await this.store.intencaoPorOperacao(opId, tx);
        if (mesmaOperacao) {
          if (mesmaOperacao.payloadHash !== payloadHash) {
            return { tipo: 'bloqueada' as const, operacaoId: opId, efeitoKey, decisao: { tipo: 'bloquear', motivos: ['ordem_invalida'] }, intencao: mesmaOperacao, erro: 'conflito_payload_operacao' };
          }
          return { tipo: 'repetida' as const, operacaoId: opId, efeitoKey, decisao, intencao: mesmaOperacao };
        }
        const vivoCorrida = await this.store.intencaoVivaPorEfeito(efeitoKey, tx);
        if (vivoCorrida) return deduplicar(vivoCorrida);
        // A linha que segurou o conflito terminou sem efeito no meio da
        // corrida: a insercao pode ser repetida com seguranca na proxima
        // rodada, entao nao ha reenvio cego aqui.
        return { tipo: 'falhou' as const, operacaoId: opId, efeitoKey, decisao, erro: 'corrida_terminal_sem_efeito' };
      }
      return { tipo: estado === 'aguardando' ? ('aguardando' as const) : ('nova' as const), operacaoId: opId, efeitoKey, decisao };
    });

    if (preparada.tipo !== 'nova') {
      return preparada as ResultadoOrdemMandato;
    }
    return this.despachar(preparada.operacaoId);
  }

  // Revalidacao imediata: o mesmo lock do mandato ordena revogacao/pausa e
  // despacho. Depois que sai do lock, a corrida restante e classificada como
  // efeito iniciado, nunca como autorizacao nova.
  async despachar(operacaoId: string): Promise<ResultadoOrdemMandato> {
    const autorizada = await this.store.banco.transaction(async (tx) => {
      const rows = await tx.query<Record<string, unknown>>(`SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND operacao_id=$2 FOR UPDATE`, [
        this.store.workspace,
        operacaoId,
      ]);
      if (!rows[0]) return { tipo: 'falhou' as const, operacaoId, efeitoKey: '', erro: 'intencao_inexistente' };
      const inicial = await this.store.intencaoPorOperacao(operacaoId, tx);
      if (!inicial) return { tipo: 'falhou' as const, operacaoId, efeitoKey: '', erro: 'intencao_inexistente' };
      if (!['reservada', 'aguardando'].includes(inicial.estado)) return { tipo: 'repetida' as const, operacaoId, efeitoKey: inicial.efeitoKey, intencao: inicial };
      if (inicial.retomarEm && Date.parse(inicial.retomarEm) > this.agora()) return { tipo: 'aguardando' as const, operacaoId, efeitoKey: inicial.efeitoKey, intencao: inicial };
      await tx.query(`SELECT 1 FROM mandato_estados WHERE workspace_id=$1 AND mandato_id=$2 FOR UPDATE`, [this.store.workspace, inicial.mandatoId]);
      const mandato = await this.store.obter(inicial.mandatoId, tx);
      if (!mandato) return { tipo: 'falhou' as const, operacaoId, efeitoKey: inicial.efeitoKey, erro: 'mandato_inexistente' };
      const killSwitch = await this.lerKillSwitch(tx);
      const usoBruto = await this.store.usoDoMandato(inicial.mandatoId, tx);
      const uso = { efeitosReservadosOuIniciados: Math.max(0, usoBruto.efeitosReservadosOuIniciados - 1), custoReservadoBrl: Math.max(0, usoBruto.custoReservadoBrl - inicial.custoEstimadoBrl) };
      const ordem = ordemDaIntencao(inicial);
      const decisao = avaliarMandato({ definicao: mandato.definicao, estado: mandato.estado, uso, ordem, agoraMs: this.agora(), killSwitch });
      if (decisao.tipo !== 'permitir') {
        // Bloqueio transitorio (pausa, kill switch) recua a intencao para
        // espera: o trabalho autorizado e ainda nao iniciado nao se perde e a
        // retomada o revalida. Bloqueio terminal cancela com zero efeito.
        const transitorio =
          decisao.tipo === 'bloquear' && decisao.motivos.length > 0 && decisao.motivos.every((m) => MOTIVOS_BLOQUEIO_TRANSITORIO.has(m));
        const espera = decisao.tipo === 'aguardar' || transitorio;
        const motivoTxt = decisao.motivos.join(',');
        const retomarEm = decisao.tipo === 'aguardar' ? decisao.retomarEm : null;
        const estadoFinal = espera ? 'aguardando' : 'cancelado';
        // Quando a revalidacao chega ao mesmo estado ja gravado, nada mudou:
        // sem escrita e sem decisao duplicada a cada varredura.
        const inalterado = inicial.estado === estadoFinal && (inicial.motivo ?? null) === (motivoTxt || null) && (inicial.retomarEm ?? null) === retomarEm;
        if (!inalterado) {
          await this.store.atualizarIntencao(operacaoId, { estado: estadoFinal, motivo: motivoTxt, retomarEm }, { finalizado: !espera }, tx);
          await this.store.registrarDecisao(inicial.mandatoId, operacaoId, decisao, { revalidacao: true, ordem }, tx);
        }
        return { tipo: espera ? ('aguardando' as const) : ('bloqueada' as const), operacaoId, efeitoKey: inicial.efeitoKey, decisao };
      }
      // Precondicoes operacionais na revalidacao imediata: o fato que valia
      // na decisao pode ter mudado ate o despacho (opt-out, caso fechado,
      // episodio virado). A falha aqui e terminal, com zero efeito.
      if (this.precondicoesPorta) {
        const falhaPrecondicao = await this.precondicoesPorta(ordem, this.store.workspace);
        if (falhaPrecondicao !== null) {
          const decisaoPre: DecisaoMandato = { tipo: 'bloquear', motivos: ['precondicao_operacional'] };
          await this.store.atualizarIntencao(operacaoId, { estado: 'cancelado', motivo: `precondicao_operacional:${falhaPrecondicao}`, retomarEm: null }, { finalizado: true }, tx);
          await this.store.registrarDecisao(inicial.mandatoId, operacaoId, decisaoPre, { revalidacao: true, ordem, precondicao: falhaPrecondicao }, tx);
          return { tipo: 'bloqueada' as const, operacaoId, efeitoKey: inicial.efeitoKey, decisao: decisaoPre };
        }
      }
      await this.store.atualizarIntencao(operacaoId, { estado: 'despachando', retomarEm: null, motivo: null }, { despachado: true }, tx);
      return { tipo: 'autorizada' as const, operacaoId, efeitoKey: inicial.efeitoKey, intencao: { ...inicial, estado: 'despachando' as const }, mandatoId: inicial.mandatoId };
    });

    if (autorizada.tipo !== 'autorizada') return autorizada as ResultadoOrdemMandato;
    const intencao = autorizada.intencao!;
    const baseLedger = { mandatoId: intencao.mandatoId, versaoMandato: intencao.mandatoVersao, operacaoId: intencao.operacaoId, chaveEfeito: intencao.efeitoKey, casoId: intencao.casoId };
    await this.ledgerAppend(intencao.pedidoId, 'contato_iniciado', { ...baseLedger, canal: intencao.canal });
    const adaptador = this.adaptadores[intencao.canal as CanalAutorizadoMandato];
    if (!adaptador) {
      await this.finalizarSemEfeito(intencao, 'adaptador_indisponivel');
      return { tipo: 'falhou', operacaoId, efeitoKey: intencao.efeitoKey, erro: 'adaptador_indisponivel' };
    }
    try {
      const recibo = await adaptador.enviar(intencao);
      await this.store.atualizarIntencao(operacaoId, { estado: 'aceito', idExterno: recibo.idExterno, recibo: { ...recibo, transporteAceite: true }, motivo: null, retomarEm: null }, { finalizado: true });
      await this.ledgerAppend(intencao.pedidoId, 'contato_aceito', { ...baseLedger, canal: intencao.canal, idExterno: recibo.idExterno });
      const final = await this.store.intencaoPorOperacao(operacaoId);
      return { tipo: 'executada', operacaoId, efeitoKey: intencao.efeitoKey, intencao: final };
    } catch (e) {
      const motivo = e instanceof Error ? e.message : 'falha desconhecida';
      // Falha definitiva antes do transporte libera reserva e permite a
      // proxima tentativa numerada dentro do teto do mandato. Qualquer outra
      // excecao depois de possivel transporte e incerteza real e fica retida.
      if (ehFalhaDefinitivaAdapter(e)) {
        await this.finalizarSemEfeito(intencao, motivo);
        return { tipo: 'falhou', operacaoId, efeitoKey: intencao.efeitoKey, erro: motivo };
      }
      await this.store.atualizarIntencao(operacaoId, { estado: 'incerto', motivo }, { finalizado: false });
      await this.ledgerAppend(intencao.pedidoId, 'contato_incerto', { ...baseLedger, canal: intencao.canal, motivo });
      return { tipo: 'incerta', operacaoId, efeitoKey: intencao.efeitoKey, erro: motivo };
    }
  }

  private async finalizarSemEfeito(intencao: IntencaoMandato, motivo: string): Promise<void> {
    await this.store.atualizarIntencao(intencao.operacaoId, { estado: 'falhou', motivo }, { finalizado: true });
    await this.ledgerAppend(intencao.pedidoId, 'contato_falhou', { mandatoId: intencao.mandatoId, operacaoId: intencao.operacaoId, chaveEfeito: intencao.efeitoKey, motivo });
  }

  // Reconciliacao consultiva: primeiro pergunta ao transporte. Nenhum caminho
  // desta funcao reenvia; ausencia controlada deixa a incerteza explicita.
  async reconciliar(operacaoId: string): Promise<ResultadoOrdemMandato> {
    const intencao = await this.store.intencaoPorOperacao(operacaoId);
    if (!intencao) return { tipo: 'falhou', operacaoId, efeitoKey: '', erro: 'intencao_inexistente' };
    if (!['incerto', 'despachando'].includes(intencao.estado)) return { tipo: 'repetida', operacaoId, efeitoKey: intencao.efeitoKey, intencao };
    const adaptador = this.adaptadores[intencao.canal as CanalAutorizadoMandato];
    const consulta = adaptador ? await adaptador.consultar(intencao) : { resultado: 'desconhecido' as const };
    if (consulta.resultado === 'aceito') {
      await this.store.atualizarIntencao(operacaoId, { estado: 'aceito', idExterno: consulta.idExterno, recibo: { ...consulta, reconciliado: true }, motivo: null, retomarEm: null }, { finalizado: true });
      await this.ledgerAppend(intencao.pedidoId, 'contato_aceito', { mandatoId: intencao.mandatoId, operacaoId, chaveEfeito: intencao.efeitoKey, idExterno: consulta.idExterno, reconciliado: true });
      return { tipo: 'executada', operacaoId, efeitoKey: intencao.efeitoKey, intencao: await this.store.intencaoPorOperacao(operacaoId) };
    }
    await this.store.atualizarIntencao(operacaoId, { estado: 'incerto', motivo: consulta.resultado === 'ausente' ? 'ausente_no_transporte_controlado' : 'consulta_inconclusiva' });
    return { tipo: 'incerta', operacaoId, efeitoKey: intencao.efeitoKey, erro: consulta.resultado, intencao: await this.store.intencaoPorOperacao(operacaoId) };
  }

  async recuperarPendentes(): Promise<number> {
    const pendentes = await this.store.pendentes(new Date(this.agora()).toISOString());
    let processados = 0;
    for (const p of pendentes) {
      if (p.estado === 'incerto' || p.estado === 'despachando') await this.reconciliar(p.operacaoId);
      else await this.despachar(p.operacaoId);
      processados += 1;
    }
    return processados;
  }

  // Uma aprovacao dispara o plano inteiro coberto. Nao existe clique por
  // efeito: apos cada recibo a mesma funcao de planejamento e reexecutada, e
  // o efeito ja materializado e deduplicado pela chave canonica.
  async executarMandato(mandatoId: string): Promise<ResultadoOrdemMandato[]> {
    const mandato = await this.store.obter(mandatoId);
    if (!mandato) return [];
    const resultados: ResultadoOrdemMandato[] = [];
    let iniciados = 0;
    for (const ordem of planejarOrdensDoMandato(mandato.definicao)) {
      const r = await this.processarOrdem(mandatoId, ordem);
      resultados.push(r);
      if (['executada', 'aguardando', 'incerta', 'falhou'].includes(r.tipo)) iniciados += 1;
      if ((r.tipo === 'bloqueada' || r.tipo === 'ampliacao_proposta') && mandato.definicao.parada.pararEmPrimeiroBloqueio) break;
      // Uma rodada inicia no maximo um efeito novo. O proximo passo sai da
      // recuperacao duravel, o que cria uma fronteira real para revogacao.
      if (iniciados >= 1) break;
    }
    const intencoes = await this.store.listarIntencoes(mandatoId);
    const vinculos = await this.store.listarVinculos(mandatoId);
    const totalEscopo = planejarOrdensDoMandato(mandato.definicao).length;
    // Cobertura conta efeito proprio aceito e vinculo cuja intencao de origem
    // foi aceita: o alvo deduplicado so vale como coberto com efeito real.
    const aceitos = intencoes.filter((i) => i.estado === 'aceito').length + vinculos.filter((v) => v.estadoOrigem === 'aceito').length;
    if (totalEscopo > 0 && aceitos >= totalEscopo && estadoEfetivoMandato(mandato.estado, mandato.definicao, this.agora()) === 'ativo') {
      await this.store.transicionar(mandatoId, 'concluir', 'executor_mandato', mandato.versao, 'escopo_coberto');
    }
    return resultados;
  }
}

export function adaptadorLoopbackPadrao(store: MandateStore): AdaptadorLoopbackPersistido {
  return new AdaptadorLoopbackPersistido(store);
}

export function novaOperacaoId(): string {
  return `op_${randomUUID().replaceAll('-', '')}`;
}
