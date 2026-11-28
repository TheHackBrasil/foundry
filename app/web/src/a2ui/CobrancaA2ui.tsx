import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { A2uiSurface, createComponentImplementation } from '@a2ui/react';
import { Catalog, MessageProcessor } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import {
  ACAO_A2UI_CONFIRMAR_COBRANCA,
  validarMensagensA2uiOperacional,
} from '../../../shared/a2uiOperacional.ts';
import { CAMPOS_VIGIADOS, PARTES, type CampoVigiado, type Parte } from '../../../shared/model.ts';
import { ErroNotificacaoNaoEntregue, motivoNaoEntregaSemEfeito, type OpcoesNotificarDireto } from '../apiOps.ts';
import { ErroApi } from '../api.ts';

const CobrancaApi = {
  name: 'CobrancaOperacional',
  schema: z.object({
    draft: CommonSchemas.DynamicString,
    recipient: CommonSchemas.DynamicString,
    suggestedDraft: CommonSchemas.DynamicString,
    dirty: CommonSchemas.DynamicString,
    surfaceKey: CommonSchemas.DynamicString,
    status: CommonSchemas.DynamicString,
    receipt: CommonSchemas.DynamicString,
    versaoFatos: CommonSchemas.DynamicNumber,
    versaoConfirmacao: CommonSchemas.DynamicNumber,
    revisaoObrigatoria: CommonSchemas.DynamicString,
    versaoDecisao: z.number().optional(),
    onConfirm: CommonSchemas.Action,
  }),
};

type AcaoCobranca = {
  name?: string;
  context?: Record<string, unknown>;
};

function idHtmlSurface(surfaceKey: unknown, instancia: string): string {
  // surfaceKey identifica a surface; a instancia React (useId, estavel por
  // componente montado) garante unicidade no documento mesmo quando dois
  // turnos renderizam a mesma surface ao mesmo tempo.
  const base = typeof surfaceKey === 'string' ? surfaceKey.replaceAll(/[^A-Za-z0-9:_-]/g, '-') : 'desconhecida';
  return `${base}-${instancia.replaceAll(/[^A-Za-z0-9]/g, '')}`;
}

// O selo obrigatório manda mais que a comparação local: se um 409 chegar sem
// versaoAtual, o cartão ainda precisa mostrar a revisão em vez de escondê-la
// por coincidência numérica e travar a confirmação.
export function revisaoVersaoPendente(revisaoObrigatoria: unknown, versaoRevisada: number | null, versaoFatos: unknown): boolean {
  return revisaoObrigatoria === 'sim' || versaoRevisada !== versaoFatos;
}

const CobrancaDocumento = createComponentImplementation(CobrancaApi, ({ props }) => {
  // Estado de revisao explicita: so vive neste componente. Se os fatos
  // andarem de novo, a versao revisada deixa de casar e o conflito volta.
  const [versaoRevisada, setVersaoRevisada] = useState<number | null>(null);
  const instanciaId = useId();
  const aprovado = props.status === 'registrado';
  const vazio = typeof props.draft !== 'string' || !props.draft.trim();
  const longo = typeof props.draft === 'string' && props.draft.length > 300;
  const baseId = idHtmlSurface(props.surfaceKey, instanciaId);
  const textareaId = `a2ui-draft-${baseId}`;
  const ajudaId = `a2ui-draft-help-${baseId}`;
  const editadoPeloUsuario = props.dirty === 'sim';
  const divergenciaVersao =
    typeof props.versaoFatos === 'number' &&
    typeof props.versaoDecisao === 'number' &&
    props.versaoFatos !== props.versaoDecisao;
  // Autofork pode copiar o pedido com o mesmo totalEventos. O sinal de
  // revisão obrigatória cobre esse caso; divergência numérica cobre fatos que
  // andaram depois da emissão.
  const conflitoVersao = props.revisaoObrigatoria === 'sim' || divergenciaVersao;
  const revisaoPendente = revisaoVersaoPendente(props.revisaoObrigatoria, versaoRevisada, props.versaoFatos);
  // Aviso de fatos externos: so quando a versao dos fatos diverge da decisao
  // ou o texto sugerido mudou sem que o usuario tenha editado nada. Editar o
  // rascunho, sozinho, nunca acende este aviso.
  const externoMudou =
    conflitoVersao ||
    (!editadoPeloUsuario &&
      typeof props.suggestedDraft === 'string' &&
      typeof props.draft === 'string' &&
      props.suggestedDraft !== props.draft);
  return (
    <article className="despacho-card a2ui-cobranca" aria-label={`Cobrança A2UI para ${props.recipient}`}>
      <div className="domino-no-topo">
        <strong>{props.recipient}</strong>
        <span className={aprovado ? 'pilula-ok' : 'pilula-sutil'}>{aprovado ? 'registrado' : 'revisão humana'}</span>
      </div>
      <div className="drawer-field">
        <label htmlFor={textareaId}>Revisar mensagem</label>
        <textarea
          id={textareaId}
          className="despacho-textarea"
          value={props.draft ?? ''}
          onChange={(event) => {
            props.setDraft(event.target.value);
            props.setDirty('sim');
          }}
          disabled={aprovado || props.status === 'enviando'}
          aria-invalid={vazio || longo || undefined}
          aria-describedby={ajudaId}
        />
        <span id={ajudaId} className={longo ? 'pilula-erro' : 'meta'}>
          {(props.draft ?? '').length}/300 caracteres; o texto exato vai para a auditoria
        </span>
      </div>
      {externoMudou && (
        <p className="meta" role="note">
          Os fatos do pedido mudaram fora deste formulário; seu rascunho local foi preservado.
        </p>
      )}
      {vazio && <p className="erro-campo">Escreva a mensagem antes de avisar.</p>}
      {longo && <p className="erro-campo">Reduza a mensagem para 300 caracteres.</p>}
      {conflitoVersao && revisaoPendente && !aprovado && (
        <div className="drawer-field" role="alert">
          <p className="erro-campo">
            Os fatos do pedido mudaram: esta decisão foi tomada na versão {props.versaoDecisao} e os dados atuais
            estão na versão {typeof props.versaoFatos === 'number' ? props.versaoFatos : 'desconhecida'}. Revise o
            texto contra os dados novos antes de confirmar.
          </p>
          <button
            type="button"
            className="botao"
            onClick={() => {
              if (typeof props.versaoFatos !== 'number') {
                setVersaoRevisada(null);
                return;
              }
              // Promoção explícita: este clique copia a versão observada para
              // a versão usada pela confirmação e libera a revisão pendente.
              props.setVersaoConfirmacao(props.versaoFatos);
              props.setRevisaoObrigatoria('nao');
              setVersaoRevisada(props.versaoFatos);
            }}
          >
            Revisei o texto com os dados atuais
          </button>
        </div>
      )}
      <div className="despacho-acoes">
        <button
          type="button"
          className="cmd-btn-enviar"
          disabled={
            aprovado ||
            props.status === 'enviando' ||
            vazio ||
            longo ||
            (conflitoVersao && revisaoPendente)
          }
          onClick={() => void props.onConfirm()}
        >
          {props.status === 'enviando' ? 'Enviando…' : aprovado ? 'Envio registrado' : 'Confirmar envio'}
        </button>
      </div>
      {props.receipt && (
        <p role="status" className={props.status === 'erro' ? 'pilula-erro' : 'pilula-ok'}>
          {props.receipt}
        </p>
      )}
    </article>
  );
});

export const catalogoCobrancaOperacional = new Catalog('https://forseti.example/catalogs/operacao/v1', '1.0', [CobrancaDocumento], []);

export function acaoCobrancaPermitida(acao: AcaoCobranca): boolean {
  return acao.name === ACAO_A2UI_CONFIRMAR_COBRANCA;
}

// Classifica a falha do envio para decidir se a próxima confirmação explícita
// do operador deve cunhar operação nova (sufixo :rN). 'sem_efeito': o provedor
// recusou antes de qualquer tentativa e a operação morreu sem efeito possível.
// 'conflito': o operacaoId já representa outra decisão, foi revogado ou a
// versão da decisão ficou obsoleta — reutilizá-lo é beco sem saída. 'outra':
// conservador, mesma operação.
export function tipoFalhaNotificacao(erro: unknown): 'sem_efeito' | 'conflito' | 'outra' {
  if (erro instanceof ErroNotificacaoNaoEntregue && motivoNaoEntregaSemEfeito(erro.motivo)) return 'sem_efeito';
  if (
    erro instanceof ErroApi &&
    (erro.codigo === 'operacao_conflitante' || erro.codigo === 'aprovacao_revogada' || erro.codigo === 'versao_obsoleta')
  ) {
    return 'conflito';
  }
  return 'outra';
}

// Reconciliação de stream: depois da criação, fatos e componentes podem ser
// atualizados; /draft, /form, /status e /receipt são estado local do formulário
// e nunca são reescritos por uma reemissão externa do mesmo bloco.
export function mensagensA2uiParaProcessar(
  mensagens: Array<Record<string, unknown>>,
  surfaceJaExiste: boolean,
): Array<Record<string, unknown>> {
  const validacao = validarMensagensA2uiOperacional(mensagens);
  if (!validacao.ok) throw new Error(validacao.erro);
  if (!surfaceJaExiste) return mensagens;
  return mensagens.filter((mensagem) => {
    if (mensagem['createSurface']) return false;
    // Componentes carregam a identidade da decisao (versaoDecisao/operacaoId
    // fixados na criacao): reemissao externa atualiza so fatos, nunca a
    // decisao — promover versao exige revisao explicita do usuario.
    if (mensagem['updateComponents']) return false;
    const dados = mensagem['updateDataModel'] as { path?: unknown } | undefined;
    if (!dados) return true;
    return dados.path === '/facts';
  });
}

export function reconciliarRascunhoNaoEditado(surface: { dataModel: { get: (path: string) => unknown; set: (path: string, value: unknown) => unknown } }): void {
  const editado = surface.dataModel.get('/form/editado');
  const fatos = surface.dataModel.get('/facts') as { suggestedDraft?: unknown } | undefined;
  if (editado !== 'sim' && typeof fatos?.suggestedDraft === 'string') {
    surface.dataModel.set('/draft', fatos.suggestedDraft);
  }
}

function contextoValido(ctx: Record<string, unknown>): { parte: Parte; campo?: CampoVigiado; mensagem: string; versao: number; versaoDecisao: number; operacaoId: string } | null {
  const parte = typeof ctx['parte'] === 'string' && (PARTES as readonly string[]).includes(ctx['parte']) ? (ctx['parte'] as Parte) : null;
  const campoBruto = ctx['campo'];
  const campo = typeof campoBruto === 'string' && (CAMPOS_VIGIADOS as readonly string[]).includes(campoBruto) ? (campoBruto as CampoVigiado) : undefined;
  const mensagem = typeof ctx['draft'] === 'string' ? ctx['draft'] : '';
  const versao = typeof ctx['versao'] === 'number' && Number.isInteger(ctx['versao']) && ctx['versao'] >= 0 ? ctx['versao'] : null;
  const versaoDecisao =
    typeof ctx['versaoDecisao'] === 'number' && Number.isInteger(ctx['versaoDecisao']) && ctx['versaoDecisao'] >= 0
      ? ctx['versaoDecisao']
      : null;
  const operacaoId = typeof ctx['operacaoId'] === 'string' && /^[A-Za-z0-9:_-]{8,80}$/.test(ctx['operacaoId']) ? ctx['operacaoId'] : null;
  if (!parte || !mensagem.trim() || mensagem.length > 300 || versao === null || versaoDecisao === null || !operacaoId) return null;
  return { parte, ...(campo ? { campo } : {}), mensagem, versao, versaoDecisao, operacaoId };
}

// A operação nova é derivada somente no clique de confirmação: uma decisão
// promovida depois de revisão vira :r1; falhas de conflito/sem efeito já
// registradas avançam para :rN. Nada aqui é escrito automaticamente no stream.
export function operacaoNotificacaoA2ui(
  valido: { versao: number; versaoDecisao: number; operacaoId: string },
  tentativa: number,
): string {
  const promovida = valido.versao !== valido.versaoDecisao;
  const numero = tentativa > 0 ? tentativa : promovida ? 1 : 0;
  return numero > 0 ? `${valido.operacaoId}:r${numero}`.slice(0, 80) : valido.operacaoId;
}

export interface SuperficieCobrancaA2uiProps {
  superficie: {
    surfaceId: string;
    operacaoId: string;
    mensagens: Array<Record<string, unknown>>;
  } | undefined;
  aoNotificar: (parte: Parte, campo: CampoVigiado | undefined, opcoes: OpcoesNotificarDireto) => Promise<void>;
  // Edição explícita feita no cartão nativo antes de abrir a surface. É uma
  // ação local do usuário, não uma atualização externa de fatos.
  draftLocalEditado?: string;
  // Aviso ao pai quando a surface não sobe (payload inválido, catálogo
  // ausente): o pai passa a renderizar o editor nativo de verdade no lugar,
  // em vez de uma nota apontando para um cartão que não existe.
  aoFalhar?: () => void;
}

export function CobrancaA2ui({ superficie, aoNotificar, draftLocalEditado, aoFalhar }: SuperficieCobrancaA2uiProps) {
  const surfaceId = superficie?.surfaceId ?? 'surface-ausente';
  const aoNotificarRef = useRef(aoNotificar);
  aoNotificarRef.current = aoNotificar;

  const inicial = useMemo(() => {
    if (!superficie) return { processor: null, erro: 'Surface A2UI não veio no bloco do servidor.' };
    const processador = new MessageProcessor([catalogoCobrancaOperacional], (acao: AcaoCobranca) => {
      const falhar = (texto: string) => {
        processador.processMessages([
          { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'erro' } },
          { version: '1.0', updateDataModel: { surfaceId, path: '/receipt', value: texto } },
        ] as never);
      };
      if (!acaoCobrancaPermitida(acao)) {
        falhar('Ação A2UI fora do catálogo foi bloqueada.');
        return;
      }
      const ctx = acao.context ?? {};
      const valido = contextoValido(ctx);
      if (!valido) {
        falhar('Ação A2UI chegou sem texto, versão ou operação válidos.');
        return;
      }
      processador.processMessages([
        { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'enviando' } },
      ] as never);
      const surfaceAtual = processador.getSurfaces().get(surfaceId);
      const tentativa = typeof surfaceAtual?.dataModel.get('/retry') === 'number' ? (surfaceAtual.dataModel.get('/retry') as number) : 0;
      const operacaoTentativa = operacaoNotificacaoA2ui(valido, tentativa);
      void aoNotificarRef.current(valido.parte, valido.campo, {
        mensagem: valido.mensagem,
        versao: valido.versao,
        operacaoId: operacaoTentativa,
      }).then(
        () => {
          processador.processMessages([
            { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'registrado' } },
            { version: '1.0', updateDataModel: { surfaceId, path: '/receipt', value: 'Texto exato registrado na auditoria do pedido.' } },
          ] as never);
        },
        (erro: unknown) => {
          // Tanto a falha sem efeito quanto o conflito/revogação preparam o
          // sufixo de nova operação — mas nada é reenviado aqui: quem cunha a
          // operação nova é o clique explícito do operador em "Confirmar
          // envio" depois de revisar o texto, uma decisão humana nova. Falha
          // conservadora (falha_envio etc.) mantém a mesma operação.
          const tipoFalha = tipoFalhaNotificacao(erro);
          if (tipoFalha !== 'outra' && erro instanceof Error) {
            const atualizacoes: Array<Record<string, unknown>> = [
              { version: '1.0', updateDataModel: { surfaceId, path: '/retry', value: tentativa + 1 } },
            ];
            if (erro instanceof ErroApi && erro.codigo === 'versao_obsoleta') {
              const fatos = surfaceAtual?.dataModel.get('/facts');
              const form = surfaceAtual?.dataModel.get('/form');
              if (typeof fatos === 'object' && fatos !== null && !Array.isArray(fatos)) {
                const versaoObservada = erro.versaoAtual;
                atualizacoes.push({
                  version: '1.0',
                  updateDataModel: {
                    surfaceId,
                    path: '/facts',
                    value: {
                      ...(fatos as Record<string, unknown>),
                      ...(typeof versaoObservada === 'number' ? { versaoAtual: versaoObservada } : {}),
                    },
                  },
                });
              }
              if (typeof form === 'object' && form !== null && !Array.isArray(form)) {
                // Mesmo quando o autofork copia o pedido com o mesmo
                // totalEventos, a decisão mudou de contexto. Este selo impede
                // confirmar sem revisão humana explícita.
                atualizacoes.push({
                  version: '1.0',
                  updateDataModel: {
                    surfaceId,
                    path: '/form',
                    value: { ...(form as Record<string, unknown>), revisaoObrigatoria: 'sim' },
                  },
                });
              }
            }
            processador.processMessages(atualizacoes as never);
            const complemento =
              tipoFalha === 'conflito'
                ? ' Revise o texto e confirme de novo: esse clique explícito cria uma operação nova.'
                : ' Uma nova tentativa usará uma nova operação.';
            falhar(`${erro.message}${complemento}`);
            return;
          }
          falhar(erro instanceof Error ? erro.message : 'Não foi possível avisar.');
        },
      );
    }, { version: '1.0' });
    try {
      const iniciais = mensagensA2uiParaProcessar(superficie.mensagens, false);
      const erros = processador.processMessagesWithErrors(iniciais as never);
      if (erros.length > 0) return { processor: null, erro: erros[0] ? JSON.stringify(erros[0]) : 'Surface A2UI inválida.' };
      return { processor: processador, erro: null };
    } catch (erro) {
      return { processor: null, erro: erro instanceof Error ? erro.message : 'Surface A2UI inválida.' };
    }
    // A surface é estável por cartão/parte; reemissões entram no efeito abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceId]);

  useEffect(() => {
    const processador = inicial.processor;
    if (!processador || !superficie) return;
    try {
      const existente = processador.getSurfaces().has(surfaceId);
      const atualizadas = mensagensA2uiParaProcessar(superficie.mensagens, existente);
      processador.processMessagesWithErrors(atualizadas as never);
      const surface = processador.getSurfaces().get(surfaceId);
      if (existente && surface) reconciliarRascunhoNaoEditado(surface);
    } catch {
      // Mensagem inválida ou fora de ordem não derruba o cartão nativo nem o rascunho.
    }
  }, [inicial.processor, superficie, surfaceId]);

  useEffect(() => {
    const processador = inicial.processor;
    if (!processador || draftLocalEditado === undefined) return;
    processador.processMessages([
      { version: '1.0', updateDataModel: { surfaceId, path: '/draft', value: draftLocalEditado } },
      // Edição feita fora da surface (cartão nativo) é edição humana do mesmo
      // jeito: sem este selo o reconciliador regravava o rascunho a cada
      // reemissão de fatos e o texto digitado se perdia.
      { version: '1.0', updateDataModel: { surfaceId, path: '/form/editado', value: 'sim' } },
    ] as never);
  }, [inicial.processor, surfaceId, draftLocalEditado]);

  const aoFalharRef = useRef(aoFalhar);
  aoFalharRef.current = aoFalhar;
  useEffect(() => {
    if (inicial.erro) aoFalharRef.current?.();
  }, [inicial.erro]);

  if (inicial.erro) {
    return <p className="dica">Cartão interativo indisponível; o editor abaixo cobre o mesmo envio. {inicial.erro}</p>;
  }
  const surface = inicial.processor?.getSurfaces().get(surfaceId);
  if (!surface) return <p className="dica">Surface A2UI ainda não foi criada; use o cartão operacional nativo.</p>;
  return <A2uiSurface surface={surface} />;
}
