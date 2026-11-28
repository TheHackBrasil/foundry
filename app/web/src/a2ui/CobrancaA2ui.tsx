import { useEffect, useMemo, useRef, useState } from 'react';
import { A2uiSurface, createComponentImplementation } from '@a2ui/react';
import { Catalog, MessageProcessor } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import type { CampoVigiado, Parte } from '../../../shared/model.ts';
import type { OpcoesNotificarDireto } from '../apiOps.ts';
import { rotuloParte } from '../format.ts';

const CobrancaApi = {
  name: 'CobrancaOperacional',
  schema: z.object({
    draft: CommonSchemas.DynamicString,
    recipient: CommonSchemas.DynamicString,
    status: CommonSchemas.DynamicString,
    receipt: CommonSchemas.DynamicString,
    onConfirm: CommonSchemas.Action,
  }),
};

type AcaoCobranca = {
  name?: string;
  context?: Record<string, unknown>;
};

const CobrancaDocumento = createComponentImplementation(CobrancaApi, ({ props }) => {
  const aprovado = props.status === 'registrado';
  const vazio = typeof props.draft !== 'string' || !props.draft.trim();
  const longo = typeof props.draft === 'string' && props.draft.length > 300;
  return (
    <article className="despacho-card a2ui-cobranca" aria-label={`Cobrança A2UI para ${props.recipient}`}>
      <div className="domino-no-topo">
        <strong>{props.recipient}</strong>
        <span className={aprovado ? 'pilula-ok' : 'pilula-sutil'}>{aprovado ? 'registrado' : 'revisão humana'}</span>
      </div>
      <div className="drawer-field">
        <label htmlFor="a2ui-draft">Mensagem aprovada</label>
        <textarea
          id="a2ui-draft"
          className="despacho-textarea"
          value={props.draft ?? ''}
          onChange={(event) => props.setDraft(event.target.value)}
          disabled={aprovado || props.status === 'enviando'}
          aria-invalid={vazio || longo || undefined}
          aria-describedby="a2ui-draft-help"
        />
        <span id="a2ui-draft-help" className={longo ? 'pilula-erro' : 'meta'}>
          {(props.draft ?? '').length}/300 caracteres; o texto exato vai para a auditoria
        </span>
      </div>
      {vazio && <p className="erro-campo">Escreva a mensagem antes de avisar.</p>}
      {longo && <p className="erro-campo">Reduza a mensagem para 300 caracteres.</p>}
      <div className="despacho-acoes">
        <span className="meta">A2UI 1.0 · catálogo Forseti</span>
        <button
          type="button"
          className="cmd-btn-enviar"
          disabled={aprovado || props.status === 'enviando' || vazio || longo}
          onClick={() => void props.onConfirm()}
        >
          {props.status === 'enviando' ? 'Avisando…' : aprovado ? 'Aviso registrado' : `Avisar ${props.recipient}`}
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

export function mensagensCobrancaA2ui(input: {
  surfaceId: string;
  parte: Parte;
  campo?: CampoVigiado;
  mensagem: string;
  versao: number;
  operacaoId: string;
}) {
  return [
    { version: '1.0', createSurface: { surfaceId: input.surfaceId, catalogId: catalogoCobrancaOperacional.id } },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId: input.surfaceId,
        path: '/',
        value: { draft: input.mensagem, recipient: rotuloParte(input.parte), status: 'rascunho', receipt: '', versaoAtual: input.versao },
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: input.surfaceId,
        components: [
          {
            id: 'root',
            component: 'CobrancaOperacional',
            draft: { '@path': '/draft' },
            recipient: { '@path': '/recipient' },
            status: { '@path': '/status' },
            receipt: { '@path': '/receipt' },
            onConfirm: {
              event: {
                name: 'confirmarCobranca',
                context: {
                  draft: { '@path': '/draft' },
                  parte: input.parte,
                  ...(input.campo ? { campo: input.campo } : {}),
                  versao: { '@path': '/versaoAtual' },
                  operacaoId: input.operacaoId,
                },
              },
            },
          },
        ],
      },
    },
  ];
}

export function acaoCobrancaPermitida(acao: AcaoCobranca): boolean {
  return acao.name === 'confirmarCobranca';
}

export function CobrancaA2ui({
  surfaceId,
  parte,
  campo,
  mensagem,
  versao,
  aoNotificar,
}: {
  surfaceId: string;
  parte: Parte;
  campo?: CampoVigiado;
  mensagem: string;
  versao: number;
  aoNotificar: (parte: Parte, campo: CampoVigiado | undefined, opcoes: OpcoesNotificarDireto) => Promise<void>;
}) {
  const operacaoRef = useRef(`${surfaceId.replaceAll(/[^A-Za-z0-9]/g, '').slice(0, 18)}${Date.now().toString(36)}`.slice(0, 72));
  const aoNotificarRef = useRef(aoNotificar);
  aoNotificarRef.current = aoNotificar;
  const [erroInicial, setErroInicial] = useState<string | null>(null);

  const processor = useMemo(() => {
    const processador = new MessageProcessor([catalogoCobrancaOperacional], (acao: AcaoCobranca) => {
      if (!acaoCobrancaPermitida(acao)) return;
      const ctx = acao.context ?? {};
      const draft = typeof ctx['draft'] === 'string' ? ctx['draft'] : '';
      const parteCtx = ctx['parte'] as Parte;
      const campoCtx = ctx['campo'] as CampoVigiado | undefined;
      const operacaoId = typeof ctx['operacaoId'] === 'string' ? ctx['operacaoId'] : operacaoRef.current;
      processador.processMessages([
        { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'enviando' } },
      ]);
      void aoNotificarRef.current(parteCtx, campoCtx, {
        mensagem: draft,
        versao: typeof ctx['versao'] === 'number' ? ctx['versao'] : versao,
        operacaoId,
      }).then(
        () => {
          processador.processMessages([
            { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'registrado' } },
            { version: '1.0', updateDataModel: { surfaceId, path: '/receipt', value: 'Texto exato registrado na auditoria do pedido.' } },
          ]);
        },
        (erro: unknown) => {
          const texto = erro instanceof Error ? erro.message : 'Não foi possível avisar.';
          processador.processMessages([
            { version: '1.0', updateDataModel: { surfaceId, path: '/status', value: 'erro' } },
            { version: '1.0', updateDataModel: { surfaceId, path: '/receipt', value: texto } },
          ]);
        },
      );
    }, { version: '1.0' });
    try {
      processador.processMessages(
        mensagensCobrancaA2ui({ surfaceId, parte, campo, mensagem, versao, operacaoId: operacaoRef.current }) as never,
      );
    } catch (erro) {
      setErroInicial(erro instanceof Error ? erro.message : 'Surface A2UI inválida.');
    }
    return processador;
    // A surface é estável por card/parte; atualizações externas chegam pelo efeito abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceId]);

  useEffect(() => {
    try {
      processor.processMessages([
        { version: '1.0', updateDataModel: { surfaceId, path: '/draft', value: mensagem } },
        { version: '1.0', updateDataModel: { surfaceId, path: '/versaoAtual', value: versao } },
      ] as never);
    } catch {
      // Mensagem de atualização fora de ordem não derruba o card nativo.
    }
  }, [processor, surfaceId, mensagem, versao]);

  if (erroInicial) {
    return <p className="dica">Surface A2UI indisponível; use o cartão operacional nativo. {erroInicial}</p>;
  }
  const surface = processor.getSurfaces().get(surfaceId);
  if (!surface) return <p className="dica">Surface A2UI ainda não foi criada.</p>;
  return <A2uiSurface surface={surface} />;
}
