// Página Parceiros (spec 0020, RF18 e onda 2): CRUD dos contratos reais de
// transportadoras, contatos, viagens e cargas. O que o servidor ainda não
// oferece (remoção, edição de contato) não é simulado aqui.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Contato } from '../../../shared/model.ts';
import type { PedidoResumo } from '../api.ts';
import type { Carga as CargaPedidos } from '../useTorre.ts';
import { chaveCurta, formatarMomento, rotuloParte } from '../format.ts';
import { listarCompromissos } from '../operacao/api.ts';
import type { CompromissoLista } from '../operacao/dominio.ts';
import {
  adicionarContatoTransportadora,
  associarCargaViagem,
  atualizarTransportadora,
  criarTransportadora,
  criarViagem,
  listarTransportadoras,
  listarViagens,
  solicitarPosicaoViagem,
  type TransportadoraComContatos,
  type ViagemComCargas,
} from '../valor/api.ts';
import { SkeletonFila } from './Skeleton.tsx';
import '../insights.css';

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado.');

type Carga<T> = { estado: 'carregando' } | { estado: 'erro'; mensagem: string } | { estado: 'ok'; dados: T };

function FormTransportadora({ inicial, aoSalvar, aoCancelar }: {
  inicial?: TransportadoraComContatos;
  aoSalvar: (nome: string, cnpj: string) => Promise<void>;
  aoCancelar?: () => void;
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [cnpj, setCnpj] = useState(inicial?.cnpj ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <form className="parceiros-form" onSubmit={(e) => {
      e.preventDefault();
      if (!nome.trim()) {
        setErro('Informe o nome da transportadora.');
        return;
      }
      setErro(null);
      setOcupado(true);
      void aoSalvar(nome.trim(), cnpj.trim()).catch((err) => setErro(mensagemDe(err))).finally(() => setOcupado(false));
    }}>
      <label className="campo-mineral">
        <span className="meta">Nome</span>
        <input value={nome} placeholder="Ex.: Transportadora Anhanguera" onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="campo-mineral">
        <span className="meta">CNPJ (opcional)</span>
        <input value={cnpj} placeholder="00.000.000/0001-00" onChange={(e) => setCnpj(e.target.value)} inputMode="numeric" />
      </label>
      <div className="parceiros-form-acoes">
        <button type="submit" className="botao mesa-cta-primario" disabled={ocupado}>{inicial ? 'Salvar alterações' : 'Cadastrar transportadora'}</button>
        {aoCancelar && <button type="button" className="botao-sutil" onClick={aoCancelar}>Cancelar</button>}
      </div>
      {erro && <p className="parceiros-erro" role="alert">{erro}</p>}
    </form>
  );
}

function FormContato({ transportadoraId, aoSalvar }: {
  transportadoraId: string;
  aoSalvar: (input: { nome: string; canal: 'email' | 'whatsapp' | 'ligacao'; destino: string; naoContatarIa: boolean }) => Promise<void>;
}) {
  const [nome, setNome] = useState('');
  const [canal, setCanal] = useState<'email' | 'whatsapp' | 'ligacao'>('email');
  const [destino, setDestino] = useState('');
  const [naoContatarIa, setNaoContatarIa] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form className="parceiros-form compacto" onSubmit={(e) => {
      e.preventDefault();
      if (!nome.trim() || !destino.trim()) {
        setErro('Informe nome e destino do contato.');
        return;
      }
      setErro(null);
      void aoSalvar({ nome: nome.trim(), canal, destino: destino.trim(), naoContatarIa })
        .then(() => { setNome(''); setDestino(''); setNaoContatarIa(false); })
        .catch((err) => setErro(mensagemDe(err)));
    }}>
      <input aria-label="Nome do contato" placeholder="Nome do contato" value={nome} onChange={(e) => setNome(e.target.value)} />
      <select aria-label="Canal" value={canal} onChange={(e) => setCanal(e.target.value as 'email' | 'whatsapp' | 'ligacao')}>
        <option value="email">E-mail</option>
        <option value="whatsapp">WhatsApp</option>
        <option value="ligacao">Ligação</option>
      </select>
      <input aria-label="Destino" placeholder="E-mail ou telefone" value={destino} onChange={(e) => setDestino(e.target.value)} />
      <label className="parceiros-check meta">
        <input type="checkbox" checked={naoContatarIa} onChange={(e) => setNaoContatarIa(e.target.checked)} />
        <span>não contatar pela IA</span>
      </label>
      <button type="submit" className="botao-sutil">Adicionar contato</button>
      {erro && <p className="parceiros-erro" role="alert">{erro}</p>}
      <input type="hidden" value={transportadoraId} readOnly aria-hidden="true" />
    </form>
  );
}

export function PaginaParceiros({
  contatos,
  pedidos,
  aoAbrirAgenda,
}: {
  contatos: readonly Contato[];
  pedidos: CargaPedidos<PedidoResumo[]>;
  aoAbrirAgenda: () => void;
}) {
  const [transportadoras, setTransportadoras] = useState<Carga<TransportadoraComContatos[]>>({ estado: 'carregando' });
  const [viagens, setViagens] = useState<Carga<ViagemComCargas[]>>({ estado: 'carregando' });
  const [compromissos, setCompromissos] = useState<Carga<CompromissoLista[]>>({ estado: 'carregando' });
  const [editando, setEditando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [viagemSel, setViagemSel] = useState('');
  const [transportadoraViagem, setTransportadoraViagem] = useState('');
  const [codigoViagem, setCodigoViagem] = useState('');
  const [tipoViagem, setTipoViagem] = useState<'viagem' | 'romaneio'>('viagem');
  const [pedidoCarga, setPedidoCarga] = useState('');

  const carregar = useCallback(async () => {
    const [rt, rv, rc] = await Promise.allSettled([listarTransportadoras(), listarViagens(), listarCompromissos()]);
    setTransportadoras(rt.status === 'fulfilled' ? { estado: 'ok', dados: rt.value.transportadoras } : { estado: 'erro', mensagem: mensagemDe(rt.reason) });
    setViagens(rv.status === 'fulfilled' ? { estado: 'ok', dados: rv.value.viagens } : { estado: 'erro', mensagem: mensagemDe(rv.reason) });
    setCompromissos(rc.status === 'fulfilled' ? { estado: 'ok', dados: rc.value.compromissos } : { estado: 'erro', mensagem: mensagemDe(rc.reason) });
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  const ts = transportadoras.estado === 'ok' ? transportadoras.dados : [];
  const vs = viagens.estado === 'ok' ? viagens.dados : [];
  const cs = compromissos.estado === 'ok' ? compromissos.dados : [];
  const listaPedidos = pedidos.estado === 'ok' ? pedidos.dados : [];
  const nomeTransportadora = useMemo(() => new Map(ts.map((t) => [t.id, t.nome])), [ts]);
  const compromissosPorPedido = useMemo(() => {
    const m = new Map<string, CompromissoLista[]>();
    for (const c of cs) {
      if (c.encerradoEm) continue;
      m.set(c.pedidoId, [...(m.get(c.pedidoId) ?? []), c]);
    }
    return m;
  }, [cs]);

  const executar = useCallback(async (acao: () => Promise<unknown>, textoOk: string) => {
    setErroAcao(null);
    try {
      await acao();
      setAviso(textoOk);
      await carregar();
    } catch (e) {
      setErroAcao(mensagemDe(e));
    }
  }, [carregar]);

  return (
    <section className="pagina-tarefa pagina-parceiros" aria-labelledby="parceiros-t">
      <header className="pagina-tarefa-cab">
        <div className="pagina-tarefa-cab-texto">
          <h1 id="parceiros-t">Parceiros</h1>
          <p className="meta">Transportadoras, contatos operacionais, viagens associadas e compromissos de retorno.</p>
        </div>
        <div className="pagina-tarefa-cab-acoes">
          <button type="button" className="botao-sutil" onClick={aoAbrirAgenda}>Agenda de contatos</button>
        </div>
      </header>

      {aviso && <p className="parceiros-aviso-ok" role="status">{aviso}</p>}
      {erroAcao && <p className="parceiros-aviso-erro" role="alert">{erroAcao}</p>}

      <div className="parceiros-grade">
        <section aria-labelledby="transportadoras-t" className="parceiros-bloco">
          <div className="parceiros-bloco-cab">
            <h2 id="transportadoras-t">Transportadoras</h2>
            {transportadoras.estado === 'ok' && <span className="meta num">{ts.length}</span>}
          </div>

          {transportadoras.estado === 'carregando' && (
            <SkeletonFila itens={3} rotulo="Carregando transportadoras…" />
          )}
          {transportadoras.estado === 'erro' && (
            <p className="parceiros-erro" role="alert">Não foi possível ler transportadoras. {transportadoras.mensagem}</p>
          )}
          {transportadoras.estado === 'ok' && (
            <>
              {ts.length === 0 ? (
                <p className="meta parceiros-vazio">Nenhuma transportadora operacional cadastrada.</p>
              ) : (
                <ul className="parceiros-lista">
                  {ts.map((t) => (
                    <li key={t.id} className="parceiros-item">
                      {editando === t.id ? (
                        <FormTransportadora inicial={t} aoCancelar={() => setEditando(null)} aoSalvar={async (nome, cnpj) => {
                          await executar(() => atualizarTransportadora(t.id, { nome, cnpj: cnpj || null }), 'Transportadora atualizada.');
                          setEditando(null);
                        }} />
                      ) : (
                        <>
                          <div className="parceiros-item-topo">
                            <div className="parceiros-item-id">
                              <strong>{t.nome}</strong>
                              {t.cnpj && <span className="meta mono">{t.cnpj}</span>}
                            </div>
                            <button type="button" className="mesa-btn-discreto" onClick={() => setEditando(t.id)}>Editar</button>
                          </div>

                          {t.contatos.length === 0 ? (
                            <p className="meta">Sem contato operacional cadastrado.</p>
                          ) : (
                            <ul className="parceiros-sublista">
                              {t.contatos.map((c) => (
                                <li key={c.id}>
                                  <span className="parceiros-sub-nome">{c.nome}</span>
                                  <span className="meta">{c.canal}</span>
                                  <span className="meta mono">{c.destino}</span>
                                  {c.naoContatarIa && <span className="mesa-origem-nota">não contatar pela IA</span>}
                                </li>
                              ))}
                            </ul>
                          )}

                          <details className="parceiros-disclosure-inline">
                            <summary>Adicionar contato</summary>
                            <FormContato transportadoraId={t.id} aoSalvar={async (input) => { await executar(() => adicionarContatoTransportadora(t.id, input), 'Contato adicionado.'); }} />
                          </details>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <details className="parceiros-disclosure">
                <summary>Cadastrar transportadora</summary>
                <div className="parceiros-disclosure-corpo">
                  <FormTransportadora aoSalvar={async (nome, cnpj) => { await executar(() => criarTransportadora({ nome, cnpj: cnpj || null }), 'Transportadora cadastrada.'); }} />
                </div>
              </details>
            </>
          )}
        </section>

        <section aria-labelledby="viagens-t" className="parceiros-bloco">
          <div className="parceiros-bloco-cab">
            <h2 id="viagens-t">Viagens e cargas</h2>
            {viagens.estado === 'ok' && <span className="meta num">{vs.length}</span>}
          </div>

          {viagens.estado === 'erro' && (
            <p className="parceiros-erro" role="alert">Não foi possível ler viagens. {viagens.mensagem}</p>
          )}

          <form className="parceiros-form parceiros-form-viagem" onSubmit={(e) => {
            e.preventDefault();
            if (!transportadoraViagem || !codigoViagem.trim()) {
              setErroAcao('Escolha a transportadora e informe o código da viagem.');
              return;
            }
            void executar(() => criarViagem({ transportadoraId: transportadoraViagem, codigo: codigoViagem.trim(), tipo: tipoViagem }), 'Viagem cadastrada.');
            setCodigoViagem('');
          }}>
            <select aria-label="Transportadora da viagem" value={transportadoraViagem} onChange={(e) => setTransportadoraViagem(e.target.value)}>
              <option value="">Transportadora</option>
              {ts.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <input aria-label="Código da viagem ou romaneio" placeholder="Código da viagem" value={codigoViagem} onChange={(e) => setCodigoViagem(e.target.value)} />
            <select aria-label="Tipo" value={tipoViagem} onChange={(e) => setTipoViagem(e.target.value as 'viagem' | 'romaneio')}>
              <option value="viagem">Viagem</option>
              <option value="romaneio">Romaneio</option>
            </select>
            <button type="submit" className="botao-sutil">Cadastrar viagem</button>
          </form>

          {viagens.estado === 'carregando' ? (
            <SkeletonFila itens={2} rotulo="Carregando viagens…" />
          ) : vs.length === 0 ? (
            <p className="meta parceiros-vazio">Nenhuma viagem cadastrada.</p>
          ) : (
            <ul className="parceiros-lista">
              {vs.map((v) => (
                <li key={v.id} className="parceiros-item">
                  <div className="parceiros-item-topo">
                    <div className="parceiros-item-id">
                      <strong className="mono">{v.codigo}</strong>
                      <span className="mesa-origem-nota">{v.tipo}</span>
                      <span className="meta">{nomeTransportadora.get(v.transportadoraId) ?? 'transportadora não encontrada'}</span>
                    </div>
                    {v.cargas.length > 0 && (
                      <button
                        type="button"
                        className="botao-sutil"
                        onClick={() => {
                          setErroAcao(null);
                          void solicitarPosicaoViagem(v.id)
                            .then(async (r) => {
                              setAviso(r.ok
                                ? 'Solicitação de posição enviada uma vez para a transportadora da viagem; cada carga continua com a própria cobrança.'
                                : `Solicitação preparada, mas a mensagem não saiu: ${r.motivo ?? 'motivo não informado'}.`);
                              await carregar();
                            })
                            .catch((e) => setErroAcao(mensagemDe(e)));
                        }}
                      >
                        Solicitar posição
                      </button>
                    )}
                  </div>

                  {v.cargas.length === 0 ? (
                    <p className="meta">Nenhuma carga associada.</p>
                  ) : (
                    <ul className="parceiros-sublista">
                      {v.cargas.map((c) => {
                        const comps = compromissosPorPedido.get(c.pedidoId) ?? [];
                        return (
                          <li key={`${v.id}-${c.pedidoId}`}>
                            <a href={`#/pedido/${encodeURIComponent(c.pedidoId)}`} className="mono" title={c.pedidoId}>
                              Pedido {chaveCurta(c.pedidoId)}
                            </a>
                            {c.chaveNfe && <span className="meta mono" title={c.chaveNfe}>NF-e {chaveCurta(c.chaveNfe)}</span>}
                            {comps.length > 0 && <span className="meta num">{comps.length} compromisso aberto</span>}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <form className="parceiros-form compacto" onSubmit={(e) => {
                    e.preventDefault();
                    const pedido = pedidoCarga.trim();
                    if (!pedido) {
                      setErroAcao('Informe o pedido da carga.');
                      return;
                    }
                    setViagemSel(v.id);
                    void executar(() => associarCargaViagem(v.id, { pedidoId: pedido }), 'Carga associada à viagem.');
                    setPedidoCarga('');
                  }}>
                    {listaPedidos.length > 0 ? (
                      <select aria-label="Pedido da carga" value={viagemSel === v.id ? pedidoCarga : ''} onChange={(e) => { setViagemSel(v.id); setPedidoCarga(e.target.value); }}>
                        <option value="">Escolher pedido</option>
                        {listaPedidos.map((p) => (
                          <option key={p.pedidoId} value={p.pedidoId}>
                            {p.emitente ? `${p.emitente} (…${p.pedidoId.slice(-6)})` : chaveCurta(p.pedidoId)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input aria-label="Pedido da carga" placeholder="ID do pedido" value={viagemSel === v.id ? pedidoCarga : ''} onChange={(e) => { setViagemSel(v.id); setPedidoCarga(e.target.value); }} />
                    )}
                    <button type="submit" className="botao-sutil">Associar carga</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="compromissos-t" className="parceiros-bloco">
        <div className="parceiros-bloco-cab">
          <h2 id="compromissos-t">Compromissos de retorno</h2>
          {compromissos.estado === 'ok' && <span className="meta num">{cs.length}</span>}
        </div>
        {compromissos.estado === 'carregando' && (
          <SkeletonFila itens={2} rotulo="Carregando compromissos…" />
        )}
        {compromissos.estado === 'erro' && (
          <p className="parceiros-erro" role="alert">Não foi possível ler compromissos. {compromissos.mensagem}</p>
        )}
        {compromissos.estado === 'ok' && cs.length === 0 && (
          <p className="meta parceiros-vazio">Nenhum compromisso de retorno registrado.</p>
        )}
        {cs.length > 0 && (
          <ul className="parceiros-lista compromissos">
            {cs.map((c) => (
              <li key={c.id} className="parceiros-item parceiros-compromisso">
                <div className="parceiros-item-id">
                  <strong>{c.canal}</strong>
                  <a href={`#/pedido/${encodeURIComponent(c.pedidoId)}`} className="meta mono" title={c.pedidoId}>
                    Pedido {chaveCurta(c.pedidoId)}
                  </a>
                  <span className="meta num">
                    prometido {formatarMomento(c.prometidoEm)} · vence {formatarMomento(c.venceEm)}
                  </span>
                </div>
                <span className="pedido-estado-tag" data-tom={c.encerradoEm ? 'neutro' : 'ok'}>
                  {c.encerradoEm ? 'Encerrado' : 'Aberto'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="mesa-sec-recolhivel parceiros-legado">
        <summary>
          <span className="mesa-sec-sumario-titulo">Contatos operacionais da agenda</span>
          <span className="meta mesa-sec-nota">leitura legada por papel</span>
          <span className="mesa-sec-cont num">{contatos.length}</span>
        </summary>
        <div className="parceiros-legado-corpo">
          {contatos.length === 0 ? (
            <p className="meta">Nenhum contato da agenda nesta instalação.</p>
          ) : (
            <ul className="parceiros-sublista">
              {contatos.map((c) => (
                <li key={`${c.parte}-${c.canal}-${c.destino}`}>
                  <span className="parceiros-sub-nome">{rotuloParte(c.parte)}</span>
                  <span>{c.nome || c.destino}</span>
                  <span className="meta">{c.canal}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </section>
  );
}
