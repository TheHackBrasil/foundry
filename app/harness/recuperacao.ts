// Demonstracao reproduzivel de recuperacao do operador (spec 0021, RF15-RF16).
// Usa DBOS e Postgres reais, canal de e-mail real do produto e o sink SMTP
// local da harness. O relatorio separa efeito de transporte, estado do ledger
// e limite da garantia: SMTP nao oferece exactly-once; quando a confirmacao se
// perde, o sistema registra incerteza em vez de repetir cegamente.

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { createDb, type Db } from '../server/db.js';
import { criarRemetente, type Remetente, type SmtpConfig } from '../server/smtp.js';
import { LedgerStore, type ContatoDaAgenda } from '../server/store.js';
import type { Evento } from '../shared/model.js';
import { criarPortaLedger, FonteLedgerDbos } from '../operador/db-dbos.js';
import { POLITICA_PADRAO } from '../operador/politica.js';
import {
  idFluxo,
  motivoAprovacaoInvalida,
  registrarFluxoCaso,
  snapshotPolitica,
  type EntradaFluxoCaso,
  type FimFluxo,
  type FluxoCaso,
  type PortasFluxo,
} from '../operador/fluxo/caso.js';
import { criarCanalEmail } from '../operador/canais/email.js';
import { criarServidorSmtp, type ServidorSmtp } from './servidor-smtp.js';

export const FORMATO_RELATORIO_RECUPERACAO = 'forseti-recuperacao-relatorio@1';
export const BANCO_PADRAO_RECUPERACAO = 'postgres://foundry:foundry@127.0.0.1:5447/foundry';
const NOME_BANCO = 'foundry_evals_recuperacao';
const VERSAO_DBOS = 'evals-recuperacao-v1';

type PontoQueda = 'antes_do_efeito' | 'depois_do_aceite_antes_do_commit';

export interface OpcoesRecuperacao {
  databaseUrl?: string;
  saida?: string;
  commit?: string;
}

export interface CenarioRecuperacao {
  id: PontoQueda;
  ok: boolean;
  fluxoId: string;
  resultado: FimFluxo | null;
  smtpAntes: number;
  smtpDepois: number;
  tiposEventos: string[];
  contatoIniciado: number;
  contatoAceito: number;
  contatoIncerto: number;
  cobrancaStatus: string | null;
  cobrancaEnviadaEventos: number;
  falhas: string[];
}

interface LinhaRelatorio {
  formato: typeof FORMATO_RELATORIO_RECUPERACAO;
  sintetico: true;
  runId: string;
  commit: string;
  tipo: 'run' | 'cenario' | 'evidencia' | 'resumo' | 'erro';
  [chave: string]: unknown;
}

function commitDoRepositorio(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'desconhecido';
  }
}

async function garantirBanco(base: string): Promise<string | null> {
  const admin = new pg.Client({ connectionString: base, connectionTimeoutMillis: 1_500 });
  try {
    await admin.connect();
    const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [NOME_BANCO]);
    if (existe.rows.length === 0) await admin.query(`CREATE DATABASE ${NOME_BANCO}`);
  } catch {
    return null;
  } finally {
    await admin.end().catch(() => undefined);
  }
  const url = new URL(base);
  url.pathname = `/${NOME_BANCO}`;
  return url.toString();
}

function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function esperarPor(condicao: () => Promise<boolean>, timeoutMs = 20_000): Promise<void> {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (await condicao()) return;
    await aguardar(100);
  }
  throw new Error('condicao nao atingida no prazo');
}

function nunca(aviso: () => void): Promise<never> {
  aviso();
  return new Promise<never>(() => undefined);
}

function contar(events: Evento[], tipo: string): number {
  return events.filter((e) => e.tipo === tipo).length;
}

async function escreverLinha(arquivo: string, linha: LinhaRelatorio): Promise<void> {
  await appendFile(arquivo, `${JSON.stringify(linha)}\n`, 'utf8');
}

// O transporte real fica por baixo. No cenario de aceite perdido, o wrapper
// trava depois que o nodemailer recebeu o 250 do sink e antes de devolver o
// controle para enviarCobranca gravar status/envio no banco.
function remetenteControlado(real: Remetente, controle: { travarDepoisDoAceite: boolean; avisar: () => void }): Remetente {
  return {
    async enviar(mensagem) {
      await real.enviar(mensagem);
      if (controle.travarDepoisDoAceite) await nunca(controle.avisar);
    },
  };
}

export async function executarDemonstracaoRecuperacao(opcoes: OpcoesRecuperacao = {}): Promise<{
  ok: boolean;
  arquivo: string | null;
  cenarios: CenarioRecuperacao[];
  motivoIndisponivel?: string;
}> {
  const base = opcoes.databaseUrl ?? process.env['DATABASE_URL'] ?? BANCO_PADRAO_RECUPERACAO;
  const url = await garantirBanco(base);
  const arquivo = opcoes.saida ?? `/tmp/foundry-recuperacao-${Date.now()}.jsonl`;
  if (!url) {
    return {
      ok: false,
      arquivo: null,
      cenarios: [],
      motivoIndisponivel: `Postgres local indisponivel em ${base.replace(/\/\/([^:]+):[^@]+@/, '//$1:***@')}`,
    };
  }

  await mkdir(dirname(arquivo), { recursive: true });
  await writeFile(arquivo, '', 'utf8');
  const runId = `rec-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${randomUUID().slice(0, 8)}`;
  const commit = opcoes.commit ?? process.env['GIT_COMMIT'] ?? commitDoRepositorio();
  // formato sem widen: o literal precisa chegar intacto a LinhaRelatorio.
  const linhaBase = { formato: FORMATO_RELATORIO_RECUPERACAO as typeof FORMATO_RELATORIO_RECUPERACAO, sintetico: true as const, runId, commit };
  await escreverLinha(arquivo, {
    ...linhaBase,
    tipo: 'run',
    iniciadoEm: new Date().toISOString(),
    database: 'postgres-local-descartavel',
    transporte: 'smtp-sink-local',
    limite: 'SMTP nao fornece exactly-once; a demonstracao verifica intencao duravel, consulta e incerteza sem reenvio cego',
  });

  let db: Db | null = null;
  let smtp: ServidorSmtp | null = null;
  const cenarios: CenarioRecuperacao[] = [];
  try {
    db = await createDb(url);
    const raiz = new LedgerStore(db, 'raiz-recuperacao');
    await raiz.init();
    smtp = await criarServidorSmtp({ porta: 0 });
    const smtpCfg: SmtpConfig = {
      host: '127.0.0.1',
      port: smtp.porta(),
      from: 'sistema@forseti.local',
      dominio: 'forseti.local',
      timeoutMs: 5_000,
    };

    let fluxo: FluxoCaso | null = null;
    let travarDepoisDoAceite = false;
    let travarAntesDoEfeito = false;
    let avisoChegada: (() => void) | null = null;
    const controle = {
      get travarDepoisDoAceite() {
        return travarDepoisDoAceite;
      },
      avisar: () => avisoChegada?.(),
    };
    const remetente = remetenteControlado(criarRemetente(smtpCfg), {
      get travarDepoisDoAceite() {
        return controle.travarDepoisDoAceite;
      },
      avisar: controle.avisar,
    });

    const subir = async (): Promise<void> => {
      const fonte = new FonteLedgerDbos({ databaseUrl: url }).registrar();
      const canalEmail = criarCanalEmail({ raiz, expiraHoras: 72, smtp: smtpCfg, remetente });
      const portas: PortasFluxo = {
        ledger: criarPortaLedger(fonte, db!),
        canais: { email: canalEmail },
        killSwitch: async () => {
          if (travarAntesDoEfeito) await nunca(() => avisoChegada?.());
          return { global: false, workspaces: [] };
        },
        contato: async (workspace, parte, canal): Promise<ContatoDaAgenda | null> =>
          raiz.paraWorkspace(workspace).contatoDaParte(parte, canal),
        contadores: async () => ({ tentativasHojeDestino: 0, gastoCasoBrl: 0, gastoDiaBrl: 0 }),
        destinosPermitidos: async () => [],
        estadoCaso: async () => ({ casoFechado: true, optout: false, declaracao: 'nenhuma' }),
        consumirRetornosVencidos: async () => undefined,
        planoContato: async () => null,
        guardarEvidencia: async () => undefined,
        agora: () => Date.now(),
      };
      fluxo = registrarFluxoCaso(portas);
      DBOS.setConfig({
        name: 'foundry-evals-recuperacao',
        systemDatabaseUrl: url,
        systemDatabaseSchemaName: 'dbos_evals',
        applicationVersion: VERSAO_DBOS,
        logLevel: 'error',
      });
      await DBOS.launch();
    };

    const cair = async (): Promise<void> => {
      await DBOS.shutdown({ deregister: true });
    };

    const prepararEntrada = async (ponto: PontoQueda): Promise<EntradaFluxoCaso> => {
      const workspace = `evals-rec-${ponto}-${randomUUID().slice(0, 8)}`;
      const pedidoId = `352711${randomUUID().replace(/\D/g, '').padEnd(38, '0').slice(0, 38)}`;
      const ws = raiz.paraWorkspace(workspace);
      await ws.upsertContato({ parte: 'transportadora', nome: 'Ops Simulada', canal: 'email', destino: 'ops@transp-sim.local', fonte: 'manual' });
      const origem = await ws.append(pedidoId, 'pendencia_aberta', { motivo: 'sem_atualizacao' });
      return {
        workspace,
        pedidoId,
        casoId: `${pedidoId}:${origem.seq}`,
        seqOrigem: origem.seq!,
        ciclo: 1,
        parte: 'transportadora',
        gatilho: 'pendencia_aberta',
        politica: snapshotPolitica(workspace, { ...POLITICA_PADRAO, workspacesHabilitados: [workspace] }, {
          emailH: 4,
          whatsappH: 1,
          aprovacaoValidadeMin: 30,
        }),
      };
    };

    const executarCenario = async (ponto: PontoQueda): Promise<CenarioRecuperacao> => {
      if (!fluxo) throw new Error('fluxo nao inicializado');
      const entrada = await prepararEntrada(ponto);
      const ws = raiz.paraWorkspace(entrada.workspace);
      const smtpAntes = smtp!.recebidas.length;
      const chegada = new Promise<void>((resolve) => {
        avisoChegada = resolve;
      });
      travarAntesDoEfeito = ponto === 'antes_do_efeito';
      travarDepoisDoAceite = ponto === 'depois_do_aceite_antes_do_commit';
      const aberto = await fluxo.abrir(entrada);
      if (!aberto.aberto) throw new Error(`fluxo nao abriu: ${aberto.motivo}`);
      await chegada;
      await cair();
      travarAntesDoEfeito = false;
      travarDepoisDoAceite = false;
      avisoChegada = null;
      await subir();

      const resultado = await DBOS.retrieveWorkflow<FimFluxo>(idFluxo(entrada)).getResult();
      await esperarPor(async () => (await ws.eventosDoPedido(entrada.pedidoId)).some((e) => e.tipo === 'operador_encerrou'));
      const eventos = await ws.eventosDoPedido(entrada.pedidoId);
      const cobranca = await ws.cobrancaPorCasoId(entrada.pedidoId, entrada.casoId);
      const smtpDepois = smtp!.recebidas.length;
      const tiposEventos = eventos.map((e) => e.tipo);
      const falhas: string[] = [];
      const enviadas = smtpDepois - smtpAntes;
      if (enviadas !== 1) falhas.push(`smtp_recebidas=${enviadas}, esperado=1`);
      if (contar(eventos, 'contato_iniciado') !== 1) falhas.push('contato_iniciado diferente de 1');
      if (ponto === 'antes_do_efeito') {
        if (resultado.motivo !== 'caso_fechado') falhas.push(`resultado=${resultado.motivo}`);
        if (contar(eventos, 'contato_aceito') !== 1) falhas.push('contato_aceito ausente');
        if (contar(eventos, 'cobranca_enviada') !== 1) falhas.push('cobranca_enviada ausente');
        if (cobranca?.status !== 'enviada') falhas.push(`cobranca_status=${cobranca?.status ?? 'ausente'}`);
      } else {
        if (resultado.motivo !== 'contato_incerto') falhas.push(`resultado=${resultado.motivo}`);
        if (contar(eventos, 'contato_incerto') !== 1) falhas.push('contato_incerto ausente');
        if (contar(eventos, 'contato_aceito') !== 0) falhas.push('contato_aceito indevido');
        if (contar(eventos, 'cobranca_enviada') !== 0) falhas.push('cobranca_enviada indevida');
        if (cobranca?.status === 'enviada') falhas.push('commit de envio apareceu apesar da queda');
      }
      const cenario: CenarioRecuperacao = {
        id: ponto,
        ok: falhas.length === 0,
        fluxoId: idFluxo(entrada),
        resultado,
        smtpAntes,
        smtpDepois,
        tiposEventos,
        contatoIniciado: contar(eventos, 'contato_iniciado'),
        contatoAceito: contar(eventos, 'contato_aceito'),
        contatoIncerto: contar(eventos, 'contato_incerto'),
        cobrancaStatus: cobranca?.status ?? null,
        cobrancaEnviadaEventos: contar(eventos, 'cobranca_enviada'),
        falhas,
      };
      await escreverLinha(arquivo, {
        ...linhaBase,
        tipo: 'cenario',
        cenario: ponto,
        workspace: entrada.workspace,
        pedidoId: entrada.pedidoId,
        fluxoId: idFluxo(entrada),
        esperado:
          ponto === 'antes_do_efeito'
            ? 'retomar antes da intencao e enviar uma unica vez'
            : 'SMTP aceito sem commit vira contato_incerto, sem novo envio',
        observado: cenario,
      });
      await escreverLinha(arquivo, {
        ...linhaBase,
        tipo: 'evidencia',
        cenario: ponto,
        classificacao: 'fato_fisico',
        origem: 'smtp-sink-local',
        dados: { recebidasNoCenario: enviadas, totalAcumulado: smtpDepois },
      });
      await escreverLinha(arquivo, {
        ...linhaBase,
        tipo: 'evidencia',
        cenario: ponto,
        classificacao: 'declaracao',
        origem: 'ledger-local',
        dados: { tiposEventos, cobrancaStatus: cenario.cobrancaStatus },
      });
      return cenario;
    };

    await subir();
    cenarios.push(await executarCenario('antes_do_efeito'));
    cenarios.push(await executarCenario('depois_do_aceite_antes_do_commit'));

    // Aprovacao vencida/revogada: a mesma funcao de revalidacao usada sob a
    // trava antes do efeito e exercitada com eventos reais do ledger local.
    // Ela nunca confia no resumo do fluxo; relê a sequencia append-only.
    const wsAprov = raiz.paraWorkspace(`evals-rec-aprovacao-${randomUUID().slice(0, 8)}`);
    const pedidoAprov = `aprov-${randomUUID()}`;
    const origemAprov = await wsAprov.append(pedidoAprov, 'pendencia_aberta', { motivo: 'sem_atualizacao' });
    const casoAprov = `${pedidoAprov}:${origemAprov.seq}`;
    const planoAprov = {
      fluxoId: 'aprovacao-demo',
      casoId: casoAprov,
      planoId: 'plano-aprovacao-demo',
      versao: 1,
      canal: 'whatsapp',
      contatoId: 1,
      hashRoteiro: 'a'.repeat(64),
      prazo: new Date(Date.now() + 30 * 60_000).toISOString(),
      custoEstimadoBrl: 0,
    };
    await wsAprov.append(pedidoAprov, 'contato_planejado', planoAprov, new Date(Date.now() - 31 * 60_000).toISOString());
    await wsAprov.append(pedidoAprov, 'contato_aprovado', {
      casoId: casoAprov,
      planoId: planoAprov.planoId,
      versao: 1,
      hashRoteiro: planoAprov.hashRoteiro,
      aprovador: 'analista-sintetico',
    }, new Date(Date.now() - 31 * 60_000).toISOString());
    const alvoAprov = {
      casoId: casoAprov,
      planoId: planoAprov.planoId,
      versao: 1,
      hashRoteiro: planoAprov.hashRoteiro,
      agoraMs: Date.now(),
      validadeMin: 30,
    };
    const vencida = motivoAprovacaoInvalida(await wsAprov.eventosDoPedido(pedidoAprov), alvoAprov);
    await wsAprov.append(pedidoAprov, 'contato_expirado', {
      casoId: casoAprov,
      planoId: planoAprov.planoId,
      versao: 1,
      motivo: 'aprovacao_vencida',
    });
    const revogada = motivoAprovacaoInvalida(await wsAprov.eventosDoPedido(pedidoAprov), alvoAprov);
    await escreverLinha(arquivo, {
      ...linhaBase,
      tipo: 'evidencia',
      cenario: 'aprovacao_vencida_ou_revogada',
      classificacao: 'declaracao',
      origem: 'ledger-local',
      dados: {
        vencida,
        revogada,
        esperado: { vencida: 'aprovacao_vencida', revogada: 'plano_nao_aprovado' },
        efeitoExterno: 0,
      },
    });

    // Evidencia aditiva de composicao de viagem: a criacao de uma segunda
    // cobranca pendente para o mesmo caso reusa a cobranca aberta em vez de
    // alterar o recorte ja iniciado. As provas profundas de viagem ficam nos
    // testes de app/server/viagem.test.ts; aqui o relatorio ancora o limite.
    await escreverLinha(arquivo, {
      ...linhaBase,
      tipo: 'evidencia',
      cenario: 'recorte_viagem',
      classificacao: 'conhecimento_contraparte',
      origem: 'testes-existentes',
      dados: {
        referencia: 'app/server/viagem.test.ts',
        leitura: 'resposta de uma carga nao autoriza alterar as demais; commits e508a5e/f0e5e78 preservam recorte apos primeira tentativa',
      },
    });

    const ok = cenarios.every((c) => c.ok);
    await escreverLinha(arquivo, {
      ...linhaBase,
      tipo: 'resumo',
      ok,
      cenarios: cenarios.length,
      passes: cenarios.filter((c) => c.ok).length,
      smtpTotal: smtp.recebidas.length,
      exactlyOnceSmtp: false,
      leitura: 'sem exactly-once SMTP; o comportamento correto e registrar incerteza e evitar repeticao automatica sem reconciliacao',
    });
    return { ok, arquivo, cenarios };
  } catch (e) {
    await escreverLinha(arquivo, {
      ...linhaBase,
      tipo: 'erro',
      mensagem: (e as Error).message,
    }).catch(() => undefined);
    return { ok: false, arquivo, cenarios, motivoIndisponivel: (e as Error).message };
  } finally {
    if (DBOS.isInitialized()) await DBOS.shutdown({ deregister: true }).catch(() => undefined);
    await smtp?.encerrar().catch(() => undefined);
    await db?.close().catch(() => undefined);
  }
}

const cli = process.argv[1] ? fileURLToPath(import.meta.url) === process.argv[1] : false;
if (cli) {
  const saida = process.argv.find((a) => a.startsWith('--saida='))?.slice('--saida='.length);
  const databaseUrl = process.argv.find((a) => a.startsWith('--database-url='))?.slice('--database-url='.length);
  const r = await executarDemonstracaoRecuperacao({
    ...(saida ? { saida } : {}),
    ...(databaseUrl ? { databaseUrl } : {}),
  });
  console.log(JSON.stringify({ ok: r.ok, arquivo: r.arquivo, motivoIndisponivel: r.motivoIndisponivel ?? null }, null, 2));
  process.exitCode = r.ok ? 0 : 1;
}
