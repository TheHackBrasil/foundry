// Tour guiado da visao geral (spec 0034): spotlight sobre o elemento real
// de cada peca da demo, na ordem em que o avaliador precisa delas. Abre uma
// vez na primeira visita (localStorage); reabre pelo botao flutuante.
// Alvo ausente ou invisivel e pulado; sem nenhum alvo o tour encerra.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface PassoTour {
  seletor: string;
  titulo: string;
  texto: string;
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

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Posição do card: abaixo do alvo quando couber, acima quando não; sempre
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

function retanguloDe(seletor: string): Retangulo | null {
  const el = document.querySelector(seletor);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

export function TourGuiado() {
  const [indice, setIndice] = useState<number | null>(null);
  const [rect, setRect] = useState<Retangulo | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const fechar = useCallback(() => {
    setIndice(null);
    try {
      localStorage.setItem(CHAVE_VISTO, '1');
    } catch {
      // sem storage: so fecha nesta sessao
    }
  }, []);

  const irPara = useCallback(
    (de: number) => {
      const alvo = proximoAlvo(de, PASSOS_TOUR, retanguloDe);
      if (alvo === null) {
        fechar();
        return;
      }
      setIndice(alvo);
    },
    [fechar],
  );

  // Abertura automatica na primeira visita a visao geral (o card da demo
  // so existe nela; em outra pagina o botao flutuante segue disponivel).
  useEffect(() => {
    try {
      if (localStorage.getItem(CHAVE_VISTO)) return;
    } catch {
      return;
    }
    const primeiro = PASSOS_TOUR[0];
    if (primeiro === undefined || !document.querySelector(primeiro.seletor)) return;
    const t = window.setTimeout(() => irPara(0), 800);
    return () => window.clearTimeout(t);
  }, [irPara]);

  // Mede o alvo do passo atual; some se ele ficou invisivel.
  useLayoutEffect(() => {
    if (indice === null) return;
    const medir = () => {
      const passo = PASSOS_TOUR[indice];
      if (passo === undefined) return;
      const r = retanguloDe(passo.seletor);
      if (r === null) irPara(indice + 1);
      else setRect(r);
    };
    medir();
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [indice, irPara]);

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
      <button type="button" className="tour-abrir botao-sutil" onClick={() => irPara(0)}>
        Tour guiado
      </button>
    );
  }
  if (rect === null) return null;

  const passo = PASSOS_TOUR[indice];
  if (passo === undefined) return null;
  const pos = posicionarTooltip(
    rect,
    { w: window.innerWidth, h: window.innerHeight },
    { w: LARGURA_CARD, h: ALTURA_CARD },
  );
  const ultimo = proximoAlvo(indice + 1, PASSOS_TOUR, retanguloDe) === null;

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
        aria-label={`Tour guiado, passo ${indice + 1} de ${PASSOS_TOUR.length}`}
        tabIndex={-1}
        style={{ left: pos.left, top: pos.top }}
      >
        <p className="tour-passo-num meta num">
          {indice + 1} de {PASSOS_TOUR.length}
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
                const a = alvoAnterior(indice - 1, PASSOS_TOUR, retanguloDe);
                if (a !== null) setIndice(a);
              }}
            >
              Voltar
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
