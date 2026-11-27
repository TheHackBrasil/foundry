// Página Parceiros (spec 0020, RF18 e onda 2): CRUD dos contratos reais de
// transportadoras, contatos, viagens e cargas. O que o servidor ainda não
// oferece (remoção, edição de contato) não é simulado aqui.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Contato } from '../../../shared/model.ts';
import type { PedidoResumo } from '../api.ts';
import type { Carga as CargaPedidos } from '../useTorre.ts';
import { formatarMomento, rotuloParte } from '../format.ts';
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
      <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
      <label>CNPJ opcional<input value={cnpj} onChange={(e) => setCnpj(e.target.value)} inputMode="numeric" /></label>
      {erro && <p className="op-erro" role="alert">{erro}</p>}
      <div className="parceiros-form-acoes">
        <button type="submit" className="botao" disabled={ocupado}>{inicial ? 'Salvar transportadora' : 'Cadastrar transportadora'}</button>
        {aoCancelar && <button type="button" className="botao-sutil" onClick={aoCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}

function FormContato({ transportadoraId, aoSalvar }: { transportadoraId: string; aoSalvar: (input: { nome: string; canal: 'email' | 'whatsapp' | 'ligacao'; destino: string; naoContatarIa: boolean }) => Promise<void> }) {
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
        <option value="email">E-mail</option><option value="whatsapp">WhatsApp</option><option value="ligacao">Ligação</option>
      </select>
      <input aria-label="Destino" placeholder="destino" value={destino} onChange={(e) => setDestino(e.target.value)} />
      <label className="op-check meta"><input type="checkbox" checked={naoContatarIa} onChange={(e) => setNaoContatarIa(e.target.checked)} />não contatar pela IA</label>
      <button type="submit" className="botao-sutil">Adicionar contato</button>
      {erro && <p className="op-erro" role="alert">{erro}</p>}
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
        <div>
          <h1 id="parceiros-t">Parceiros</h1>
          <p className="meta">Transportadoras, contatos, viagens, cargas associadas e compromissos de retorno. Contatos operacionais legados continuam na agenda.</p>
        </div>
        <button type="button" className="botao-sutil" onClick={aoAbrirAgenda}>Abrir a agenda de contatos</button>
      </header>
      {aviso && <p className="mesa-aviso" role="status">{aviso}</p>}
      {erroAcao && <p className="op-erro" role="alert">{erroAcao}</p>}

      <section aria-labelledby="transportadoras-t" className="parceiros-secao">
        <h2 id="transportadoras-t">Transportadoras</h2>
        {transportadoras.estado === 'carregando' && <p className="meta">Carregando transportadoras…</p>}
        {transportadoras.estado === 'erro' && <p className="op-erro" role="alert">Não foi possível ler transportadoras. {transportadoras.mensagem}</p>}
        {transportadoras.estado === 'ok' && (
          <>
            {ts.length === 0 && <p className="meta">Nenhuma transportadora operacional cadastrada.</p>}
            <ul className="parceiros-lista">
              {ts.map((t) => (
                <li key={t.id} className="parceiros-card">
                  {editando === t.id ? (
                    <FormTransportadora inicial={t} aoCancelar={() => setEditando(null)} aoSalvar={async (nome, cnpj) => {
                      await executar(() => atualizarTransportadora(t.id, { nome, cnpj: cnpj || null }), 'Transportadora atualizada.');
                      setEditando(null);
                    }} />
                  ) : (
                    <>
                      <div className="parceiros-card-topo"><strong>{t.nome}</strong>{t.cnpj && <span className="meta mono">{t.cnpj}</span>}<button type="button" className="botao-sutil" onClick={() => setEditando(t.id)}>Editar</button></div>
                      <h3>Contatos da transportadora</h3>
                      {t.contatos.length === 0 ? <p className="meta">Sem contato operacional cadastrado.</p> : (
                        <ul className="meta">
                          {t.contatos.map((c) => <li key={c.id}>{c.nome} · {c.canal} · {c.destino}{c.naoContatarIa ? ' · não contatar pela IA' : ''}</li>)}
                        </ul>
                      )}
                      <FormContato transportadoraId={t.id} aoSalvar={async (input) => { await executar(() => adicionarContatoTransportadora(t.id, input), 'Contato adicionado.'); }} />
                    </>
                  )}
                </li>
              ))}
            </ul>
            <details className="parceiros-novo"><summary>Cadastrar transportadora</summary><FormTransportadora aoSalvar={async (nome, cnpj) => { await executar(() => criarTransportadora({ nome, cnpj: cnpj || null }), 'Transportadora cadastrada.'); }} /></details>
          </>
        )}
      </section>

      <section aria-labelledby="viagens-t" className="parceiros-secao">
        <h2 id="viagens-t">Viagens e cargas</h2>
        {viagens.estado === 'erro' && <p className="op-erro" role="alert">Não foi possível ler viagens. {viagens.mensagem}</p>}
        <form className="parceiros-form" onSubmit={(e) => {
          e.preventDefault();
          if (!transportadoraViagem || !codigoViagem.trim()) {
            setErroAcao('Escolha a transportadora e informe o código da viagem.');
            return;
          }
          void executar(() => criarViagem({ transportadoraId: transportadoraViagem, codigo: codigoViagem.trim(), tipo: tipoViagem }), 'Viagem cadastrada.');
          setCodigoViagem('');
        }}>
          <select aria-label="Transportadora da viagem" value={transportadoraViagem} onChange={(e) => setTransportadoraViagem(e.target.value)}>
            <option value="">Transportadora</option>{ts.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
          <input aria-label="Código" placeholder="código da viagem ou romaneio" value={codigoViagem} onChange={(e) => setCodigoViagem(e.target.value)} />
          <select aria-label="Tipo" value={tipoViagem} onChange={(e) => setTipoViagem(e.target.value as 'viagem' | 'romaneio')}><option value="viagem">viagem</option><option value="romaneio">romaneio</option></select>
          <button type="submit" className="botao-sutil">Cadastrar viagem</button>
        </form>
        {vs.length === 0 ? <p className="meta">Nenhuma viagem cadastrada.</p> : (
          <ul className="parceiros-lista">
            {vs.map((v) => (
              <li key={v.id} className="parceiros-card">
                <div className="parceiros-card-topo"><strong>{v.codigo}</strong><span className="pilula-sutil">{v.tipo}</span><span className="meta">{nomeTransportadora.get(v.transportadoraId) ?? 'transportadora não encontrada'}</span></div>
                {v.cargas.length > 0 && (
                  <div className="parceiros-acao-viagem">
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
                      Solicitar posição desta viagem
                    </button>
                    <p className="meta">Uma mensagem lógica vai só para o contato da transportadora dona da viagem; cada carga mantém cobrança própria e resposta ambígua cai em revisão.</p>
                  </div>
                )}
                {v.cargas.length === 0 ? <p className="meta">Nenhuma carga associada.</p> : (
                  <ul className="meta">
                    {v.cargas.map((c) => {
                      const comps = compromissosPorPedido.get(c.pedidoId) ?? [];
                      return <li key={`${v.id}-${c.pedidoId}`}>Pedido {c.pedidoId}{c.chaveNfe ? ` · NF-e ${c.chaveNfe}` : ''}{comps.length > 0 ? ` · ${comps.length} compromisso aberto` : ''}</li>;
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
                      <option value="">Escolher pedido</option>{listaPedidos.map((p) => <option key={p.pedidoId} value={p.pedidoId}>{p.pedidoId}</option>)}
                    </select>
                  ) : (
                    <input aria-label="Pedido da carga" placeholder="pedidoId" value={viagemSel === v.id ? pedidoCarga : ''} onChange={(e) => { setViagemSel(v.id); setPedidoCarga(e.target.value); }} />
                  )}
                  <button type="submit" className="botao-sutil">Associar carga</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="compromissos-t" className="parceiros-secao">
        <h2 id="compromissos-t">Compromissos de retorno</h2>
        {compromissos.estado === 'erro' && <p className="op-erro" role="alert">Não foi possível ler compromissos. {compromissos.mensagem}</p>}
        {compromissos.estado === 'ok' && cs.length === 0 && <p className="meta">Nenhum compromisso registrado.</p>}
        {cs.length > 0 && (
          <ul className="parceiros-lista compromissos">
            {cs.map((c) => <li key={c.id} className="parceiros-card"><strong>{c.canal}</strong><span className="meta"> pedido {c.pedidoId}; prometido em {formatarMomento(c.prometidoEm)}, vence em {formatarMomento(c.venceEm)}</span>{c.encerradoEm ? <span className="pilula-sutil">encerrado</span> : <span className="pilula-ok">aberto</span>}</li>)}
          </ul>
        )}
      </section>

      <details className="parceiros-legado">
        <summary>Contatos operacionais lidos pela agenda</summary>
        {contatos.length === 0 ? <p className="meta">Nenhum contato da agenda nesta instalação.</p> : (
          <ul className="meta">{contatos.map((c) => <li key={`${c.parte}-${c.canal}-${c.destino}`}>{rotuloParte(c.parte)} · {c.nome || c.destino} · {c.canal}</li>)}</ul>
        )}
      </details>
    </section>
  );
}
