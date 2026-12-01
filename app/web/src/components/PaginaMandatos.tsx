// Página de mandatos autônomos (spec 0024/0025): proposta e acompanhamento na
// mesma superfície. Depois de criar ou aprovar, o acompanhamento vira o
// conteúdo principal: objetivo, estado, escopo, limites, consumo, ações e
// recibos. A UI envia intenções tipadas para a API; estado, versão,
// capacidade e decisão são revalidados no servidor, e nenhum botão autoriza
// efeito individual coberto pelo mandato. Nomes legíveis vêm das APIs reais
// de pedidos, casos e contatos; identificadores completos ficam em detalhes
// expansíveis.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Contato } from '../../../shared/model.ts';
import { ErroApi, listarPedidos, notificarLimiteDemo, type PedidoResumo } from '../api.ts';
import { listarContatos } from '../apiOps.ts';
import { listarCasos } from '../operacao/api.ts';
import type { CasoLista } from '../operacao/dominio.ts';
import { linkCaso } from '../operacao/dominio.ts';
import { chaveCurta, formatarMomento } from '../format.ts';
import { formatarBrl } from '../operacao/operador.ts';
import { lerUltimoRascunhoMandato } from '../mandatoRascunho.ts';
import { SkeletonCard } from './Skeleton.tsx';
import {
  RESOLUCAO_VAZIA,
  avisoModoExecucao,
  classeEstadoIntencao,
  classeEstadoMandato,
  classeTipoDecisao,
  contatoResolvido,
  montarResolucaoNomes,
  nomePedido,
  rotuloAcaoCoberta,
  rotuloAtor,
  rotuloCanalMandato,
  rotuloEstadoIntencao,
  rotuloEstadoMandato,
  rotuloMotivoDecisao,
  rotuloMotivos,
  rotuloTipoDecisao,
  rotuloTransicao,
  sugerirAlvos,
  tituloCasoResolvido,
  transicoesDisponiveis,
  type AlvoMandato,
  type EfeitoCapturado,
  type IntencaoMandato,
  type MandatoDetalhe,
  type ResolucaoNomes,
  type TransicaoMandato,
  type VinculoEfeito,
} from '../mandatoAutonomia.ts';
import './pagina-mandatos.css';

type Envio = TransicaoMandato | 'criar';

interface ListasOperacao {
  pedidos: PedidoResumo[];
  casos: CasoLista[];
  contatos: Contato[];
}

const ALVOS_VAZIOS: AlvoMandato[] = [
  { pedidoId: '', casoId: '', destinatario: '' },
  { pedidoId: '', casoId: '', destinatario: '' },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ErroApi('Sem conexão com o servidor.', 0);
  }
  const corpo = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const erroBruto = typeof corpo['erro'] === 'string' ? corpo['erro'].trim() : '';
    const base =
      r.status === 429
        ? notificarLimiteDemo(erroBruto)
        : erroBruto || `Falha HTTP ${r.status}`;
    const motivo = typeof corpo['motivo'] === 'string' ? rotuloMotivos(corpo['motivo']) : '';
    throw new ErroApi(motivo ? `${base} Motivo: ${motivo}.` : base, r.status);
  }
  return corpo as T;
}

// Mesmo vocabulário do painel de aprovação do operador: a tela nunca finge
// que a credencial do cliente substitui a capacidade do servidor.
function mensagemErroAcao(e: unknown): string {
  if (e instanceof ErroApi) {
    if (e.status === 401) {
      return 'Credencial de aprovador ausente ou inválida. Confira o token e tente de novo.';
    }
    if (e.status === 409) {
      return 'O mandato mudou antes da sua decisão. A tela mostra o estado atual.';
    }
    if (e.status === 403) return 'Esta sessão não pode decidir este mandato.';
    return `Ação recusada pelo servidor: ${e.message}`;
  }
  return 'Não foi possível concluir a ação.';
}

const AVISO_OK: Record<TransicaoMandato, string> = {
  aprovar: 'Mandato aprovado. As ações cobertas executam sem nova confirmação.',
  pausar: 'Mandato pausado. Efeitos ainda não iniciados ficam retidos.',
  retomar: 'Mandato retomado. O servidor recoloca os efeitos pendentes na fila.',
  revogar: 'Mandato revogado. Efeitos já registrados não são desfeitos.',
};

const ROTULO_ENVIANDO: Record<TransicaoMandato, string> = {
  aprovar: 'Aprovando…',
  pausar: 'Pausando…',
  retomar: 'Retomando…',
  revogar: 'Revogando…',
};

const ROTULO_ACAO: Record<TransicaoMandato, string> = {
  aprovar: 'Aprovar mandato',
  pausar: 'Pausar',
  retomar: 'Retomar',
  revogar: 'Revogar',
};

const ORDEM_BOTOES: readonly TransicaoMandato[] = ['aprovar', 'pausar', 'retomar', 'revogar'];

function abrirPropostaComIa() {
  try {
    window.sessionStorage.setItem('forseti:ia-intent', 'propor-mandato');
  } catch {
    // Armazenamento indisponível não impede a navegação ao Assistente IA.
  }
}

export function PainelAcompanhamentoVazio() {
  return (
    <section className="mand-cartao mand-vazio-painel" aria-labelledby="mand-vazio-t">
      <div className="mand-vazio-cab">
        <h2 id="mand-vazio-t">Nenhum mandato em acompanhamento</h2>
        <p className="meta">
          Mandatos autônomos são propostos pelo Assistente IA na conversa sobre um pedido, com escopo e limites
          prontos para você aprovar ou recusar. Depois de criados, você acompanha execução, consumo, pausas,
          revogações e recibos aqui.
        </p>
      </div>
      <div className="mand-vazio-acoes">
        <a className="botao mand-cta-ia" href="#/ia" onClick={abrirPropostaComIa}>
          Propor mandato com a IA
        </a>
      </div>
      <ol className="mand-trilha" aria-label="Como um mandato é criado e acompanhado">
        <li>
          <span className="mand-trilha-n num" aria-hidden="true">1</span>
          <span>IA monta a proposta</span>
        </li>
        <li>
          <span className="mand-trilha-n num" aria-hidden="true">2</span>
          <span>Você aprova ou recusa na conversa</span>
        </li>
        <li>
          <span className="mand-trilha-n num" aria-hidden="true">3</span>
          <span>Acompanhamento e recibos aqui</span>
        </li>
      </ol>
    </section>
  );
}

function Tempo({ iso }: { iso: string | null | undefined }) {
  if (!iso) return <>—</>;
  return <time dateTime={iso}>{formatarMomento(iso)}</time>;
}

// Nome do destinatário quando a agenda conhece, endereço quando não: o
// identificador real nunca é escondido atrás de apelido inventado.
function LinhaContato({ nomes, destinatario }: { nomes: ResolucaoNomes; destinatario: string }) {
  const c = contatoResolvido(nomes, destinatario);
  return c.nome ? <>{c.nome} <span className="mand-endereco">{c.endereco}</span></> : <>{c.endereco}</>;
}

function ItemIntencao({ intencao: i, nomes }: { intencao: IntencaoMandato; nomes: ResolucaoNomes }) {
  return (
    <li className="mand-efeito" data-estado={i.estado}>
      <div className="mand-efeito-topo">
        <a className="mand-efeito-titulo" href={linkCaso(i.casoId)}>
          {tituloCasoResolvido(nomes, i.casoId)}
        </a>
        <span className={classeEstadoIntencao(i.estado)}>{rotuloEstadoIntencao(i.estado)}</span>
      </div>
      <p className="meta">
        {rotuloAcaoCoberta(i.acao)} por {rotuloCanalMandato(i.canal)} para <LinhaContato nomes={nomes} destinatario={i.destinatario} /> ·{' '}
        atualizado <Tempo iso={i.atualizadoEm} />
      </p>
      {i.retomarEm && (
        <p className="meta">
          Retoma <Tempo iso={i.retomarEm} />.
        </p>
      )}
      {i.motivo && <p className="meta">Motivo: {rotuloMotivos(i.motivo)}.</p>}
      {i.idExterno && <p className="meta">Recibo do transporte simulado registrado.</p>}
      <details className="mand-tec">
        <summary className="meta">Dados técnicos da operação</summary>
        <dl className="mand-tec-lista">
          <div>
            <dt>operação</dt>
            <dd className="mono">{i.operacaoId}</dd>
          </div>
          <div>
            <dt>chave do efeito</dt>
            <dd className="mono">{i.efeitoKey}</dd>
          </div>
          <div>
            <dt>hash do payload</dt>
            <dd className="mono">{i.payloadHash}</dd>
          </div>
          {i.idExterno && (
            <div>
              <dt>recibo externo</dt>
              <dd className="mono">{i.idExterno}</dd>
            </div>
          )}
          <div>
            <dt>tentativa</dt>
            <dd className="num">{i.tentativa}</dd>
          </div>
          <div>
            <dt>custo estimado</dt>
            <dd className="num">{formatarBrl(i.custoEstimadoBrl)}</dd>
          </div>
          <div>
            <dt>criada</dt>
            <dd>
              <Tempo iso={i.criadoEm} />
            </dd>
          </div>
          {i.despachadoEm && (
            <div>
              <dt>despachada</dt>
              <dd>
                <Tempo iso={i.despachadoEm} />
              </dd>
            </div>
          )}
          {i.finalizadoEm && (
            <div>
              <dt>finalizada</dt>
              <dd>
                <Tempo iso={i.finalizadoEm} />
              </dd>
            </div>
          )}
          {i.motivo && (
            <div>
              <dt>motivo bruto</dt>
              <dd className="mono">{i.motivo}</dd>
            </div>
          )}
        </dl>
        <div className="mand-tec-bloco">
          <span className="meta">Payload do efeito</span>
          <pre className="mand-pre">{JSON.stringify(i.conteudo, null, 2)}</pre>
        </div>
        {i.recibo && (
          <div className="mand-tec-bloco">
            <span className="meta">Recibo registrado</span>
            <pre className="mand-pre">{JSON.stringify(i.recibo, null, 2)}</pre>
          </div>
        )}
      </details>
    </li>
  );
}

function ItemVinculo({ vinculo: v }: { vinculo: VinculoEfeito }) {
  return (
    <li className="mand-efeito" data-estado={v.estadoOrigem === 'aceito' ? 'aceito' : 'incerto'}>
      <div className="mand-efeito-topo">
        <span className="mand-efeito-titulo">Efeito coberto por deduplicação</span>
        <span className={classeEstadoIntencao(v.estadoOrigem ?? 'incerto')}>
          {v.estadoOrigem === 'aceito' ? 'Aceito no mandato de origem' : `Origem ${rotuloEstadoIntencao(v.estadoOrigem ?? 'incerto')}`}
        </span>
      </div>
      <p className="meta">Sem segundo transporte: o efeito equivalente já responde por este pedido.</p>
      <details className="mand-tec">
        <summary className="meta">Dados técnicos do vínculo</summary>
        <dl className="mand-tec-lista">
          <div>
            <dt>operação</dt>
            <dd className="mono">{v.operacaoId}</dd>
          </div>
          <div>
            <dt>chave do efeito</dt>
            <dd className="mono">{v.efeitoKey}</dd>
          </div>
          <div>
            <dt>operação de origem</dt>
            <dd className="mono">{v.operacaoOrigem}</dd>
          </div>
          <div>
            <dt>mandato de origem</dt>
            <dd className="mono">{v.mandatoOrigem}</dd>
          </div>
        </dl>
      </details>
    </li>
  );
}

function ItemEfeito({ efeito: e, nomes }: { efeito: EfeitoCapturado; nomes: ResolucaoNomes }) {
  return (
    <li className="mand-efeito" data-estado="aceito">
      <div className="mand-efeito-topo">
        <span className="mand-efeito-titulo">{e.assunto}</span>
        <span className="pilula-ok">Captura local</span>
      </div>
      <p className="meta">
        para <LinhaContato nomes={nomes} destinatario={e.destinatario} /> · capturado <Tempo iso={e.capturadoEm} />
      </p>
      <details className="mand-tec">
        <summary className="meta">Corpo e payload da captura</summary>
        <div className="mand-tec-bloco">
          <span className="meta">Corpo</span>
          <pre className="mand-pre">{e.corpo}</pre>
        </div>
        <div className="mand-tec-bloco">
          <span className="meta">Payload</span>
          <pre className="mand-pre">{JSON.stringify(e.payload, null, 2)}</pre>
        </div>
        <dl className="mand-tec-lista">
          <div>
            <dt>operação</dt>
            <dd className="mono">{e.operacaoId}</dd>
          </div>
          <div>
            <dt>chave do efeito</dt>
            <dd className="mono">{e.efeitoKey}</dd>
          </div>
        </dl>
      </details>
    </li>
  );
}

export interface PropsDetalheMandato {
  detalhe: MandatoDetalhe;
  nomes: ResolucaoNomes;
  enviando: Envio | null;
  aviso: string | null;
  aoAgir: (acao: TransicaoMandato) => void;
}

// Apresentação do acompanhamento: pura a partir das props, sem fetch nem
// estado próprio, para renderização estática e teste direto.
export function DetalheMandato({ detalhe, nomes, enviando, aviso, aoAgir }: PropsDetalheMandato) {
  const m = detalhe.mandato;
  const disponiveis = transicoesDisponiveis(m.estado);
  const temEfeitos = detalhe.intencoes.length > 0 || (detalhe.vinculos?.length ?? 0) > 0;
  return (
    <article className="mand-cartao mand-detalhe" aria-busy={enviando !== null}>
      <div className="mand-det-cab">
        <div className="mand-det-titulo">
          <h2>{m.definicao.objetivo}</h2>
          <p className="meta">
            Mandato <span className="mono">{chaveCurta(m.mandatoId)}</span> · versão {m.versao} · atualizado <Tempo iso={m.atualizadoEm} />
            <span className="so-leitor" role="status">{`, estado ${rotuloEstadoMandato(m.estado)}`}</span>
          </p>
        </div>
        <span className={`mand-estado ${classeEstadoMandato(m.estado)}`}>{rotuloEstadoMandato(m.estado)}</span>
      </div>

      <div className="mand-acoes" role="group" aria-label="Decisões sobre o mandato">
        {ORDEM_BOTOES.map((acao) => (
          <button
            key={acao}
            type="button"
            className={acao === 'aprovar' ? 'botao' : acao === 'revogar' ? 'botao-sutil mand-perigo' : 'botao-sutil'}
            disabled={enviando !== null || !disponiveis.includes(acao)}
            aria-busy={enviando === acao}
            onClick={() => aoAgir(acao)}
          >
            {enviando === acao ? ROTULO_ENVIANDO[acao] : ROTULO_ACAO[acao]}
          </button>
        ))}
      </div>
      {aviso && (
        <p className="mand-aviso-ok" role="status">
          {aviso}
        </p>
      )}

      <div className="mand-fatos">
        <section aria-labelledby="mand-escopo-t">
          <h3 id="mand-escopo-t">Escopo e limites</h3>
          <dl className="mand-fat">
            <div>
              <dt className="meta">Ações cobertas</dt>
              <dd>{m.definicao.acoes.map(rotuloAcaoCoberta).join(', ')}</dd>
            </div>
            <div>
              <dt className="meta">Canal</dt>
              <dd>{m.definicao.canais.map(rotuloCanalMandato).join(', ')}</dd>
            </div>
            <div>
              <dt className="meta">Vigência</dt>
              <dd>
                <Tempo iso={m.definicao.vigencia.iniciaEm} /> até <Tempo iso={m.definicao.vigencia.expiraEm} />
              </dd>
            </div>
            <div>
              <dt className="meta">Consumo</dt>
              <dd className="num">
                {detalhe.uso.efeitosReservadosOuIniciados} de {m.definicao.limites.maxEfeitos} efeitos ·{' '}
                {formatarBrl(detalhe.uso.custoReservadoBrl)} de {formatarBrl(m.definicao.limites.tetoCustoBrl)}
              </dd>
            </div>
            <div>
              <dt className="meta">Intervenções humanas</dt>
              <dd>
                {detalhe.intervencoesHumanas} no total · {detalhe.intervencoesPosAprovacao} após aprovação
              </dd>
            </div>
          </dl>
          <ul className="mand-alvos">
            {m.definicao.escopo.alvos.map((a) => (
              <li key={`${a.pedidoId}:${a.casoId}`}>
                <a href={linkCaso(a.casoId)}>{tituloCasoResolvido(nomes, a.casoId)}</a>
                <span className="meta">
                  {nomePedido(nomes, a.pedidoId)} · para <LinhaContato nomes={nomes} destinatario={a.destinatario} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="mand-efeitos-t">
          <h3 id="mand-efeitos-t">Ações e recibos</h3>
          {!temEfeitos && <p className="meta">Nenhuma ação planejada ainda. Após a aprovação, os efeitos cobertos aparecem aqui.</p>}
          {temEfeitos && (
            <ol className="mand-efeitos">
              {detalhe.intencoes.map((i) => (
                <ItemIntencao key={i.operacaoId} intencao={i} nomes={nomes} />
              ))}
              {(detalhe.vinculos ?? []).map((v) => (
                <ItemVinculo key={`v_${v.operacaoId}`} vinculo={v} />
              ))}
            </ol>
          )}
          {detalhe.efeitos.length > 0 && (
            <>
              <h4 className="mand-sub-t">Capturas no transporte simulado</h4>
              <ol className="mand-efeitos">
                {detalhe.efeitos.map((e) => (
                  <ItemEfeito key={e.efeitoKey} efeito={e} nomes={nomes} />
                ))}
              </ol>
            </>
          )}
        </section>
      </div>

      <div className="mand-fatos inferior">
        <section aria-labelledby="mand-decisoes-t">
          <h3 id="mand-decisoes-t">Decisões do servidor</h3>
          {detalhe.decisoes.length === 0 ? (
            <p className="meta">Sem decisões registradas.</p>
          ) : (
            <ul className="mand-decisoes">
              {detalhe.decisoes.slice(-8).reverse().map((d) => (
                <li key={d.id}>
                  <span className={classeTipoDecisao(d.tipo)}>{rotuloTipoDecisao(d.tipo)}</span>
                  <span>{d.motivos.length > 0 ? d.motivos.map(rotuloMotivoDecisao).join(', ') : 'dentro do mandato'}</span>
                  <time className="meta" dateTime={d.criadoEm}>
                    {formatarMomento(d.criadoEm)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <details className="mand-tec mand-historico">
          <summary className="meta">Identificadores e histórico do mandato</summary>
          <dl className="mand-tec-lista">
            <div>
              <dt>mandato</dt>
              <dd className="mono">{m.mandatoId}</dd>
            </div>
            <div>
              <dt>hash da definição</dt>
              <dd className="mono">{m.hash}</dd>
            </div>
            <div>
              <dt>criado</dt>
              <dd>
                <Tempo iso={m.criadoEm} />
              </dd>
            </div>
          </dl>
          {detalhe.transicoes.length > 0 && (
            <ul className="mand-decisoes">
              {[...detalhe.transicoes].reverse().map((t) => (
                <li key={t.id}>
                  <span>{rotuloTransicao(t.transicao)}</span>
                  <span className="meta">
                    {rotuloEstadoMandato(t.estadoAnterior)} → {rotuloEstadoMandato(t.estadoNovo)} · {rotuloAtor(t.ator)}
                    {t.motivo ? ` · ${rotuloMotivos(t.motivo)}` : ''}
                  </span>
                  <time className="meta" dateTime={t.criadoEm}>
                    {formatarMomento(t.criadoEm)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </article>
  );
}

export function PaginaMandatos() {
  const [itens, setItens] = useState<MandatoDetalhe[]>([]);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<Envio | null>(null);
  const [listas, setListas] = useState<ListasOperacao | null>(null);

  // Rascunho e painéis vivem em estado React: o polling reescreve só `itens`,
  // e seleção, foco e edição sobrevivem a cada atualização do servidor.
  // Proposta manual fica recolhida por padrão (fluxo principal parte da IA).
  const [rascunhoIa] = useState(() => lerUltimoRascunhoMandato());
  const [formAberto, setFormAberto] = useState(false);
  const [credAberto, setCredAberto] = useState(false);
  const [credencial, setCredencial] = useState('');
  const [objetivo, setObjetivo] = useState('Acompanhar status de dois casos sintéticos do mesmo pedido');
  const [horasValidade, setHorasValidade] = useState(4);
  const [maxEfeitos, setMaxEfeitos] = useState(2);
  const [alvos, setAlvos] = useState<AlvoMandato[]>(ALVOS_VAZIOS);
  const formTocado = useRef(false);
  const alvosEditados = useRef(false);
  const sugestaoAplicada = useRef(false);

  const nomes = useMemo<ResolucaoNomes>(
    () => (listas ? montarResolucaoNomes(listas.pedidos, listas.casos, listas.contatos) : RESOLUCAO_VAZIA),
    [listas],
  );

  const carregar = useCallback(async () => {
    try {
      const r = await api<{ mandatos: MandatoDetalhe[] }>('/api/autonomia/mandatos');
      setItens(r.mandatos);
      setErroCarga(null);
      if (r.mandatos.length > 0 && !formTocado.current) setFormAberto(false);
      setSelecionado((atual) => {
        if (atual && r.mandatos.some((m) => m.mandato.mandatoId === atual)) return atual;
        return r.mandatos[0]?.mandato.mandatoId ?? null;
      });
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Falha ao carregar mandatos');
    } finally {
      setCarregando(false);
    }
  }, []);

  const carregarNomes = useCallback(async () => {
    try {
      const [pedidos, r, contatos] = await Promise.all([listarPedidos(), listarCasos(), listarContatos()]);
      setListas({ pedidos, casos: r.casos, contatos });
    } catch {
      // As APIs de apoio falhando não derrubam a página: os identificadores
      // seguem visíveis com fallback curto e honesto.
    }
  }, []);

  useEffect(() => {
    void carregar();
    void carregarNomes();
    const t = window.setInterval(() => void carregar(), 1500);
    return () => window.clearInterval(t);
  }, [carregar, carregarNomes]);

  // Preenche os alvos uma única vez a partir das listas reais; qualquer
  // edição manual vence a sugestão e nunca é sobrescrita pelo polling.
  useEffect(() => {
    if (!listas || alvosEditados.current || sugestaoAplicada.current) return;
    const s = sugerirAlvos(listas.casos, listas.contatos);
    if (s) {
      sugestaoAplicada.current = true;
      setAlvos(s);
    }
  }, [listas]);

  const detalhe = useMemo(() => itens.find((m) => m.mandato.mandatoId === selecionado) ?? itens[0], [itens, selecionado]);

  const alterarAlvo = (indice: number, campo: keyof AlvoMandato, valor: string) => {
    formTocado.current = true;
    alvosEditados.current = true;
    setAlvos((atual) => atual.map((a, i) => (i === indice ? { ...a, [campo]: valor } : a)));
  };

  const criar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (enviando !== null) return;
    setErroAcao(null);
    setAviso(null);
    setEnviando('criar');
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
      limites: { maxEfeitos, maxTentativasPorEfeito: 1, tetoCustoBrl: 25 },
      parada: { pararEmPrimeiroBloqueio: true },
    };
    try {
      const r = await api<MandatoDetalhe>('/api/autonomia/mandatos', { method: 'POST', body: JSON.stringify({ definicao }) });
      setSelecionado(r.mandato.mandatoId);
      setAviso('Proposta registrada. Aprove com a credencial de aprovador para liberar a execução.');
      setFormAberto(false);
      setCredAberto(true);
      await Promise.all([carregar(), carregarNomes()]);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível criar o mandato');
    } finally {
      setEnviando(null);
    }
  };

  const agir = async (acao: TransicaoMandato) => {
    if (!detalhe || enviando !== null) return;
    if (!credencial.trim()) {
      setCredAberto(true);
      setErroAcao('Informe a credencial de aprovador na área de sessão. A interface não substitui a capacidade verificada no servidor.');
      return;
    }
    setEnviando(acao);
    setErroAcao(null);
    setAviso(null);
    try {
      await api<MandatoDetalhe>(`/api/autonomia/mandatos/${detalhe.mandato.mandatoId}/${acao}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${credencial.trim()}` },
        body: JSON.stringify({ versao: detalhe.mandato.versao, ...(acao === 'revogar' ? { motivo: 'decisao_humana' } : {}) }),
      });
      setAviso(AVISO_OK[acao]);
      await carregar();
    } catch (e) {
      setErroAcao(mensagemErroAcao(e));
      if (e instanceof ErroApi && e.status === 409) await carregar();
    } finally {
      setEnviando(null);
    }
  };

  const modo = detalhe?.modoExecucao;
  const avisoModo = avisoModoExecucao(modo);
  const vazio = itens.length === 0;

  const formularioProposta = (
    <form className="mand-form" onSubmit={criar}>
      <label className="mand-campo">
        <span className="meta">Objetivo</span>
        <textarea
          value={objetivo}
          onChange={(e) => {
            formTocado.current = true;
            setObjetivo(e.target.value);
          }}
          rows={3}
          minLength={8}
          maxLength={300}
          required
        />
      </label>
      <div className="mand-duas-col">
        <label className="mand-campo">
          <span className="meta">Validade em horas</span>
          <input
            type="number"
            min={1}
            max={72}
            value={horasValidade}
            onChange={(e) => {
              formTocado.current = true;
              setHorasValidade(Number(e.target.value));
            }}
            required
          />
        </label>
        <label className="mand-campo">
          <span className="meta">Teto de efeitos</span>
          <input
            type="number"
            min={1}
            max={10}
            value={maxEfeitos}
            onChange={(e) => {
              formTocado.current = true;
              setMaxEfeitos(Number(e.target.value));
            }}
            required
          />
        </label>
      </div>
      <fieldset className="mand-escopo-field">
        <legend className="meta">Escopo explícito: dois alvos</legend>
        <div className="mand-alvos-grade">
          {alvos.map((alvo, i) => (
            <div className="mand-alvo" key={i}>
              <span className="meta mand-alvo-rotulo">Alvo {i + 1}</span>
              <label className="mand-campo">
                <span className="meta">Pedido {i + 1}</span>
                <input value={alvo.pedidoId} onChange={(e) => alterarAlvo(i, 'pedidoId', e.target.value)} required />
              </label>
              <label className="mand-campo">
                <span className="meta">Caso {i + 1}</span>
                <input value={alvo.casoId} onChange={(e) => alterarAlvo(i, 'casoId', e.target.value)} required />
              </label>
              <label className="mand-campo">
                <span className="meta">Destinatário controlado {i + 1}</span>
                <input value={alvo.destinatario} onChange={(e) => alterarAlvo(i, 'destinatario', e.target.value)} type="email" required />
              </label>
            </div>
          ))}
        </div>
        <p className="meta">Os destinatários precisam terminar em loopback.test nesta demonstração.</p>
      </fieldset>
      <div className="mand-form-rodape">
        <button className="botao" type="submit" disabled={enviando !== null} aria-busy={enviando === 'criar'}>
          {enviando === 'criar' ? 'Criando…' : 'Criar proposta'}
        </button>
      </div>
    </form>
  );

  const blocoCredencial = (
    <details
      className="mand-cartao mand-recolhivel"
      open={credAberto}
      onToggle={(e) => {
        const aberto = e.currentTarget.open;
        if (aberto !== credAberto) setCredAberto(aberto);
      }}
    >
      <summary>
        <span className="mand-sumario-texto">
          <span className="mand-sumario-t">Credencial de aprovador</span>
          <span className="meta mand-sumario-nota">só nesta aba</span>
        </span>
      </summary>
      <div className="mand-form">
        <label className="mand-campo">
          <span className="meta">Credencial de aprovador</span>
          <input
            value={credencial}
            onChange={(e) => setCredencial(e.target.value)}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="necessária para decidir"
          />
        </label>
        <p className="meta">Fica só na memória desta aba. Recarregar a página apaga o token.</p>
      </div>
    </details>
  );

  const blocoPropostaManual = (
    <details
      className="mand-cartao mand-recolhivel mand-avancado"
      open={formAberto}
      onToggle={(e) => {
        // O evento dispara também quando o open muda por estado
        // (montagem, auto-fechamento): só conta toque quando o DOM
        // diverge do estado que a página decidiu.
        const aberto = e.currentTarget.open;
        if (aberto !== formAberto) {
          formTocado.current = true;
          setFormAberto(aberto);
        }
      }}
    >
      <summary>
        <span className="mand-sumario-texto">
          <span className="mand-sumario-t">Proposta manual (modo avançado)</span>
          <span className="meta mand-sumario-nota">formulário técnico</span>
        </span>
      </summary>
      {formularioProposta}
    </details>
  );

  return (
    <section className="pagina-mandatos" aria-labelledby="titulo-mandatos">
      <header className="mand-cab">
        <div className="mand-cab-texto">
          <h1 id="titulo-mandatos">Mandatos autônomos</h1>
          <p className="meta">
            Aprove uma vez e acompanhe o que o sistema está autorizado a fazer, o que executou e por que parou. O transporte
            desta página é simulado (loopback persistido); nenhum e-mail sai para a rede.
          </p>
        </div>
        {!vazio && (
          <a className="botao-sutil mand-cab-acao" href="#/ia" onClick={abrirPropostaComIa}>
            Propor mandato com a IA
          </a>
        )}
      </header>

      {rascunhoIa?.estado === 'proposto' && (
        <section className="mand-cartao mand-rascunho" aria-labelledby="mand-rascunho-t">
          <div>
            <h2 id="mand-rascunho-t">Proposta em revisão (rascunho não enviado)</h2>
            <p className="meta">
              {rascunhoIa.proposta.nomePedido} · etapa {rascunhoIa.etapa} de 3 · {rascunhoIa.proposta.horasValidade}h · até{' '}
              {rascunhoIa.proposta.maxEfeitos} efeitos · {formatarBrl(rascunhoIa.proposta.tetoCustoBrl)}
            </p>
          </div>
          <a className="botao-sutil" href={`#/ia/${encodeURIComponent(rascunhoIa.pedidoId)}`}>
            Retomar prévia no Assistente IA
          </a>
        </section>
      )}

      {erroCarga && (
        <p className="mand-aviso-erro" role="alert">
          {erroCarga}
        </p>
      )}
      {erroAcao && (
        <p className="mand-aviso-erro" role="alert">
          {erroAcao}
        </p>
      )}
      {avisoModo && (
        <p className="mand-aviso-modo" role="status">
          {avisoModo}
        </p>
      )}

      <div className="mand-grade" data-vazio={vazio ? 'true' : 'false'}>
        {vazio ? (
          <>
            {carregando ? (
              <SkeletonCard linhas={4} rotulo="Carregando mandatos…" />
            ) : (
              <PainelAcompanhamentoVazio />
            )}

            <div className="mand-lateral">
              {blocoCredencial}
              {blocoPropostaManual}
            </div>
          </>
        ) : (
          <>
            <div className="mand-lateral">
              <section className="mand-cartao mand-lista" aria-labelledby="mand-lista-t">
                <h2 id="mand-lista-t">Mandatos</h2>
                <div className="mand-itens">
                  {itens.map((item) => (
                    <button
                      type="button"
                      key={item.mandato.mandatoId}
                      className="mand-item"
                      data-ativo={detalhe?.mandato.mandatoId === item.mandato.mandatoId || undefined}
                      aria-current={detalhe?.mandato.mandatoId === item.mandato.mandatoId ? 'true' : undefined}
                      onClick={() => {
                        setSelecionado(item.mandato.mandatoId);
                        setErroAcao(null);
                        setAviso(null);
                      }}
                    >
                      <span className="mand-item-titulo">{item.mandato.definicao.objetivo}</span>
                      <span className="meta">
                        {rotuloEstadoMandato(item.mandato.estado)} · v{item.mandato.versao} · {item.uso.efeitosReservadosOuIniciados}/
                        {item.mandato.definicao.limites.maxEfeitos} efeitos
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {blocoCredencial}
              {blocoPropostaManual}
            </div>

            {detalhe && (
              <DetalheMandato detalhe={detalhe} nomes={nomes} enviando={enviando} aviso={aviso} aoAgir={(a) => void agir(a)} />
            )}
          </>
        )}
      </div>
    </section>
  );
}
