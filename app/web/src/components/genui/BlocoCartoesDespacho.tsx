import {
  useId,
  useMemo,
  useRef,
  useState,
  Suspense,
  type ChangeEvent,
  type CSSProperties,
} from 'react';
import type {
  BlocoGenUI,
  CampoVigiado,
  Contato,
  Parte,
  ProjecaoPedido,
} from '../../../../shared/model.ts';
import { type OpcoesNotificarDireto } from '../../apiOps.ts';
import { CobrancaA2uiLazy } from '../../a2ui/lazy.ts';
import {
  decisaoEnvioNativa,
  estadoNativoAposFalha,
  estadoNativoDivergenciaExterna,
  observarRevisaoNativa,
  type EstadoNotificacaoNativa,
} from '../../notificacaoRetry.ts';
import {
  rotuloCampo,
  rotuloCanalContato,
  rotuloParte,
} from '../../format.ts';
import { agruparTarefas, tarefasDaParte } from '../../matriz.ts';
import { IconeAviso, IconeErro, IconeOk } from '../icones.tsx';
import { estiloEntradaBloco } from './helpers.ts';

export interface BlocoCartoesDespachoProps {
  bloco: Extract<BlocoGenUI, { tipo: 'cartoes_despacho' }>;
  indice: number;
  contatos: readonly Contato[];
  projecao: ProjecaoPedido;
  aoNotificar: (parte: Parte, campo?: CampoVigiado, opcoes?: OpcoesNotificarDireto) => Promise<void>;
  aoAbrirAgenda: (parte?: Parte) => void;
  aoAnunciar: (texto: string) => void;
}

export function BlocoCartoesDespacho({
  bloco,
  indice,
  contatos,
  projecao,
  aoNotificar,
  aoAbrirAgenda,
  aoAnunciar,
}: BlocoCartoesDespachoProps) {
  const baseId = useId();
  const [rascunhosEditados, setRascunhosEditados] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<Record<string, boolean>>({});
  const [recibos, setRecibos] = useState<
    Record<string, { tipo: 'ok' | 'erro'; texto: string }>
  >({});
  const [conflitosVersao, setConflitosVersao] = useState<Record<string, EstadoNotificacaoNativa>>({});
  const operacoesRef = useRef<Record<string, string>>({});
  const versoesDecisaoRef = useRef<Record<string, number>>({});
  // Surfaces que falharam ao subir (payload inválido, catálogo ausente): o pai
  // derruba a surface e passa a renderizar o editor nativo de verdade.
  const [surfacesFalhas, setSurfacesFalhas] = useState<Record<string, boolean>>({});

  function versaoDecisaoDa(chave: string): number {
    const congelada = versoesDecisaoRef.current[chave];
    if (typeof congelada === 'number') return congelada;
    versoesDecisaoRef.current[chave] = projecao.totalEventos;
    return projecao.totalEventos;
  }

  function operacaoIdDa(chave: string): string {
    const atual = operacoesRef.current[chave];
    if (atual) return atual;
    const gerado =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().replaceAll('-', '').slice(0, 24)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    operacoesRef.current[chave] = gerado;
    return gerado;
  }

  const partesUnicas = useMemo(
    () => Array.from(new Set(bloco.partes)),
    [bloco.partes],
  );

  const contatoPorParte = useMemo(
    () => new Map<Parte, Contato>(contatos.map((c) => [c.parte, c])),
    [contatos],
  );

  async function dispararAviso(parte: Parte, campo: CampoVigiado | undefined, chave: string, mensagem: string) {
    setEnviando((prev) => ({ ...prev, [parte]: true }));
    setRecibos((prev) => {
      const copia = { ...prev };
      delete copia[parte];
      return copia;
    });
    try {
      const operacaoBase = operacaoIdDa(chave);
      const decisao = decisaoEnvioNativa(operacaoBase, versaoDecisaoDa(chave), conflitosVersao[chave]);
      if (!decisao) {
        throw new Error('Revise o texto com os dados atuais antes de confirmar a notificação.');
      }
      await aoNotificar(parte, campo, {
        mensagem,
        versao: decisao.versao,
        operacaoId: decisao.operacaoId,
      });
      const msg = `Aviso disparado para ${rotuloParte(parte)} com o texto aprovado.`;
      setRecibos((prev) => ({ ...prev, [parte]: { tipo: 'ok', texto: msg } }));
      aoAnunciar(msg);
      // O proximo envio intencional e outro ato humano. A repeticao de rede
      // deste ato, antes do recibo, continua usando o id anterior.
      delete operacoesRef.current[chave];
      delete versoesDecisaoRef.current[chave];
      setConflitosVersao((prev) => {
        const copia = { ...prev };
        delete copia[chave];
        return copia;
      });
    } catch (err) {
      // O mesmo redutor classifica versão obsoleta, conflito, revogação e
      // falha sem efeito no A2UI e no fallback. Conflito exige revisão antes
      // de :rN; falha conservadora não altera a operação nem tenta de novo.
      setConflitosVersao((prev) => {
        const proximo = estadoNativoAposFalha(prev[chave], err);
        if (proximo === prev[chave] || (!proximo && !prev[chave])) return prev;
        if (!proximo) {
          const copia = { ...prev };
          delete copia[chave];
          return copia;
        }
        return { ...prev, [chave]: proximo };
      });
      const msg =
        err instanceof Error
          ? err.message
          : `Não foi possível avisar ${rotuloParte(parte)}.`;
      setRecibos((prev) => ({ ...prev, [parte]: { tipo: 'erro', texto: msg } }));
      aoAnunciar(msg);
    } finally {
      setEnviando((prev) => ({ ...prev, [parte]: false }));
    }
  }

  return (
    <article
      className="palco-bloco palco-bloco-largo"
      data-bloco-tipo={bloco.tipo}
      data-matriz-bloco={bloco.id}
      data-matriz-idx={indice}
      aria-label={bloco.titulo}
      style={estiloEntradaBloco(indice)}
    >
      <div className="palco-bloco-cab">
        <h3>{bloco.titulo}</h3>
      </div>

      {partesUnicas.length === 0 ? (
        <p className="dica">Nenhuma parte selecionada para despacho.</p>
      ) : (
        <div className="despacho-grid">
          {partesUnicas.map((parte, pIdx) => {
            const contato = contatoPorParte.get(parte);
            const rascunho = bloco.rascunhos.find((r) => r.parte === parte);
            const tarefasParte = agruparTarefas(tarefasDaParte(projecao.tarefas, parte));
            const fallbackMsg =
              tarefasParte.length > 0
                ? `${rotuloParte(parte)}: ${tarefasParte.map((g) => g.titulo).join('; ')}.`
                : `Atualização do pedido para ${rotuloParte(parte)}.`;
            const chave = `${bloco.id}:${parte}`;
            const valorTexto = rascunhosEditados[chave] ?? rascunho?.mensagemSugerida ?? fallbackMsg;
            const textoVazio = !valorTexto.trim();
            const textoLongo = valorTexto.length > 300;
            const canalIncompativel = contato?.canal === 'email';
            const bloqueadoCanal = !contato || canalIncompativel;
            const emEnvio = Boolean(enviando[parte]);
            const recibo = recibos[parte];
            const conflitoVersaoBruto = conflitosVersao[chave];
            const textareaId = `${baseId}-${parte}`;
            const superficie = bloco.a2ui?.superficies.find((sp) => sp.parte === parte);
            // P1 da revisao: quando a surface A2UI existe e o canal permite,
            // ela e a implementacao principal da cobranca — um unico editor.
            // O formulario nativo so aparece como fallback (sem surface ou
            // canal bloqueado), nunca como segundo editor paralelo.
            const surfacePrincipal = Boolean(superficie) && !bloqueadoCanal && !surfacesFalhas[chave];
            const versaoDecisao = surfacePrincipal ? null : versaoDecisaoDa(chave);
            const divergenciaAntesDoClique =
              !surfacePrincipal && !conflitoVersaoBruto && versaoDecisao !== null && projecao.totalEventos !== versaoDecisao;
            const conflitoVersao = conflitoVersaoBruto ?? (divergenciaAntesDoClique ? estadoNativoDivergenciaExterna() : undefined);

            return (
              <div
                key={parte}
                className="despacho-card palco-item-cascata"
                style={{ '--item-i': Math.min(pIdx, 6) } as CSSProperties}
              >
                <div className="domino-no-topo">
                  <strong>{rotuloParte(parte)}</strong>
                  {!contato ? (
                    <span className="pilula-warn">
                      <IconeErro />
                      Sem contato
                    </span>
                  ) : canalIncompativel ? (
                    <span className="pilula-warn">
                      <IconeAviso />
                      E-mail incompatível
                    </span>
                  ) : (
                    <span className="pilula-ok">
                      <IconeOk />
                      {rotuloCanalContato(contato.canal)}
                    </span>
                  )}
                </div>

                {contato ? (
                  <p className="meta">
                    {contato.nome} · <span className="mono">{contato.destino}</span>
                  </p>
                ) : (
                  <p className="meta">
                    Nenhum destino cadastrado na agenda para {rotuloParte(parte)}.
                  </p>
                )}

                {surfacePrincipal && superficie ? (
                  <Suspense fallback={<p className="meta" role="status">Carregando editor da cobrança…</p>}>
                    <CobrancaA2uiLazy
                      superficie={superficie}
                      draftLocalEditado={rascunhosEditados[chave]}
                      aoNotificar={(p, c, opcoes) => aoNotificar(p, c, opcoes)}
                      aoFalhar={() =>
                        setSurfacesFalhas((prev) => (prev[chave] ? prev : { ...prev, [chave]: true }))
                      }
                    />
                  </Suspense>
                ) : (
                  <div className="drawer-field">
                    <div className="domino-no-topo">
                      <label htmlFor={textareaId}>Mensagem</label>
                      {rascunho && (
                        <span className="pilula-sutil">{rotuloCampo(rascunho.campo)}</span>
                      )}
                    </div>
                    <textarea
                      id={textareaId}
                      className="despacho-textarea"
                      value={valorTexto}
                      maxLength={320}
                      aria-invalid={textoVazio || textoLongo || undefined}
                      aria-describedby={`${textareaId}-contagem`}
                      onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                        setRascunhosEditados((prev) => ({ ...prev, [chave]: e.target.value }))
                      }
                    />
                    <div className="domino-no-topo">
                      <span id={`${textareaId}-contagem`} className={textoLongo ? 'pilula-erro' : 'meta'}>
                        {valorTexto.length}/300 caracteres
                      </span>
                      {rascunhosEditados[chave] !== undefined && (
                        <span className="pilula-sutil">texto editado</span>
                      )}
                    </div>
                    {textoVazio && <p className="erro-campo">Escreva a mensagem antes de avisar.</p>}
                    {textoLongo && <p className="erro-campo">Reduza a mensagem para 300 caracteres.</p>}
                  </div>
                )}

                {!surfacePrincipal && conflitoVersao?.revisaoPendente && (
                  <div className="drawer-field" role="alert">
                    <p className="erro-campo">
                      O contexto desta decisão mudou. Revise o texto contra a cópia atual do pedido antes de
                      confirmar; o próximo clique explícito usará a versão observada e criará uma operação nova.
                    </p>
                    <button
                      type="button"
                      className="botao"
                      onClick={() =>
                        setConflitosVersao((prev) => {
                          const atual = prev[chave];
                          if (!atual) {
                            if (!divergenciaAntesDoClique) return prev;
                            const versaoObservadaInicial = projecao.totalEventos;
                            return {
                              ...prev,
                              [chave]: observarRevisaoNativa(estadoNativoDivergenciaExterna(), versaoObservadaInicial),
                            };
                          }
                          // Observação explícita no clique: usa o número mais
                          // recente conhecido entre a projeção e o 409. Quando
                          // o 409 não trouxe versaoAtual, este clique é a nova
                          // observação; nada é assumido silenciosamente.
                          const versaoObservada = Math.max(projecao.totalEventos, atual.versaoAtual ?? -1);
                          return { ...prev, [chave]: observarRevisaoNativa(atual, versaoObservada) };
                        })
                      }
                    >
                      Revisei o texto com os dados atuais
                    </button>
                  </div>
                )}

                {!surfacePrincipal && recibo && (
                  <span
                    role={recibo.tipo === 'erro' ? 'alert' : 'status'}
                    className={recibo.tipo === 'erro' ? 'pilula-erro' : 'pilula-ok'}
                    style={{ width: 'fit-content' }}
                  >
                    {recibo.tipo === 'erro' ? <IconeErro /> : <IconeOk />}
                    {recibo.texto}
                  </span>
                )}

                <div className="despacho-acoes">
                  <button
                    type="button"
                    className={bloqueadoCanal ? 'botao' : 'botao-sutil'}
                    onClick={() => aoAbrirAgenda(parte)}
                  >
                    {bloqueadoCanal ? 'Configurar contato' : 'Editar contato'}
                  </button>

                  {!surfacePrincipal && (
                    <button
                      type="button"
                      className="cmd-btn-enviar"
                      disabled={
                        bloqueadoCanal ||
                        emEnvio ||
                        textoVazio ||
                        textoLongo ||
                        Boolean(
                          conflitoVersao &&
                            (conflitoVersao.revisaoPendente ||
                              (conflitoVersao.exigePromocao && typeof conflitoVersao.versaoRevisada !== 'number')),
                        )
                      }
                      onClick={() => void dispararAviso(parte, rascunho?.campo, chave, valorTexto)}
                    >
                      {emEnvio ? (
                        <>
                          <span className="cmd-spinner" aria-hidden="true" />
                          Avisando…
                        </>
                      ) : (
                        `Avisar ${rotuloParte(parte)}`
                      )}
                    </button>
                  )}
                </div>

              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
