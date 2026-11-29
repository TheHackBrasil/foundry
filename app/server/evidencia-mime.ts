// MIME de evidencia documental binaria (spec 0032): a tabela guarda bytes,
// nao o media type. A resposta reconhece uma assinatura pequena e fechada;
// declaracao de MIME so vale como fallback quando esta na allowlist da
// visao. Nenhum HTML/SVG ou tipo executavel sai por este caminho.

import { MIMES_COMPROVANTE } from '../operador/agente/visao-comprovante.js';

function assinaturaDocumento(conteudo: Buffer): string | null {
  if (conteudo.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => conteudo[i] === b)) return 'image/png';
  if (conteudo[0] === 0xff && conteudo[1] === 0xd8 && conteudo[2] === 0xff) return 'image/jpeg';
  const gif = conteudo.subarray(0, 6).toString('latin1');
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif';
  if (conteudo.subarray(0, 4).toString('latin1') === 'RIFF' && conteudo.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

export function mimeDocumentoEvidencia(conteudo: Buffer, declarado?: unknown): string {
  const assinatura = assinaturaDocumento(conteudo);
  if (assinatura) return assinatura;
  if (typeof declarado === 'string' && (MIMES_COMPROVANTE as readonly string[]).includes(declarado)) return declarado;
  return 'application/octet-stream';
}
