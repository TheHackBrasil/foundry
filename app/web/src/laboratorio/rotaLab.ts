// Sub-rotas do laboratório dentro do hash (spec 0021, T043). O App resolve
// apenas o prefixo #/laboratorio em rotas.ts; tudo depois dele é lido aqui,
// uma única vez, em função pura testável. Deep links compartilháveis:
//
//   #/laboratorio                              índice de relatórios
//   #/laboratorio/<arquivo>                    visão do relatório
//   #/laboratorio/<arquivo>/comparacao         baseline x candidato
//   #/laboratorio/<arquivo>/t/<tentativaId>    detalhe da tentativa
//
// Segmentos vão codificados (encodeURIComponent) porque arquivo e id podem
// trazer ponto, espaço ou barra.

export type RotaLab =
  | { tela: 'indice' }
  | { tela: 'relatorio'; arquivo: string }
  | { tela: 'comparacao'; arquivo: string }
  | { tela: 'tentativa'; arquivo: string; tentativaId: string };

function decodificar(parte: string): string {
  try {
    return decodeURIComponent(parte);
  } catch {
    return parte;
  }
}

// Fronteira exata: #/laboratorio ou #/laboratorio/... ; um prefixo colado
// (#/laboratorioxyz) não é rota do laboratório.
export function ehHashLaboratorio(hash: string): boolean {
  return hash === '#/laboratorio' || hash.startsWith('#/laboratorio/');
}

export function lerRotaLab(hash: string): RotaLab {
  if (!ehHashLaboratorio(hash)) return { tela: 'indice' };
  const resto = hash.slice('#/laboratorio'.length);
  const partes = resto.split('/').filter((p) => p !== '');
  if (partes.length === 0) return { tela: 'indice' };

  const arquivo = decodificar(partes[0] ?? '');
  if (arquivo === '') return { tela: 'indice' };

  if (partes.length >= 2 && partes[1] === 'comparacao') {
    return { tela: 'comparacao', arquivo };
  }
  if (partes.length >= 3 && partes[1] === 't') {
    const tentativaId = decodificar(partes.slice(2).join('/'));
    // O id nunca contém barra por decisão de formato; o join cobre defesa.
    return { tela: 'tentativa', arquivo, tentativaId };
  }
  return { tela: 'relatorio', arquivo };
}

export function hashIndiceLab(): string {
  return '#/laboratorio';
}

export function hashRelatorioLab(arquivo: string): string {
  return `#/laboratorio/${encodeURIComponent(arquivo)}`;
}

export function hashComparacaoLab(arquivo: string): string {
  return `#/laboratorio/${encodeURIComponent(arquivo)}/comparacao`;
}

export function hashTentativaLab(arquivo: string, tentativaId: string): string {
  return `#/laboratorio/${encodeURIComponent(arquivo)}/t/${encodeURIComponent(tentativaId)}`;
}
