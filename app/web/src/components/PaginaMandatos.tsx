// Página mínima de mandatos autônomos (spec 0024/0025). Ela envia intenções
// tipadas para a API; estado, versão, capacidade e decisão são revalidados no
// servidor. Nenhum botão autoriza efeito individual coberto pelo mandato.

import { useCallback, useEffect, useMemo, useState } from 'react';
import './pagina-mandatos.css';

type EstadoMandato = 'proposto' | 'ativo' | 'pausado' | 'revogado' | 'expirado' | 'concluido';

interface MandatoDetalhe {
  mandato: {
    mandatoId: string;
    versao: number;
    estado: EstadoMandato;
    hash: string;
    criadoEm: string;
    atualizadoEm: string;
    definicao: {
      objetivo: string;
      escopo: { alvos: Array<{ pedidoId: string; casoId: string; destinatario: string }>; destinatarios: string[] };
      acoes: string[];
      canais: string[];
      vigencia: { iniciaEm: string; expiraEm: string };
      limites: { maxEfeitos: number; maxTentativasPorEfeito: number; tetoCustoBrl: number };
    };
  };
  uso: { efeitosReservadosOuIniciados: number; custoReservadoBrl: number };
  intencoes: Array<{
    operacaoId: string;
    efeitoKey: string;
    acao: string;
    canal: string;
    pedidoId: string;
    casoId: string;
    destinatario: string;
    estado: string;
    motivo: string | null;
    retomarEm: string | null;
    idExterno: string | null;
    recibo: Record<string, unknown> | null;
    criadoEm: string;
    atualizadoEm: string;
  }>;
  decisoes: Array<{ id: number; tipo: string; motivos: string[]; operacaoId: string | null; criadoEm: string }>;
  transicoes: Array<{ id: number; transicao: string; estadoAnterior: string; estadoNovo: string; ator: string; criadoEm: string }>;
  efeitos: Array<{ efeitoKey: string; operacaoId: string; destinatario: string; assunto: string; corpo: string; capturadoEm: string }>;
  vinculos?: Array<{ operacaoId: string; efeitoKey: string; operacaoOrigem: string; mandatoOrigem: string; estadoOrigem: string | null; criadoEm: string }>;
  modoExecucao?: 'duravel' | 'local_degradado' | 'sem_executor';
  intervencoesHumanas: number;
  intervencoesPosAprovacao: number;
}

interface AlvoForm {
  pedidoId: string;
  casoId: string;
  destinatario: string;
}

const alvosIniciais: AlvoForm[] = [
  { pedidoId: 'pedido-demo-local-1', casoId: 'caso-demo-local-1', destinatario: 'parceiro1@loopback.test' },
  { pedidoId: 'pedido-demo-local-2', casoId: 'caso-demo-local-2', destinatario: 'parceiro2@loopback.test' },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const corpo = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(typeof corpo['erro'] === 'string' ? corpo['erro'] : `Falha HTTP ${r.status}`);
  return corpo as T;
}

function dataCurta(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }) : iso;
}

function rotuloEstado(estado: string): string {
  const mapa: Record<string, string> = {
    proposto: 'Proposto',
    ativo: 'Ativo',
    pausado: 'Pausado',
    revogado: 'Revogado',
    expirado: 'Expirado',
    concluido: 'Concluído',
    aguardando: 'Aguardando janela',
    reservada: 'Reservado',
    despachando: 'Despachando',
    aceito: 'Aceito no transporte',
    falhou: 'Falhou',
    incerto: 'Resultado incerto',
    cancelado: 'Cancelado antes do efeito',
    bloqueado: 'Bloqueado',
    permitir: 'Permitir',
    aguardar: 'Aguardar',
    bloquear: 'Bloquear',
    propor_ampliacao: 'Ampliação proposta',
  };
  return mapa[estado] ?? estado;
}

export function PaginaMandatos() {
  const [itens, setItens] = useState<MandatoDetalhe[]>([]);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [credencial, setCredencial] = useState('');
  const [objetivo, setObjetivo] = useState('Acompanhar status de dois casos locais sintéticos');
  const [horasValidade, setHorasValidade] = useState(4);
  const [maxEfeitos, setMaxEfeitos] = useState(2);
  const [alvos, setAlvos] = useState<AlvoForm[]>(alvosIniciais);

  const carregar = useCallback(async (manterSelecao = true) => {
    try {
      const r = await api<{ mandatos: MandatoDetalhe[] }>('/api/autonomia/mandatos');
      setItens(r.mandatos);
      setErro(null);
      setSelecionado((atual) => {
        if (manterSelecao && atual && r.mandatos.some((m) => m.mandato.mandatoId === atual)) return atual;
        return r.mandatos[0]?.mandato.mandatoId ?? null;
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar mandatos');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
    const t = window.setInterval(() => void carregar(), 1500);
    return () => window.clearInterval(t);
  }, [carregar]);

  const detalhe = useMemo(() => itens.find((m) => m.mandato.mandatoId === selecionado) ?? itens[0], [itens, selecionado]);

  const alterarAlvo = (indice: number, campo: keyof AlvoForm, valor: string) => {
    setAlvos((atual) => atual.map((a, i) => (i === indice ? { ...a, [campo]: valor } : a)));
  };

  const criar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro(null);
    const iniciaEm = new Date().toISOString();
    const expiraEm = new Date(Date.now() + horasValidade * 3_600_000).toISOString();
    const definicao = {
      versaoSchema: 1,
      objetivo,
      escopo: {
        pedidos: [...new Set(alvos.map((a) => a.pedidoId.trim()))].filter(Boolean),
        casos: [...new Set(alvos.map((a) => a.casoId.trim()))].filter(Boolean),
        destinatarios: [...new Set(alvos.map((a) => a.destinatario.trim().toLowerCase()))].filter(Boolean),
        alvos: alvos.map((a) => ({ pedidoId: a.pedidoId.trim(), casoId: a.casoId.trim(), destinatario: a.destinatario.trim().toLowerCase() })),
      },
      acoes: ['solicitar_status'],
      canais: ['email_loopback'],
      regraDestinatarios: { tipo: 'destinatarios_explicitos' },
      vigencia: { iniciaEm, expiraEm },
      limites: { maxEfeitos, maxTentativasPorEfeito: 1, tetoCustoBrl: 1 },
      parada: { pararEmPrimeiroBloqueio: true },
    };
    try {
      const r = await api<MandatoDetalhe>('/api/autonomia/mandatos', { method: 'POST', body: JSON.stringify({ definicao }) });
      setSelecionado(r.mandato.mandatoId);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível criar o mandato');
    }
  };

  const agir = async (acao: 'aprovar' | 'pausar' | 'retomar' | 'revogar') => {
    if (!detalhe) return;
    if (!credencial.trim()) {
      setErro('Informe a credencial de aprovador. A interface não substitui a capacidade verificada no servidor.');
      return;
    }
    try {
      setErro(null);
      await api<MandatoDetalhe>(`/api/autonomia/mandatos/${detalhe.mandato.mandatoId}/${acao}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${credencial.trim()}` },
        body: JSON.stringify({ versao: detalhe.mandato.versao, ...(acao === 'revogar' ? { motivo: 'decisao_humana' } : {}) }),
      });
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Ação recusada pelo servidor');
    }
  };

  return (
    <section className="pagina-mandatos" aria-labelledby="titulo-mandatos">
      <header className="mandatos-hero">
        <div>
          <p className="eyebrow">Demonstração local controlada</p>
          <h1 id="titulo-mandatos">Mandatos autônomos</h1>
          <p>
            Aprove uma vez, acompanhe decisões, recibos e limites. O transporte desta página é um loopback persistido,
            explicitamente simulado; nenhum e-mail sai para a rede.
          </p>
        </div>
        <label className="campo credencial">
          <span>Credencial de aprovador</span>
          <input value={credencial} onChange={(e) => setCredencial(e.target.value)} type="password" autoComplete="off" placeholder="necessária para decidir" />
        </label>
      </header>

      {erro && <p className="aviso-erro" role="alert">{erro}</p>}
      {detalhe?.modoExecucao === 'local_degradado' && (
        <p className="aviso-degradado" role="status">
          Execução em modo degradado: fallback local de desenvolvimento, fora do workflow durável. Não use como garantia de produção.
        </p>
      )}
      {detalhe?.modoExecucao === 'sem_executor' && (
        <p className="aviso-degradado" role="status">
          Sem executor disponível nesta instância: nenhum efeito sai até existir líder durável ou fallback explicitamente configurado.
        </p>
      )}

      <div className="grade-mandatos">
        <form className="cartao form-mandato" onSubmit={criar}>
          <h2>Novo mandato</h2>
          <label className="campo">
            <span>Objetivo</span>
            <textarea value={objetivo} onChange={(e) => setObjetivo(e.target.value)} rows={3} minLength={8} required />
          </label>
          <div className="duas-colunas">
            <label className="campo">
              <span>Validade em horas</span>
              <input type="number" min={1} max={72} value={horasValidade} onChange={(e) => setHorasValidade(Number(e.target.value))} required />
            </label>
            <label className="campo">
              <span>Teto de efeitos</span>
              <input type="number" min={1} max={10} value={maxEfeitos} onChange={(e) => setMaxEfeitos(Number(e.target.value))} required />
            </label>
          </div>
          <fieldset>
            <legend>Escopo explícito: dois alvos sintéticos</legend>
            {alvos.map((alvo, i) => (
              <div className="alvo" key={i}>
                <label className="campo">
                  <span>Pedido {i + 1}</span>
                  <input value={alvo.pedidoId} onChange={(e) => alterarAlvo(i, 'pedidoId', e.target.value)} required />
                </label>
                <label className="campo">
                  <span>Caso {i + 1}</span>
                  <input value={alvo.casoId} onChange={(e) => alterarAlvo(i, 'casoId', e.target.value)} required />
                </label>
                <label className="campo">
                  <span>Destinatário controlado {i + 1}</span>
                  <input value={alvo.destinatario} onChange={(e) => alterarAlvo(i, 'destinatario', e.target.value)} type="email" required />
                </label>
              </div>
            ))}
          </fieldset>
          <button className="botao-principal" type="submit">Criar proposta</button>
        </form>

        <div className="cartao lista-mandatos" aria-label="Mandatos registrados">
          <h2>Mandatos</h2>
          {carregando ? <p role="status">Carregando…</p> : itens.length === 0 ? <p>Nenhum mandato proposto neste workspace.</p> : (
            <div className="lista-scroll">
              {itens.map((item) => (
                <button
                  type="button"
                  key={item.mandato.mandatoId}
                  className={`item-mandato ${detalhe?.mandato.mandatoId === item.mandato.mandatoId ? 'selecionado' : ''}`}
                  onClick={() => setSelecionado(item.mandato.mandatoId)}
                >
                  <span>{item.mandato.definicao.objetivo}</span>
                  <small>{rotuloEstado(item.mandato.estado)} · v{item.mandato.versao} · {item.uso.efeitosReservadosOuIniciados}/{item.mandato.definicao.limites.maxEfeitos} efeitos</small>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {detalhe && (
        <article className="cartao detalhe-mandato" aria-live="polite">
          <div className="detalhe-topo">
            <div>
              <h2>{detalhe.mandato.definicao.objetivo}</h2>
              <p className="meta">ID {detalhe.mandato.mandatoId} · versão {detalhe.mandato.versao} · hash {detalhe.mandato.hash.slice(0, 16)}…</p>
            </div>
            <strong className={`estado estado-${detalhe.mandato.estado}`}>{rotuloEstado(detalhe.mandato.estado)}</strong>
          </div>

          <div className="acoes-mandato" aria-label="Decisões sobre o mandato">
            <button type="button" className="botao-principal" disabled={detalhe.mandato.estado !== 'proposto'} onClick={() => void agir('aprovar')}>Aprovar mandato</button>
            <button type="button" disabled={detalhe.mandato.estado !== 'ativo'} onClick={() => void agir('pausar')}>Pausar</button>
            <button type="button" disabled={detalhe.mandato.estado !== 'pausado'} onClick={() => void agir('retomar')}>Retomar</button>
            <button type="button" className="perigo" disabled={['revogado', 'expirado', 'concluido'].includes(detalhe.mandato.estado)} onClick={() => void agir('revogar')}>Revogar</button>
          </div>

          <div className="fatos-grid">
            <section>
              <h3>Escopo, vigência e consumo</h3>
              <dl>
                <div><dt>Ações</dt><dd>{detalhe.mandato.definicao.acoes.join(', ')}</dd></div>
                <div><dt>Canais</dt><dd>{detalhe.mandato.definicao.canais.join(', ')}</dd></div>
                <div><dt>Vigência</dt><dd>{dataCurta(detalhe.mandato.definicao.vigencia.iniciaEm)} até {dataCurta(detalhe.mandato.definicao.vigencia.expiraEm)}</dd></div>
                <div><dt>Consumo</dt><dd>{detalhe.uso.efeitosReservadosOuIniciados} de {detalhe.mandato.definicao.limites.maxEfeitos} efeitos · R$ {detalhe.uso.custoReservadoBrl.toFixed(2)} de R$ {detalhe.mandato.definicao.limites.tetoCustoBrl.toFixed(2)}</dd></div>
                <div><dt>Intervenções humanas</dt><dd>{detalhe.intervencoesHumanas} no total · {detalhe.intervencoesPosAprovacao} após aprovação</dd></div>
              </dl>
              <ul className="escopo-lista">
                {detalhe.mandato.definicao.escopo.alvos.map((a) => <li key={`${a.pedidoId}:${a.casoId}`}>{a.casoId} · {a.pedidoId} · {a.destinatario}</li>)}
              </ul>
            </section>
            <section>
              <h3>Progresso e recibos</h3>
              {detalhe.intencoes.length === 0 && (detalhe.vinculos?.length ?? 0) === 0 ? <p>Nenhum efeito planejado ainda.</p> : (
                <ol className="linha-efeitos">
                  {detalhe.intencoes.map((i) => (
                    <li key={i.operacaoId} data-estado={i.estado}>
                      <strong>{i.casoId}</strong>
                      <span>{rotuloEstado(i.estado)}</span>
                      <small>op {i.operacaoId.slice(0, 12)}… · {dataCurta(i.atualizadoEm)}{i.retomarEm ? ` · retoma ${dataCurta(i.retomarEm)}` : ''}</small>
                      {i.motivo && <small>Motivo: {i.motivo}</small>}
                      {i.idExterno && <small>Recibo: {i.idExterno}</small>}
                    </li>
                  ))}
                  {(detalhe.vinculos ?? []).map((v) => (
                    <li key={`v_${v.operacaoId}`} data-estado={v.estadoOrigem === 'aceito' ? 'aceito' : 'incerto'}>
                      <strong>Efeito coberto por deduplicação</strong>
                      <span>{v.estadoOrigem === 'aceito' ? 'aceito no mandato de origem' : `origem ${v.estadoOrigem ?? 'desconhecida'}`}</span>
                      <small>sem transporte duplicado · origem op {v.operacaoOrigem.slice(0, 12)}… · mandato {v.mandatoOrigem.slice(0, 8)}…</small>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="fatos-grid inferior">
            <section>
              <h3>Decisões determinísticas</h3>
              {detalhe.decisoes.length === 0 ? <p>Sem decisões registradas.</p> : (
                <ul className="lista-simples">
                  {detalhe.decisoes.slice(-8).reverse().map((d) => <li key={d.id}><strong>{rotuloEstado(d.tipo)}</strong> · {d.motivos.join(', ') || 'dentro do mandato'} · {dataCurta(d.criadoEm)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Efeitos capturados no transporte local</h3>
              {detalhe.efeitos.length === 0 ? <p>Nenhum efeito capturado.</p> : (
                <ul className="lista-simples">
                  {detalhe.efeitos.map((e) => <li key={e.efeitoKey}><strong>{e.assunto}</strong> para {e.destinatario} · {dataCurta(e.capturadoEm)}</li>)}
                </ul>
              )}
            </section>
          </div>
        </article>
      )}
    </section>
  );
}
