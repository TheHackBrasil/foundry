// Linha do tempo do caso (spec 0017, US5, RF26, T771): cada ação com canal,
// horário, aprovação e custo, a evidência por hash (áudio com player,
// transcrição, mensagem, e-mail bruto) e a declaração extraída com a
// confiança. O pai recarrega a lista a cada evento do SSE.

import { useEffect, useId, useRef, useState } from 'react';
import type { ItemLinhaTempo } from '../../../shared/casos.ts';
import type { CampoVigiado } from '../../../shared/model.ts';
import { formatarConfianca, formatarMomento, formatarValor, rotuloCampo, rotuloFonte } from '../format.ts';
import { obterEvidencia, type EvidenciaBaixada } from './api.ts';
import {
  divergenciasDoItem,
  formatarBrl,
  rotuloCanalOperador,
  rotuloCategoria,
  rotuloCodigo,
  seloConferencia,
  tituloItemLinha,
} from './operador.ts';
import { SkeletonLinhas } from '../components/Skeleton.tsx';

export type CargaLinha =
  | { estado: 'carregando' }
  | { estado: 'ok'; itens: ItemLinhaTempo[] }
  | { estado: 'erro'; mensagem: string };

export interface LinhaTempoCasoProps {
  casoId: string;
  carga: CargaLinha;
  // Estado do SSE, quando o pai o conhece: só informa, não muda a lista.
  aoVivo?: boolean;
}

const CLASSE_CATEGORIA: Record<ItemLinhaTempo['categoria'], string> = {
  caso: 'pilula-neutra',
  operador: 'pilula-neutra',
  aprovacao: 'pilula-warn',
  tentativa: 'pilula-sutil',
  evidencia: 'pilula-ok',
  declaracao: 'pilula-ok',
};

type EstadoEvidencia =
  | { estado: 'fechada' }
  | { estado: 'carregando' }
  | { estado: 'erro'; mensagem: string }
  | { estado: 'audio'; url: string }
  | { estado: 'imagem'; url: string }
  | { estado: 'pdf'; url: string }
  | { estado: 'texto'; texto: string; falas: Fala[] | null };

interface Fala {
  quem: string;
  texto: string;
}

// Transcrição em JSON: lista de falas { quem|papel|falante, texto }.
export function lerFalas(conteudo: unknown): Fala[] | null {
  const lista = Array.isArray(conteudo)
    ? conteudo
    : conteudo && typeof conteudo === 'object' && Array.isArray((conteudo as Record<string, unknown>)['falas'])
      ? ((conteudo as Record<string, unknown>)['falas'] as unknown[])
      : null;
  if (!lista) return null;
  const falas: Fala[] = [];
  for (const f of lista) {
    if (!f || typeof f !== 'object') continue;
    const r = f as Record<string, unknown>;
    const texto = typeof r['texto'] === 'string' ? r['texto'] : typeof r['text'] === 'string' ? r['text'] : null;
    const quem = [r['quem'], r['papel'], r['falante'], r['role']].find((x) => typeof x === 'string') as string | undefined;
    if (texto) falas.push({ quem: quem ?? 'fala', texto });
  }
  return falas.length > 0 ? falas : null;
}

function rotuloEvidencia(item: ItemLinhaTempo, indice: number, total: number): string {
  if (item.tipo === 'contato_planejado' || item.tipo === 'contato_aprovado' || item.tipo === 'contato_recusado') {
    return 'roteiro';
  }
  if (item.categoria === 'declaracao') return total > 1 ? `evidência ${indice + 1} da declaração` : 'evidência da declaração';
  if (item.tipo === 'ligacao_concluida') return indice === 0 && total > 1 ? 'áudio da ligação' : total > 1 ? 'transcrição' : 'evidência da ligação';
  return total > 1 ? `evidência ${indice + 1}` : 'evidência';
}

// Botão de evidência generalizado (spec 0032): a mesma coreografia de
// abrir/mostrar serve a linha do tempo (casoId + hash) e a evidência do
// item de comprovante na fila de revisão, que sai pela rota do item.
// Áudio vira player, imagem e PDF abrem em viewer próprio com link para
// nova aba; texto e JSON seguem na leitura emprestada.
export function EvidenciaBotao({
  obter,
  rotulo,
  hash,
}: {
  obter: () => Promise<EvidenciaBaixada>;
  rotulo: string;
  hash?: string;
}) {
  const [ev, setEv] = useState<EstadoEvidencia>({ estado: 'fechada' });
  const urlRef = useRef<string | null>(null);
  const regiaoId = useId();

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  async function abrir() {
    if (ev.estado !== 'fechada' && ev.estado !== 'erro') {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
      setEv({ estado: 'fechada' });
      return;
    }
    setEv({ estado: 'carregando' });
    try {
      const { tipoConteudo, blob } = await obter();
      if (tipoConteudo.startsWith('audio/')) {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(blob);
        setEv({ estado: 'audio', url: urlRef.current });
        return;
      }
      if (tipoConteudo.startsWith('image/')) {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(blob);
        setEv({ estado: 'imagem', url: urlRef.current });
        return;
      }
      if (tipoConteudo === 'application/pdf') {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(blob);
        setEv({ estado: 'pdf', url: urlRef.current });
        return;
      }
      const texto = await blob.text();
      let falas: Fala[] | null = null;
      let mostrado = texto;
      if (tipoConteudo === 'application/json' || /^\s*[[{]/.test(texto)) {
        try {
          const json: unknown = JSON.parse(texto);
          falas = lerFalas(json);
          mostrado = JSON.stringify(json, null, 2);
        } catch {
          // texto que parecia JSON e não era: mostra cru
        }
      }
      setEv({ estado: 'texto', texto: mostrado, falas });
    } catch (e) {
      setEv({ estado: 'erro', mensagem: e instanceof Error ? e.message : 'Não foi possível abrir a evidência.' });
    }
  }

  const aberta = ev.estado === 'audio' || ev.estado === 'texto' || ev.estado === 'imagem' || ev.estado === 'pdf';
  return (
    <div className="op-evidencia">
      <button
        type="button"
        className="botao-sutil"
        aria-expanded={aberta}
        aria-controls={regiaoId}
        disabled={ev.estado === 'carregando'}
        onClick={() => void abrir()}
      >
        {aberta ? 'Fechar' : 'Abrir'} {rotulo}{' '}
        {hash && (
          <span className="mono meta" aria-label={`hash ${hash}`}>
            {hash.slice(0, 10)}
          </span>
        )}
      </button>
      <div id={regiaoId}>
        {ev.estado === 'carregando' && (
          <p className="meta" role="status">
            Abrindo evidência…
          </p>
        )}
        {ev.estado === 'erro' && (
          <p className="aviso-erro" role="alert">
            {ev.mensagem}
          </p>
        )}
        {ev.estado === 'audio' && (
          <>
            {/* A transcrição da mesma ligação é o texto alternativo do áudio. */}
            <audio controls preload="metadata" src={ev.url} aria-label={`Gravação: ${rotulo}`} className="op-audio" />
            <p className="meta">A transcrição desta ligação aparece no mesmo registro, quando o fornecedor a entrega.</p>
          </>
        )}
        {(ev.estado === 'imagem' || ev.estado === 'pdf') && (
          <div className="op-evidencia-doc">
            <a className="meta" href={ev.url} target="_blank" rel="noreferrer">
              abrir em nova aba
            </a>
            {ev.estado === 'imagem' ? (
              <img className="op-evidencia-img" src={ev.url} alt={`Documento: ${rotulo}`} />
            ) : (
              // PDF renderiza dentro de sandbox: allow-same-origin deixa o
              // viewer ler o blob same-origin, mas scripts, navegação de
              // topo e formulários do documento ficam bloqueados.
              <iframe
                className="op-evidencia-pdf"
                src={ev.url}
                title={`Documento: ${rotulo}`}
                sandbox="allow-same-origin"
              />
            )}
          </div>
        )}
        {ev.estado === 'texto' &&
          (ev.falas ? (
            <ol className="op-transcricao" aria-label={`Conteúdo: ${rotulo}`}>
              {ev.falas.map((f, i) => (
                <li key={i}>
                  <strong>{rotuloCodigo(f.quem)}:</strong> {f.texto}
                </li>
              ))}
            </ol>
          ) : (
            <pre className="op-evidencia-texto mono" aria-label={`Conteúdo: ${rotulo}`} tabIndex={0}>
              {ev.texto}
            </pre>
          ))}
      </div>
    </div>
  );
}

export function EvidenciaHash({ casoId, hash, rotulo }: { casoId: string; hash: string; rotulo: string }) {
  return <EvidenciaBotao obter={() => obterEvidencia(casoId, hash)} rotulo={rotulo} hash={hash} />;
}

function CamposDeclarados({ item }: { item: ItemLinhaTempo }) {
  const campos = item.campos;
  if (!campos) return null;
  const chaves = (Object.keys(campos) as CampoVigiado[]).filter((k) => campos[k] !== undefined);
  if (chaves.length === 0) return null;
  return (
    <dl className="op-fat-lista">
      {chaves.map((k) => (
        <div key={k}>
          <dt className="meta">{rotuloCampo(k)}</dt>
          <dd className="mono">{formatarValor(k, campos[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

const temFatos = (i: ItemLinhaTempo): boolean =>
  [i.canal, i.fonte, i.versao, i.aprovador, i.fornecedor, i.motivo, i.resultado, i.custoEstimadoBrl, i.custoBrl, i.confianca, i.classe, i.sinais].some(
    (v) => v !== undefined,
  ) || divergenciasDoItem(i).length > 0;

const ROTULO_CLASSE: Record<string, string> = {
  status: 'Declarou status ou data',
  promessa_com_prazo: 'Prometeu retornar',
  pergunta: 'Fez uma pergunta',
  sem_conteudo: 'Sem o que foi pedido',
  pedido_de_compromisso: 'Pediu compromisso (vai ao analista)',
  alerta: 'Alerta (vai ao analista)',
  automatica: 'Resposta automática',
};

const ROTULO_SINAL: Record<string, string> = {
  dkim: 'assinatura',
  conversa: 'conversa certa',
  remetente: 'remetente esperado',
  schema: 'formato válido',
  concordancia: 'parser e IA concordam',
};

function ItemLinha({ casoId, item }: { casoId: string; item: ItemLinhaTempo }) {
  const hashes = item.hashes ?? [];
  const selo = seloConferencia(item);
  const divergencias = divergenciasDoItem(item);
  return (
    <li className="op-linha-item" data-categoria={item.categoria}>
      <div className="op-caso-topo">
        <span className={CLASSE_CATEGORIA[item.categoria]}>{rotuloCategoria(item.categoria)}</span>
        <strong className="op-linha-titulo">{tituloItemLinha(item)}</strong>
        {selo && <span className={selo.classe}>{selo.texto}</span>}
        <time className="meta mono num" dateTime={item.ts}>
          {formatarMomento(item.ts)}
        </time>
      </div>
      {temFatos(item) && (
        <dl className="op-fat-lista">
          {item.canal && (
            <div>
              <dt className="meta">Canal</dt>
              <dd>{rotuloCanalOperador(item.canal)}</dd>
            </div>
          )}
          {item.fonte && (
            <div>
              <dt className="meta">Fonte</dt>
              <dd>{rotuloFonte(item.fonte)}</dd>
            </div>
          )}
          {item.versao !== undefined && (
            <div>
              <dt className="meta">Versão</dt>
              <dd className="num">{item.versao}</dd>
            </div>
          )}
          {item.aprovador && (
            <div>
              <dt className="meta">Aprovador</dt>
              <dd className="mono">{item.aprovador}</dd>
            </div>
          )}
          {item.fornecedor && (
            <div>
              <dt className="meta">Fornecedor</dt>
              <dd>{item.fornecedor}</dd>
            </div>
          )}
          {item.motivo && (
            <div>
              <dt className="meta">Motivo</dt>
              <dd>{rotuloCodigo(item.motivo)}</dd>
            </div>
          )}
          {item.resultado && (
            <div>
              <dt className="meta">Resultado</dt>
              <dd>{rotuloCodigo(item.resultado)}</dd>
            </div>
          )}
          {item.custoEstimadoBrl !== undefined && (
            <div>
              <dt className="meta">
                Custo estimado <span className="pilula-sutil">estimativa</span>
              </dt>
              <dd className="num">{formatarBrl(item.custoEstimadoBrl)}</dd>
            </div>
          )}
          {item.custoBrl !== undefined && (
            <div>
              <dt className="meta">Custo informado pelo fornecedor</dt>
              <dd className="num">{formatarBrl(item.custoBrl)}</dd>
            </div>
          )}
          {item.classe && (
            <div>
              <dt className="meta">Leitura</dt>
              <dd>{ROTULO_CLASSE[item.classe] ?? rotuloCodigo(item.classe)}</dd>
            </div>
          )}
          {item.sinais && (
            <div>
              <dt className="meta">Confiança {item.forte ? '(forte: entrou sem revisão)' : '(foi para a revisão)'}</dt>
              <dd>{item.sinais.map((s) => ROTULO_SINAL[s] ?? s).join(', ')}</dd>
            </div>
          )}
          {item.confianca !== undefined && (
            <div>
              <dt className="meta">Confiança da extração</dt>
              <dd className="num">{formatarConfianca(item.confianca)}</dd>
            </div>
          )}
          {divergencias.length > 0 && (
            <div>
              <dt className="meta">Diverge da declaração em</dt>
              <dd>{divergencias.map((d) => rotuloCampo(d as CampoVigiado)).join(', ')}</dd>
            </div>
          )}
        </dl>
      )}
      {/* Decisão narrada no título já leva o motivo: não repete embaixo. */}
      {item.racional && item.tipo !== 'operador_decidiu' && (
        <p className="op-racional">
          <span className="meta">Motivo: </span>
          {item.racional}
        </p>
      )}
      {item.categoria === 'declaracao' && <CamposDeclarados item={item} />}
      {hashes.length > 0 && (
        <div className="op-evidencias">
          {hashes.map((h, i) => (
            <EvidenciaHash key={h} casoId={casoId} hash={h} rotulo={rotuloEvidencia(item, i, hashes.length)} />
          ))}
        </div>
      )}
    </li>
  );
}

export function LinhaTempoCaso({ casoId, carga, aoVivo }: LinhaTempoCasoProps) {
  const tituloId = useId();
  return (
    <section className="op-linha" aria-labelledby={tituloId}>
      <div className="op-caso-topo">
        <h4 id={tituloId} className="op-aprovacao-t">
          Linha do tempo do caso
        </h4>
        {aoVivo !== undefined && (
          <span className={aoVivo ? 'pilula-ok' : 'pilula-sutil'}>{aoVivo ? 'ao vivo' : 'reconectando'}</span>
        )}
      </div>
      {carga.estado === 'carregando' && (
        <SkeletonLinhas linhas={3} rotulo="Carregando a linha do tempo…" />
      )}
      {carga.estado === 'erro' && <p className="meta">{carga.mensagem}</p>}
      {carga.estado === 'ok' && (
        <>
          <p className="meta" role="status">
            {carga.itens.length === 0
              ? 'O operador ainda não agiu neste caso.'
              : `${carga.itens.length} ${carga.itens.length === 1 ? 'registro' : 'registros'}, do mais recente ao mais antigo.`}
          </p>
          {carga.itens.length > 0 && (
            <ol className="op-linha-lista">
              {[...carga.itens].reverse().map((item) => (
                <ItemLinha key={`${item.seq}-${item.tipo}`} casoId={casoId} item={item} />
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
