# Plano: Spec 0019: costuras operacionais do Forseti

**Spec:** `specs/0019-costuras-operacao/spec.md` · **Data:** 2026-11-27

## Resumo

A implementação fecha primeiro o contrato de domínio no servidor e no compartilhado, depois usa esse contrato na harness e na web. A consolidação de exceções é projeção nova sobre o ledger, com eventos compensatórios apenas para ocorrências futuras. A documentação é feita por último, quando os comandos tiverem saída real.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
|---|---|---|
| A1 fatia vertical | sim | Cada fatia termina em UI, API, teste ou documentação executável; nenhuma superfície nova fica sem contrato. |
| A2 fronteira de dados | sim | Toda leitura e escrita segue filtrada por workspace no `LedgerStore`; deep links não carregam credenciais. |
| A3 escritas/domínio puro | sim | Taxonomia de resposta, identidade canônica, consolidação, escada e cenários ficam em funções puras testáveis; I/O fica em server, harness e adaptadores. |
| A4 superfície pública | sim | Nova spec indexada em `specs/README.md`; nenhum doc redundante. Endpoints novos entram no plano e no README quando existirem. |
| A5 dados pessoais | sim | Nenhuma pessoa nova; dados de harness são sintéticos e rotulados. `docs/fontes-e-contatos.md` não precisa mudar. |
| A6 idioma/identidade/a11y | sim | UI em pt-BR, identidade atual preservada; verificação manual de contraste, teclado/foco, reduced motion e alt text. |
| A7 rótulo de ilustrativo | sim | Harness e relatórios marcam dados sintéticos; nada vira afirmação medida ou validação de LLM/voz real. |
| A8 gate local | sim | Gates em `scripts/repo-guard.mjs`, `prose-evals.mjs`, testes app, harness, typecheck e build. |
| A9 ledger imutável | sim | Nenhuma edição de fonte primária, spec entregue ou evento. Histórico consolidado por projeção; mudança futura por evento append-only. |
| A10 intenção registrada | sim | Esta spec, plano, tasks e briefs. |

## Estrutura e caminhos reais

```
specs/0019-costuras-operacao/      spec, plan, tasks, checklist e briefs
speckit/frentes.json               três frentes novas desta rodada
app/shared/                        taxonomia de resposta e consolidação canônica
app/server/                        cobranca, pipeline, pendencias, store, rotas e testes
app/operador/                      escada, estado de caso, extração e testes
app/harness/                       domínio evolutivo, cenários, adaptadores, relatório e integração
app/web/                           entrada permanente, operação/caso, revisão e testes
app/README.md                      estado real e comandos
BACKLOG.md                         reconciliação curta
```

## Dados e artefatos

- Artefatos novos: spec 0019 e seus briefs; código e testes listados acima; relatório de harness gerado em execução local, não versionado como verdade.
- Artefatos imutáveis afetados: nenhum. `docs/transcricao-call-2026-11-16.txt`, `docs/resumo-call-2026-11-16.docx` e `docs/dossie-physical-capacity-orchestrator.pdf` ficam intactos.
- Schema: mudanças aditivas em `app/server/store.ts` no DDL idempotente. Não há migrations publicadas separadas hoje. Nenhum rollback destrutivo; reversão por revert de commit.
- Dados históricos: permanecem. A consolidação lê eventos antigos e agrupa por projeção.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
|---|---|---|
| spec 0019 | sim | não contém segredo nem dado pessoal novo |
| código app/server, shared, operador | sim | isola por workspace; não loga contato nem corpo de resposta |
| código app/harness | sim | dados sintéticos rotulados; não chama fornecedor real |
| código app/web | sim | links sem token nem credencial |
| relatório de execução da harness | não versionado | arquivo local sintético, rotulado, sem ancorar como real |
| documentação de setup | sim | descreve apenas variáveis e comandos públicos do repo |

## Plano de testes / verificação

- Guard: `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` com exit 0.
- Backend: `cd app && npm run typecheck && npx vitest run shared server operador --maxWorkers=3`.
- Web: `cd app/web && npm run typecheck && npm run test && npm run build`.
- Harness: `cd app && npx tsc -p harness/tsconfig.json --noEmit && npx vitest run --config harness/vitest.config.ts`.
- Integração de harness: comando documentado no README, com exit 0 e artefato JSONL sintético.
- Manual: browser em desktop e mobile, teclado, foco visível, reduced motion, contraste básico, deep links e estados parciais.
- Aceite: RF1 a RF32 verificados item a item com evidência arquivo:linha e saída real.

## Rollout manual

1. Commitar spec, plano, tasks, checklist, briefs e mapa de frentes na branch `integra/forseti-costuras`.
2. Implementar domínio em `wt/costuras-dominio` e harness em `wt/costuras-harness`, sem push.
3. Integrar domínio, depois harness, rodando gates entre merges.
4. Implementar web em `wt/costuras-web` sobre os contratos integrados.
5. Integrar web, documentar comandos observados, rodar gates completos e browser.
6. Revisão independente por subagente que não implementou o trecho; corrigir achados antes do relatório final.

## Desvios de complexidade

- DDL idempotente em `store.ts` em vez de migrations separadas: é o mecanismo já existente no repo; criar sistema novo de migrations seria complexidade maior nesta rodada.
- Consolidação por projeção antes de compensação total: preserva o ledger e cobre bases antigas sem reescrever histórico.
