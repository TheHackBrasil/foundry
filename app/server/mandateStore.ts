// Persistencia dos mandatos autonomos (spec 0024). O ciclo de vida e
// append-only em mandato_transicoes; mandato_estados e a projecao mutavel de
// trabalho usada para lock e autorizacao server-side. Intencao, decisao,
// recibo e captura local ficam em tabelas operacionais separadas do ledger de
// pedidos, com ids e hashes ligando as duas trilhas.

import { randomUUID } from 'node:crypto';
import type { Db } from './db.js';
import {
  hashDefinicaoMandato,
  estadoAoTransicionar,
  type DefinicaoMandato,
  type EstadoMandato,
  type MandatoRegistrado,
  type TransicaoMandato,
} from '../shared/mandate.js';
import type { DecisaoMandato } from '../shared/mandatePolicy.js';

export const DDL_MANDATOS = `
CREATE TABLE IF NOT EXISTS mandato_versoes (
  workspace_id TEXT NOT NULL,
  mandato_id TEXT NOT NULL,
  versao INT NOT NULL,
  definicao JSONB NOT NULL,
  hash TEXT NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  criado_por TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, mandato_id, versao)
);

CREATE TABLE IF NOT EXISTS mandato_estados (
  workspace_id TEXT NOT NULL,
  mandato_id TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('proposto','ativo','pausado','revogado','expirado','concluido')),
  versao_atual INT NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, mandato_id)
);

CREATE TABLE IF NOT EXISTS mandato_transicoes (
  id BIGSERIAL PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  mandato_id TEXT NOT NULL,
  versao INT NOT NULL,
  transicao TEXT NOT NULL,
  estado_anterior TEXT NOT NULL,
  estado_novo TEXT NOT NULL,
  ator TEXT NOT NULL,
  motivo TEXT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mandato_transicoes_mandato ON mandato_transicoes (workspace_id, mandato_id, id);

CREATE TABLE IF NOT EXISTS mandato_intencoes (
  id BIGSERIAL PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  operacao_id TEXT NOT NULL,
  efeito_key TEXT NOT NULL,
  mandato_id TEXT NOT NULL,
  mandato_versao INT NOT NULL,
  acao TEXT NOT NULL,
  canal TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  caso_id TEXT NOT NULL,
  destinatario TEXT NOT NULL,
  conteudo JSONB NOT NULL,
  payload_hash TEXT NOT NULL,
  custo_estimado_brl NUMERIC(10,2) NOT NULL,
  tentativa INT NOT NULL,
  episodio TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL CHECK (estado IN ('aguardando','reservada','despachando','aceito','falhou','incerto','bloqueado','cancelado')),
  id_externo TEXT NULL,
  recibo JSONB NULL,
  motivo TEXT NULL,
  retomar_em TIMESTAMPTZ NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  despachado_em TIMESTAMPTZ NULL,
  finalizado_em TIMESTAMPTZ NULL,
  UNIQUE (workspace_id, operacao_id)
);
CREATE INDEX IF NOT EXISTS mandato_intencoes_mandato ON mandato_intencoes (workspace_id, mandato_id, id);
CREATE INDEX IF NOT EXISTS mandato_intencoes_pendentes ON mandato_intencoes (workspace_id, estado, retomar_em) WHERE estado IN ('aguardando','reservada','despachando','incerto');
-- A unicidade do efeito vale somente para intencao viva ou de efeito real:
-- aguardando, reservada, despachando, incerto e aceito bloqueiam duplicata;
-- cancelado, falhou e bloqueado nunca produziram efeito e nao podem impedir
-- um mandato novo de executar o mesmo efeito de negocio.
ALTER TABLE mandato_intencoes DROP CONSTRAINT IF EXISTS mandato_intencoes_workspace_id_efeito_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS mandato_intencoes_efeito_vivo ON mandato_intencoes (workspace_id, efeito_key)
  WHERE estado IN ('aguardando','reservada','despachando','incerto','aceito');
-- Migracao explicita v1 para v2: bancos criados no primeiro marco recebem a
-- coluna de episodio com o episodio unico implicito. Como a chave canonica
-- do efeito mudou de formato, dados de demonstracao anteriores nao se
-- deduplicam com ordens novas; o marco e local e controlado, sem producao.
ALTER TABLE mandato_intencoes ADD COLUMN IF NOT EXISTS episodio TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS mandato_decisoes (
  id BIGSERIAL PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  mandato_id TEXT NOT NULL,
  operacao_id TEXT NULL,
  tipo TEXT NOT NULL,
  motivos JSONB NOT NULL,
  detalhe JSONB NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mandato_decisoes_mandato ON mandato_decisoes (workspace_id, mandato_id, id);

-- Transporte controlado do primeiro marco: o adaptador loopback persiste o
-- efeito aqui. A tabela e o "mundo externo" local da simulacao, rotulada na UI.
CREATE TABLE IF NOT EXISTS efeitos_capturados (
  workspace_id TEXT NOT NULL,
  efeito_key TEXT NOT NULL,
  operacao_id TEXT NOT NULL,
  destinatario TEXT NOT NULL,
  assunto TEXT NOT NULL,
  corpo TEXT NOT NULL,
  payload JSONB NOT NULL,
  capturado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, efeito_key)
);

-- Vinculo auditavel de deduplicacao: quando um mandato pede um efeito que
-- outra intencao viva ou aceita ja cobre, nenhum transporte duplicado sai e a
-- cobertura fica registrada no mandato solicitante, com a operacao de origem.
-- A linha e historica: se a intencao de origem termina sem efeito, a leitura
-- de cobertura a desconsidera e o replanejamento executa o efeito de verdade.
CREATE TABLE IF NOT EXISTS mandato_efeitos_vinculados (
  id BIGSERIAL PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  mandato_id TEXT NOT NULL,
  mandato_versao INT NOT NULL,
  operacao_id TEXT NOT NULL,
  efeito_key TEXT NOT NULL,
  operacao_origem TEXT NOT NULL,
  mandato_origem TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, operacao_id),
  UNIQUE (workspace_id, mandato_id, efeito_key)
);
CREATE INDEX IF NOT EXISTS mandato_vinculos_mandato ON mandato_efeitos_vinculados (workspace_id, mandato_id, id);
`;

export type EstadoIntencaoMandato = 'aguardando' | 'reservada' | 'despachando' | 'aceito' | 'falhou' | 'incerto' | 'bloqueado' | 'cancelado';

// Estados em que a intencao representa efeito real, incerto ou ativo: so
// eles deduplicam um pedido equivalente. cancelado, falhou e bloqueado sao
// terminais sem efeito e nunca bloqueiam um mandato novo.
export const ESTADOS_INTENCAO_VIVA: readonly EstadoIntencaoMandato[] = ['aguardando', 'reservada', 'despachando', 'incerto', 'aceito'];

export interface VinculoEfeitoMandato {
  id: number;
  mandatoId: string;
  mandatoVersao: number;
  operacaoId: string;
  efeitoKey: string;
  operacaoOrigem: string;
  mandatoOrigem: string;
  criadoEm: string;
  // Estado atual da intencao de origem, lido por join: a cobertura so vale
  // enquanto a origem e viva ou aceita.
  estadoOrigem: EstadoIntencaoMandato | null;
}

export interface IntencaoMandato {
  id: number;
  workspaceId: string;
  operacaoId: string;
  efeitoKey: string;
  mandatoId: string;
  mandatoVersao: number;
  acao: string;
  canal: string;
  pedidoId: string;
  casoId: string;
  destinatario: string;
  conteudo: Record<string, unknown>;
  payloadHash: string;
  custoEstimadoBrl: number;
  tentativa: number;
  episodio: string;
  estado: EstadoIntencaoMandato;
  idExterno: string | null;
  recibo: Record<string, unknown> | null;
  motivo: string | null;
  retomarEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
  despachadoEm: string | null;
  finalizadoEm: string | null;
}

export interface DecisaoMandatoRegistrada {
  id: number;
  mandatoId: string;
  operacaoId: string | null;
  tipo: string;
  motivos: string[];
  detalhe: Record<string, unknown>;
  criadoEm: string;
}

export interface TransicaoMandatoRegistrada {
  id: number;
  versao: number;
  transicao: TransicaoMandato;
  estadoAnterior: EstadoMandato;
  estadoNovo: EstadoMandato;
  ator: string;
  motivo: string | null;
  criadoEm: string;
}

export interface EfeitoCapturado {
  workspaceId: string;
  efeitoKey: string;
  operacaoId: string;
  destinatario: string;
  assunto: string;
  corpo: string;
  payload: Record<string, unknown>;
  capturadoEm: string;
}

function json<T>(v: unknown): T {
  if (typeof v === 'string') return JSON.parse(v) as T;
  return v as T;
}

function data(v: unknown): string {
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

function inteiro(v: unknown): number {
  return Number(v);
}

function numero(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function mandatoRow(r: Record<string, unknown>): MandatoRegistrado {
  return {
    workspaceId: String(r['workspace_id']),
    mandatoId: String(r['mandato_id']),
    versao: inteiro(r['versao_atual']),
    estado: r['estado'] as EstadoMandato,
    definicao: json<DefinicaoMandato>(r['definicao']),
    hash: String(r['hash']),
    criadoPor: String(r['criado_por']),
    criadoEm: data(r['criado_em']),
    atualizadoEm: data(r['atualizado_em']),
  };
}

function intencaoRow(r: Record<string, unknown>): IntencaoMandato {
  return {
    id: inteiro(r['id']),
    workspaceId: String(r['workspace_id']),
    operacaoId: String(r['operacao_id']),
    efeitoKey: String(r['efeito_key']),
    mandatoId: String(r['mandato_id']),
    mandatoVersao: inteiro(r['mandato_versao']),
    acao: String(r['acao']),
    canal: String(r['canal']),
    pedidoId: String(r['pedido_id']),
    casoId: String(r['caso_id']),
    destinatario: String(r['destinatario']),
    conteudo: json<Record<string, unknown>>(r['conteudo']),
    payloadHash: String(r['payload_hash']),
    custoEstimadoBrl: numero(r['custo_estimado_brl']),
    tentativa: inteiro(r['tentativa']),
    episodio: (r['episodio'] as string | null) ?? '',
    estado: r['estado'] as EstadoIntencaoMandato,
    idExterno: (r['id_externo'] as string | null) ?? null,
    recibo: r['recibo'] === null || r['recibo'] === undefined ? null : json<Record<string, unknown>>(r['recibo']),
    motivo: (r['motivo'] as string | null) ?? null,
    retomarEm: r['retomar_em'] ? data(r['retomar_em']) : null,
    criadoEm: data(r['criado_em']),
    atualizadoEm: data(r['atualizado_em']),
    despachadoEm: r['despachado_em'] ? data(r['despachado_em']) : null,
    finalizadoEm: r['finalizado_em'] ? data(r['finalizado_em']) : null,
  };
}

export class MandateStore {
  constructor(
    private db: Db,
    readonly workspace: string,
  ) {}

  paraWorkspace(workspace: string): MandateStore {
    return new MandateStore(this.db, workspace);
  }

  get banco(): Db {
    return this.db;
  }

  async init(): Promise<void> {
    await this.db.exec(DDL_MANDATOS);
  }

  async criarProposta(definicao: DefinicaoMandato, ator: string): Promise<MandatoRegistrado> {
    const mandatoId = randomUUID();
    const hash = hashDefinicaoMandato(definicao);
    await this.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO mandato_versoes (workspace_id, mandato_id, versao, definicao, hash, criado_por) VALUES ($1,$2,1,$3,$4,$5)`,
        [this.workspace, mandatoId, JSON.stringify(definicao), hash, ator],
      );
      await tx.query(
        `INSERT INTO mandato_estados (workspace_id, mandato_id, estado, versao_atual) VALUES ($1,$2,'proposto',1)`,
        [this.workspace, mandatoId],
      );
      await tx.query(
        `INSERT INTO mandato_transicoes (workspace_id, mandato_id, versao, transicao, estado_anterior, estado_novo, ator)
         VALUES ($1,$2,1,'criar','proposto','proposto',$3)`,
        [this.workspace, mandatoId, ator],
      );
    });
    const mandato = await this.obter(mandatoId);
    if (!mandato) throw new Error('mandato recém-criado não encontrado');
    return mandato;
  }

  async obter(mandatoId: string, db: Db = this.db): Promise<MandatoRegistrado | null> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT e.workspace_id, e.mandato_id, e.estado, e.versao_atual, e.atualizado_em,
              v.definicao, v.hash, v.criado_por, v.criado_em
       FROM mandato_estados e JOIN mandato_versoes v
         ON v.workspace_id=e.workspace_id AND v.mandato_id=e.mandato_id AND v.versao=e.versao_atual
       WHERE e.workspace_id=$1 AND e.mandato_id=$2`,
      [this.workspace, mandatoId],
    );
    return rows[0] ? mandatoRow(rows[0]) : null;
  }

  async listar(): Promise<MandatoRegistrado[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT e.workspace_id, e.mandato_id, e.estado, e.versao_atual, e.atualizado_em,
              v.definicao, v.hash, v.criado_por, v.criado_em
       FROM mandato_estados e JOIN mandato_versoes v
         ON v.workspace_id=e.workspace_id AND v.mandato_id=e.mandato_id AND v.versao=e.versao_atual
       WHERE e.workspace_id=$1 ORDER BY e.atualizado_em DESC, e.mandato_id`,
      [this.workspace],
    );
    return rows.map(mandatoRow);
  }

  // Transicao sob lock da linha de estado. A capacidade ja foi verificada na
  // rota; aqui a versao e a maquina de estados sao revalidadas no servidor.
  async transicionar(
    mandatoId: string,
    transicao: TransicaoMandato,
    ator: string,
    versaoEsperada: number,
    motivo: string | null = null,
  ): Promise<{ tipo: 'ok'; mandato: MandatoRegistrado } | { tipo: 'conflito'; motivo: string; mandato: MandatoRegistrado | null }> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<Record<string, unknown>>(
        `SELECT estado, versao_atual FROM mandato_estados WHERE workspace_id=$1 AND mandato_id=$2 FOR UPDATE`,
        [this.workspace, mandatoId],
      );
      if (!rows[0]) return { tipo: 'conflito' as const, motivo: 'mandato_inexistente', mandato: null };
      const estado = rows[0]['estado'] as EstadoMandato;
      const versao = inteiro(rows[0]['versao_atual']);
      const novo = estadoAoTransicionar(estado, transicao);
      if (!novo || versao !== versaoEsperada) {
        return { tipo: 'conflito' as const, motivo: !novo ? 'transicao_invalida' : 'versao_antiga', mandato: await this.obter(mandatoId, tx) };
      }
      await tx.query(`UPDATE mandato_estados SET estado=$1, atualizado_em=now() WHERE workspace_id=$2 AND mandato_id=$3`, [
        novo,
        this.workspace,
        mandatoId,
      ]);
      await tx.query(
        `INSERT INTO mandato_transicoes (workspace_id,mandato_id,versao,transicao,estado_anterior,estado_novo,ator,motivo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [this.workspace, mandatoId, versao, transicao, estado, novo, ator, motivo],
      );
      return { tipo: 'ok' as const, mandato: (await this.obter(mandatoId, tx))! };
    });
  }

  async transicoes(mandatoId: string): Promise<TransicaoMandatoRegistrada[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_transicoes WHERE workspace_id=$1 AND mandato_id=$2 ORDER BY id`,
      [this.workspace, mandatoId],
    );
    return rows.map((r) => ({
      id: inteiro(r['id']),
      versao: inteiro(r['versao']),
      transicao: r['transicao'] as TransicaoMandato,
      estadoAnterior: r['estado_anterior'] as EstadoMandato,
      estadoNovo: r['estado_novo'] as EstadoMandato,
      ator: String(r['ator']),
      motivo: (r['motivo'] as string | null) ?? null,
      criadoEm: data(r['criado_em']),
    }));
  }

  async registrarDecisao(mandatoId: string, operacaoId: string | null, decisao: DecisaoMandato, detalhe: Record<string, unknown>, db: Db = this.db): Promise<void> {
    await db.query(
      `INSERT INTO mandato_decisoes (workspace_id,mandato_id,operacao_id,tipo,motivos,detalhe) VALUES ($1,$2,$3,$4,$5,$6)`,
      [this.workspace, mandatoId, operacaoId, decisao.tipo, JSON.stringify(decisao.motivos), JSON.stringify(detalhe)],
    );
  }

  async decisoes(mandatoId: string): Promise<DecisaoMandatoRegistrada[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_decisoes WHERE workspace_id=$1 AND mandato_id=$2 ORDER BY id`,
      [this.workspace, mandatoId],
    );
    return rows.map((r) => ({
      id: inteiro(r['id']),
      mandatoId: String(r['mandato_id']),
      operacaoId: (r['operacao_id'] as string | null) ?? null,
      tipo: String(r['tipo']),
      motivos: json<string[]>(r['motivos']),
      detalhe: json<Record<string, unknown>>(r['detalhe']),
      criadoEm: data(r['criado_em']),
    }));
  }

  async usoDoMandato(mandatoId: string, db: Db = this.db): Promise<{ efeitosReservadosOuIniciados: number; custoReservadoBrl: number }> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT count(*)::int AS n, COALESCE(sum(custo_estimado_brl),0)::float8 AS custo
       FROM mandato_intencoes WHERE workspace_id=$1 AND mandato_id=$2 AND estado IN ('aguardando','reservada','despachando','incerto','aceito')`,
      [this.workspace, mandatoId],
    );
    return { efeitosReservadosOuIniciados: inteiro(rows[0]?.['n'] ?? 0), custoReservadoBrl: numero(rows[0]?.['custo'] ?? 0) };
  }

  async inserirIntencao(intencao: Omit<IntencaoMandato, 'id' | 'workspaceId' | 'criadoEm' | 'atualizadoEm' | 'despachadoEm' | 'finalizadoEm'>, db: Db = this.db): Promise<'inserida' | 'existente'> {
    const rows = await db.query(
      `INSERT INTO mandato_intencoes
       (workspace_id,operacao_id,efeito_key,mandato_id,mandato_versao,acao,canal,pedido_id,caso_id,destinatario,conteudo,payload_hash,custo_estimado_brl,tentativa,episodio,estado,id_externo,recibo,motivo,retomar_em)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
       ON CONFLICT DO NOTHING RETURNING id`,
      [
        this.workspace,
        intencao.operacaoId,
        intencao.efeitoKey,
        intencao.mandatoId,
        intencao.mandatoVersao,
        intencao.acao,
        intencao.canal,
        intencao.pedidoId,
        intencao.casoId,
        intencao.destinatario,
        JSON.stringify(intencao.conteudo),
        intencao.payloadHash,
        intencao.custoEstimadoBrl,
        intencao.tentativa,
        intencao.episodio,
        intencao.estado,
        intencao.idExterno,
        intencao.recibo ? JSON.stringify(intencao.recibo) : null,
        intencao.motivo,
        intencao.retomarEm,
      ],
    );
    return rows.length > 0 ? 'inserida' : 'existente';
  }

  async intencaoPorOperacao(operacaoId: string, db: Db = this.db): Promise<IntencaoMandato | null> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND operacao_id=$2`,
      [this.workspace, operacaoId],
    );
    return rows[0] ? intencaoRow(rows[0]) : null;
  }

  async intencaoPorEfeito(efeitoKey: string, db: Db = this.db): Promise<IntencaoMandato | null> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND efeito_key=$2 ORDER BY id DESC`,
      [this.workspace, efeitoKey],
    );
    return rows[0] ? intencaoRow(rows[0]) : null;
  }

  // Deduplicacao so enxerga intencao viva ou de efeito real. Varias linhas
  // podem existir para a mesma chave quando uma terminou sem efeito; a viva
  // e sempre a mais recente, porque o indice parcial impede duas vivas.
  async intencaoVivaPorEfeito(efeitoKey: string, db: Db = this.db): Promise<IntencaoMandato | null> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND efeito_key=$2
       AND estado IN ('aguardando','reservada','despachando','incerto','aceito') ORDER BY id DESC LIMIT 1`,
      [this.workspace, efeitoKey],
    );
    return rows[0] ? intencaoRow(rows[0]) : null;
  }

  // Todas as intencoes do efeito canonico em qualquer estado, da mais nova
  // para a mais antiga. Base da tentativa numerada: falha definitiva sem
  // transporte libera nova tentativa ate o teto do mandato; estado incerto
  // e vivo e nunca passa por aqui como candidato a retry.
  async intencoesPorEfeito(efeitoKey: string, db: Db = this.db): Promise<IntencaoMandato[]> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND efeito_key=$2 ORDER BY id DESC`,
      [this.workspace, efeitoKey],
    );
    return rows.map(intencaoRow);
  }

  async registrarVinculo(
    vinculo: {
      mandatoId: string;
      mandatoVersao: number;
      operacaoId: string;
      efeitoKey: string;
      operacaoOrigem: string;
      mandatoOrigem: string;
    },
    db: Db = this.db,
  ): Promise<'inserido' | 'existente'> {
    const rows = await db.query(
      `INSERT INTO mandato_efeitos_vinculados (workspace_id,mandato_id,mandato_versao,operacao_id,efeito_key,operacao_origem,mandato_origem)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
      [this.workspace, vinculo.mandatoId, vinculo.mandatoVersao, vinculo.operacaoId, vinculo.efeitoKey, vinculo.operacaoOrigem, vinculo.mandatoOrigem],
    );
    return rows.length > 0 ? 'inserido' : 'existente';
  }

  async listarVinculos(mandatoId: string, db: Db = this.db): Promise<VinculoEfeitoMandato[]> {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT v.*, i.estado AS estado_origem FROM mandato_efeitos_vinculados v
       LEFT JOIN mandato_intencoes i ON i.workspace_id=v.workspace_id AND i.operacao_id=v.operacao_origem
       WHERE v.workspace_id=$1 AND v.mandato_id=$2 ORDER BY v.id`,
      [this.workspace, mandatoId],
    );
    return rows.map((r) => ({
      id: inteiro(r['id']),
      mandatoId: String(r['mandato_id']),
      mandatoVersao: inteiro(r['mandato_versao']),
      operacaoId: String(r['operacao_id']),
      efeitoKey: String(r['efeito_key']),
      operacaoOrigem: String(r['operacao_origem']),
      mandatoOrigem: String(r['mandato_origem']),
      criadoEm: data(r['criado_em']),
      estadoOrigem: (r['estado_origem'] as EstadoIntencaoMandato | null) ?? null,
    }));
  }

  async listarIntencoes(mandatoId: string): Promise<IntencaoMandato[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND mandato_id=$2 ORDER BY id`,
      [this.workspace, mandatoId],
    );
    return rows.map(intencaoRow);
  }

  async atualizarIntencao(
    operacaoId: string,
    campos: Partial<Pick<IntencaoMandato, 'estado' | 'idExterno' | 'recibo' | 'motivo' | 'retomarEm'>>,
    opcoes: { despachado?: boolean; finalizado?: boolean } = {},
    db: Db = this.db,
  ): Promise<void> {
    // Flags separadas distinguem "campo ausente" de "gravar null". Isso e
    // essencial para limpar motivo e retomarEm quando a espera vira despacho.
    await db.query(
      `UPDATE mandato_intencoes SET atualizado_em=now(),
       estado=CASE WHEN $3 THEN $4 ELSE estado END,
       id_externo=CASE WHEN $5 THEN $6 ELSE id_externo END,
       recibo=CASE WHEN $7 THEN $8::jsonb ELSE recibo END,
       motivo=CASE WHEN $9 THEN $10 ELSE motivo END,
       retomar_em=CASE WHEN $11 THEN $12::timestamptz ELSE retomar_em END,
       despachado_em=CASE WHEN $13 THEN now() ELSE despachado_em END,
       finalizado_em=CASE WHEN $14 THEN now() ELSE finalizado_em END
       WHERE workspace_id=$1 AND operacao_id=$2`,
      [
        this.workspace,
        operacaoId,
        campos.estado !== undefined,
        campos.estado ?? null,
        campos.idExterno !== undefined,
        campos.idExterno ?? null,
        campos.recibo !== undefined,
        campos.recibo === undefined || campos.recibo === null ? null : JSON.stringify(campos.recibo),
        campos.motivo !== undefined,
        campos.motivo ?? null,
        campos.retomarEm !== undefined,
        campos.retomarEm ?? null,
        opcoes.despachado === true,
        opcoes.finalizado === true,
      ],
    );
  }

  // Recuperacao apos queda ou reload: aguardando e reservada voltam a fila de
  // despacho; despachando e incerto entram na reconciliacao consultiva, porque
  // uma queda depois da captura e antes do recibo nao pode ficar presa.
  async pendentes(agoraIso: string): Promise<IntencaoMandato[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM mandato_intencoes WHERE workspace_id=$1 AND estado IN ('aguardando','reservada','despachando','incerto')
       AND (retomar_em IS NULL OR retomar_em <= $2) ORDER BY id LIMIT 25`,
      [this.workspace, agoraIso],
    );
    return rows.map(intencaoRow);
  }

  async capturarEfeito(efeito: Omit<EfeitoCapturado, 'workspaceId' | 'capturadoEm'>): Promise<void> {
    await this.db.query(
      `INSERT INTO efeitos_capturados (workspace_id,efeito_key,operacao_id,destinatario,assunto,corpo,payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (workspace_id,efeito_key) DO NOTHING`,
      [this.workspace, efeito.efeitoKey, efeito.operacaoId, efeito.destinatario, efeito.assunto, efeito.corpo, JSON.stringify(efeito.payload)],
    );
  }

  async consultarEfeito(efeitoKey: string): Promise<EfeitoCapturado | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM efeitos_capturados WHERE workspace_id=$1 AND efeito_key=$2`,
      [this.workspace, efeitoKey],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      workspaceId: String(r['workspace_id']),
      efeitoKey: String(r['efeito_key']),
      operacaoId: String(r['operacao_id']),
      destinatario: String(r['destinatario']),
      assunto: String(r['assunto']),
      corpo: String(r['corpo']),
      payload: json<Record<string, unknown>>(r['payload']),
      capturadoEm: data(r['capturado_em']),
    };
  }

  async listarEfeitos(mandatoId: string): Promise<EfeitoCapturado[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT c.* FROM efeitos_capturados c
       WHERE c.workspace_id=$1 AND EXISTS (
         SELECT 1 FROM mandato_intencoes i
         WHERE i.workspace_id=c.workspace_id AND i.efeito_key=c.efeito_key AND i.mandato_id=$2
       ) ORDER BY c.capturado_em, c.efeito_key`,
      [this.workspace, mandatoId],
    );
    return rows.map((r) => ({
      workspaceId: String(r['workspace_id']),
      efeitoKey: String(r['efeito_key']),
      operacaoId: String(r['operacao_id']),
      destinatario: String(r['destinatario']),
      assunto: String(r['assunto']),
      corpo: String(r['corpo']),
      payload: json<Record<string, unknown>>(r['payload']),
      capturadoEm: data(r['capturado_em']),
    }));
  }
}
