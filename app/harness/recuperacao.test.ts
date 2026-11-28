// Contrato da demonstracao de recuperacao (spec 0021): executa o cenario real
// quando o Postgres local dedicado esta disponivel; sem ele, a suite e pulada
// explicitamente como os demais testes DBOS do repo.

import { rm } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { BANCO_PADRAO_RECUPERACAO, executarDemonstracaoRecuperacao, FORMATO_RELATORIO_RECUPERACAO } from './recuperacao.js';

describe('demonstracao de recuperacao DBOS/Postgres/SMTP', () => {
  it('falha antes do efeito e apos aceite sem commit sem repetir SMTP', async (ctx) => {
    const saida = `/tmp/foundry-recuperacao-teste-${Date.now()}.jsonl`;
    const r = await executarDemonstracaoRecuperacao({ databaseUrl: BANCO_PADRAO_RECUPERACAO, saida });
    try {
      if (r.motivoIndisponivel) {
        ctx.skip(`Postgres local dedicado indisponivel: ${r.motivoIndisponivel}`);
        return;
      }
      expect(r.ok).toBe(true);
      expect(r.cenarios).toHaveLength(2);
      const antes = r.cenarios.find((c) => c.id === 'antes_do_efeito')!;
      const depois = r.cenarios.find((c) => c.id === 'depois_do_aceite_antes_do_commit')!;
      expect(antes.contatoAceito).toBe(1);
      expect(antes.cobrancaEnviadaEventos).toBe(1);
      expect(depois.contatoIncerto).toBe(1);
      expect(depois.contatoAceito).toBe(0);
      expect(depois.cobrancaEnviadaEventos).toBe(0);
      const linhas = (await readFile(saida, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
      expect(linhas[0]).toMatchObject({ formato: FORMATO_RELATORIO_RECUPERACAO, sintetico: true, tipo: 'run' });
      expect(linhas.at(-1)).toMatchObject({ tipo: 'resumo', ok: true, exactlyOnceSmtp: false });
    } finally {
      await rm(saida, { force: true });
    }
  }, 90_000);
});
