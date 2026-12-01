import { useEffect, useId, useRef, useState } from 'react';
import { ErroApi, notificarLimiteDemo } from '../../api.ts';
import {
  destinatarioDeDemonstracao,
  rotuloCanalMandato,
  rotuloMotivos,
  type MandatoDetalhe,
} from '../../mandatoAutonomia.ts';
import { guardarRascunhoMandato, lerRascunhoMandato, limparRascunhoMandato } from '../../mandatoRascunho.ts';
import { codigoCurtoPedido } from '../assistente/conversaUtils.ts';
import { IconeErro, IconeOk, IconeSeta } from '../icones.tsx';

export interface PropostaMandatoAlvo {
  pedidoId: string;
  casoId: string;
  tituloCaso: string;
  destinatario: string;
}

export interface PropostaMandatoDados {
  pedidoId: string;
  nomePedido: string;
  objetivo: string;
  alvos: readonly PropostaMandatoAlvo[];
  horasValidade: number;
  maxEfeitos: number;
  tetoCustoBrl: number;
  somenteLeitura: boolean;
  notaEscopo?: string | null;
}

export type EstadoPropostaMandato =
  | 'proposto'
  | 'criado_pendente_aprovacao'
  | 'aprovado'
  | 'recusado';

export type EtapaWizardMandato = 1 | 2 | 3;

export const proximaEtapaWizard = (etapa: EtapaWizardMandato): EtapaWizardMandato =>
  etapa === 1 ? 2 : 3;

export const etapaAnteriorWizard = (etapa: EtapaWizardMandato): EtapaWizardMandato =>
  etapa === 3 ? 2 : 1;

export interface BlocoPropostaMandatoProps {
  proposta: PropostaMandatoDados;
  estadoInicial?: EstadoPropostaMandato;
  detalheInicial?: MandatoDetalhe | null;
  credencialInicial?: string;
  aoAnunciar?: (texto: string) => void;
  aoRecusar?: () => void;
}

const VIGENCIAS_RAPIDAS = [4, 12, 24, 48] as const;

async function enviarJsonMandato<T>(url: string, init: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  } catch {
    throw new ErroApi('Sem conexão com o servidor.', 0);
  }
  const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) {
    const erroBruto = typeof corpo['erro'] === 'string' ? corpo['erro'].trim() : '';
    const codigoMotivo = typeof corpo['motivo'] === 'string' ? corpo['motivo'].trim() : '';
    const base = resposta.status === 429 ? notificarLimiteDemo(erroBruto) : erroBruto || `Falha HTTP ${resposta.status}`;
    const motivoLegivel = codigoMotivo ? rotuloMotivos(codigoMotivo) : '';
    const mensagem = motivoLegivel && !base.toLowerCase().includes(motivoLegivel.toLowerCase())
      ? `${base} (${motivoLegivel})`
      : base;
    throw new ErroApi(mensagem, resposta.status, codigoMotivo || undefined);
  }
  return corpo as T;
}

function mensagemErroMandato(err: unknown): string {
  if (err instanceof ErroApi) {
    if (err.codigo === 'seed_somente_leitura' || err.status === 403) {
      return 'O workspace de exemplo é somente leitura. Envie documentos na sua sessão para registrar e aprovar um mandato.';
    }
    if (err.status === 401) return 'Credencial de aprovador ausente ou inválida. Confira o token e tente novamente.';
    if (err.status === 409) return 'O mandato mudou antes da sua aprovação. Acompanhe o estado atual na página Mandatos.';
    return err.message;
  }
  return err instanceof Error ? err.message : 'Não foi possível concluir a operação do mandato.';
}

const formatarMoedaBrl = (valor: number): string => `R$ ${valor.toFixed(2).replace('.', ',')}`;
const casoCurto = (casoId: string): string => casoId.length <= 10 ? casoId : `…${casoId.slice(-6)}`;

export function BlocoPropostaMandato({
  proposta,
  estadoInicial = 'proposto',
  detalheInicial = null,
  credencialInicial = '',
  aoAnunciar,
  aoRecusar,
}: BlocoPropostaMandatoProps) {
  const tituloId = useId();
  const objId = useId();
  const efeitosId = useId();
  const tetoId = useId();
  const credId = useId();
  const credInputRef = useRef<HTMLInputElement>(null);

  const rascunhoLidoRef = useRef(false);
  const rascunhoInicialRef = useRef<ReturnType<typeof lerRascunhoMandato>>(null);
  if (!rascunhoLidoRef.current) {
    rascunhoLidoRef.current = true;
    rascunhoInicialRef.current = lerRascunhoMandato(proposta.pedidoId);
  }
  const rascunhoInicial = rascunhoInicialRef.current;

  const [estado, setEstado] = useState<EstadoPropostaMandato>(rascunhoInicial?.estado ?? estadoInicial);
  const [etapa, setEtapa] = useState<EtapaWizardMandato>(rascunhoInicial?.etapa ?? (estadoInicial === 'proposto' ? 1 : 3));
  const [detalhe, setDetalhe] = useState<MandatoDetalhe | null>(rascunhoInicial?.detalhe ?? detalheInicial);
  const [objetivo, setObjetivo] = useState(rascunhoInicial?.proposta.objetivo ?? proposta.objetivo);
  const [horasValidade, setHorasValidade] = useState(rascunhoInicial?.proposta.horasValidade ?? proposta.horasValidade);
  const [maxEfeitos, setMaxEfeitos] = useState(rascunhoInicial?.proposta.maxEfeitos ?? proposta.maxEfeitos);
  const [tetoCustoBrl, setTetoCustoBrl] = useState(rascunhoInicial?.proposta.tetoCustoBrl ?? proposta.tetoCustoBrl);
  const [alvos, setAlvos] = useState<PropostaMandatoAlvo[]>(() => (rascunhoInicial?.proposta.alvos ?? proposta.alvos).map((a) => ({ ...a })));
  const [credencial, setCredencial] = useState(credencialInicial);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const pedidoCodigo = codigoCurtoPedido(proposta.pedidoId);
  const temCredencial = credencial.trim().length > 0;

  useEffect(() => {
    if (estado === 'aprovado' || estado === 'recusado') return;
    guardarRascunhoMandato({
      pedidoId: proposta.pedidoId,
      proposta: { ...proposta, objetivo, horasValidade, maxEfeitos, tetoCustoBrl, alvos },
      etapa,
      estado,
      detalhe,
    });
  }, [proposta, objetivo, horasValidade, maxEfeitos, tetoCustoBrl, alvos, etapa, estado, detalhe]);

  function atualizarDestinatario(idx: number, valor: string) {
    setAlvos((prev) => prev.map((a, i) => (i === idx ? { ...a, destinatario: valor } : a)));
  }

  function validarEscopo(): string | null {
    if (objetivo.trim().length < 8 || objetivo.trim().length > 300) return 'O objetivo do mandato deve ter entre 8 e 300 caracteres.';
    if (alvos.length === 0) return 'É necessário pelo menos um alvo no escopo do mandato.';
    for (const a of alvos) {
      if (!a.pedidoId.trim() || !a.casoId.trim()) return 'Todos os alvos precisam de pedido e caso preenchidos.';
      const dest = a.destinatario.trim().toLowerCase();
      if (!dest || !destinatarioDeDemonstracao(dest)) return 'Use um destinatário controlado (@loopback.test ou @example.test).';
    }
    return null;
  }

  function validarLimites(): string | null {
    if (!Number.isInteger(horasValidade) || horasValidade < 1 || horasValidade > 72) return 'A vigência deve ficar entre 1 e 72 horas.';
    if (!Number.isInteger(maxEfeitos) || maxEfeitos < 1 || maxEfeitos > 100) return 'O máximo de efeitos deve ficar entre 1 e 100.';
    if (!Number.isFinite(tetoCustoBrl) || tetoCustoBrl <= 0 || tetoCustoBrl > 500) return 'O teto deve ficar entre R$ 0,01 e R$ 500,00.';
    return null;
  }

  function continuar() {
    const problema = etapa === 1 ? validarEscopo() : validarLimites();
    if (problema) {
      setErro(problema);
      return;
    }
    setErro(null);
    setEtapa(proximaEtapaWizard(etapa));
  }

  function voltar() {
    setErro(null);
    setEtapa(etapaAnteriorWizard(etapa));
  }

  async function criarEAprovarSePossivel() {
    if (enviando) return;
    const problema = validarEscopo() ?? validarLimites();
    if (problema) {
      setErro(problema);
      setEtapa(validarEscopo() ? 1 : 2);
      return;
    }

    setEnviando(true);
    setErro(null);
    setAviso(null);
    const iniciaEm = new Date().toISOString();
    const expiraEm = new Date(Date.now() + horasValidade * 60 * 60 * 1000).toISOString();
    const alvosLimpos = alvos.map((a) => ({
      pedidoId: a.pedidoId.trim(),
      casoId: a.casoId.trim(),
      destinatario: a.destinatario.trim().toLowerCase(),
    }));
    const definicao = {
      objetivo: objetivo.trim(),
      escopo: {
        pedidos: [...new Set(alvosLimpos.map((a) => a.pedidoId))],
        casos: [...new Set(alvosLimpos.map((a) => a.casoId))],
        destinatarios: [...new Set(alvosLimpos.map((a) => a.destinatario))],
        alvos: alvosLimpos,
      },
      acoes: ['solicitar_status'],
      canais: ['email_loopback'],
      regraDestinatarios: { tipo: 'destinatarios_explicitos' },
      vigencia: { iniciaEm, expiraEm },
      limites: { maxEfeitos, maxTentativasPorEfeito: 1, tetoCustoBrl: Number(tetoCustoBrl.toFixed(2)) },
      parada: { pararEmPrimeiroBloqueio: true },
    };

    try {
      const criado = await enviarJsonMandato<MandatoDetalhe>('/api/autonomia/mandatos', {
        method: 'POST',
        body: JSON.stringify({ definicao }),
      });
      setDetalhe(criado);
      const token = credencial.trim();
      if (!token) {
        setEstado('criado_pendente_aprovacao');
        const msg = 'Proposta registrada no servidor, ainda sem aprovação. Informe a credencial ou acompanhe em Mandatos.';
        setAviso(msg);
        aoAnunciar?.(msg);
        window.requestAnimationFrame(() => credInputRef.current?.focus());
        return;
      }
      try {
        const aprovado = await enviarJsonMandato<MandatoDetalhe>(
          `/api/autonomia/mandatos/${encodeURIComponent(criado.mandato.mandatoId)}/aprovar`,
          { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ versao: criado.mandato.versao }) },
        );
        setDetalhe(aprovado);
        setEstado('aprovado');
        limparRascunhoMandato(proposta.pedidoId);
        const msg = 'Mandato aprovado pelo servidor. As ações cobertas seguem em execução controlada.';
        setAviso(msg);
        aoAnunciar?.(msg);
      } catch (errAprovar) {
        setEstado('criado_pendente_aprovacao');
        const msg = mensagemErroMandato(errAprovar);
        setErro(`Proposta registrada, mas a aprovação foi recusada: ${msg}`);
        aoAnunciar?.(msg);
        window.requestAnimationFrame(() => credInputRef.current?.focus());
      }
    } catch (errCriar) {
      const msg = mensagemErroMandato(errCriar);
      setErro(msg);
      aoAnunciar?.(msg);
    } finally {
      setEnviando(false);
    }
  }

  async function aprovarMandatoRegistrado() {
    if (enviando || !detalhe) return;
    const token = credencial.trim();
    if (!token) {
      setErro('Informe a credencial de aprovador para liberar a execução no servidor.');
      credInputRef.current?.focus();
      return;
    }
    setEnviando(true);
    setErro(null);
    setAviso(null);
    try {
      const aprovado = await enviarJsonMandato<MandatoDetalhe>(
        `/api/autonomia/mandatos/${encodeURIComponent(detalhe.mandato.mandatoId)}/aprovar`,
        { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ versao: detalhe.mandato.versao }) },
      );
      setDetalhe(aprovado);
      setEstado('aprovado');
      limparRascunhoMandato(proposta.pedidoId);
      const msg = 'Mandato aprovado pelo servidor. As ações cobertas seguem em execução controlada.';
      setAviso(msg);
      aoAnunciar?.(msg);
    } catch (errAprovar) {
      const msg = mensagemErroMandato(errAprovar);
      setErro(msg);
      aoAnunciar?.(msg);
    } finally {
      setEnviando(false);
    }
  }

  function recusarProposta() {
    if (enviando) return;
    setEstado('recusado');
    limparRascunhoMandato(proposta.pedidoId);
    setErro(null);
    setAviso(null);
    aoRecusar?.();
    aoAnunciar?.('Proposta de mandato recusada. Nenhum mandato foi gravado.');
  }

  function reabrirProposta() {
    setEstado(detalhe ? 'criado_pendente_aprovacao' : 'proposto');
    setEtapa(detalhe ? 3 : 1);
    setErro(null);
    setAviso(null);
  }

  const seloEstado = estado === 'aprovado'
    ? { classe: 'pilula-ok', texto: 'Mandato aprovado' }
    : estado === 'criado_pendente_aprovacao'
      ? { classe: 'pilula-neutra', texto: 'Aguarda aprovação' }
      : estado === 'recusado'
        ? { classe: 'pilula-sutil', texto: 'Proposta recusada' }
        : { classe: 'pilula-neutra', texto: 'Em revisão' };

  const notaHonesta = proposta.somenteLeitura
    ? 'Pedido de demonstração em workspace somente leitura: o servidor pode recusar gravação até você ingerir documentos na sua sessão.'
    : proposta.notaEscopo ?? null;

  const preview = (
    <dl className="ia-mandato-overview">
      <div className="ia-mandato-overview-largo"><dt>Objetivo</dt><dd>{objetivo}</dd></div>
      <div className="ia-mandato-overview-largo">
        <dt>Alvos</dt>
        <dd>
          <ul className="ia-mandato-alvos">
            {alvos.map((alvo, idx) => (
              <li key={`${alvo.casoId}-${idx}`}>
                <strong>{alvo.tituloCaso}</strong>
                <span>{alvo.destinatario || 'sem destinatário'} · caso <span className="mono">{casoCurto(alvo.casoId)}</span></span>
              </li>
            ))}
          </ul>
        </dd>
      </div>
      <div><dt>Ação coberta</dt><dd>Solicitar status</dd></div>
      <div><dt>Canal</dt><dd>{rotuloCanalMandato('email_loopback')}</dd></div>
      <div><dt>Vigência</dt><dd className="num">{horasValidade} {horasValidade === 1 ? 'hora' : 'horas'}</dd></div>
      <div><dt>Teto</dt><dd className="num">até {maxEfeitos} efeitos · {formatarMoedaBrl(tetoCustoBrl)}</dd></div>
      <div className="ia-mandato-overview-largo"><dt>Aprovação</dt><dd>{temCredencial ? 'credencial informada para aprovar agora' : 'sem credencial; registra para aprovação posterior'}</dd></div>
    </dl>
  );

  return (
    <section className="ia-mandato-card" aria-labelledby={tituloId} data-estado={estado}>
      <header className="ia-mandato-cab">
        <div className="ia-mandato-cab-titulo">
          <div>
            <h3 id={tituloId}>Proposta de mandato autônomo</h3>
            <p className="ia-mandato-sub">{proposta.nomePedido} · pedido <span className="mono">{pedidoCodigo}</span></p>
          </div>
        </div>
        <span className={seloEstado.classe}>{seloEstado.texto}</span>
      </header>

      {notaHonesta && estado !== 'recusado' && estado !== 'aprovado' && <p className="ia-mandato-nota" role="note">{notaHonesta}</p>}

      {estado === 'proposto' ? (
        <div className="ia-mandato-wizard">
          <div className="ia-mandato-etapas" aria-label={`Etapa ${etapa} de 3`}>
            <span className="num">Etapa {etapa} de 3</span>
            <span>{etapa === 1 ? 'Escopo e alvo' : etapa === 2 ? 'Limites e aprovação' : 'Prévia final'}</span>
          </div>

          {etapa === 1 && (
            <div className="ia-mandato-etapa">
              <label className="ia-mandato-campo" htmlFor={objId}>
                <span>Objetivo</span>
                <textarea id={objId} rows={2} minLength={8} maxLength={300} value={objetivo} onChange={(e) => setObjetivo(e.target.value)} />
              </label>
              <div className="ia-mandato-alvos-edicao">
                {alvos.map((alvo, idx) => (
                  <div key={`${alvo.casoId}-${idx}`} className="ia-mandato-alvo-edit">
                    <div className="ia-mandato-alvo-resumo">
                      <strong>{alvo.tituloCaso}</strong>
                      <span className="meta">caso <span className="mono">{casoCurto(alvo.casoId)}</span></span>
                    </div>
                    <label className="ia-mandato-campo">
                      <span>Destinatário controlado</span>
                      <input type="email" placeholder="contato@loopback.test" value={alvo.destinatario} onChange={(e) => atualizarDestinatario(idx, e.target.value)} />
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}

          {etapa === 2 && (
            <div className="ia-mandato-etapa">
              <div className="ia-mandato-campo">
                <span>Vigência</span>
                <div className="ia-mandato-chips" role="group" aria-label="Vigência em horas">
                  {VIGENCIAS_RAPIDAS.map((h) => (
                    <button key={h} type="button" aria-pressed={horasValidade === h} onClick={() => setHorasValidade(h)}>{h}h</button>
                  ))}
                </div>
              </div>
              <div className="ia-mandato-limites">
                <label className="ia-mandato-campo" htmlFor={efeitosId}><span>Máximo de efeitos</span><input id={efeitosId} type="number" min={1} max={100} value={maxEfeitos} onChange={(e) => setMaxEfeitos(Number(e.target.value))} /></label>
                <label className="ia-mandato-campo" htmlFor={tetoId}><span>Teto (R$)</span><input id={tetoId} type="number" min={0.5} max={500} step={0.5} value={tetoCustoBrl} onChange={(e) => setTetoCustoBrl(Number(e.target.value))} /></label>
              </div>
              <label className="ia-mandato-campo" htmlFor={credId}>
                <span>Credencial de aprovador <em>opcional</em></span>
                <input ref={credInputRef} id={credId} type="password" autoComplete="off" placeholder="Token Bearer do aprovador" value={credencial} onChange={(e) => setCredencial(e.target.value)} />
              </label>
            </div>
          )}

          {etapa === 3 && <div className="ia-mandato-etapa ia-mandato-preview">{preview}</div>}
        </div>
      ) : (
        <div className="ia-mandato-preview">{preview}</div>
      )}

      {estado === 'criado_pendente_aprovacao' && (
        <label className="ia-mandato-campo ia-mandato-cred-inline" htmlFor={credId}>
          <span>Credencial de aprovador</span>
          <input ref={credInputRef} id={credId} type="password" autoComplete="off" placeholder="Token Bearer do aprovador" value={credencial} onChange={(e) => setCredencial(e.target.value)} />
        </label>
      )}

      {erro && <div className="ia-mandato-alerta" role="alert"><IconeErro /><span>{erro}</span></div>}
      {aviso && <div className="ia-mandato-aviso" role="status"><IconeOk /><span>{aviso}</span></div>}
      {estado === 'recusado' && <p className="ia-mandato-recusado-msg">Proposta recusada pelo operador. Nenhum mandato foi gravado ou enviado.</p>}

      <footer className="ia-mandato-acoes">
        {estado === 'proposto' && (
          <>
            {etapa > 1 && <button type="button" className="botao-sutil" disabled={enviando} onClick={voltar}>{etapa === 3 ? 'Voltar e editar' : 'Voltar'}</button>}
            {etapa < 3 ? (
              <button type="button" className="ia-mandato-btn-primario" onClick={continuar}>{etapa === 1 ? 'Continuar' : 'Ver prévia'}</button>
            ) : (
              <button type="button" className="ia-mandato-btn-primario" disabled={enviando} onClick={() => void criarEAprovarSePossivel()}>
                {enviando ? (temCredencial ? 'Aprovando mandato…' : 'Registrando proposta…') : (temCredencial ? 'Aprovar mandato' : 'Registrar proposta')}
              </button>
            )}
            <button type="button" className="botao-sutil" disabled={enviando} onClick={recusarProposta}>Recusar</button>
          </>
        )}
        {estado === 'criado_pendente_aprovacao' && (
          <>
            <button type="button" className="ia-mandato-btn-primario" disabled={enviando} onClick={() => void aprovarMandatoRegistrado()}>{enviando ? 'Aprovando…' : 'Aprovar agora'}</button>
            <a href="#/mandatos" className="botao-sutil ia-mandato-link"><span>Acompanhar em Mandatos</span><IconeSeta /></a>
          </>
        )}
        {estado === 'aprovado' && (
          <div className="ia-mandato-aprovado-rodape">
            {detalhe && <span className="ia-mandato-id mono">{detalhe.mandato.mandatoId} · v{detalhe.mandato.versao}</span>}
            <a href="#/mandatos" className="ia-mandato-btn-primario ia-mandato-link"><span>Acompanhar em Mandatos</span><IconeSeta /></a>
          </div>
        )}
        {estado === 'recusado' && <button type="button" className="botao-sutil" onClick={reabrirProposta}>Reabrir proposta</button>}
      </footer>
    </section>
  );
}
