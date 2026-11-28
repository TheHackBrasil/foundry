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
import { ErroNotificacaoNaoEntregue, motivoNaoEntregaSemEfeito, type OpcoesNotificarDireto } from '../../apiOps.ts';
import { ErroApi } from '../../api.ts';
import { CobrancaA2uiLazy } from '../../a2ui/lazy.ts';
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
  const [conflitosVersao, setConflitosVersao] = useState<
    Record<string, { versaoAtual?: number; tentativas: number; revisado: boolean }>
  >({});
  const operacoesRef = useRef<Record<string, string>>({});
  // Surfaces que falharam ao subir (payload inválido, catálogo ausente): o pai
  // derruba a surface e passa a renderizar o editor nativo de verdade.
  const [surfacesFalhas, setSurfacesFalhas] = useState<Record<string, boolean>>({});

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
      const conflito = conflitosVersao[chave];
      const versaoConfirmacao =
        conflito?.revisado && typeof conflito.versaoAtual === 'number' ? conflito.versaoAtual : projecao.totalEventos;
      const operacaoBase = operacaoIdDa(chave);
      const operacaoConfirmacao = conflito?.revisado
        ? `${operacaoBase}:r${conflito.tentativas}`.slice(0, 80)
        : operacaoBase;
      await aoNotificar(parte, campo, {
        mensagem,
        versao: versaoConfirmacao,
        operacaoId: operacaoConfirmacao,
      });
      const msg = `Aviso disparado para ${rotuloParte(parte)} com o texto aprovado.`;
      setRecibos((prev) => ({ ...prev, [parte]: { tipo: 'ok', texto: msg } }));
      aoAnunciar(msg);
      // O proximo envio intencional e outro ato humano. A repeticao de rede
      // deste ato, antes do recibo, continua usando o id anterior.
      delete operacoesRef.current[chave];
      setConflitosVersao((prev) => {
        const copia = { ...prev };
        delete copia[chave];
        return copia;
      });
    } catch (err) {
      if (err instanceof ErroApi && err.codigo === 'versao_obsoleta') {
        // Autofork ou fato novo invalida a decisão anterior. O editor nativo
        // também exige revisão explícita e só deriva :rN no próximo clique.
        setConflitosVersao((prev) => ({
          ...prev,
          [chave]: {
            ...(err.versaoAtual !== undefined ? { versaoAtual: err.versaoAtual } : {}),
            tentativas: (prev[chave]?.tentativas ?? 0) + 1,
            revisado: false,
          },
        }));
      }
      if (err instanceof ErroNotificacaoNaoEntregue && motivoNaoEntregaSemEfeito(err.motivo)) {
        // Falha com recibo de não efeito não prende a próxima decisão humana
        // ao mesmo operacaoId; falha_envio continua conservadora.
        delete operacoesRef.current[chave];
      }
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
            const conflitoVersao = conflitosVersao[chave];
            const textareaId = `${baseId}-${parte}`;
            const superficie = bloco.a2ui?.superficies.find((sp) => sp.parte === parte);
            // P1 da revisao: quando a surface A2UI existe e o canal permite,
            // ela e a implementacao principal da cobranca — um unico editor.
            // O formulario nativo so aparece como fallback (sem surface ou
            // canal bloqueado), nunca como segundo editor paralelo.
            const surfacePrincipal = Boolean(superficie) && !bloqueadoCanal && !surfacesFalhas[chave];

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

                {!surfacePrincipal && conflitoVersao && !conflitoVersao.revisado && (
                  <div className="drawer-field" role="alert">
                    <p className="erro-campo">
                      O contexto desta decisão mudou. Revise o texto contra a cópia atual do pedido antes de
                      confirmar; o próximo clique explícito usará a versão observada e criará uma operação nova.
                    </p>
                    <button
                      type="button"
                      className="botao"
                      onClick={() =>
                        setConflitosVersao((prev) =>
                          prev[chave] ? { ...prev, [chave]: { ...prev[chave]!, revisado: true } } : prev,
                        )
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
                        Boolean(conflitoVersao && !conflitoVersao.revisado)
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
