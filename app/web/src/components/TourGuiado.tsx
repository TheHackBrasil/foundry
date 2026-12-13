// Tour guiado (spec 0034): spotlight sobre o elemento real de cada peca.
// Dois roteiros: 'guia' abre uma vez na primeira visita a visao geral e
// reapresenta a home; 'demo' dispara quando a pessoa inicia a demonstracao
// interativa e cruza telas (passo.hash navega antes de medir o alvo).
// Alvo ausente ou invisivel e pulado nos dois sentidos; sem nenhum alvo
// o tour encerra. O veu nao captura cliques: a tela segue operavel.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface PassoTour {
  seletor: string;
  titulo: string;
  texto: string;
  hash?: string; // pagina para onde navegar antes de medir o alvo
}

export const PASSOS_TOUR: readonly PassoTour[] = [
  {
    seletor: '[data-tour="demo"]',
    titulo: 'Demonstração interativa',
    texto: 'Caminho rápido: cinco etapas guiadas com transportadora sintética. Não usa seu telefone nem seus contatos.',
  },
  {
    seletor: '[data-tour="primeiro-uso"]',
    titulo: 'Primeiro uso real',
    texto: 'Checklist do fluxo real: enviar documentos, cadastrar contatos e acionar o operador.',
  },
  {
    seletor: '[data-tour="enviar"]',
    titulo: 'Enviar documento',
    texto: 'NF-e, CT-e, planilha ou e-mail da operação. Divergências entre as fontes abrem casos.',
  },
  {
    seletor: '[data-tour="agenda"]',
    titulo: 'Agenda',
    texto: 'Cadastre seus contatos (e-mail, WhatsApp, ligação). O operador só fala com quem está na agenda.',
  },
  {
    seletor: '[data-tour="casos"]',
    titulo: 'Casos',
    texto: 'Cada divergência abre um caso. Abra o caso e acione o operador para cobrar a transportadora.',
  },
  {
    seletor: '[data-tour="revisao"]',
    titulo: 'Revisão',
    texto: 'Respostas classificadas e itens que pedem decisão humana ficam nesta fila.',
  },
];

// Roteiro que cruza telas, disparado pelo "Iniciar demonstração".
export const PASSOS_DEMO: readonly PassoTour[] = [
  {
    seletor: '[data-tour="demo"]',
    hash: '#/',
    titulo: 'Demonstração interativa',
    texto: 'Você iniciou um cenário sintético de cobrança: cinco etapas executam de verdade no servidor, sempre rotuladas. O card acompanha cada passo.',
  },
  {
    seletor: '[data-tour="casos"]',
    titulo: 'Casos',
    texto: 'A fila onde os casos aparecem: divergências de documentos e o caso da demonstração ficam aqui.',
    hash: '#/casos',
  },
  {
    seletor: '[data-tour="revisao"]',
    titulo: 'Revisão',
    texto: 'As respostas da transportadora sintética que pedem decisão humana chegam nesta fila. O contador sobe quando há item pendente.',
  },
  {
    seletor: '[data-tour="enviar"]',
    titulo: 'Enviar documento',
    texto: 'Depois da demonstração: envie seus documentos (NF-e, CT-e, planilha) para abrir casos reais na sua sessão.',
  },
  {
    seletor: '[data-tour="primeiro-uso"]',
    titulo: 'Primeiro uso real',
    hash: '#/',
    texto: 'Pronto. Este checklist guia o fluxo real: documento, agenda e acionar o operador com seus canais.',
  },
];

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Posicao do card: abaixo do alvo quando couber, acima quando nao; sempre
// dentro da viewport com a margem.
export function posicionarTooltip(
  alvo: Retangulo,
  viewport: { w: number; h: number },
  tooltip: { w: number; h: number },
  margem = 12,
): { left: number; top: number } {
  const left = Math.min(Math.max(alvo.x, margem), Math.max(margem, viewport.w - tooltip.w - margem));
  const abaixo = alvo.y + alvo.h + margem;
  const top =
    abaixo + tooltip.h + margem <= viewport.h ? abaixo : Math.max(margem, alvo.y - tooltip.h - margem);
  return { left, top };
}

// Proximo indice de passo com alvo visivel a partir de `de`; null se acabou.
export function proximoAlvo(de: number, passos: readonly PassoTour[], medir: (seletor: string) => Retangulo | null): number | null {
  for (let i = de; i < passos.length; i++) {
    const p = passos[i];
    if (p !== undefined && medir(p.seletor) !== null) return i;
  }
  return null;
}

// Idem para tras: o botao Voltar pula alvos que ficaram invisiveis.
export function alvoAnterior(de: number, passos: readonly PassoTour[], medir: (seletor: string) => Retangulo | null): number | null {
  for (let i = de; i >= 0; i--) {
    const p = passos[i];
    if (p !== undefined && medir(p.seletor) !== null) return i;
  }
  return null;
}

const CHAVE_VISTO = 'forseti_tour_visto';
const ALTURA_CARD = 210;
const LARGURA_CARD = 320;
const TENTATIVAS_MEDIDA = 12;
const INTERVALO_MEDIDA_MS = 250;

export function abrirDetalhesDoAlvo(el: { closest: (seletor: string) => unknown } | null): boolean {
  const detalhes = el?.closest('details') as { open?: unknown } | null;
  if (!detalhes || typeof detalhes.open !== 'boolean' || detalhes.open) return false;
  detalhes.open = true;
  return true;
}

export function retanguloNaViewport(r: Retangulo, viewport: { w: number; h: number }): boolean {
  if (r.w < 2 || r.h < 2) return false;
  if (r.x + r.w <= 0 || r.x >= viewport.w) return false;
  if (r.y + r.h <= 0 || r.y >= viewport.h) return false;
  return true;
}

function retanguloDe(seletor: string): Retangulo | null {
  const el = document.querySelector(seletor);
  abrirDetalhesDoAlvo(el);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const cand: Retangulo = { x: r.left, y: r.top, w: r.width, h: r.height };
  if (!retanguloNaViewport(cand, { w: window.innerWidth, h: window.innerHeight })) return null;
  return cand;
}

type Roteiro = 'guia' | 'demo';

export function TourGuiado({ gatilhoDemo }: { gatilhoDemo?: number }) {
  const [indice, setIndice] = useState<number | null>(null);
  const [roteiro, setRoteiro] = useState<Roteiro>('guia');
  const [rect, setRect] = useState<Retangulo | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const passos = roteiro === 'demo' ? PASSOS_DEMO : PASSOS_TOUR;

  const fechar = useCallback(() => {
    setIndice(null);
    try {
      localStorage.setItem(CHAVE_VISTO, '1');
    } catch {
      // sem storage: so fecha nesta sessao
    }
  }, []);

  const irPara = useCallback(
    (de: number, lista: readonly PassoTour[] = passos) => {
      const alvo = proximoAlvo(de, lista, retanguloDe);
      if (alvo === null) {
        fechar();
        return;
      }
      setIndice(alvo);
    },
    [fechar, passos],
  );

  const abrir = useCallback(
    (r: Roteiro, lista: readonly PassoTour[]) => {
      setRoteiro(r);
      const alvo = proximoAlvo(0, lista, retanguloDe);
      setIndice(alvo);
    },
    [],
  );

  // Saida no ultimo passo: volta para a home e centraliza o card da demo.
  const irParaDemo = useCallback(() => {
    if (window.location.hash !== '#/') window.location.hash = '#/';
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      const alvo = document.querySelector('[data-tour="demo"]');
      abrirDetalhesDoAlvo(alvo);
      alvo?.scrollIntoView({ block: 'center', behavior: suave ? 'smooth' : 'auto' });
    }, 250);
    fechar();
  }, [fechar]);

  // Abertura automatica na primeira visita a visao geral apenas em desktop
  // (>= 60rem); no mobile o guia fica opt-in pelo botao.
  useEffect(() => {
    if (!window.matchMedia('(min-width: 60rem)').matches) return;
    try {
      if (localStorage.getItem(CHAVE_VISTO)) return;
    } catch {
      return;
    }
    const primeiro = PASSOS_TOUR[0];
    if (primeiro === undefined || !document.querySelector(primeiro.seletor)) return;
    const t = window.setTimeout(() => abrir('guia', PASSOS_TOUR), 800);
    return () => window.clearTimeout(t);
  }, [abrir]);

  // No roteiro de guia, trocar de rota encerra o tour para nao vazar para outra tela.
  useEffect(() => {
    if (indice === null || roteiro !== 'guia') return;
    const aoMudarHash = () => fechar();
    window.addEventListener('hashchange', aoMudarHash);
    return () => window.removeEventListener('hashchange', aoMudarHash);
  }, [indice, roteiro, fechar]);

  // Roteiro da demo: dispara ao clicar em "Iniciar demonstracao".
  useEffect(() => {
    if (!gatilhoDemo) return;
    // O primeiro passo pode navegar para '#/' antes de medir.
    const p = PASSOS_DEMO[0];
    abrirDetalhesDoAlvo(p === undefined ? null : document.querySelector(p.seletor));
    if (p?.hash && window.location.hash !== p.hash) window.location.hash = p.hash;
    const t = window.setTimeout(() => abrir('demo', PASSOS_DEMO), 500);
    return () => window.clearTimeout(t);
  }, [gatilhoDemo, abrir]);

  // Navega para a pagina do passo antes de medir o alvo.
  useEffect(() => {
    if (indice === null) return;
    const p = passos[indice];
    if (p?.hash && window.location.hash !== p.hash) window.location.hash = p.hash;
  }, [indice, passos]);

  // Mede o alvo do passo atual; com navegacao e carregamento sob demanda,
  // tenta de novo por alguns ciclos antes de pular o passo.
  useLayoutEffect(() => {
    if (indice === null) return;
    let tentativas = 0;
    let timer: number | undefined;
    const medir = () => {
      const passo = passos[indice];
      if (passo === undefined) return;
      const r = retanguloDe(passo.seletor);
      if (r === null) {
        tentativas += 1;
        if (tentativas >= TENTATIVAS_MEDIDA) irPara(indice + 1);
        else timer = window.setTimeout(medir, INTERVALO_MEDIDA_MS);
        return;
      }
      setRect(r);
    };
    medir();
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    window.addEventListener('hashchange', medir);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
      window.removeEventListener('hashchange', medir);
    };
  }, [indice, irPara, passos]);

  useLayoutEffect(() => {
    if (rect !== null) cardRef.current?.focus();
  }, [rect]);

  useEffect(() => {
    if (indice === null) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [indice, fechar]);

  if (indice === null) {
    return (
      <button type="button" className="tour-abrir botao-sutil" onClick={() => abrir('guia', PASSOS_TOUR)}>
        Tour guiado
      </button>
    );
  }
  if (rect === null) return null;

  const passo = passos[indice];
  if (passo === undefined) return null;
  const pos = posicionarTooltip(
    rect,
    { w: window.innerWidth, h: window.innerHeight },
    { w: LARGURA_CARD, h: ALTURA_CARD },
  );
  const ultimo = proximoAlvo(indice + 1, passos, retanguloDe) === null;

  return (
    <div className="tour-veu">
      <div
        className="tour-spot"
        aria-hidden="true"
        style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      />
      <div
        ref={cardRef}
        className="tour-card"
        role="dialog"
        aria-modal="false"
        aria-label={`Tour guiado, passo ${indice + 1} de ${passos.length}`}
        tabIndex={-1}
        style={{ left: pos.left, top: pos.top }}
      >
        <p className="tour-passo-num meta num">
          {indice + 1} de {passos.length}
        </p>
        <h2 className="tour-titulo">{passo.titulo}</h2>
        <p className="tour-texto">{passo.texto}</p>
        <div className="tour-acoes">
          <button type="button" className="botao-sutil" onClick={fechar}>
            Pular tour
          </button>
          {indice > 0 && (
            <button
              type="button"
              className="botao-sutil"
              onClick={() => {
                const a = alvoAnterior(indice - 1, passos, retanguloDe);
                if (a !== null) setIndice(a);
              }}
            >
              Voltar
            </button>
          )}
          {ultimo && (
            <button type="button" className="botao-sutil" onClick={irParaDemo}>
              Voltar à demonstração
            </button>
          )}
          <button type="button" className="botao" onClick={() => (ultimo ? fechar() : irPara(indice + 1))}>
            {ultimo ? 'Concluir' : 'Próximo'}
          </button>
        </div>
      </div>
    </div>
  );
}
