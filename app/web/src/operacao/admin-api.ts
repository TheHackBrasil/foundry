// Backoffice do time — sugestões de política do operador (spec 0021, RF6).
// Arquivo separado do api.ts (outra frente edita o resto do admin): mesma
// senha de admin no Authorization e mesmo contrato de ErroApi.
//
// O que a rota devolve: GET /api/operador/sugestoes traz as pendentes
// (evidência da memória dos últimos 30 dias) junto com as já decididas;
// POST /api/operador/sugestoes/decidir {id, acao, motivo?} aprova (aplica a
// preferência da transportadora) ou recusa (grava o motivo) e devolve a
// lista nova. Decidir de novo o mesmo id só atualiza a decisão.

import { ErroApi } from '../api.ts';

export type CanalContatoSugerido = 'email' | 'ligacao' | 'whatsapp' | 'portal';
export type JanelaPreferidaSugerida = 'manha' | 'tarde' | 'noite';

export interface SugestaoOperador {
  id: string; // "<slug-da-transportadora>:<tipo>"
  transportadora: string;
  tipo: 'canalInicial' | 'janelaPreferida';
  ajuste: { canalInicial?: CanalContatoSugerido; janelaPreferida?: JanelaPreferidaSugerida };
  texto?: string; // evidência em pt-BR; ausente numa decidida fora da janela da memória
  status: 'pendente' | 'aprovada' | 'recusada';
  motivo?: string;
  decididaEm?: string;
}

async function pedirJson<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, init);
  } catch {
    throw new ErroApi('Sem conexão com o servidor.', 0);
  }
  if (!resposta.ok) {
    const corpo: unknown = await resposta.json().catch(() => null);
    const msg =
      (typeof (corpo as Record<string, unknown> | null)?.['mensagem'] === 'string' &&
        (corpo as Record<string, unknown>)['mensagem']) ||
      (typeof (corpo as Record<string, unknown> | null)?.['erro'] === 'string' &&
        (corpo as Record<string, unknown>)['erro']) ||
      `O servidor respondeu ${resposta.status}.`;
    throw new ErroApi(String(msg), resposta.status);
  }
  return (await resposta.json()) as T;
}

const comSenha = (senha: string): Record<string, string> => ({ authorization: `Bearer ${senha}` });

export const listarSugestoesOperador = (senha: string): Promise<{ sugestoes: SugestaoOperador[] }> =>
  pedirJson('/api/operador/sugestoes', { headers: comSenha(senha) });

export const decidirSugestaoOperador = (
  senha: string,
  id: string,
  acao: 'aprovar' | 'recusar',
  motivo?: string,
): Promise<{ sugestoes: SugestaoOperador[] }> =>
  pedirJson('/api/operador/sugestoes/decidir', {
    method: 'POST',
    headers: { ...comSenha(senha), 'content-type': 'application/json' },
    body: JSON.stringify(motivo ? { id, acao, motivo } : { id, acao }),
  });

// --- Rótulos puros para a tela (testados em admin-api.test.ts) ---

export const ROTULO_CANAL: Record<CanalContatoSugerido, string> = {
  email: 'e-mail',
  ligacao: 'ligação',
  whatsapp: 'WhatsApp',
  portal: 'portal',
};

export const ROTULO_JANELA: Record<JanelaPreferidaSugerida, string> = {
  manha: 'manhã (6h às 12h)',
  tarde: 'tarde (12h às 18h)',
  noite: 'noite (18h às 6h)',
};

// O que a sugestão pede, em uma frase curta para o cartão.
export function descreverAjuste(s: SugestaoOperador): string {
  if (s.tipo === 'canalInicial' && s.ajuste.canalInicial) {
    return `Começar pela ${ROTULO_CANAL[s.ajuste.canalInicial]} ao contatar ${s.transportadora}.`;
  }
  if (s.tipo === 'janelaPreferida' && s.ajuste.janelaPreferida) {
    return `Preferir a ${ROTULO_JANELA[s.ajuste.janelaPreferida]} ao contatar ${s.transportadora}.`;
  }
  return `Ajuste sugerido para ${s.transportadora}.`;
}

// Uma linha de data curta ("28/11 15:04") para as já decididas; a ISO vai
// para o atributo title. Inválida devolve o texto cru.
export function dataCurta(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}
