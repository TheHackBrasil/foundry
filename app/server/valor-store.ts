// Persistencia aditiva do valor operacional (spec 0020). Tabelas novas tem
// workspace na chave e nunca reescrevem events; os fatos sensiveis ao tempo
// tambem sao espelhados no ledger pelas rotas.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AcaoSetor, DadoOperacional, DecisaoOperacional, NovaDecisaoInput } from '../shared/decisao.js';
import { conclusaoExigeEvidencia, validarCampoOperacional, validarTipoDecisao } from '../shared/decisao.js';
import type { CanalContato, Parte } from '../shared/model.js';
import type { ContatoTransportadora, SolicitacaoViagem, Transportadora, Viagem } from '../shared/transportadoras.js';
import { cnpjValido, normalizarCnpj } from '../shared/transportadoras.js';
import type { Db } from './db.js';

// 'workspace': so as solicitacoes do store; 'todos': a caixa IMAP do sistema,
// que casa a thread da viagem em qualquer workspace pelo Message-ID.
export type EscopoSolicitacaoViagem = 'workspace' | 'todos';

export const DDL_VALOR = `
CREATE TABLE IF NOT EXISTS dados_operacionais (
  workspace_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  campo TEXT NOT NULL,
  valor JSONB NOT NULL,
  fonte TEXT NOT NULL CHECK (fonte IN ('documento','regra_configurada','confirmacao_humana','desconhecida')),
  autor TEXT NULL,
  confirmado_em TIMESTAMPTZ NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, pedido_id, campo)
);
CREATE TABLE IF NOT EXISTS decisoes_operacionais (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  caso_id TEXT NOT NULL,
  tipo TEXT NOT NULL,
  motivo TEXT NOT NULL,
  autor TEXT NOT NULL,
  setor TEXT NOT NULL,
  prazo TIMESTAMPTZ NULL,
  estado TEXT NOT NULL DEFAULT 'registrada',
  evidencias JSONB NOT NULL DEFAULT '[]'::jsonb,
  campo_confirmado TEXT NULL,
  valor_confirmado JSONB NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS decisoes_operacionais_caso ON decisoes_operacionais (workspace_id, caso_id);
CREATE TABLE IF NOT EXISTS acoes_setor (
  id TEXT NOT NULL,
  decisao_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  caso_id TEXT NOT NULL,
  setor TEXT NOT NULL,
  autor TEXT NOT NULL,
  motivo TEXT NOT NULL,
  prazo TIMESTAMPTZ NULL,
  estado TEXT NOT NULL DEFAULT 'pendente',
  evidencia_hash TEXT NULL,
  ciente_em TIMESTAMPTZ NULL,
  ciente_por TEXT NULL,
  concluida_em TIMESTAMPTZ NULL,
  concluido_por TEXT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS acoes_setor_decisao ON acoes_setor (workspace_id, decisao_id);
CREATE INDEX IF NOT EXISTS acoes_setor_caso ON acoes_setor (workspace_id, caso_id);
CREATE TABLE IF NOT EXISTS transportadoras (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  cnpj TEXT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS transportadoras_cnpj ON transportadoras (workspace_id, cnpj) WHERE cnpj IS NOT NULL;
CREATE TABLE IF NOT EXISTS contatos_transportadora (
  id BIGSERIAL,
  workspace_id TEXT NOT NULL,
  transportadora_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  canal TEXT NOT NULL,
  destino TEXT NOT NULL,
  fonte TEXT NOT NULL,
  nao_contatar_ia BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, transportadora_id, canal, destino)
);
CREATE TABLE IF NOT EXISTS viagens (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  transportadora_id TEXT NOT NULL,
  codigo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('viagem','romaneio')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, transportadora_id, codigo)
);
CREATE TABLE IF NOT EXISTS viagens_cargas (
  workspace_id TEXT NOT NULL,
  viagem_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  chave_nfe TEXT NULL,
  associado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, viagem_id, pedido_id)
);
CREATE TABLE IF NOT EXISTS compartilhamentos_dossie (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  caso_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  escopo TEXT NOT NULL CHECK (escopo IN ('dossie_leitura')),
  criado_por TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em TIMESTAMPTZ NULL,
  revogado_em TIMESTAMPTZ NULL,
  ultimo_acesso_em TIMESTAMPTZ NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS compartilhamentos_token ON compartilhamentos_dossie (token_hash);
-- Solicitacao de posicao por viagem (spec 0020, RF33): a mensagem logica que
-- cobre varias cargas da mesma viagem. Uma aberta por viagem, garantido por
-- indice parcial; tentativas sobe a cada envio confirmado e ancora o
-- Message-ID deterministico da thread.
CREATE TABLE IF NOT EXISTS solicitacoes_viagem (
  id BIGSERIAL,
  workspace_id TEXT NOT NULL,
  viagem_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','pendente_envio','enviada','erro_envio','encerrada')),
  message_id TEXT NULL,
  segredo_msgid TEXT NULL,
  motivo TEXT NULL,
  tentativas INT NOT NULL DEFAULT 0,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  enviada_em TIMESTAMPTZ NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS solicitacoes_viagem_aberta
  ON solicitacoes_viagem (workspace_id, viagem_id) WHERE status IN ('pendente','pendente_envio','enviada');
CREATE INDEX IF NOT EXISTS solicitacoes_viagem_msgid ON solicitacoes_viagem (message_id);
-- Liga cada carga da viagem a cobranca propria dela dentro da solicitacao:
-- a mensagem e uma so, a coleta de cada pedido continua individual.
CREATE TABLE IF NOT EXISTS solicitacoes_viagem_cargas (
  workspace_id TEXT NOT NULL,
  solicitacao_id BIGINT NOT NULL,
  pedido_id TEXT NOT NULL,
  cobranca_id BIGINT NOT NULL,
  associado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, solicitacao_id, pedido_id)
);
-- Trava de envio persistida: a chamada SMTP fica fora de transacao longa,
-- mas duas execucoes concorrentes nao atravessam o UPDATE atomico de aquisicao.
-- O lease expira para destravar uma queda de processo sem intervenção manual.
ALTER TABLE solicitacoes_viagem ADD COLUMN IF NOT EXISTS envio_trava TEXT NULL;
ALTER TABLE solicitacoes_viagem ADD COLUMN IF NOT EXISTS envio_trava_em TIMESTAMPTZ NULL;
`;

// Lease da trava persistida de envio. Cobre com folga o timeout SMTP real;
// depois dele uma queda de processo destrava sozinha.
const LEASE_TRAVA_SQL = `interval '15 minutes'`;

function iso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

function reqIso(v: unknown): string {
  return iso(v) ?? new Date(0).toISOString();
}

function texto(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function arrayTexto(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function paraDecisao(r: Record<string, unknown>): DecisaoOperacional {
  const out: DecisaoOperacional = {
    id: String(r.id), workspaceId: String(r.workspace_id), pedidoId: String(r.pedido_id), casoId: String(r.caso_id),
    tipo: validarTipoDecisao(r.tipo), motivo: String(r.motivo), autor: String(r.autor), setor: String(r.setor) as Parte,
    prazo: iso(r.prazo), estado: String(r.estado) as DecisaoOperacional['estado'], evidencias: arrayTexto(r.evidencias),
    criadoEm: reqIso(r.criado_em), atualizadoEm: reqIso(r.atualizado_em),
  };
  if (typeof r.campo_confirmado === 'string') out.campoConfirmado = validarCampoOperacional(r.campo_confirmado);
  if (r.valor_confirmado !== null && r.valor_confirmado !== undefined) out.valorConfirmado = r.valor_confirmado;
  return out;
}

function paraAcao(r: Record<string, unknown>): AcaoSetor {
  return {
    id: String(r.id), decisaoId: String(r.decisao_id), workspaceId: String(r.workspace_id), pedidoId: String(r.pedido_id), casoId: String(r.caso_id),
    setor: String(r.setor) as Parte, autor: String(r.autor), motivo: String(r.motivo), prazo: iso(r.prazo),
    estado: String(r.estado) as AcaoSetor['estado'], evidenciaHash: texto(r.evidencia_hash), cienteEm: iso(r.ciente_em), cientePor: texto(r.ciente_por),
    concluidaEm: iso(r.concluida_em), concluidoPor: texto(r.concluido_por), criadoEm: reqIso(r.criado_em), atualizadoEm: reqIso(r.atualizado_em),
  };
}

function paraTransportadora(r: Record<string, unknown>): Transportadora {
  return { id: String(r.id), workspaceId: String(r.workspace_id), nome: String(r.nome), cnpj: texto(r.cnpj), criadoEm: reqIso(r.criado_em), atualizadoEm: reqIso(r.atualizado_em) };
}

function paraContatoTransportadora(r: Record<string, unknown>): ContatoTransportadora {
  return { id: Number(r.id), transportadoraId: String(r.transportadora_id), nome: String(r.nome), canal: String(r.canal) as CanalContato, destino: String(r.destino), fonte: String(r.fonte) as ContatoTransportadora['fonte'], naoContatarIa: Boolean(r.nao_contatar_ia) };
}

function paraViagem(r: Record<string, unknown>): Viagem {
  return { id: String(r.id), workspaceId: String(r.workspace_id), transportadoraId: String(r.transportadora_id), codigo: String(r.codigo), tipo: String(r.tipo) as Viagem['tipo'], criadoEm: reqIso(r.criado_em) };
}

function paraSolicitacaoViagem(r: Record<string, unknown>): SolicitacaoViagem {
  return {
    id: Number(r.id),
    workspaceId: String(r.workspace_id),
    viagemId: String(r.viagem_id),
    status: String(r.status) as SolicitacaoViagem['status'],
    messageId: texto(r.message_id) ?? undefined,
    motivo: texto(r.motivo) ?? undefined,
    tentativas: Number(r.tentativas ?? 0),
    criadaEm: reqIso(r.criado_em),
    enviadaEm: iso(r.enviada_em) ?? undefined,
  };
}

export class ValorStore {
  constructor(private db: Db, readonly workspace: string) {}

  paraWorkspace(workspace: string): ValorStore {
    return new ValorStore(this.db, workspace);
  }

  async init(): Promise<void> {
    await this.db.exec(DDL_VALOR);
  }

  async definirDadoOperacional(pedidoId: string, input: { campo: string; valor: unknown; fonte: DadoOperacional['fonte']; autor?: string | null; confirmadoEm?: string | null }): Promise<DadoOperacional> {
    const campo = validarCampoOperacional(input.campo);
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO dados_operacionais (workspace_id,pedido_id,campo,valor,fonte,autor,confirmado_em)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (workspace_id,pedido_id,campo) DO UPDATE SET valor=EXCLUDED.valor,fonte=EXCLUDED.fonte,autor=EXCLUDED.autor,confirmado_em=EXCLUDED.confirmado_em,atualizado_em=now()
       RETURNING *`,
      [this.workspace, pedidoId, campo, JSON.stringify(input.valor ?? null), input.fonte, input.autor ?? null, input.confirmadoEm ?? null],
    );
    return this.paraDado(rows[0]!);
  }

  async dadosOperacionais(pedidoId: string): Promise<DadoOperacional[]> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM dados_operacionais WHERE workspace_id=$1 AND pedido_id=$2 ORDER BY campo`, [this.workspace, pedidoId]);
    return rows.map((r) => this.paraDado(r));
  }

  private paraDado(r: Record<string, unknown>): DadoOperacional {
    return { campo: validarCampoOperacional(r.campo), valor: r.valor, fonte: String(r.fonte) as DadoOperacional['fonte'], autor: texto(r.autor), confirmadoEm: iso(r.confirmado_em), atualizadoEm: reqIso(r.atualizado_em) };
  }

  async criarDecisao(pedidoId: string, casoId: string, input: NovaDecisaoInput): Promise<{ decisao: DecisaoOperacional; acoes: AcaoSetor[] }> {
    return this.db.transaction(async (tx) => {
      const decisaoId = randomUUID();
      const rows = await tx.query<Record<string, unknown>>(
        `INSERT INTO decisoes_operacionais (id,workspace_id,pedido_id,caso_id,tipo,motivo,autor,setor,prazo,evidencias,campo_confirmado,valor_confirmado)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [decisaoId, this.workspace, pedidoId, casoId, input.tipo, input.motivo, input.autor, input.setor, input.prazo ?? null, JSON.stringify(input.evidencias ?? []), input.campoConfirmado ?? null, JSON.stringify(input.valorConfirmado ?? null)],
      );
      const acoes: AcaoSetor[] = [];
      for (const a of input.acoes ?? []) {
        const ra = await tx.query<Record<string, unknown>>(
          `INSERT INTO acoes_setor (id,decisao_id,workspace_id,pedido_id,caso_id,setor,autor,motivo,prazo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [randomUUID(), decisaoId, this.workspace, pedidoId, casoId, a.setor, input.autor, a.motivo ?? input.motivo, a.prazo ?? null],
        );
        acoes.push(paraAcao(ra[0]!));
      }
      if (input.tipo === 'confirmacao_campo' && input.campoConfirmado) {
        await tx.query(
          `INSERT INTO dados_operacionais (workspace_id,pedido_id,campo,valor,fonte,autor,confirmado_em)
           VALUES ($1,$2,$3,$4,'confirmacao_humana',$5,now())
           ON CONFLICT (workspace_id,pedido_id,campo) DO UPDATE SET valor=EXCLUDED.valor,fonte='confirmacao_humana',autor=EXCLUDED.autor,confirmado_em=now(),atualizado_em=now()`,
          [this.workspace, pedidoId, input.campoConfirmado, JSON.stringify(input.valorConfirmado ?? null), input.autor],
        );
      }
      return { decisao: paraDecisao(rows[0]!), acoes };
    });
  }

  async decisoesDoCaso(casoId: string): Promise<DecisaoOperacional[]> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM decisoes_operacionais WHERE workspace_id=$1 AND caso_id=$2 ORDER BY criado_em`, [this.workspace, casoId]);
    return rows.map(paraDecisao);
  }

  async acoesDoCaso(casoId: string): Promise<AcaoSetor[]> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM acoes_setor WHERE workspace_id=$1 AND caso_id=$2 ORDER BY criado_em`, [this.workspace, casoId]);
    return rows.map(paraAcao);
  }

  async decisoesPendentes(): Promise<DecisaoOperacional[]> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM decisoes_operacionais WHERE workspace_id=$1 AND estado IN ('registrada','em_andamento') ORDER BY criado_em`, [this.workspace]);
    return rows.map(paraDecisao);
  }

  async acao(id: string): Promise<AcaoSetor | null> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM acoes_setor WHERE workspace_id=$1 AND id=$2`, [this.workspace, id]);
    return rows[0] ? paraAcao(rows[0]) : null;
  }

  async decisao(id: string): Promise<DecisaoOperacional | null> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM decisoes_operacionais WHERE workspace_id=$1 AND id=$2`, [this.workspace, id]);
    return rows[0] ? paraDecisao(rows[0]) : null;
  }

  async cienciaAcao(id: string, autor: string): Promise<AcaoSetor | null> {
    return this.db.transaction(async (tx) => {
      const txv = new ValorStore(tx, this.workspace);
      const rows = await tx.query<Record<string, unknown>>(
        `UPDATE acoes_setor SET estado='ciente',ciente_em=COALESCE(ciente_em,now()),ciente_por=COALESCE(ciente_por,$3),atualizado_em=now()
         WHERE workspace_id=$1 AND id=$2 AND estado IN ('pendente','ciente') RETURNING *`,
        [this.workspace, id, autor],
      );
      const acao = rows[0] ? paraAcao(rows[0]) : null;
      if (acao) await txv.sincronizarEstadoDaDecisao(acao.decisaoId);
      return acao;
    });
  }

  private async contagemAcoesDaDecisao(decisaoId: string): Promise<{ total: number; abertas: number; movidas: number }> {
    const rows = await this.db.query<{ total: number; abertas: number; movidas: number }>(
      `SELECT COUNT(*)::int AS total,
              COALESCE(SUM(CASE WHEN estado NOT IN ('concluida','cancelada') THEN 1 ELSE 0 END),0)::int AS abertas,
              COALESCE(SUM(CASE WHEN estado <> 'pendente' THEN 1 ELSE 0 END),0)::int AS movidas
       FROM acoes_setor WHERE workspace_id=$1 AND decisao_id=$2`,
      [this.workspace, decisaoId],
    );
    const r = rows[0];
    return { total: Number(r?.total ?? 0), abertas: Number(r?.abertas ?? 0), movidas: Number(r?.movidas ?? 0) };
  }

  // Estado persistido da decisao e projecao das acoes: qualquer acao movida
  // coloca a decisao em andamento; quando nao sobra acao aberta, a decisao
  // fecha como concluida. Decisao sem acao nunca fecha por inferencia — para
  // ela existe o caminho humano explicito de finalizarDecisao.
  async sincronizarEstadoDaDecisao(decisaoId: string): Promise<{ decisao: DecisaoOperacional | null; transicao: 'em_andamento' | 'concluida' | null }> {
    const contagem = await this.contagemAcoesDaDecisao(decisaoId);
    const estadoDesejado =
      contagem.total > 0 && contagem.abertas === 0
        ? 'concluida'
        : contagem.total > 0 && contagem.movidas > 0
          ? 'em_andamento'
          : null;
    if (!estadoDesejado) return { decisao: await this.decisao(decisaoId), transicao: null };
    const rows = await this.db.query<Record<string, unknown>>(
      `UPDATE decisoes_operacionais SET estado=$3,atualizado_em=now()
       WHERE workspace_id=$1 AND id=$2 AND estado IN ('registrada','em_andamento') AND estado <> $3
       RETURNING *`,
      [this.workspace, decisaoId, estadoDesejado],
    );
    if (rows[0]) return { decisao: paraDecisao(rows[0]), transicao: estadoDesejado as 'em_andamento' | 'concluida' };
    return { decisao: await this.decisao(decisaoId), transicao: null };
  }

  async concluirAcao(id: string, autor: string, evidenciaHash: string | null): Promise<{ acao: AcaoSetor | null; erro?: string; decisaoConcluida?: DecisaoOperacional }> {
    return this.db.transaction(async (tx) => {
      const txv = new ValorStore(tx, this.workspace);
      const atual = await txv.acao(id);
      if (!atual) return { acao: null };
      const dec = await txv.decisao(atual.decisaoId);
      if (dec && conclusaoExigeEvidencia(dec.tipo) && !(evidenciaHash && /^[0-9a-f]{64}$/.test(evidenciaHash))) return { acao: null, erro: 'conclusao exige evidencia valida' };
      const rows = await tx.query<Record<string, unknown>>(
        `UPDATE acoes_setor SET estado='concluida',concluida_em=now(),concluido_por=$3,evidencia_hash=$4,atualizado_em=now()
         WHERE workspace_id=$1 AND id=$2 AND estado <> 'concluida' RETURNING *`,
        [this.workspace, id, autor, evidenciaHash],
      );
      const acao = rows[0] ? paraAcao(rows[0]) : null;
      if (!acao) return { acao: null };
      const sincronizada = await txv.sincronizarEstadoDaDecisao(acao.decisaoId);
      return {
        acao,
        ...(sincronizada.transicao === 'concluida' && sincronizada.decisao ? { decisaoConcluida: sincronizada.decisao } : {}),
      };
    });
  }

  // Fechamento humano explicito. Sem acoes, concluir e cancelar sao validos;
  // com acoes, concluir so fecha o que ja esta todo terminal e cancelar nao
  // passa por cima do ciclo das acoes.
  async finalizarDecisao(id: string, destino: 'concluida' | 'cancelada'): Promise<{ decisao: DecisaoOperacional | null; erro?: string }> {
    const contagem = await this.contagemAcoesDaDecisao(id);
    if (destino === 'cancelada' && contagem.total > 0) {
      return { decisao: null, erro: 'decisão com ações não pode ser cancelada por este caminho' };
    }
    if (destino === 'concluida' && contagem.abertas > 0) {
      return { decisao: null, erro: 'decisão tem ações abertas' };
    }
    const rows = await this.db.query<Record<string, unknown>>(
      `UPDATE decisoes_operacionais SET estado=$3,atualizado_em=now()
       WHERE workspace_id=$1 AND id=$2 AND estado IN ('registrada','em_andamento') RETURNING *`,
      [this.workspace, id, destino],
    );
    return { decisao: rows[0] ? paraDecisao(rows[0]) : null };
  }

  async transportadoras(): Promise<Transportadora[]> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM transportadoras WHERE workspace_id=$1 ORDER BY nome,id`, [this.workspace]);
    return rows.map(paraTransportadora);
  }

  async transportadora(id: string): Promise<Transportadora | null> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM transportadoras WHERE workspace_id=$1 AND id=$2`, [this.workspace, id]);
    return rows[0] ? paraTransportadora(rows[0]) : null;
  }

  async transportadorasPorCnpj(cnpj: unknown): Promise<Transportadora[]> {
    const n = normalizarCnpj(cnpj);
    if (!n) return [];
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM transportadoras WHERE workspace_id=$1 AND cnpj=$2 ORDER BY id`, [this.workspace, n]);
    return rows.map(paraTransportadora);
  }

  async criarTransportadora(input: { id?: string; nome: string; cnpj?: string | null }): Promise<Transportadora> {
    const cnpj = normalizarCnpj(input.cnpj ?? null);
    if (input.cnpj && (!cnpj || !cnpjValido(cnpj))) throw new Error('cnpj invalido');
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO transportadoras (id,workspace_id,nome,cnpj) VALUES ($1,$2,$3,$4) RETURNING *`,
      [input.id ?? randomUUID(), this.workspace, input.nome, cnpj],
    );
    return paraTransportadora(rows[0]!);
  }

  async atualizarTransportadora(id: string, input: { nome?: string; cnpj?: string | null }): Promise<Transportadora | null> {
    const atual = await this.transportadora(id);
    if (!atual) return null;
    const cnpj = input.cnpj === undefined ? atual.cnpj : normalizarCnpj(input.cnpj);
    if (input.cnpj && (!cnpj || !cnpjValido(cnpj))) throw new Error('cnpj invalido');
    const rows = await this.db.query<Record<string, unknown>>(
      `UPDATE transportadoras SET nome=$3,cnpj=$4,atualizado_em=now() WHERE workspace_id=$1 AND id=$2 RETURNING *`,
      [this.workspace, id, input.nome ?? atual.nome, cnpj],
    );
    return rows[0] ? paraTransportadora(rows[0]) : null;
  }

  async contatosTransportadora(transportadoraId: string): Promise<ContatoTransportadora[]> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM contatos_transportadora WHERE workspace_id=$1 AND transportadora_id=$2 ORDER BY canal,destino`, [this.workspace, transportadoraId]);
    return rows.map(paraContatoTransportadora);
  }

  async adicionarContatoTransportadora(transportadoraId: string, input: { nome: string; canal: CanalContato; destino: string; naoContatarIa?: boolean }): Promise<ContatoTransportadora | null> {
    if (!(await this.transportadora(transportadoraId))) return null;
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO contatos_transportadora (workspace_id,transportadora_id,nome,canal,destino,fonte,nao_contatar_ia)
       VALUES ($1,$2,$3,$4,$5,'manual',$6) ON CONFLICT (workspace_id,transportadora_id,canal,destino) DO UPDATE SET nome=EXCLUDED.nome RETURNING *`,
      [this.workspace, transportadoraId, input.nome, input.canal, input.destino, input.naoContatarIa === true],
    );
    return rows[0] ? paraContatoTransportadora(rows[0]) : null;
  }

  async viagens(): Promise<Array<Viagem & { cargas: Array<{ pedidoId: string; chaveNfe: string | null }> }>> {
    const vs = await this.db.query<Record<string, unknown>>(`SELECT * FROM viagens WHERE workspace_id=$1 ORDER BY criado_em DESC`, [this.workspace]);
    const cs = await this.db.query<Record<string, unknown>>(`SELECT * FROM viagens_cargas WHERE workspace_id=$1 ORDER BY associado_em`, [this.workspace]);
    return vs.map((r) => ({ ...paraViagem(r), cargas: cs.filter((c) => c.viagem_id === r.id).map((c) => ({ pedidoId: String(c.pedido_id), chaveNfe: texto(c.chave_nfe) })) }));
  }

  async viagem(id: string): Promise<Viagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(`SELECT * FROM viagens WHERE workspace_id=$1 AND id=$2`, [this.workspace, id]);
    return rows[0] ? paraViagem(rows[0]) : null;
  }

  async criarViagem(input: { transportadoraId: string; codigo: string; tipo?: 'viagem' | 'romaneio' }): Promise<Viagem | null> {
    if (!(await this.transportadora(input.transportadoraId))) return null;
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO viagens (id,workspace_id,transportadora_id,codigo,tipo) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (workspace_id,transportadora_id,codigo) DO UPDATE SET codigo=EXCLUDED.codigo RETURNING *`,
      [randomUUID(), this.workspace, input.transportadoraId, input.codigo, input.tipo ?? 'viagem'],
    );
    return rows[0] ? paraViagem(rows[0]) : null;
  }

  async associarCarga(viagemId: string, pedidoId: string, chaveNfe: string | null): Promise<boolean> {
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO viagens_cargas (workspace_id,viagem_id,pedido_id,chave_nfe) VALUES ($1,$2,$3,$4)
       ON CONFLICT (workspace_id,viagem_id,pedido_id) DO UPDATE SET chave_nfe=EXCLUDED.chave_nfe RETURNING pedido_id`,
      [this.workspace, viagemId, pedidoId, chaveNfe],
    );
    return rows.length > 0;
  }

  async cargasDaViagem(viagemId: string): Promise<Array<{ pedidoId: string; chaveNfe: string | null }>> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM viagens_cargas WHERE workspace_id=$1 AND viagem_id=$2 ORDER BY associado_em`,
      [this.workspace, viagemId],
    );
    return rows.map((r) => ({ pedidoId: String(r.pedido_id), chaveNfe: texto(r.chave_nfe) }));
  }

  // Cria a solicitacao aberta da viagem; idempotente pelo indice parcial: a
  // corrida entre dois criadores cai no ON CONFLICT e rele a que ganhou
  // (mesmo desenho de criarCobrancaPendente). Nunca fecha nem reabre nada:
  // quem orquestra decide encerrar a anterior quando toda carga fechou.
  async criarSolicitacaoViagem(viagemId: string): Promise<{ solicitacao: SolicitacaoViagem; criada: boolean }> {
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO solicitacoes_viagem (workspace_id,viagem_id,segredo_msgid)
       VALUES ($1,$2,$3)
       ON CONFLICT (workspace_id, viagem_id) WHERE status IN ('pendente','pendente_envio','enviada')
       DO NOTHING RETURNING *`,
      [this.workspace, viagemId, randomBytes(8).toString('hex')],
    );
    if (rows.length > 0) return { solicitacao: paraSolicitacaoViagem(rows[0]!), criada: true };
    const aberta = await this.solicitacaoAbertaDaViagem(viagemId);
    if (aberta) return { solicitacao: aberta, criada: false };
    // Corrida perdeu e a vencedora fechou entre o INSERT e a releitura.
    return this.criarSolicitacaoViagem(viagemId);
  }

  async solicitacaoViagem(id: number): Promise<SolicitacaoViagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM solicitacoes_viagem WHERE workspace_id=$1 AND id=$2`,
      [this.workspace, id],
    );
    return rows[0] ? paraSolicitacaoViagem(rows[0]) : null;
  }

  async solicitacaoAbertaDaViagem(viagemId: string): Promise<SolicitacaoViagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM solicitacoes_viagem WHERE workspace_id=$1 AND viagem_id=$2
       AND status IN ('pendente','pendente_envio','enviada') ORDER BY id DESC LIMIT 1`,
      [this.workspace, viagemId],
    );
    return rows[0] ? paraSolicitacaoViagem(rows[0]) : null;
  }

  async solicitacoesDaViagem(viagemId: string): Promise<SolicitacaoViagem[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM solicitacoes_viagem WHERE workspace_id=$1 AND viagem_id=$2 ORDER BY id DESC`,
      [this.workspace, viagemId],
    );
    return rows.map(paraSolicitacaoViagem);
  }

  // Vinculo carga <-> cobranca dentro da solicitacao, idempotente: repetir a
  // preparacao nao duplica a linha nem troca a cobranca ja ligada.
  async vincularCargaSolicitacao(solicitacaoId: number, pedidoId: string, cobrancaId: number): Promise<void> {
    await this.db.query(
      `INSERT INTO solicitacoes_viagem_cargas (workspace_id,solicitacao_id,pedido_id,cobranca_id)
       VALUES ($1,$2,$3,$4) ON CONFLICT (workspace_id,solicitacao_id,pedido_id) DO NOTHING`,
      [this.workspace, solicitacaoId, pedidoId, cobrancaId],
    );
  }

  async cargasDaSolicitacao(solicitacaoId: number): Promise<Array<{ pedidoId: string; cobrancaId: number }>> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM solicitacoes_viagem_cargas WHERE workspace_id=$1 AND solicitacao_id=$2 ORDER BY associado_em`,
      [this.workspace, solicitacaoId],
    );
    return rows.map((r) => ({ pedidoId: String(r.pedido_id), cobrancaId: Number(r.cobranca_id) }));
  }

  async atualizarSolicitacaoViagem(
    id: number,
    campos: { status?: SolicitacaoViagem['status']; messageId?: string; motivo?: string; incrementarTentativa?: boolean; enviada?: boolean },
  ): Promise<boolean> {
    const sets: string[] = [];
    const vals: unknown[] = [this.workspace, id];
    let i = 3;
    if (campos.status !== undefined) {
      sets.push(`status = $${i++}`);
      vals.push(campos.status);
    }
    if (campos.messageId !== undefined) {
      sets.push(`message_id = $${i++}`);
      vals.push(campos.messageId);
    }
    if (campos.motivo !== undefined) {
      sets.push(`motivo = $${i++}`);
      vals.push(campos.motivo);
    }
    if (campos.incrementarTentativa === true) sets.push('tentativas = tentativas + 1');
    if (campos.enviada === true) sets.push('enviada_em = now()');
    if (sets.length === 0) return false;
    const rows = await this.db.query(
      `UPDATE solicitacoes_viagem SET ${sets.join(', ')} WHERE workspace_id=$1 AND id=$2 RETURNING id`,
      vals,
    );
    return rows.length > 0;
  }

  // Aquisicao atomica da vez de envio. O UPDATE e a propria guarda: em
  // corrida, o segundo espera o primeiro terminar o statement, rele a linha
  // ja travada e retorna sem linha. Nao depende de memoria do processo nem
  // deixa uma transacao aberta durante a chamada SMTP (lease de 15 minutos
  // cobre queda; o timeout SMTP real fica muito abaixo disso).
  async adquirirTravaEnvioSolicitacao(id: number, trava: string): Promise<SolicitacaoViagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `UPDATE solicitacoes_viagem SET envio_trava=$3,envio_trava_em=now()
       WHERE workspace_id=$1 AND id=$2
         AND status IN ('pendente','pendente_envio','enviada')
         AND (envio_trava IS NULL OR envio_trava=$3 OR envio_trava_em < now() - ${LEASE_TRAVA_SQL})
       RETURNING *`,
      [this.workspace, id, trava],
    );
    return rows[0] ? paraSolicitacaoViagem(rows[0]) : null;
  }

  async liberarTravaEnvioSolicitacao(id: number, trava: string): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE solicitacoes_viagem SET envio_trava=NULL,envio_trava_em=NULL
       WHERE workspace_id=$1 AND id=$2 AND envio_trava=$3 RETURNING id`,
      [this.workspace, id, trava],
    );
    return rows.length > 0;
  }

  // Confirmacao do envio agrupado na mesma tx dos eventos por carga. A trava
  // no WHERE impede que um lease expirado ou substituido confirme por engano
  // a tentativa de outra execucao, e a barra em encerrada impede que a
  // confirmacao ressuscite uma thread ja fechada: sem essa guarda ela voltava
  // a enviada ao lado da thread nova aberta e estourava o indice parcial.
  async confirmarEnvioSolicitacao(id: number, trava: string): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE solicitacoes_viagem
       SET status='enviada',tentativas=tentativas+1,enviada_em=now(),motivo=NULL,envio_trava=NULL,envio_trava_em=NULL
       WHERE workspace_id=$1 AND id=$2 AND envio_trava=$3 AND status <> 'encerrada' RETURNING id`,
      [this.workspace, id, trava],
    );
    return rows.length > 0;
  }

  async solicitacaoAbertaDaCobranca(cobrancaId: number): Promise<SolicitacaoViagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT s.* FROM solicitacoes_viagem s
       JOIN solicitacoes_viagem_cargas sc
         ON sc.workspace_id=s.workspace_id AND sc.solicitacao_id=s.id
       WHERE s.workspace_id=$1 AND sc.cobranca_id=$2
         AND s.status IN ('pendente','pendente_envio','enviada')
       ORDER BY s.id DESC LIMIT 1`,
      [this.workspace, cobrancaId],
    );
    return rows[0] ? paraSolicitacaoViagem(rows[0]) : null;
  }

  // Encerramento da thread. Uma trava de envio com lease valido barra o
  // fechamento por outra execucao: ha um SMTP em voo (ou um crash recente) e
  // a confirmacao dele nao pode chegar numa thread ja morta. O dono da trava
  // pode fechar na troca de thread; ao fechar, o token some e uma execucao
  // zumbi nao confirma nem ressuscita a linha.
  async encerrarSolicitacaoViagem(id: number, trava?: string): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE solicitacoes_viagem
       SET status='encerrada',envio_trava=NULL,envio_trava_em=NULL
       WHERE workspace_id=$1 AND id=$2
         AND (envio_trava IS NULL OR envio_trava_em < now() - ${LEASE_TRAVA_SQL} OR envio_trava=$3)
       RETURNING id`,
      [this.workspace, id, trava ?? null],
    );
    return rows.length > 0;
  }

  // Segredo do Message-ID da thread; a primeira leitura grava e as seguintes
  // mantem, como no segredo da cobranca (spec 0017, T712).
  async segredoDaSolicitacaoViagem(id: number): Promise<string | null> {
    const rows = await this.db.query<{ segredo_msgid: string }>(
      `UPDATE solicitacoes_viagem SET segredo_msgid = COALESCE(segredo_msgid, $3)
       WHERE workspace_id=$1 AND id=$2 RETURNING segredo_msgid`,
      [this.workspace, id, randomBytes(8).toString('hex')],
    );
    return rows[0]?.segredo_msgid ?? null;
  }

  // Matching resposta -> thread da viagem pelo Message-Id gravado no envio.
  // Sem filtro de status: resposta tardia a thread encerrada ainda casa, e a
  // satisfacao individual de cada cobranca decide o que vale (mesma regra da
  // cobranca depois da expiracao, spec 0017 RF27).
  async solicitacaoPorMessageId(messageId: string, escopo: EscopoSolicitacaoViagem = 'workspace'): Promise<SolicitacaoViagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM solicitacoes_viagem WHERE message_id=$1
       AND ($2::text IS NULL OR workspace_id=$2) ORDER BY id DESC LIMIT 1`,
      [messageId, escopo === 'todos' ? null : this.workspace],
    );
    return rows[0] ? paraSolicitacaoViagem(rows[0]) : null;
  }

  async solicitacaoPorSegredo(id: number, segredo: string, escopo: EscopoSolicitacaoViagem = 'workspace'): Promise<SolicitacaoViagem | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM solicitacoes_viagem WHERE id=$1 AND segredo_msgid=$2
       AND ($3::text IS NULL OR workspace_id=$3)`,
      [id, segredo, escopo === 'todos' ? null : this.workspace],
    );
    return rows[0] ? paraSolicitacaoViagem(rows[0]) : null;
  }

  // Referencia textual viagem:<codigo>: codigo nao e unico entre
  // transportadoras, entao a resposta so casa quando exatamente uma
  // solicitacao aberta aparece no recorte; mais de uma e ambiguidade.
  async solicitacoesAbertasPorCodigoViagem(codigo: string): Promise<SolicitacaoViagem[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT s.* FROM solicitacoes_viagem s JOIN viagens v
         ON v.workspace_id = s.workspace_id AND v.id = s.viagem_id
       WHERE s.workspace_id=$1 AND v.codigo=$2 AND s.status IN ('pendente','pendente_envio','enviada')
       ORDER BY s.id`,
      [this.workspace, codigo],
    );
    return rows.map(paraSolicitacaoViagem);
  }

  async criarCompartilhamento(input: { casoId: string; pedidoId: string; criadoPor: string; expiraEm?: string | null }): Promise<{ id: string; token: string }> {
    const token = `dsr_${randomUUID()}${randomUUID()}`.replaceAll('-', '');
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO compartilhamentos_dossie (id,workspace_id,caso_id,pedido_id,token_hash,escopo,criado_por,expira_em)
       VALUES ($1,$2,$3,$4,$5,'dossie_leitura',$6,$7)`,
      [id, this.workspace, input.casoId, input.pedidoId, hashTokenCompartilhamento(token), input.criadoPor, input.expiraEm ?? null],
    );
    return { id, token };
  }

  async compartilhamentoPorToken(token: string): Promise<{ id: string; workspaceId: string; casoId: string; pedidoId: string } | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `UPDATE compartilhamentos_dossie SET ultimo_acesso_em=now()
       WHERE token_hash=$1 AND revogado_em IS NULL AND (expira_em IS NULL OR expira_em > now()) RETURNING id,workspace_id,caso_id,pedido_id`,
      [hashTokenCompartilhamento(token)],
    );
    const r = rows[0];
    return r ? { id: String(r.id), workspaceId: String(r.workspace_id), casoId: String(r.caso_id), pedidoId: String(r.pedido_id) } : null;
  }

  async revogarCompartilhamento(id: string): Promise<boolean> {
    const rows = await this.db.query(`UPDATE compartilhamentos_dossie SET revogado_em=now() WHERE workspace_id=$1 AND id=$2 AND revogado_em IS NULL RETURNING id`, [this.workspace, id]);
    return rows.length > 0;
  }
}

export function hashTokenCompartilhamento(token: string): string {
  return createHash('sha256').update(`dossie-leitura:${token}`).digest('hex');
}
