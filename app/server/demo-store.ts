// Sessoes de demonstracao server-side (spec 0020): o cookie so vale quando o
// namespace foi criado por POST /api/demo/sessoes ou por reset. O registro e
// append-only na linhagem: reset marca a geracao anterior e insere a nova.

import {
  analisarNamespaceDemo,
  namespaceResetado,
  QUOTA_DEMO_PADRAO,
  type QuotaNamespaceDemo,
} from '../shared/namespaces.js';
import type { Db } from './db.js';

export const DDL_DEMO = `
CREATE TABLE IF NOT EXISTS demo_sessoes (
  namespace TEXT PRIMARY KEY,
  seed TEXT NOT NULL,
  geracao INT NOT NULL CHECK (geracao > 0),
  quota JSONB NOT NULL,
  consumo JSONB NOT NULL,
  substituido_por TEXT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (namespace ~ '^demo-[a-z0-9][a-z0-9-]{0,34}-[a-z0-9]{1,10}-g[1-9][0-9]{0,3}$')
);
CREATE INDEX IF NOT EXISTS demo_sessoes_seed ON demo_sessoes (seed);
`;

export interface SessaoDemo {
  namespace: string;
  seed: string;
  geracao: number;
  quota: QuotaNamespaceDemo;
  consumo: QuotaNamespaceDemo;
  substituidoPor: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

function quotaDe(valor: unknown): QuotaNamespaceDemo {
  const bruto = typeof valor === 'string' ? JSON.parse(valor) : valor;
  const obj = typeof bruto === 'object' && bruto !== null ? bruto as Record<string, unknown> : {};
  return {
    passos: Number(obj['passos'] ?? 0),
    documentos: Number(obj['documentos'] ?? 0),
    eventos: Number(obj['eventos'] ?? 0),
  };
}

function paraSessao(r: Record<string, unknown>): SessaoDemo {
  return {
    namespace: String(r['namespace']),
    seed: String(r['seed']),
    geracao: Number(r['geracao']),
    quota: quotaDe(r['quota']),
    consumo: quotaDe(r['consumo']),
    substituidoPor: r['substituido_por'] === null || r['substituido_por'] === undefined ? null : String(r['substituido_por']),
    criadoEm: new Date(String(r['criado_em'])).toISOString(),
    atualizadoEm: new Date(String(r['atualizado_em'])).toISOString(),
  };
}

function exigirNamespaceValido(namespace: string): { geracao: number } {
  const analise = analisarNamespaceDemo(namespace);
  if (!analise.valido || analise.geracao === null) {
    throw new RangeError(`namespace demo invalido: ${analise.motivos.join(', ')}`);
  }
  return { geracao: analise.geracao };
}

export class DemoStore {
  constructor(private db: Db) {}

  async init(): Promise<void> {
    await this.db.exec(DDL_DEMO);
  }

  async criar(namespace: string, seed: string): Promise<SessaoDemo> {
    const { geracao } = exigirNamespaceValido(namespace);
    const quota = QUOTA_DEMO_PADRAO;
    const consumo = { passos: 0, documentos: 0, eventos: 0 };
    const rows = await this.db.query<Record<string, unknown>>(
      `INSERT INTO demo_sessoes (namespace,seed,geracao,quota,consumo)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb) RETURNING *`,
      [namespace, seed, geracao, JSON.stringify(quota), JSON.stringify(consumo)],
    );
    return paraSessao(rows[0]!);
  }

  async sessao(namespace: string): Promise<SessaoDemo | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM demo_sessoes WHERE namespace=$1`,
      [namespace],
    );
    return rows[0] ? paraSessao(rows[0]) : null;
  }

  async sessaoCriada(namespace: string): Promise<boolean> {
    return (await this.sessao(namespace)) !== null;
  }

  async consumir(namespace: string, recurso: keyof QuotaNamespaceDemo, quantidade = 1): Promise<SessaoDemo> {
    if (!Number.isInteger(quantidade) || quantidade < 1) throw new RangeError('consumo de quota deve ser inteiro positivo');
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<Record<string, unknown>>(`SELECT * FROM demo_sessoes WHERE namespace=$1 FOR UPDATE`, [namespace]);
      if (!rows[0]) throw new RangeError(`sessao demo desconhecida: ${namespace}`);
      const atual = paraSessao(rows[0]);
      if (atual.substituidoPor) throw new RangeError('sessao demo resetada: use a geracao nova');
      const depois = atual.consumo[recurso] + quantidade;
      if (depois > atual.quota[recurso]) {
        throw new RangeError(`quota demo excedida em ${recurso}: ${depois}/${atual.quota[recurso]}`);
      }
      atual.consumo[recurso] = depois;
      const gravada = await tx.query<Record<string, unknown>>(
        `UPDATE demo_sessoes SET consumo=$2::jsonb,atualizado_em=now() WHERE namespace=$1 RETURNING *`,
        [namespace, JSON.stringify(atual.consumo)],
      );
      return paraSessao(gravada[0]!);
    });
  }

  async resetar(namespace: string): Promise<{ anterior: SessaoDemo; nova: SessaoDemo }> {
    exigirNamespaceValido(namespace);
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<Record<string, unknown>>(`SELECT * FROM demo_sessoes WHERE namespace=$1 FOR UPDATE`, [namespace]);
      if (!rows[0]) throw new RangeError(`sessao demo desconhecida: ${namespace}`);
      const anterior = paraSessao(rows[0]);
      if (anterior.substituidoPor) throw new RangeError('sessao demo ja foi resetada');
      const novoNamespace = namespaceResetado(namespace);
      const novaGeracao = exigirNamespaceValido(novoNamespace).geracao;
      const consumo = { passos: 0, documentos: 0, eventos: 0 };
      const criadaRows = await tx.query<Record<string, unknown>>(
        `INSERT INTO demo_sessoes (namespace,seed,geracao,quota,consumo)
         VALUES ($1,$2,$3,$4::jsonb,$5::jsonb) RETURNING *`,
        [novoNamespace, anterior.seed, novaGeracao, JSON.stringify(QUOTA_DEMO_PADRAO), JSON.stringify(consumo)],
      );
      const marcadaRows = await tx.query<Record<string, unknown>>(
        `UPDATE demo_sessoes SET substituido_por=$2,atualizado_em=now() WHERE namespace=$1 RETURNING *`,
        [namespace, novoNamespace],
      );
      return { anterior: paraSessao(marcadaRows[0]!), nova: paraSessao(criadaRows[0]!) };
    });
  }
}
