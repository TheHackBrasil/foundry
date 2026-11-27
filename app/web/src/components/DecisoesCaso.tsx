import { useCallback, useEffect, useState } from 'react';
import { CAMPOS_OPERACIONAIS, conclusaoExigeEvidencia, TIPOS_DECISAO, type AcaoSetor, type CampoOperacional, type DecisaoOperacional, type NovaDecisaoInput, type TipoDecisaoOperacional } from '../../../shared/decisao.ts';
import type { Parte } from '../../../shared/model.ts';
import { formatarMomento, rotuloParte } from '../format.ts';
import {
  concluirAcaoSetor,
  listarDecisoesCaso,
  obterDadosOperacionais,
  registrarCienciaAcao,
  registrarDecisaoCaso,
  vincularComprovanteCaso,
} from '../valor/api.ts';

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
const hashValido = (v: string): boolean => /^[0-9a-f]{64}$/.test(v.trim());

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

function LinhaAcao({
  acao,
  autor,
  exigeEvidencia,
  somenteLeitura,
  aoMudar,
}: {
  acao: AcaoSetor;
  autor: string;
  exigeEvidencia: boolean;
  somenteLeitura: boolean;
  aoMudar: () => void;
}) {
  const [evidencia, setEvidencia] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<'ciencia' | 'conclusao' | null>(null);

  const executar = useCallback(
    async (tipo: 'ciencia' | 'conclusao') => {
      const autorLimpo = autor.trim();
      if (!autorLimpo) {
        setErro('Informe quem registra a ação operacional.');
        return;
      }
      if (tipo === 'conclusao' && exigeEvidencia && !hashValido(evidencia)) {
        setErro('Esta conclusão exige o hash SHA-256 do comprovante em hexadecimal minúsculo.');
        return;
      }
      if (tipo === 'conclusao' && evidencia.trim() && !hashValido(evidencia)) {
        setErro('O hash da evidência precisa ser SHA-256 em hexadecimal minúsculo.');
        return;
      }
      setErro(null);
      setOcupado(tipo);
      try {
        if (tipo === 'ciencia') await registrarCienciaAcao(acao.id, autorLimpo);
        else await concluirAcaoSetor(acao.id, autorLimpo, evidencia.trim() || null);
        aoMudar();
      } catch (e) {
        setErro(mensagemDe(e));
      } finally {
        setOcupado(null);
      }
    },
    [acao.id, autor, evidencia, exigeEvidencia, aoMudar],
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
        {acao.evidenciaHash && <div><dt>Evidência</dt><dd><code>{acao.evidenciaHash}</code></dd></div>}
      </dl>
      {!somenteLeitura && !automatica && (acao.estado === 'pendente' || acao.estado === 'ciente') && (
        <div className="op-acao-controles">
          {acao.estado === 'pendente' && (
            <button type="button" className="botao-sutil" disabled={ocupado !== null} onClick={() => void executar('ciencia')}>
              {ocupado === 'ciencia' ? 'Registrando ciência…' : 'Registrar ciência'}
            </button>
          )}
          <label>
            Hash da evidência{exigeEvidencia ? ' obrigatório' : ' opcional'}
            <input value={evidencia} onChange={(e) => setEvidencia(e.target.value)} inputMode="text" spellCheck={false} placeholder="64 caracteres hexadecimais" />
          </label>
          <button type="button" className="botao-sutil" disabled={ocupado !== null} onClick={() => void executar('conclusao')}>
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
  aoMudar,
}: {
  casoId: string;
  pedidoId: string;
  autorInicial: string;
  somenteLeitura: boolean;
  aoMudar: () => void;
}) {
  const [decisoes, setDecisoes] = useState<DecisaoOperacional[]>([]);
  const [acoes, setAcoes] = useState<AcaoSetor[]>([]);
  const [dados, setDados] = useState<Array<{ campo: CampoOperacional; valor: unknown; fonte: string; autor: string | null; confirmadoEm: string | null }>>([]);
  const [estadoCarga, setEstadoCarga] = useState<'carregando' | 'erro' | 'ok'>('carregando');
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoDecisaoOperacional>('confirmacao_campo');
  const [motivo, setMotivo] = useState('');
  const [autor, setAutor] = useState(autorInicial);
  const [setor, setSetor] = useState<Parte>('transportadora');
  const [prazo, setPrazo] = useState('');
  const [campo, setCampo] = useState<CampoOperacional>('janelaRecebimento');
  const [valor, setValor] = useState('');
  const [evidenciaDecisao, setEvidenciaDecisao] = useState('');
  const [criarAcao, setCriarAcao] = useState(true);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [hashComprovante, setHashComprovante] = useState('');
  const [erroComprovante, setErroComprovante] = useState<string | null>(null);
  const [vinculando, setVinculando] = useState(false);

  const carregar = useCallback(async () => {
    setEstadoCarga('carregando');
    setErroCarga(null);
    const [rDecisoes, rDados] = await Promise.allSettled([listarDecisoesCaso(casoId), obterDadosOperacionais(pedidoId)]);
    if (rDecisoes.status === 'fulfilled') {
      setDecisoes(rDecisoes.value.decisoes);
      setAcoes(rDecisoes.value.acoes);
      setEstadoCarga('ok');
    } else {
      setErroCarga(mensagemDe(rDecisoes.reason));
      setEstadoCarga('erro');
    }
    if (rDados.status === 'fulfilled') setDados(rDados.value.dados);
  }, [casoId, pedidoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const decisaoPorId = new Map(decisoes.map((d) => [d.id, d]));

  const enviarDecisao = useCallback(async () => {
    const autorLimpo = autor.trim();
    if (!autorLimpo || !motivo.trim()) {
      setErroForm('Informe autor e motivo da decisão.');
      return;
    }
    if (tipo === 'confirmacao_campo' && !valor.trim()) {
      setErroForm('Informe o valor confirmado do campo operacional.');
      return;
    }
    if (tipo === 'solicitacao_comprovante' && evidenciaDecisao.trim() && !hashValido(evidenciaDecisao)) {
      setErroForm('A evidência da decisão precisa ser um hash SHA-256 válido.');
      return;
    }
    const input: NovaDecisaoInput = {
      tipo,
      motivo: motivo.trim(),
      autor: autorLimpo,
      setor,
      prazo: isoDeInputLocal(prazo),
      evidencias: evidenciaDecisao.trim() ? [evidenciaDecisao.trim()] : [],
      ...(tipo === 'confirmacao_campo' ? { campoConfirmado: campo, valorConfirmado: valor.trim() } : {}),
      ...(criarAcao ? { acoes: [{ setor, motivo: motivo.trim(), prazo: isoDeInputLocal(prazo) }] } : {}),
    };
    setErroForm(null);
    setEnviando(true);
    try {
      await registrarDecisaoCaso(casoId, input);
      setMotivo('');
      setValor('');
      setEvidenciaDecisao('');
      await carregar();
      aoMudar();
    } catch (e) {
      setErroForm(mensagemDe(e));
    } finally {
      setEnviando(false);
    }
  }, [autor, motivo, tipo, valor, evidenciaDecisao, setor, prazo, campo, criarAcao, casoId, carregar, aoMudar]);

  const vincularComprovante = useCallback(async () => {
    const autorLimpo = autor.trim();
    if (!autorLimpo) {
      setErroComprovante('Informe quem vincula o comprovante.');
      return;
    }
    if (!hashValido(hashComprovante)) {
      setErroComprovante('Use o hash SHA-256 do comprovante em hexadecimal minúsculo. Ciência ou declaração não concluem a entrega.');
      return;
    }
    setErroComprovante(null);
    setVinculando(true);
    try {
      await vincularComprovanteCaso(casoId, autorLimpo, hashComprovante.trim());
      setHashComprovante('');
      await carregar();
      aoMudar();
    } catch (e) {
      setErroComprovante(mensagemDe(e));
    } finally {
      setVinculando(false);
    }
  }, [autor, hashComprovante, casoId, carregar, aoMudar]);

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
                    <strong>{ROTULO_CAMPO_OP[d.campo]}:</strong> {String(d.valor ?? 'desconhecido')} <span className="meta">fonte {d.fonte}{d.autor ? `, confirmada por ${d.autor}` : ''}</span>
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
                  {d.campoConfirmado && <p className="meta">Campo confirmado: {ROTULO_CAMPO_OP[d.campoConfirmado]} = {String(d.valorConfirmado)}</p>}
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
        <p className="meta op-somente-leitura">Este caso pertence ao workspace de exemplos públicos, que é somente leitura. Use um documento da sessão ou a demonstração sintética para registrar decisões.</p>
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
              Prazo opcional
              <input type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
            </label>
          </div>
          {tipo === 'confirmacao_campo' && (
            <div className="op-grade-form">
              <label>
                Campo confirmado
                <select value={campo} onChange={(e) => setCampo(e.target.value as CampoOperacional)}>
                  {CAMPOS_OPERACIONAIS.map((c) => <option key={c} value={c}>{ROTULO_CAMPO_OP[c]}</option>)}
                </select>
              </label>
              <label>
                Valor confirmado
                <input value={valor} onChange={(e) => setValor(e.target.value)} />
              </label>
            </div>
          )}
          <label>
            Motivo visível na trilha
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} />
          </label>
          {tipo === 'solicitacao_comprovante' && (
            <label>
              Hash de evidência já conhecida, opcional
              <input value={evidenciaDecisao} onChange={(e) => setEvidenciaDecisao(e.target.value)} spellCheck={false} />
            </label>
          )}
          <label className="op-check">
            <input type="checkbox" checked={criarAcao} onChange={(e) => setCriarAcao(e.target.checked)} />
            Criar ação operacional para o setor responsável
          </label>
          {erroForm && <p className="op-erro" role="alert">{erroForm}</p>}
          <button type="button" className="botao" disabled={enviando || estadoCarga !== 'ok'} onClick={() => void enviarDecisao()}>
            {enviando ? 'Registrando…' : 'Registrar decisão'}
          </button>

          <div className="op-comprovante">
            <h4>Vincular comprovante válido</h4>
            <p className="meta">A entrega declarada continua com comprovante pendente até receber um hash SHA-256 válido.</p>
            <label>
              Hash SHA-256 do comprovante
              <input value={hashComprovante} onChange={(e) => setHashComprovante(e.target.value)} spellCheck={false} inputMode="text" />
            </label>
            {erroComprovante && <p className="op-erro" role="alert">{erroComprovante}</p>}
            <button type="button" className="botao-sutil" disabled={vinculando} onClick={() => void vincularComprovante()}>
              {vinculando ? 'Vinculando…' : 'Vincular comprovante'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
