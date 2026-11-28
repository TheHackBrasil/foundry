import { describe, expect, it } from 'vitest';
import { paginaDoHash, tokenDossieDoHash } from './rotas.ts';

describe('rota pública do dossiê compartilhado', () => {
  it('resolve o caminho de compartilhamento para a página própria', () => {
    // Preparação
    const hash = '#/dossie-compartilhado/token-publico';

    // Ação
    const pagina = paginaDoHash(hash);

    // Verificação
    expect(pagina).toBe('dossie');
  });

  it('extrai o token decodificado sem carregar query do hash', () => {
    // Preparação
    const hash = '#/dossie-compartilhado/token%20publico?origem=email';

    // Ação
    const token = tokenDossieDoHash(hash);

    // Verificação
    expect(token).toBe('token publico');
  });

  it('devolve o token bruto quando a escape sequence é inválida', () => {
    // Preparação
    const hash = '#/dossie-compartilhado/token%zz';

    // Ação
    const token = tokenDossieDoHash(hash);

    // Verificação
    expect(token).toBe('token%zz');
  });

  it('não confunde rotas operacionais com a superfície pública', () => {
    // Preparação
    const hashes = ['#/casos', '#/operacao/caso/pedido%3A2', '#/pedidos'];

    // Ação
    const resultados = hashes.map((hash) => tokenDossieDoHash(hash));

    // Verificação
    expect(resultados).toEqual([null, null, null]);
  });
});
