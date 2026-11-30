import { useId, useRef, useState } from 'react';
import { ErroApi, notificarLimiteDemo } from '../../api.ts';
import {
  destinatarioDeDemonstracao,
  rotuloAcaoCoberta,
  rotuloCanalMandato,
  rotuloMotivos,
  type MandatoDetalhe,
} from '../../mandatoAutonomia.ts';
import { codigoCurtoPedido } from '../assistente/conversaUtils.ts';
import { IconeErro, IconeMandato, IconeOk, IconeSeta } from '../icones.tsx';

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

export interface BlocoPropostaMandatoProps {
  proposta: PropostaMandatoDados;
  estadoInicial?: EstadoPropostaMandato;
  detalheInicial?: MandatoDetalhe | null;
  credencialInicial?: string;
  aoAnunciar?: (texto: string) => void;
  aoRecusar?: () => void;
}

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
    const base =
      resposta.status === 429
        ? notificarLimiteDemo(erroBruto)
        : erroBruto || `Falha HTTP ${resposta.status}`;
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
    if (err.status === 401) {
      return 'Credencial de aprovador ausente ou inválida. Confira o token e tente novamente.';
    }
    if (err.status === 409) {
      return 'O mandato mudou antes da sua aprovação. Acompanhe o estado atual na página Mandatos.';
    }
    return err.message;
  }
  return err instanceof Error ? err.message : 'Não foi possível concluir a operação do mandato.';
}

function formatarMoedaBrl(valor: number): string {
  return `R$ ${valor.toFixed(2).replace('.', ',')}`;
}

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
  const horasId = useId();
  const efeitosId = useId();
  const tetoId = useId();
  const credId = useId();
  const credInputRef = useRef<HTMLInputElement>(null);

  const [estado, setEstado] = useState<EstadoPropostaMandato>(estadoInicial);
  const [detalhe, setDetalhe] = useState<MandatoDetalhe | null>(detalheInicial);
  const [objetivo, setObjetivo] = useState(proposta.objetivo);
  const [horasValidade, setHorasValidade] = useState(proposta.horasValidade);
  const [maxEfeitos, setMaxEfeitos] = useState(proposta.maxEfeitos);
  const [tetoCustoBrl, setTetoCustoBrl] = useState(proposta.tetoCustoBrl);
  const [alvos, setAlvos] = useState<PropostaMandatoAlvo[]>(() =>
    proposta.alvos.map((a) => ({ ...a })),
  );
  const [credencial, setCredencial] = useState(credencialInicial);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const pedidoCodigo = codigoCurtoPedido(proposta.pedidoId);
  const temCredencial = credencial.trim().length > 0;

  function atualizarAlvo(idx: number, campo: 'casoId' | 'destinatario', valor: string) {
    setAlvos((prev) => prev.map((a, i) => (i === idx ? { ...a, [campo]: valor } : a)));
  }

  function validarAntesDeEnviar(): string | null {
    if (objetivo.trim().length < 8 || objetivo.trim().length > 300) {
      return 'O objetivo do mandato deve ter entre 8 e 300 caracteres.';
    }
    if (!Number.isInteger(horasValidade) || horasValidade < 1 || horasValidade > 72) {
      return 'A vigência deve ficar entre 1 e 72 horas.';
    }
    if (!Number.isInteger(maxEfeitos) || maxEfeitos < 1 || maxEfeitos > 100) {
      return 'O teto de efeitos deve ficar entre 1 e 100.';
    }
    if (!Number.isFinite(tetoCustoBrl) || tetoCustoBrl <= 0 || tetoCustoBrl > 500) {
      return 'O teto de custo deve ficar entre R$ 0,01 e R$ 500,00.';
    }
    if (alvos.length === 0) {
      return 'É necessário pelo menos um alvo no escopo do mandato.';
    }
    for (const a of alvos) {
      if (!a.pedidoId.trim() || !a.casoId.trim()) {
        return 'Todos os alvos precisam de pedido e caso preenchidos.';
      }
      const dest = a.destinatario.trim().toLowerCase();
      if (!dest || !destinatarioDeDemonstracao(dest)) {
        return 'O canal simulado exige destinatário controlado (@loopback.test ou @example.test).';
      }
    }
    return null;
  }

  async function criarEAprovarSePossivel() {
    if (enviando) return;
    const problema = validarAntesDeEnviar();
    if (problema) {
      setErro(problema);
      return;
    }

    setEnviando(true);
    setErro(null);
    setAviso(null);

    const iniciaEm = new Date().toISOString();
    const expiraEm = new Date(Date.now() + horasValidade * 3_600_000).toISOString();
    const alvosLimpos = alvos.map((a) => ({
      pedidoId: a.pedidoId.trim(),
      casoId: a.casoId.trim(),
      destinatario: a.destinatario.trim().toLowerCase(),
    }));
    const definicao = {
      versaoSchema: 1,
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
      limites: {
        maxEfeitos,
        maxTentativasPorEfeito: 1,
        tetoCustoBrl: Number(tetoCustoBrl.toFixed(2)),
      },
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
        const msg =
          'Proposta registrada no servidor (ainda sem aprovação). Informe a credencial de aprovador abaixo para aprovar agora ou acompanhe em Mandatos.';
        setAviso(msg);
        aoAnunciar?.(msg);
        window.requestAnimationFrame(() => credInputRef.current?.focus());
        return;
      }

      try {
        const aprovado = await enviarJsonMandato<MandatoDetalhe>(
          `/api/autonomia/mandatos/${encodeURIComponent(criado.mandato.mandatoId)}/aprovar`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${token}` },
            body: JSON.stringify({ versao: criado.mandato.versao }),
          },
        );
        setDetalhe(aprovado);
        setEstado('aprovado');
        const msg = 'Mandato aprovado pelo servidor. As ações cobertas seguem em execução controlada.';
        setAviso(msg);
        aoAnunciar?.(msg);
      } catch (errAprovar) {
        setEstado('criado_pendente_aprovacao');
        const msg = mensagemErroMandato(errAprovar);
        setErro(
          `Proposta registrada, mas a aprovação foi recusada: ${msg}`,
        );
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
        {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify({ versao: detalhe.mandato.versao }),
        },
      );
      setDetalhe(aprovado);
      setEstado('aprovado');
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
    setErro(null);
    setAviso(null);
    aoRecusar?.();
    aoAnunciar?.('Proposta de mandato recusada. Nenhum mandato foi gravado.');
  }

  function reabrirProposta() {
    setEstado(detalhe ? 'criado_pendente_aprovacao' : 'proposto');
    setErro(null);
    setAviso(null);
  }

  const seloEstado = (() => {
    switch (estado) {
      case 'aprovado':
        return { classe: 'pilula-ok', texto: 'Mandato aprovado' };
      case 'criado_pendente_aprovacao':
        return { classe: 'pilula-warn', texto: 'Proposta registrada · aguarda aprovação' };
      case 'recusado':
        return { classe: 'pilula-sutil', texto: 'Proposta recusada' };
      default:
        return { classe: 'pilula-coord', texto: 'Pronto para revisão' };
    }
  })();

  const notaHonesta = proposta.somenteLeitura
    ? 'Pedido de exemplo da demonstração: se você ainda estiver no workspace de exemplo (somente leitura), o servidor recusa gravar ou aprovar mandatos até o envio de documentos na sua sessão.'
    : proposta.notaEscopo ?? null;

  return (
    <section
      className="ia-mandato-card"
      aria-labelledby={tituloId}
      data-estado={estado}
    >
      <header className="ia-mandato-cab">
        <div className="ia-mandato-cab-titulo">
          <span className="ia-mandato-icone" aria-hidden="true">
            <IconeMandato />
          </span>
          <div>
            <h3 id={tituloId}>Proposta de mandato autônomo</h3>
            <p className="ia-mandato-sub">
              {proposta.nomePedido} · pedido <span className="mono">{pedidoCodigo}</span>
            </p>
          </div>
        </div>
        <span className={seloEstado.classe}>{seloEstado.texto}</span>
      </header>

      {notaHonesta && estado !== 'recusado' && estado !== 'aprovado' && (
        <p className="ia-mandato-nota" role="note">
          {notaHonesta}
        </p>
      )}

      <dl className="ia-mandato-dl">
        <div className="ia-mandato-dl-linha ia-mandato-dl-largo">
          <dt>Objetivo</dt>
          <dd>{objetivo}</dd>
        </div>

        <div className="ia-mandato-dl-linha ia-mandato-dl-largo">
          <dt>Escopo</dt>
          <dd>
            <ul className="ia-mandato-alvos">
              {alvos.map((alvo, idx) => (
                <li key={`${alvo.casoId}-${idx}`} className="ia-mandato-alvo">
                  <strong>{alvo.tituloCaso}</strong>
                  <span className="ia-mandato-alvo-dest mono">
                    {alvo.destinatario || 'Sem destinatário de demonstração'}
                  </span>
                </li>
              ))}
            </ul>
          </dd>
        </div>

        <div className="ia-mandato-dl-linha">
          <dt>Ações cobertas</dt>
          <dd>{rotuloAcaoCoberta('solicitar_status') === 'pedido de status' ? 'Solicitar status' : rotuloAcaoCoberta('solicitar_status')}</dd>
        </div>

        <div className="ia-mandato-dl-linha">
          <dt>Canal</dt>
          <dd>{rotuloCanalMandato('email_loopback')}</dd>
        </div>

        <div className="ia-mandato-dl-linha">
          <dt>Vigência</dt>
          <dd className="num">
            {horasValidade} {horasValidade === 1 ? 'hora' : 'horas'}
          </dd>
        </div>

        <div className="ia-mandato-dl-linha">
          <dt>Limites</dt>
          <dd className="num">
            até {maxEfeitos} {maxEfeitos === 1 ? 'efeito' : 'efeitos'} · teto {formatarMoedaBrl(tetoCustoBrl)}
          </dd>
        </div>
      </dl>

      {estado === 'proposto' && (
        <details className="ia-mandato-ajuste">
          <summary>Ajustar vigência, teto ou alvos</summary>
          <div className="ia-mandato-ajuste-corpo">
            <label className="ia-mandato-campo" htmlFor={objId}>
              <span>Objetivo</span>
              <textarea
                id={objId}
                rows={2}
                minLength={8}
                maxLength={300}
                value={objetivo}
                onChange={(e) => setObjetivo(e.target.value)}
              />
            </label>

            <div className="ia-mandato-ajuste-grid">
              <label className="ia-mandato-campo" htmlFor={horasId}>
                <span>Vigência (horas)</span>
                <input
                  id={horasId}
                  type="number"
                  min={1}
                  max={72}
                  value={horasValidade}
                  onChange={(e) => setHorasValidade(Number(e.target.value))}
                />
              </label>

              <label className="ia-mandato-campo" htmlFor={efeitosId}>
                <span>Máximo de efeitos</span>
                <input
                  id={efeitosId}
                  type="number"
                  min={1}
                  max={100}
                  value={maxEfeitos}
                  onChange={(e) => setMaxEfeitos(Number(e.target.value))}
                />
              </label>

              <label className="ia-mandato-campo" htmlFor={tetoId}>
                <span>Teto (R$)</span>
                <input
                  id={tetoId}
                  type="number"
                  min={0.5}
                  max={500}
                  step={0.5}
                  value={tetoCustoBrl}
                  onChange={(e) => setTetoCustoBrl(Number(e.target.value))}
                />
              </label>
            </div>

            <div className="ia-mandato-ajuste-alvos">
              {alvos.map((alvo, idx) => (
                <div key={`edit-${idx}`} className="ia-mandato-ajuste-alvo-linha">
                  <label className="ia-mandato-campo">
                    <span>Caso {idx + 1} ({alvo.tituloCaso})</span>
                    <input
                      type="text"
                      value={alvo.casoId}
                      onChange={(e) => atualizarAlvo(idx, 'casoId', e.target.value)}
                    />
                  </label>
                  <label className="ia-mandato-campo">
                    <span>Destinatário controlado</span>
                    <input
                      type="email"
                      placeholder="contato@loopback.test"
                      value={alvo.destinatario}
                      onChange={(e) => atualizarAlvo(idx, 'destinatario', e.target.value)}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
        </details>
      )}

      {estado === 'proposto' && (
        <details className="ia-mandato-cred">
          <summary>Credencial de aprovador (opcional para aprovar agora)</summary>
          <div className="ia-mandato-cred-corpo">
            <label className="ia-mandato-campo" htmlFor={credId}>
              <span>Credencial de aprovador</span>
              <input
                ref={credInputRef}
                id={credId}
                type="password"
                autoComplete="off"
                placeholder="Token Bearer do aprovador"
                value={credencial}
                onChange={(e) => setCredencial(e.target.value)}
              />
            </label>
            <p className="ia-mandato-dica">
              Sem credencial, a proposta é apenas registrada no servidor para aprovação posterior em Mandatos.
            </p>
          </div>
        </details>
      )}

      {estado === 'criado_pendente_aprovacao' && (
        <div className="ia-mandato-cred-inline">
          <label className="ia-mandato-campo" htmlFor={credId}>
            <span>Credencial de aprovador</span>
            <input
              ref={credInputRef}
              id={credId}
              type="password"
              autoComplete="off"
              placeholder="Token Bearer do aprovador"
              value={credencial}
              onChange={(e) => setCredencial(e.target.value)}
            />
          </label>
        </div>
      )}

      {erro && (
        <div className="ia-mandato-alerta" role="alert">
          <IconeErro />
          <span>{erro}</span>
        </div>
      )}

      {aviso && (
        <div className="ia-mandato-aviso" role="status">
          <IconeOk />
          <span>{aviso}</span>
        </div>
      )}

      {estado === 'recusado' && (
        <p className="ia-mandato-recusado-msg">
          Proposta recusada pelo operador. Nenhum mandato foi gravado ou enviado.
        </p>
      )}

      <footer className="ia-mandato-acoes">
        {estado === 'proposto' && (
          <>
            <button
              type="button"
              className="ia-mandato-btn-primario"
              disabled={enviando}
              onClick={() => void criarEAprovarSePossivel()}
            >
              {enviando
                ? (temCredencial ? 'Aprovando mandato…' : 'Registrando proposta…')
                : (temCredencial ? 'Aprovar mandato' : 'Registrar proposta')}
            </button>
            <button
              type="button"
              className="botao-sutil"
              disabled={enviando}
              onClick={recusarProposta}
            >
              Recusar proposta
            </button>
          </>
        )}

        {estado === 'criado_pendente_aprovacao' && (
          <>
            <button
              type="button"
              className="ia-mandato-btn-primario"
              disabled={enviando}
              onClick={() => void aprovarMandatoRegistrado()}
            >
              {enviando ? 'Aprovando…' : 'Aprovar agora'}
            </button>
            <a href="#/mandatos" className="botao-sutil ia-mandato-link">
              <span>Acompanhar em Mandatos</span>
              <IconeSeta />
            </a>
          </>
        )}

        {estado === 'aprovado' && (
          <div className="ia-mandato-aprovado-rodape">
            {detalhe && (
              <span className="ia-mandato-id mono">
                {detalhe.mandato.mandatoId} · v{detalhe.mandato.versao}
              </span>
            )}
            <a href="#/mandatos" className="ia-mandato-btn-primario ia-mandato-link">
              <span>Acompanhar em Mandatos</span>
              <IconeSeta />
            </a>
          </div>
        )}

        {estado === 'recusado' && (
          <button
            type="button"
            className="botao-sutil"
            onClick={reabrirProposta}
          >
            Reabrir proposta
          </button>
        )}
      </footer>
    </section>
  );
}
