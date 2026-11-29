import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import {
  CAMPOS_VIGIADOS,
  FONTES_DOCUMENTO,
  type CamposObservados,
  type CampoVigiado,
  type FonteDocumento,
  type ItemRevisao,
} from '../../../shared/model.ts';
import { decidirRevisao, garantirEstilosOps, listarRevisao } from '../apiOps.ts';
import { obterPedido } from '../api.ts';
import {
  chaveCurta,
  formatarConfianca,
  formatarMomento,
  formatarValor,
  rotuloCampo,
  rotuloFonte,
} from '../format.ts';
import { usePresencaAnimada } from '../usePresencaAnimada.ts';
import { useFocoInicialDialogo } from '../useFocoInicialDialogo.ts';
import { EvidenciaBotao, EvidenciaHash } from '../operacao/LinhaTempoCaso.tsx';
import { obterEvidenciaRevisao } from '../operacao/api.ts';
import { IconeConfere, IconeDiverge, IconeErro, IconeFechar, IconeOk } from './icones.tsx';

// Quem chamou a revisão (spec 0019, RF16): o caso/pedido em contexto sobe na
// fila e itemId rola até o item exato do deep link. Só ids — nada de token.
export interface RevisaoContexto {
  casoId?: string;
  pedidoId?: string;
  itemId?: number;
}

export interface DrawerRevisaoProps {
  aberto: boolean;
  aoFechar: () => void;
  aoAtualizar?: () => void;
  aoAnunciar?: (texto: string) => void;
  contexto?: RevisaoContexto | null;
}

export interface ParticaoRevisao {
  doCaso: ItemRevisao[];
  outros: ItemRevisao[];
}

// As declarações do pedido em contexto primeiro; o resto da fila fica em
// "Restante da fila" — sem esconder itens nem reescrever a fila.
export function particionarRevisao(
  itens: readonly ItemRevisao[],
  pedidoId: string | undefined,
): ParticaoRevisao {
  if (!pedidoId) return { doCaso: [], outros: [...itens] };
  const doCaso: ItemRevisao[] = [];
  const outros: ItemRevisao[] = [];
  for (const i of itens) (i.payload?.['pedidoId'] === pedidoId ? doCaso : outros).push(i);
  return { doCaso, outros };
}

// O que a decisão faz de verdade, por tipo de item — a consequência real que
// já está no pipeline, não um botão cenográfico.
export function consequenciaRevisao(item: ItemRevisao): { aprovar: string; descartar: string } {
  // Comprovante (contrato 0032): a decisão humana grava o veredito no
  // pedido — nunca promove o documento nem a leitura. Sem pedido
  // vinculado o item resolve a fila sem evento, e o texto diz isso.
  if (item.origem === 'comprovante') {
    const vinculado = Boolean(item.payload?.['pedidoId']);
    return {
      aprovar: vinculado
        ? 'Registra o veredito "comprovante aceito" no pedido; a leitura não muda.'
        : 'Resolve o item na fila; sem pedido vinculado o veredito não é gravado.',
      descartar: vinculado
        ? 'Registra o veredito "comprovante descartado" no pedido; a leitura não muda.'
        : 'Tira o item da fila; sem pedido vinculado nenhum veredito é gravado.',
    };
  }
  if (item.proposta) {
    return {
      aprovar: 'Roda a planilha pelo mapeamento proposto e salva o template do remetente.',
      descartar: 'Tira a planilha da fila; nada é gravado no pedido.',
    };
  }
  if (item.payload?.['docTipo'] === 'status_declarado') {
    return {
      aprovar: 'Grava a declaração no pedido e avisa o operador da resposta.',
      descartar: 'Tira a declaração da fila; o operador segue sem ela.',
    };
  }
  return {
    aprovar: 'Grava o documento no registro do pedido.',
    descartar: 'Tira o item da fila; nada é gravado.',
  };
}

// Declarado x estado atual do pedido, linha a linha — só quando a projeção
// respondeu (API/projeção permitindo).
export function linhasContraAtual(
  campos: Array<[CampoVigiado, unknown]>,
  atual: CamposObservados | null | undefined,
): Array<{ campo: string; rotulo: string; declarado: string; agora: string }> {
  return campos.map(([k, v]) => ({
    campo: k,
    rotulo: rotuloCampo(k),
    declarado: formatarValor(k, v),
    agora: atual ? formatarValor(k, atual[k]) : '—',
  }));
}

const FONTES_SET = new Set<string>(FONTES_DOCUMENTO);
const CAMPOS_SET = new Set<string>(CAMPOS_VIGIADOS);

const ROTULO_MOTIVO = new Map<string, string>([
  ['xlsx_layout_desconhecido', 'Planilha com colunas fora do padrão'],
  ['pedido_desconhecido', 'Documento sem pedido correspondente no registro'],
  ['confianca_baixa', 'Extração com confiança abaixo do mínimo'],
  ['chave_nfe_ausente', 'Chave da NF-e não encontrada no documento'],
  ['llm_nao_configurada', 'Extração por IA indisponível nesta instalação'],
  ['llm_falhou', 'Falha na extração por IA'],
  ['extracao_invalida', 'Retorno inválido na extração do documento'],
  ['pdf_sem_texto_extraivel', 'PDF sem camada de texto extraível'],
  ['anexo_rejeitado', 'Anexo rejeitado na leitura de e-mail'],
  // Motivos do canal de declarações do operador e do e-mail assinado (spec 0019).
  ['canal_sem_assinatura', 'Resposta em canal sem assinatura verificada'],
  ['dkim_nao_verificado', 'E-mail sem assinatura verificada'],
  ['extracao_indisponivel', 'Extração da declaração indisponível'],
  ['evidencia_vazia', 'Mensagem sem texto para extrair'],
  ['fonte_invalida', 'Fonte fora do canal do operador'],
  ['data_referencia_invalida', 'Data de referência da declaração inválida'],
  ['resposta_baixa_confianca', 'Resposta lida com confiança baixa'],
  // Motivos da leitura de comprovante por visão (contrato 0032, RF3/RF8).
  ['comprovante_visao_desligada', 'Comprovante sem leitura por visão nesta instalação'],
  ['comprovante_sem_permissao', 'Leitura do comprovante não autorizada pela política'],
  ['comprovante_nao_lido', 'Comprovante recebido sem leitura concluída'],
  ['comprovante_sem_pedido', 'Comprovante sem pedido correspondente no registro'],
  ['documento_diverge', 'Comprovante diverge da declaração da transportadora'],
  ['leitura_inconclusiva', 'Leitura do comprovante inconclusiva'],
]);

export function rotuloMotivo(codigo: string): string {
  return ROTULO_MOTIVO.get(codigo) ?? codigo.replaceAll('_', ' ');
}

// Condicao e rotulo do botao positivo. Comprovante e decidido pela rota
// propria mesmo sem pedido: nesse caso a acao conclui a revisao, sem
// prometer gravacao em pedido ou validacao da entrega.
export function acaoAprovarRevisao(
  item: ItemRevisao,
  opcoes: { pedidoId: string | null; temCsvCompleto: boolean; truncado: boolean },
): { permite: boolean; rotulo: string } {
  if (item.origem === 'comprovante') {
    return {
      permite: true,
      rotulo: opcoes.pedidoId ? 'Registrar veredito' : 'Concluir revisão',
    };
  }
  if (item.proposta && opcoes.temCsvCompleto && !opcoes.truncado) {
    return { permite: true, rotulo: 'Aprovar e salvar template' };
  }
  return { permite: Boolean(opcoes.pedidoId), rotulo: 'Aprovar e gravar' };
}

function rotuloCampoMapeado(campo: string): string {
  if (campo === 'pedidoId') return 'Chave do pedido (NF-e)';
  if (CAMPOS_SET.has(campo)) return rotuloCampo(campo as CampoVigiado);
  return campo;
}

function rotuloOrigem(origem: string): string {
  if (origem === 'comprovante') return 'comprovante de entrega';
  if (FONTES_SET.has(origem)) return rotuloFonte(origem as FonteDocumento);
  return origem;
}

function lerString(obj: Record<string, unknown>, chave: string): string | null {
  const v = obj[chave];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

// Declaracao extraida de resposta (e-mail, WhatsApp, ligacao): os campos
// vigiados que o extrator leu e o que mais ele anotou nos dados. E o que o
// analista confere antes de aprovar.
interface Declarada {
  campos: Array<[CampoVigiado, unknown]>;
  observacao: string | null;
  local: string | null;
  alertaInstrucao: boolean;
}

export function lerDeclarada(p: Record<string, unknown>): Declarada | null {
  if (p['docTipo'] !== 'status_declarado') return null;
  const brutos = p['campos'] && typeof p['campos'] === 'object' ? (p['campos'] as Record<string, unknown>) : {};
  const dados = p['dados'] && typeof p['dados'] === 'object' ? (p['dados'] as Record<string, unknown>) : {};
  const campos = CAMPOS_VIGIADOS.filter((k) => brutos[k] !== undefined && brutos[k] !== null).map(
    (k) => [k, brutos[k]] as [CampoVigiado, unknown],
  );
  return {
    campos,
    observacao: lerString(dados, 'observacao'),
    local: lerString(dados, 'local'),
    alertaInstrucao: dados['alertaInstrucao'] === true,
  };
}

function dividirLinhaCsv(linha: string, delim: string): string[] {
  const celulas: string[] = [];
  let atual = '';
  let emAspas = false;
  for (let i = 0; i < linha.length; i += 1) {
    const ch = linha[i] ?? '';
    if (ch === '"') {
      if (emAspas && linha[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else {
        emAspas = !emAspas;
      }
    } else if (ch === delim && !emAspas) {
      celulas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  celulas.push(atual.trim());
  return celulas;
}

function parseAmostraCsv(amostra: string): { cabecalho: string[]; linhas: string[][] } | null {
  const brutas = amostra
    .replaceAll('\r\n', '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);
  const primeira = brutas[0];
  if (!primeira) return null;
  const virgulas = (primeira.match(/,/g) ?? []).length;
  const pontoVirgulas = (primeira.match(/;/g) ?? []).length;
  const delim = pontoVirgulas > virgulas ? ';' : ',';
  const cabecalho = dividirLinhaCsv(primeira, delim);
  if (cabecalho.length < 2) return null;
  const linhas = brutas.slice(1).map((l) => dividirLinhaCsv(l, delim));
  return { cabecalho, linhas };
}

function focoElementos(container: HTMLElement): HTMLElement[] {
  const seletores =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(seletores)).filter(
    (el) => el.offsetParent !== null,
  );
}

export interface CartaoRevisaoProps {
  item: ItemRevisao;
  contexto?: RevisaoContexto | null;
  decidindo: boolean;
  // Estado atual do pedido citado quando a projeção já respondeu; undefined
  // = ainda lendo ou item sem pedido, null = leitura falhou.
  atualPedido: CamposObservados | null | undefined;
  correcao: Record<string, string> | undefined;
  justificativa: string | undefined;
  aoDecidir: (
    item: ItemRevisao,
    status: 'aprovado' | 'descartado',
    corrigidos?: Record<string, unknown>,
  ) => void;
  aoCorrigir: (campo: CampoVigiado, valor: string) => void;
  aoJustificar: (texto: string) => void;
}

// Card de um item da fila: extraído do corpo do drawer para ser testável
// em markup (spec 0033, RF4). Nenhuma decisão sai daqui — o estado e a API
// continuam no DrawerRevisao, que injeta os callbacks.
export function CartaoRevisao({
  item,
  contexto,
  decidindo,
  atualPedido,
  correcao,
  justificativa,
  aoDecidir,
  aoCorrigir,
  aoJustificar,
}: CartaoRevisaoProps) {
  const p = item.payload ?? {};
  const dadosItem = p['dados'] && typeof p['dados'] === 'object' ? (p['dados'] as Record<string, unknown>) : {};
  const arquivo = lerString(p, 'arquivo');
  const planilha = lerString(p, 'planilha');
  const pedidoId = lerString(p, 'pedidoId');
  // Comprovante (contrato 0032): o item traz docId — hash da evidência
  // guardada — e o documento abre pela rota da própria revisão, que isola
  // por workspace. Com casoId no payload a rota do caso também vale;
  // preferir a da revisão mantém o item como fonte do fato.
  const docId = lerString(p, 'docId');
  const textoPreview = lerString(p, 'textoPreview');
  const declarada = lerDeclarada(p);
  const amostraCsv = lerString(p, 'amostraCsv');
  const detalhe = lerString(p, 'detalhe') ?? lerString(p, 'erro');
  const confiancaPayload =
    typeof p['confianca'] === 'number' && Number.isFinite(p['confianca'])
      ? p['confianca']
      : null;
  const truncado = p['truncado'] === true;
  const temCsvCompleto = typeof p['csvCompleto'] === 'string' && p['csvCompleto'].trim() !== '';
  const acaoAprovar = acaoAprovarRevisao(item, { pedidoId, temCsvCompleto, truncado });
  const podeAprovar = acaoAprovar.permite;
  const tabelaAmostra = amostraCsv ? parseAmostraCsv(amostraCsv) : null;
  const consequencia = item.status === 'pendente' ? consequenciaRevisao(item) : null;
  const desteCaso = Boolean(contexto?.pedidoId && pedidoId === contexto.pedidoId);
  const emFoco = contexto?.itemId === item.id;
  // Evidência da declaração: hash da mensagem do e-mail ou do operador, com
  // o caso do contexto como chave do endpoint de evidências.
  const hashesEvidencia = desteCaso
    ? [lerString(dadosItem, 'evidenciaHash'), lerString(p, 'emlHash')].filter(
        (h): h is string => h !== null,
      )
    : [];

  const classeStatus =
    item.status === 'pendente'
      ? 'pilula-coord'
      : item.status === 'aprovado'
        ? 'pilula-ok'
        : 'pilula-sutil';
  const textoStatus =
    item.status === 'pendente'
      ? 'Pendente'
      : item.status === 'aprovado'
        ? 'Aprovado'
        : 'Descartado';

  function valorOriginalTexto(campo: CampoVigiado, original: unknown): string {
    if (campo === 'previsaoEntrega') {
      const texto = String(original ?? '');
      const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(texto);
      return br ? `${br[3]}-${br[2]}-${br[1]}` : texto.slice(0, 10);
    }
    return String(original ?? '');
  }

  function valorCorrigidoTexto(campo: CampoVigiado, original: unknown): string {
    const editado = correcao?.[campo];
    if (editado !== undefined) return editado;
    return valorOriginalTexto(campo, original);
  }

  function corrigidosPendentes(decl: Declarada | null): Record<string, unknown> | undefined {
    if (!decl || !correcao) return undefined;
    const corrigidos: Record<string, unknown> = {};
    for (const [campo, original] of decl.campos) {
      const texto = correcao[campo];
      if (texto === undefined) continue;
      if (texto !== valorOriginalTexto(campo, original) && texto !== String(original ?? '')) {
        corrigidos[campo] = texto;
      }
    }
    return Object.keys(corrigidos).length > 0 ? corrigidos : undefined;
  }

  return (
    <article
      id={`revisao-item-${item.id}`}
      className="drawer-card"
      aria-label={`Item de revisão ${item.id}`}
      style={emFoco ? { boxShadow: 'inset 0 0 0 1.5px var(--change)' } : undefined}
    >
      <div className="palco-bloco-cab">
        <div className="palco-cab-linha">
          <span className={classeStatus}>{textoStatus}</span>
          <span className="pilula-neutra">{rotuloOrigem(item.origem)}</span>
          {desteCaso && <span className="pilula-warn">deste caso</span>}
          <span className="meta mono num">#{item.id}</span>
        </div>
        <time className="meta mono" dateTime={item.ts}>
          {formatarMomento(item.ts)}
        </time>
      </div>

      <div style={{ display: 'grid', gap: '0.25rem' }}>
        <strong style={{ fontSize: '0.90625rem' }}>{rotuloMotivo(item.motivo)}</strong>
        {(arquivo || planilha || pedidoId) && (
          <p className="meta">
            {arquivo && (
              <>
                Arquivo: <span className="mono">{arquivo}</span>
              </>
            )}
            {planilha && (
              <>
                {arquivo ? ' · ' : ''}Aba: {planilha}
              </>
            )}
            {pedidoId && (
              <>
                {arquivo || planilha ? ' · ' : ''}Pedido:{' '}
                <span className="mono">{chaveCurta(pedidoId)}</span>
              </>
            )}
          </p>
        )}
        {detalhe && <p className="meta">{detalhe}</p>}
      </div>

      {item.proposta && (
        <div style={{ display: 'grid', gap: '0.625rem' }}>
          <div className="registro-topo">
            <span className="pilula-warn">Proposta IA de mapeamento</span>
            <span className="confianca">
              <span className="confianca-trilha" aria-hidden="true">
                <span
                  className="confianca-barra"
                  style={
                    {
                      '--escala': Math.min(1, Math.max(0, item.proposta.confianca)),
                    } as CSSProperties
                  }
                />
              </span>
              <span>Confiança</span>
              <span className="mono num">{formatarConfianca(item.proposta.confianca)}</span>
            </span>
          </div>

          <p className="meta">{item.proposta.motivo}</p>

          <div style={{ overflowX: 'auto' }}>
            <table className="drawer-tabela">
              <thead>
                <tr>
                  <th scope="col">Coluna do arquivo</th>
                  <th scope="col">Campo Forseti</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(item.proposta.mapeamento).map(([coluna, campo]) => (
                  <tr key={coluna}>
                    <td className="mono">{coluna}</td>
                    <td>
                      <strong>{rotuloCampoMapeado(campo)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {tabelaAmostra ? (
            <div style={{ display: 'grid', gap: '0.3125rem' }}>
              <span className="meta">Prévia das linhas</span>
              <div style={{ overflowX: 'auto' }}>
                <table className="drawer-tabela">
                  <thead>
                    <tr>
                      {tabelaAmostra.cabecalho.map((col, idx) => (
                        <th key={`${col}-${idx}`} scope="col" className="mono">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tabelaAmostra.linhas.map((linha, rIdx) => (
                      <tr key={rIdx}>
                        {tabelaAmostra.cabecalho.map((_, cIdx) => (
                          <td key={cIdx} className="mono">
                            {linha[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : amostraCsv ? (
            <div style={{ display: 'grid', gap: '0.3125rem' }}>
              <span className="meta">Prévia da planilha</span>
              <pre className="drawer-pre">{amostraCsv}</pre>
            </div>
          ) : null}

          {truncado && (
            <p className="meta">
              Esta planilha excedeu o limite para reingestão pela fila. Exporte como CSV no padrão
              esperado ou descarte este item.
            </p>
          )}
        </div>
      )}

      {!item.proposta && (
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          {confiancaPayload !== null && (
            <div className="registro-topo">
              <span className="meta">Confiança da extração</span>
              <span className="confianca">
                <span className="confianca-trilha" aria-hidden="true">
                  <span
                    className="confianca-barra"
                    style={
                      {
                        '--escala': Math.min(1, Math.max(0, confiancaPayload)),
                      } as CSSProperties
                    }
                  />
                </span>
                <span className="mono num">{formatarConfianca(confiancaPayload)}</span>
              </span>
            </div>
          )}
          {declarada && (
            <div style={{ display: 'grid', gap: '0.3125rem' }}>
              <span className="meta">O que a transportadora declarou</span>
              {declarada.campos.length === 0 ? (
                <p className="meta">Nenhum campo foi extraído. Confira a evidência antes de decidir.</p>
              ) : pedidoId && atualPedido !== undefined ? (
                <div style={{ overflowX: 'auto' }}>
                  <table className="drawer-tabela">
                    <thead>
                      <tr>
                        <th scope="col">Campo</th>
                        <th scope="col">Declarado</th>
                        <th scope="col">No pedido agora</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhasContraAtual(declarada.campos, atualPedido).map((l) => (
                        <tr key={l.campo}>
                          <td>{l.rotulo}</td>
                          <td className="mono">{l.declarado}</td>
                          <td className="mono">{l.agora}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <dl style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', margin: 0 }}>
                  {declarada.campos.map(([k, v]) => (
                    <div key={k}>
                      <dt className="meta" style={{ margin: 0 }}>{rotuloCampo(k)}</dt>
                      <dd className="mono" style={{ margin: 0 }}>{formatarValor(k, v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {pedidoId && atualPedido === null && (
                <p className="meta">Não foi possível ler o estado atual do pedido para comparar.</p>
              )}
              {item.status === 'pendente' && declarada.campos.length > 0 && (
                <details className="revisao-correcao">
                  <summary>Corrigir extração antes de aprovar</summary>
                  <p className="meta">
                    A correção não altera o arquivo nem a mensagem original. O valor aprovado entra
                    no pedido com antes/depois, fonte e revisão registrados no ledger.
                  </p>
                  <div className="revisao-correcao-grade">
                    {declarada.campos.map(([campo, original]) => {
                      const valor = valorCorrigidoTexto(campo, original);
                      const id = `corrige-${item.id}-${campo}`;
                      return (
                        <label key={campo} htmlFor={id} className="revisao-correcao-campo">
                          <span className="meta">{rotuloCampo(campo)}</span>
                          {campo === 'status' ? (
                            <select
                              id={id}
                              value={valor}
                              onChange={(e) => aoCorrigir(campo, e.target.value)}
                            >
                              {['emitida', 'em_transito', 'atrasada', 'cancelada', 'entregue'].map((op) => (
                                <option key={op} value={op}>{op.replaceAll('_', ' ')}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              id={id}
                              type={campo === 'previsaoEntrega' ? 'date' : campo === 'volumes' || campo === 'pesoTotal' ? 'number' : 'text'}
                              min={campo === 'volumes' || campo === 'pesoTotal' ? 0 : undefined}
                              step={campo === 'pesoTotal' ? '0.001' : campo === 'volumes' ? 1 : undefined}
                              value={valor}
                              onChange={(e) => aoCorrigir(campo, e.target.value)}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                  <label className="revisao-correcao-campo" htmlFor={`justificativa-${item.id}`}>
                    <span className="meta">Justificativa da correção (opcional)</span>
                    <textarea
                      id={`justificativa-${item.id}`}
                      rows={2}
                      maxLength={500}
                      value={justificativa ?? ''}
                      onChange={(e) => aoJustificar(e.target.value)}
                      placeholder="Ex.: conferido com a mensagem original da transportadora"
                    />
                  </label>
                  <p className="meta">
                    Versão do item {item.ts}; a auditoria referencia a prévia disponível por hash, sem inventar linha ou coluna do arquivo original.
                  </p>
                </details>
              )}
              {hashesEvidencia.length > 0 && contexto?.casoId && (
                <div style={{ display: 'grid', gap: '0.3125rem' }}>
                  <span className="meta">Evidência da declaração</span>
                  <div className="palco-cab-linha">
                    {hashesEvidencia.map((h) => (
                      <EvidenciaHash
                        key={h}
                        casoId={contexto.casoId!}
                        hash={h}
                        rotulo="evidência da declaração"
                      />
                    ))}
                  </div>
                </div>
              )}
              {declarada.local && (
                <p style={{ margin: 0 }}>
                  <span className="meta">Local: </span>
                  {declarada.local}
                </p>
              )}
              {declarada.observacao && (
                <p style={{ margin: 0 }}>
                  <span className="meta">Observação: </span>
                  {declarada.observacao}
                </p>
              )}
              {declarada.alertaInstrucao && (
                <p className="aviso-erro" role="note">
                  A mensagem tenta dar ordens ao sistema. Leia com cuidado antes de aprovar.
                </p>
              )}
            </div>
          )}
          {docId && (
            <div style={{ display: 'grid', gap: '0.3125rem' }}>
              <span className="meta">Documento do comprovante</span>
              <EvidenciaBotao
                obter={() => obterEvidenciaRevisao(item.id)}
                rotulo="documento do comprovante"
                hash={docId}
              />
            </div>
          )}
          {textoPreview && (
            <div style={{ display: 'grid', gap: '0.3125rem' }}>
              <span className="meta">Trecho extraído</span>
              <pre className="drawer-pre">{textoPreview}</pre>
            </div>
          )}
          {item.status === 'pendente' && !podeAprovar && (
            <p className="meta">
              Sem chave de pedido nem proposta de mapeamento aprovável: descarte ou reenvie o
              documento corrigido.
            </p>
          )}
        </div>
      )}

      {consequencia && (
        <div style={{ display: 'grid', gap: '0.125rem' }} className="meta">
          <span>
            <strong>Aprovar:</strong> {consequencia.aprovar}
          </span>
          <span>
            <strong>Descartar:</strong> {consequencia.descartar}
          </span>
        </div>
      )}

      {item.status === 'pendente' && (
        <div className="despacho-acoes">
          {podeAprovar && (
            <button
              type="button"
              className="cmd-btn-enviar"
              disabled={decidindo}
              onClick={() => void aoDecidir(item, 'aprovado', corrigidosPendentes(declarada))}
            >
              {decidindo ? (
                <>
                  <span className="cmd-spinner" aria-hidden="true" />
                  Processando…
                </>
              ) : (
                <>
                  <IconeConfere />
                  {acaoAprovar.rotulo}
                </>
              )}
            </button>
          )}
          <button
            type="button"
            className="botao-sutil"
            disabled={decidindo}
            onClick={() => void aoDecidir(item, 'descartado')}
          >
            Descartar
          </button>
        </div>
      )}
    </article>
  );
}

export function DrawerRevisao({
  aberto,
  aoFechar,
  aoAtualizar,
  aoAnunciar,
  contexto,
}: DrawerRevisaoProps) {
  const tituloId = useId();
  const painelRef = useRef<HTMLDivElement>(null);
  const fecharBtnRef = useRef<HTMLButtonElement>(null);
  const triggerAnteriorRef = useRef<HTMLElement | null>(null);
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  const [itens, setItens] = useState<ItemRevisao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [decidindoId, setDecidindoId] = useState<number | null>(null);
  const [erroDecisao, setErroDecisao] = useState<string | null>(null);
  const [recibo, setRecibo] = useState<string | null>(null);
  // Estado atual de cada pedido citado por uma declaração — lido na projeção
  // para a coluna "No pedido agora"; null quando a leitura falha.
  const [atuais, setAtuais] = useState<ReadonlyMap<string, CamposObservados | null>>(new Map());
  const [correcoes, setCorrecoes] = useState<Record<number, Record<string, string>>>({});
  const [justificativas, setJustificativas] = useState<Record<number, string>>({});
  const presenca = usePresencaAnimada(aberto, 200);
  useFocoInicialDialogo(aberto && presenca.montado, painelRef, fecharBtnRef);

  useEffect(() => {
    garantirEstilosOps();
  }, []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroCarga(null);
    try {
      const r = await listarRevisao();
      setItens(Array.isArray(r.itens) ? r.itens : []);
    } catch (err) {
      setErroCarga(
        err instanceof Error ? err.message : 'Não foi possível carregar a fila de revisão.',
      );
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!aberto) return;
    triggerAnteriorRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setErroDecisao(null);
    setRecibo(null);
    void carregar();

    const anteriorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const aoTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        aoFecharRef.current();
        return;
      }
      if (e.key === 'Tab' && painelRef.current) {
        const focaveis = focoElementos(painelRef.current);
        if (focaveis.length === 0) return;
        const primeiro = focaveis[0];
        const ultimo = focaveis.at(-1);
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo?.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro?.focus();
        }
      }
    };

    document.addEventListener('keydown', aoTecla);
    return () => {
      document.removeEventListener('keydown', aoTecla);
      document.body.style.overflow = anteriorOverflow;
      triggerAnteriorRef.current?.focus({ preventScroll: true });
    };
  }, [aberto, carregar]);

  const { pendentes, decididos } = useMemo(() => {
    const pend: ItemRevisao[] = [];
    const dec: ItemRevisao[] = [];
    for (const item of itens) {
      if (item.status === 'pendente') pend.push(item);
      else dec.push(item);
    }
    pend.sort((a, b) => b.id - a.id);
    dec.sort((a, b) => b.id - a.id);
    return { pendentes: pend, decididos: dec };
  }, [itens]);

  // Em contexto de caso: as declarações do pedido sobem; o resto segue abaixo.
  const { doCaso, outros } = useMemo(
    () => particionarRevisao(pendentes, contexto?.pedidoId),
    [pendentes, contexto?.pedidoId],
  );

  // Estado atual dos pedidos citados por declarações pendentes — um GET por
  // pedido, só enquanto o drawer está aberto (a API permite; falha vira "—").
  useEffect(() => {
    if (!aberto || pendentes.length === 0) return;
    const pids = new Set<string>();
    for (const i of pendentes) {
      const pid = i.payload?.['pedidoId'];
      if (typeof pid === 'string' && pid && i.payload?.['docTipo'] === 'status_declarado') {
        pids.add(pid);
      }
    }
    let vivo = true;
    for (const pid of pids) {
      if (atuais.has(pid)) continue;
      void obterPedido(pid)
        .then((proj) => {
          if (vivo) setAtuais((prev) => new Map(prev).set(pid, proj.pedido?.campos ?? null));
        })
        .catch(() => {
          if (vivo) setAtuais((prev) => new Map(prev).set(pid, null));
        });
    }
    return () => {
      vivo = false;
    };
  }, [aberto, pendentes, atuais]);

  // Deep link para item: rola até o card exato quando a fila termina de carregar.
  useEffect(() => {
    if (!aberto || contexto?.itemId === undefined || carregando) return;
    const el = painelRef.current?.querySelector<HTMLElement>(`#revisao-item-${contexto.itemId}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [aberto, contexto?.itemId, carregando, itens]);

  async function decidir(item: ItemRevisao, status: 'aprovado' | 'descartado', camposCorrigidos?: Record<string, unknown>) {
    setDecidindoId(item.id);
    setErroDecisao(null);
    setRecibo(null);
    try {
      const justificativa = justificativas[item.id]?.trim();
      const r = await decidirRevisao(
        item.id,
        status,
        camposCorrigidos,
        camposCorrigidos
          ? { versaoRevisao: item.ts, ...(justificativa ? { justificativa } : {}) }
          : undefined,
      );
      const eventos = typeof r['eventos'] === 'number' ? r['eventos'] : null;
      const msg =
        status === 'aprovado'
          ? item.proposta
            ? `Item #${item.id} aprovado e template salvo${eventos !== null ? ` (${eventos} ${eventos === 1 ? 'evento' : 'eventos'})` : ''}.`
            : `Item #${item.id} aprovado${eventos !== null ? ` (${eventos} ${eventos === 1 ? 'evento' : 'eventos'})` : ''}.`
          : `Item #${item.id} descartado da fila.`;
      setRecibo(msg);
      aoAnunciar?.(msg);
      // A decisão gravou no pedido: a coluna "agora" dele relê na próxima render.
      const pidDecidido = item.payload?.['pedidoId'];
      if (typeof pidDecidido === 'string') {
        setAtuais((prev) => {
          const next = new Map(prev);
          next.delete(pidDecidido);
          return next;
        });
      }
      setCorrecoes((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setJustificativas((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await carregar();
      aoAtualizar?.();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar a decisão deste item.';
      setErroDecisao(msg);
      aoAnunciar?.(msg);
    } finally {
      setDecidindoId(null);
    }
  }

  if (!presenca.montado) return null;

  function renderizarItem(item: ItemRevisao) {
    const pedidoId = lerString(item.payload ?? {}, 'pedidoId');
    return (
      <CartaoRevisao
        key={item.id}
        item={item}
        contexto={contexto}
        decidindo={decidindoId === item.id}
        atualPedido={pedidoId ? atuais.get(pedidoId) : undefined}
        correcao={correcoes[item.id]}
        justificativa={justificativas[item.id]}
        aoDecidir={decidir}
        aoCorrigir={(campo, valor) =>
          setCorrecoes((prev) => ({
            ...prev,
            [item.id]: { ...(prev[item.id] ?? {}), [campo]: valor },
          }))
        }
        aoJustificar={(texto) =>
          setJustificativas((prev) => ({ ...prev, [item.id]: texto }))
        }
      />
    );
  }

  return (
    <div
      className="drawer-backdrop"
      data-fase={presenca.fase}
      onClick={(e: MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) aoFechar();
      }}
    >
      <div
        ref={painelRef}
        className="drawer-panel slab-mineral"
        data-fase={presenca.fase}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={tituloId}
      >
        <header className="drawer-cab">
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <div className="palco-cab-linha">
              <h2 id={tituloId}>Fila de revisão</h2>
              <span className={pendentes.length > 0 ? 'pilula-coord num' : 'pilula-sutil num'}>
                {pendentes.length} {pendentes.length === 1 ? 'pendente' : 'pendentes'}
              </span>
            </div>
            <p className="meta">
              {contexto?.pedidoId
                ? `Declarações do pedido ${chaveCurta(contexto.pedidoId)} em primeiro; o restante da fila segue abaixo.`
                : 'Planilhas com layout desconhecido, PDFs incertos ou documentos sem pedido.'}
            </p>
          </div>

          <div className="palco-cab-acoes">
            <button
              type="button"
              className="botao-sutil"
              disabled={carregando}
              onClick={() => void carregar()}
            >
              {carregando ? 'Atualizando…' : 'Atualizar'}
            </button>
            <button
              ref={fecharBtnRef}
              type="button"
              className="botao-fechar"
              onClick={aoFechar}
              aria-label="Fechar fila de revisão"
            >
              <IconeFechar />
            </button>
          </div>
        </header>

        <div className="drawer-corpo">
          {recibo && (
            <div className="pilula-ok" role="status" style={{ width: 'fit-content' }}>
              <IconeOk />
              {recibo}
            </div>
          )}

          {erroDecisao && (
            <div className="drawer-card" role="alert" style={{ boxShadow: 'inset 0 0 0 1px var(--error)' }}>
              <span className="pilula-erro" style={{ width: 'fit-content' }}>
                <IconeErro />
                Não foi possível concluir a decisão
              </span>
              <p className="meta" style={{ color: 'var(--text)' }}>
                {erroDecisao}
              </p>
            </div>
          )}

          {erroCarga && (
            <div className="drawer-card" role="alert">
              <p className="aviso-erro">{erroCarga}</p>
              <button type="button" className="botao-sutil" onClick={() => void carregar()}>
                Tentar carregar novamente
              </button>
            </div>
          )}

          {carregando && itens.length === 0 && (
            <div className="palco-cab-linha" role="status">
              <span className="cmd-spinner" aria-hidden="true" />
              <span className="dica">Carregando itens da fila de revisão…</span>
            </div>
          )}

          {!carregando && !erroCarga && itens.length === 0 && (
            <div className="drawer-card">
              <span className="pilula-ok" style={{ width: 'fit-content' }}>
                <IconeConfere />
                Fila limpa
              </span>
              <p className="dica">
                Nenhum documento aguardando revisão. Envie uma planilha fora do padrão ou um PDF
                para testar a triagem assistida.
              </p>
            </div>
          )}

          {pendentes.length > 0 && (
            <section aria-label="Itens pendentes" style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="palco-cab-linha">
                <IconeDiverge />
                <strong style={{ fontSize: '0.875rem' }}>Aguardando decisão</strong>
              </div>
              {contexto?.pedidoId && (
                <p className="meta" style={{ margin: 0 }}>
                  {doCaso.length > 0
                    ? `${doCaso.length} ${doCaso.length === 1 ? 'item deste pedido' : 'itens deste pedido'} na fila.`
                    : 'Nenhuma declaração deste pedido na fila agora — veja o restante abaixo.'}
                </p>
              )}
              {doCaso.length > 0 && (
                <>
                  <strong
                    className="meta"
                    style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}
                  >
                    Deste caso
                  </strong>
                  {doCaso.map(renderizarItem)}
                </>
              )}
              {outros.length > 0 && (
                <>
                  {doCaso.length > 0 && (
                    <strong
                      className="meta"
                      style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}
                    >
                      Restante da fila
                    </strong>
                  )}
                  {outros.map(renderizarItem)}
                </>
              )}
            </section>
          )}

          {decididos.length > 0 && (
            <section aria-label="Itens já decididos" style={{ display: 'grid', gap: '0.75rem' }}>
              <strong className="meta" style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Histórico decidido ({decididos.length})
              </strong>
              {decididos.map(renderizarItem)}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
