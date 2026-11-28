import { useCallback, useEffect, useMemo, useState } from 'react';
import { CAMPOS_OPERACIONAIS, conclusaoExigeEvidencia, TIPOS_DECISAO, type AcaoSetor, type CampoOperacional, type DecisaoOperacional, type NovaDecisaoInput, type TipoDecisaoOperacional } from '../../../shared/decisao.ts';
import type { EstadoEntrega } from '../../../shared/entrega.ts';
import type { Parte, StatusCaso } from '../../../shared/model.ts';
import type { OrigemWorkspace } from '../../../shared/namespaces.ts';
import { formatarMomento, rotuloParte } from '../format.ts';
import {
  concluirAcaoSetor,
  finalizarDecisaoOperacional,
  listarDecisoesCaso,
  listarDocumentosPedido,
  obterDadosOperacionais,
  registrarCienciaAcao,
  registrarDecisaoCaso,
  vincularComprovanteCaso,
  type DocumentoProbatorioApi,
} from '../valor/api.ts';
import {
  descreverDadoOperacional,
  estadoInicialControles,
  montarValorConfirmado,
  rotuloDocumentoSelecionavel,
  type EstadoControlesCampo,
} from '../valor/dadosOperacionais.ts';
import { exibirVinculoComprovante } from './decisoesCasoRegras.ts';
import { textoSituacaoDocumentoProbatorio } from './comprovantePendente.ts';

const SETORES: Parte[] = ['fornecedor', 'transportadora', 'cd', 'fiscal', 'financeiro'];
const ROTULO_TIPO: Record<TipoDecisaoOperacional, string> = {
  confirmacao_campo: 'Confirmar campo operacional',
  pedido_correcao: 'Pedir correção',
  solicitacao_comprovante: 'Solicitar comprovante',
  encaminhamento_responsavel: 'Encaminhar ao responsável',
};
const ROTULO_CAMPO_OP: Record<CampoOperacional, string> = {
  janelaRecebimento: 'Janela de recebimento',
  responsavel: 'Responsável',
  prazoResposta: 'Prazo de resposta',
  tolerancia: 'Tolerância',
};

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

function isoDeInputLocal(v: string): string | null {
  if (!v) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function estadoAcaoRotulo(acao: AcaoSetor): string {
  if (acao.estado === 'pendente') return 'Pendente';
  if (acao.estado === 'ciente') return 'Ciência registrada; conclusão ainda pendente';
  if (acao.estado === 'concluida') return 'Concluída';
  return 'Cancelada';
}

function SeletorDocumento({
  id,
  documentos,
  valor,
  aoMudar,
  somenteProvaEntrega,
  permitirVazio,
}: {
  id: string;
  documentos: DocumentoProbatorioApi[];
  valor: string;
  aoMudar: (hash: string) => void;
  somenteProvaEntrega: boolean;
  permitirVazio: boolean;
}) {
  const opcoes = somenteProvaEntrega ? documentos.filter((d) => d.serveComprovanteEntrega) : documentos;
  if (opcoes.length === 0) {
    return (
      <p className="meta" role="status">
        {somenteProvaEntrega
          ? 'Nenhum documento recebido neste pedido declara a entrega ainda. Quando o canhoto ou documento de entrega entrar pela entrada de arquivos, ele aparece aqui para seleção.'
          : 'Nenhum documento recebido neste pedido ainda.'}
      </p>
    );
  }
  return (
    <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value)}>
      {permitirVazio && <option value="">Sem evidência documental</option>}
      {!permitirVazio && valor === '' && <option value="" disabled>Selecione o documento</option>}
      {opcoes.map((d) => (
        <option key={d.hash} value={d.hash}>{rotuloDocumentoSelecionavel(d)}</option>
      ))}
    </select>
  );
}

function LinhaAcao({
  acao,
  autor,
  exigeEvidencia,
  documentos,
  somenteLeitura,
  aoMudar,
}: {
  acao: AcaoSetor;
  autor: string;
  exigeEvidencia: boolean;
  documentos: DocumentoProbatorioApi[];
  somenteLeitura: boolean;
  aoMudar: () => void;
}) {
  const [evidencia, setEvidencia] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<'ciencia' | 'conclusao' | null>(null);

  const documentoEscolhido = useMemo(() => documentos.find((d) => d.hash === evidencia) ?? null, [documentos, evidencia]);

  const executar = useCallback(
    async (tipo: 'ciencia' | 'conclusao') => {
      const autorLimpo = autor.trim();
      if (!autorLimpo) {
        setErro('Informe quem registra a ação operacional.');
        return;
      }
      if (tipo === 'conclusao' && exigeEvidencia && !documentoEscolhido) {
        setErro('Esta conclusão exige um documento de entrega recebido neste pedido. Selecione o documento na lista.');
        return;
      }
      setErro(null);
      setOcupado(tipo);
      try {
        if (tipo === 'ciencia') await registrarCienciaAcao(acao.id, autorLimpo);
        else await concluirAcaoSetor(acao.id, autorLimpo, evidencia || null);
        aoMudar();
      } catch (e) {
        setErro(mensagemDe(e));
      } finally {
        setOcupado(null);
      }
    },
    [acao.id, autor, evidencia, exigeEvidencia, documentoEscolhido, aoMudar],
  );

  const automatica = acao.autor === 'sistema';
  return (
    <li className="op-acao" data-estado={acao.estado}>
      <div className="op-acao-topo">
        <strong>{rotuloParte(acao.setor)}</strong>
        <span className="pilula-sutil">{estadoAcaoRotulo(acao)}</span>
        {automatica && <span className="pilula-sutil">ação automática</span>}
      </div>
      <p>{acao.motivo}</p>
      <dl className="op-fatos">
        <div><dt>Registrada por</dt><dd>{acao.autor}</dd></div>
        {acao.prazo && <div><dt>Prazo</dt><dd><time dateTime={acao.prazo}>{formatarMomento(acao.prazo)}</time></dd></div>}
        {acao.cienteEm && <div><dt>Ciência</dt><dd>{acao.cientePor ?? 'responsável não informado'} em <time dateTime={acao.cienteEm}>{formatarMomento(acao.cienteEm)}</time></dd></div>}
        {acao.concluidaEm && <div><dt>Conclusão</dt><dd>{acao.concluidoPor ?? 'responsável não informado'} em <time dateTime={acao.concluidaEm}>{formatarMomento(acao.concluidaEm)}</time></dd></div>}
        {acao.evidenciaHash && <div><dt>Evidência</dt><dd>{documentos.find((d) => d.hash === acao.evidenciaHash) ? rotuloDocumentoSelecionavel(documentos.find((d) => d.hash === acao.evidenciaHash)!) : 'documento referenciado na trilha'}</dd></div>}
      </dl>
      {!somenteLeitura && !automatica && (acao.estado === 'pendente' || acao.estado === 'ciente') && (
        <div className="op-acao-controles">
          {acao.estado === 'pendente' && (
            <button type="button" className="botao-sutil" disabled={ocupado !== null} onClick={() => void executar('ciencia')}>
              {ocupado === 'ciencia' ? 'Registrando ciência…' : 'Registrar ciência'}
            </button>
          )}
          <label htmlFor={`evidencia-${acao.id}`}>
            Documento de evidência{exigeEvidencia ? ' (obrigatório: precisa declarar a entrega)' : ' (opcional)'}
          </label>
          <SeletorDocumento
            id={`evidencia-${acao.id}`}
            documentos={documentos}
            valor={evidencia}
            aoMudar={setEvidencia}
            somenteProvaEntrega={exigeEvidencia}
            permitirVazio={!exigeEvidencia}
          />
          {exigeEvidencia && (
            <p className="meta">O servidor verifica se o documento existe neste pedido e se declara a entrega. A validação do conteúdo como prova é sua: formato nenhum comprova veracidade.</p>
          )}
          <button type="button" className="botao-sutil" disabled={ocupado !== null || (exigeEvidencia && !documentoEscolhido)} onClick={() => void executar('conclusao')}>
            {ocupado === 'conclusao' ? 'Concluindo…' : 'Concluir ação'}
          </button>
        </div>
      )}
      {erro && <p className="op-erro" role="alert">{erro}</p>}
    </li>
  );
}

export function DecisoesCaso({
  casoId,
  pedidoId,
  autorInicial,
  somenteLeitura,
  proveniencia,
  statusCaso,
  aoMudar,
}: {
  casoId: string;
  pedidoId: string;
  autorInicial: string;
  somenteLeitura: boolean;
  proveniencia?: OrigemWorkspace;
  statusCaso: StatusCaso;
  aoMudar: () => void;
}) {
  const [decisoes, setDecisoes] = useState<DecisaoOperacional[]>([]);
  const [acoes, setAcoes] = useState<AcaoSetor[]>([]);
  const [entrega, setEntrega] = useState<EstadoEntrega | null>(null);
  const [dados, setDados] = useState<Array<{ campo: CampoOperacional; valor: unknown; fonte: string; autor: string | null; confirmadoEm: string | null }>>([]);
  const [documentos, setDocumentos] = useState<DocumentoProbatorioApi[]>([]);
  const [estadoCarga, setEstadoCarga] = useState<'carregando' | 'erro' | 'ok'>('carregando');
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoDecisaoOperacional>('confirmacao_campo');
  const [motivo, setMotivo] = useState('');
  const [autor, setAutor] = useState(autorInicial);
  const [setor, setSetor] = useState<Parte>('transportadora');
  const [prazo, setPrazo] = useState('');
  const [campo, setCampo] = useState<CampoOperacional>('janelaRecebimento');
  const [controles, setControles] = useState<EstadoControlesCampo>(estadoInicialControles);
  const [evidenciaDecisao, setEvidenciaDecisao] = useState('');
  const [criarAcao, setCriarAcao] = useState(true);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fechandoDecisao, setFechandoDecisao] = useState<string | null>(null);
  const [docComprovante, setDocComprovante] = useState('');
  const [erroComprovante, setErroComprovante] = useState<string | null>(null);
  const [vinculando, setVinculando] = useState(false);
  const [comprovanteVinculadoEm, setComprovanteVinculadoEm] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setEstadoCarga('carregando');
    setErroCarga(null);
    const [rDecisoes, rDados, rDocs] = await Promise.allSettled([listarDecisoesCaso(casoId), obterDadosOperacionais(pedidoId), listarDocumentosPedido(pedidoId)]);
    if (rDecisoes.status === 'fulfilled') {
      setDecisoes(rDecisoes.value.decisoes);
      setAcoes(rDecisoes.value.acoes);
      setEntrega(rDecisoes.value.entrega);
      setEstadoCarga('ok');
    } else {
      setErroCarga(mensagemDe(rDecisoes.reason));
      setEstadoCarga('erro');
    }
    if (rDados.status === 'fulfilled') setDados(rDados.value.dados);
    if (rDocs.status === 'fulfilled') setDocumentos(rDocs.value.documentos);
  }, [casoId, pedidoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const decisaoPorId = new Map(decisoes.map((d) => [d.id, d]));

  const fecharDecisao = useCallback(async (decisaoId: string, destino: 'concluir' | 'cancelar') => {
    const autorLimpo = autor.trim();
    if (!autorLimpo) {
      setErroForm('Informe quem fecha a decisão.');
      return;
    }
    setErroForm(null);
    setFechandoDecisao(decisaoId);
    try {
      await finalizarDecisaoOperacional(decisaoId, destino, autorLimpo);
      await carregar();
      aoMudar();
    } catch (e) {
      setErroForm(mensagemDe(e));
    } finally {
      setFechandoDecisao(null);
    }
  }, [autor, carregar, aoMudar]);

  const enviarDecisao = useCallback(async () => {
    const autorLimpo = autor.trim();
    if (!autorLimpo || !motivo.trim()) {
      setErroForm('Informe autor e motivo da decisão.');
      return;
    }
    let valorConfirmado: unknown;
    if (tipo === 'confirmacao_campo') {
      const montado = montarValorConfirmado(campo, controles);
      if (!montado.ok) {
        setErroForm(montado.erro);
        return;
      }
      valorConfirmado = montado.valor;
    }
    const input: NovaDecisaoInput = {
      tipo,
      motivo: motivo.trim(),
      autor: autorLimpo,
      setor,
      prazo: isoDeInputLocal(prazo),
      evidencias: evidenciaDecisao ? [evidenciaDecisao] : [],
      ...(tipo === 'confirmacao_campo' ? { campoConfirmado: campo, valorConfirmado } : {}),
      ...(criarAcao ? { acoes: [{ setor, motivo: motivo.trim(), prazo: isoDeInputLocal(prazo) }] } : {}),
    };
    setErroForm(null);
    setEnviando(true);
    try {
      await registrarDecisaoCaso(casoId, input);
      setMotivo('');
      setControles(estadoInicialControles);
      setEvidenciaDecisao('');
      await carregar();
      aoMudar();
    } catch (e) {
      setErroForm(mensagemDe(e));
    } finally {
      setEnviando(false);
    }
  }, [autor, motivo, tipo, controles, evidenciaDecisao, setor, prazo, campo, criarAcao, casoId, carregar, aoMudar]);

  const vincularComprovante = useCallback(async () => {
    const autorLimpo = autor.trim();
    if (!autorLimpo) {
      setErroComprovante('Informe quem vincula o comprovante.');
      return;
    }
    if (!docComprovante) {
      setErroComprovante('Selecione o documento de entrega recebido neste pedido. Ciência ou declaração não concluem a entrega.');
      return;
    }
    setErroComprovante(null);
    setVinculando(true);
    try {
      const resposta = await vincularComprovanteCaso(casoId, autorLimpo, docComprovante);
      setEntrega(resposta.entrega);
      if (!resposta.entrega.comprovantePendente) setComprovanteVinculadoEm(casoId);
      setDocComprovante('');
      await carregar();
      aoMudar();
    } catch (e) {
      setErroComprovante(mensagemDe(e));
    } finally {
      setVinculando(false);
    }
  }, [autor, docComprovante, casoId, carregar, aoMudar]);

  const haProvaEntrega = documentos.some((d) => d.serveComprovanteEntrega);
  const documentoProbatorioPendenteVinculo = entrega?.documentoProbatorioPendenteVinculo ?? false;

  return (
    <section className="op-decisoes" aria-labelledby={`decisoes-${casoId}`}>
      <div className="op-sec-titulo">
        <h3 id={`decisoes-${casoId}`}>Decisões e ações operacionais</h3>
        <p className="meta">Ciência registra que alguém viu; só um comprovante válido comprova a entrega.</p>
      </div>

      {estadoCarga === 'carregando' && <p className="meta" role="status"><span className="cmd-spinner" aria-hidden="true" /> Lendo decisões e ações…</p>}
      {estadoCarga === 'erro' && (
        <p className="op-erro" role="alert">
          Não foi possível ler decisões e ações deste caso. {erroCarga}{' '}
          <button type="button" className="botao-sutil" onClick={() => void carregar()}>Tentar de novo</button>
        </p>
      )}

      {estadoCarga === 'ok' && (
        <>
          {dados.length > 0 && (
            <details className="op-dados-operacionais">
              <summary>Dados operacionais conhecidos</summary>
              <ul>
                {dados.map((d) => (
                  <li key={d.campo}>
                    <strong>{ROTULO_CAMPO_OP[d.campo]}:</strong> {descreverDadoOperacional(d.campo, d.valor)} <span className="meta">fonte {d.fonte}{d.autor ? `, confirmada por ${d.autor}` : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {decisoes.length === 0 ? (
            <p className="meta">Nenhuma decisão humana registrada neste caso.</p>
          ) : (
            <ol className="op-decisoes-lista">
              {decisoes.map((d) => (
                <li key={d.id}>
                  <div className="op-acao-topo">
                    <strong>{ROTULO_TIPO[d.tipo]}</strong>
                    <span className="pilula-sutil">{d.estado.replaceAll('_', ' ')}</span>
                  </div>
                  <p>{d.motivo}</p>
                  <p className="meta">
                    {d.autor} · {rotuloParte(d.setor)} · <time dateTime={d.criadoEm}>{formatarMomento(d.criadoEm)}</time>
                    {d.prazo ? ` · prazo ${formatarMomento(d.prazo)}` : ''}
                  </p>
                  {d.campoConfirmado && <p className="meta">Campo confirmado: {ROTULO_CAMPO_OP[d.campoConfirmado]} = {descreverDadoOperacional(d.campoConfirmado, d.valorConfirmado)}</p>}
                  {!somenteLeitura && (d.estado === 'registrada' || d.estado === 'em_andamento') && !acoes.some((a) => a.decisaoId === d.id && (a.estado === 'pendente' || a.estado === 'ciente')) && (
                    <div className="op-acao-controles">
                      <button type="button" className="botao-sutil" disabled={fechandoDecisao !== null} onClick={() => void fecharDecisao(d.id, 'concluir')}>
                        {fechandoDecisao === d.id ? 'Fechando…' : 'Concluir decisão'}
                      </button>
                      {!acoes.some((a) => a.decisaoId === d.id) && (
                        <button type="button" className="botao-sutil" disabled={fechandoDecisao !== null} onClick={() => void fecharDecisao(d.id, 'cancelar')}>
                          Cancelar decisão
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}

          <h4>Ações por setor</h4>
          {acoes.length === 0 ? (
            <p className="meta">Nenhuma ação operacional pendente ou concluída.</p>
          ) : (
            <ul className="op-acoes-lista">
              {acoes.map((a) => (
                <LinhaAcao
                  key={a.id}
                  acao={a}
                  autor={autor}
                  exigeEvidencia={conclusaoExigeEvidencia(decisaoPorId.get(a.decisaoId)?.tipo ?? 'confirmacao_campo')}
                  documentos={documentos}
                  somenteLeitura={somenteLeitura}
                  aoMudar={() => {
                    void carregar();
                    aoMudar();
                  }}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {somenteLeitura ? (
        <p className="meta op-somente-leitura">
          {proveniencia === 'demonstracao'
          ? 'Este caso pertence à demonstração sintética, que é somente leitura. Para registrar decisões reais, envie um documento da operação na sua sessão.'
          : 'Este caso pertence aos exemplos públicos, que são somente leitura. Para registrar decisões reais, envie um documento da operação na sua sessão.'}
        </p>
      ) : (
        <div className="op-form-decisao">
          <h4>Registrar decisão humana</h4>
          <div className="op-grade-form">
            <label>
              Tipo de decisão
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDecisaoOperacional)}>
                {TIPOS_DECISAO.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
              </select>
            </label>
            <label>
              Setor responsável
              <select value={setor} onChange={(e) => setSetor(e.target.value as Parte)}>
                {SETORES.map((s) => <option key={s} value={s}>{rotuloParte(s)}</option>)}
              </select>
            </label>
            <label>
              Autor da decisão
              <input value={autor} onChange={(e) => setAutor(e.target.value)} autoComplete="name" />
            </label>
            <label>
              Prazo da ação (opcional)
              <input type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
            </label>
          </div>
          {tipo === 'confirmacao_campo' && (
            <div className="op-grade-form">
              <label>
                Campo confirmado
                <select
                  value={campo}
                  onChange={(e) => {
                    setCampo(e.target.value as CampoOperacional);
                    setControles(estadoInicialControles);
                  }}
                >
                  {CAMPOS_OPERACIONAIS.map((c) => <option key={c} value={c}>{ROTULO_CAMPO_OP[c]}</option>)}
                </select>
              </label>
              {campo === 'janelaRecebimento' && (
                <>
                  <label>
                    Início da janela de recebimento
                    <input type="datetime-local" value={controles.inicioJanela} onChange={(e) => setControles({ ...controles, inicioJanela: e.target.value })} />
                  </label>
                  <label>
                    Fim da janela de recebimento
                    <input type="datetime-local" value={controles.fimJanela} onChange={(e) => setControles({ ...controles, fimJanela: e.target.value })} />
                  </label>
                </>
              )}
              {campo === 'prazoResposta' && (
                <label>
                  Prazo de resposta operacional (data e hora)
                  <input type="datetime-local" value={controles.prazoResposta} onChange={(e) => setControles({ ...controles, prazoResposta: e.target.value })} />
                </label>
              )}
              {campo === 'tolerancia' && (
                <>
                  <label>
                    Tolerância (quantidade)
                    <input type="number" min={1} inputMode="numeric" value={controles.toleranciaQuantidade} onChange={(e) => setControles({ ...controles, toleranciaQuantidade: e.target.value })} />
                  </label>
                  <label>
                    Unidade da tolerância
                    <select value={controles.toleranciaUnidade} onChange={(e) => setControles({ ...controles, toleranciaUnidade: e.target.value as EstadoControlesCampo['toleranciaUnidade'] })}>
                      <option value="minutos">minutos</option>
                      <option value="horas">horas</option>
                      <option value="dias">dias</option>
                    </select>
                  </label>
                </>
              )}
              {campo === 'responsavel' && (
                <label>
                  Nome do responsável operacional
                  <input value={controles.responsavel} onChange={(e) => setControles({ ...controles, responsavel: e.target.value })} />
                </label>
              )}
            </div>
          )}
          <label>
            Motivo visível na trilha
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} />
          </label>
          {tipo === 'solicitacao_comprovante' && (
            <>
              <label htmlFor={`evidencia-decisao-${casoId}`}>Documento de evidência já conhecido (opcional)</label>
              <SeletorDocumento
                id={`evidencia-decisao-${casoId}`}
                documentos={documentos}
                valor={evidenciaDecisao}
                aoMudar={setEvidenciaDecisao}
                somenteProvaEntrega={false}
                permitirVazio
              />
            </>
          )}
          <label className="op-check">
            <input type="checkbox" checked={criarAcao} onChange={(e) => setCriarAcao(e.target.checked)} />
            Criar ação operacional para o setor responsável
          </label>
          {erroForm && <p className="op-erro" role="alert">{erroForm}</p>}
          <button type="button" className="botao" disabled={enviando || estadoCarga !== 'ok'} onClick={() => void enviarDecisao()}>
            {enviando ? 'Registrando…' : 'Registrar decisão'}
          </button>

          {exibirVinculoComprovante(statusCaso, comprovanteVinculadoEm === casoId, entrega?.comprovada === true) && (
            <div className="op-comprovante">
              <h4>Vincular comprovante válido</h4>
              <p className="meta">
                {textoSituacaoDocumentoProbatorio(documentoProbatorioPendenteVinculo)}{' '}
                O servidor confere se o documento existe neste pedido e declara a entrega; a validação do conteúdo como prova é humana.
              </p>
              {haProvaEntrega ? (
                <>
                  <label htmlFor={`comprovante-${casoId}`}>Documento de entrega recebido neste pedido</label>
                  <SeletorDocumento
                    id={`comprovante-${casoId}`}
                    documentos={documentos}
                    valor={docComprovante}
                    aoMudar={setDocComprovante}
                    somenteProvaEntrega
                    permitirVazio={false}
                  />
                  {erroComprovante && <p className="op-erro" role="alert">{erroComprovante}</p>}
                  <button type="button" className="botao-sutil" disabled={vinculando || !docComprovante} onClick={() => void vincularComprovante()}>
                    {vinculando ? 'Vinculando…' : 'Validar e vincular comprovante'}
                  </button>
                </>
              ) : (
                <p className="meta" role="status">Nenhum documento recebido neste pedido declara a entrega ainda. Quando o canhoto ou documento de entrega entrar pela entrada de arquivos, ele aparece aqui para validação.</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
