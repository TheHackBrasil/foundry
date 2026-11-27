# Plano: Spec 0020: valor operacional e experiência Forseti

**Spec:** `specs/0020-valor-operacional/spec.md` · **Data:** 2026-11-27

## Resumo

A implementação fecha primeiro contratos e dados no núcleo, depois demonstração e UI sobre esses contratos. O núcleo continua orientado a eventos e workspace. Transportadora, viagem, decisão operacional, dossiê e métricas entram como extensões aditivas. A demonstração usa adaptadores de borda e namespace isolado. A UI reorganiza hierarquia e navegação sem trocar a identidade mineral.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
|---|---|---|
| A1 fatia vertical | sim | Cada entrega termina em fluxo executável: fila, decisão, caso, dossiê, parceiro, demo e métricas têm UI, contrato, teste ou verificação manual. |
| A2 fronteira de dados | sim | Workspace segue filtrando dados no servidor. Compartilhamento ganha credencial de leitura com escopo próprio e teste de impossibilidade de escrita. |
| A3 escritas/domínio puro | sim | Prioridade, consequência, matching, métricas e projeções ficam em funções puras ou serviços testáveis; I/O fica em server, adaptadores e UI. |
| A4 superfície pública | sim | Nova spec indexada em `specs/README.md`. Rotas e páginas novas entram na spec e no README quando aplicável. |
| A5 dados pessoais | sim | Nenhuma pessoa real nova entra. Demonstração usa dados sintéticos e compartilhamento omite contatos por padrão. |
| A6 idioma/identidade/a11y | sim | UI em pt-BR, paleta mineral preservada, verificação de contraste, foco, teclado, reduced motion e responsividade. |
| A7 rótulo de ilustrativo | sim | Demo e simulação de custo recebem rótulo. Métricas reais excluem namespaces sintéticos. |
| A8 gate local | sim | Gates: guard, prose, typechecks, testes app, harness, web, build, Postgres/DBOS e browser. |
| A9 ledger imutável | sim | Nenhum evento ou spec entregue será editado. Schema novo é aditivo e correções futuras serão artefatos novos. |
| A10 intenção registrada | sim | Esta spec, plano, tasks, checklist, briefs e decisões da frente. |

## Estrutura e caminhos reais

```
specs/0020-valor-operacional/      spec, plan, tasks, checklist e briefs
speckit/frentes.json               frentes valor-dominio, valor-demo e valor-web
app/shared/                        prioridade, decisões, métricas, transportadora e contratos puros
app/server/                        schema aditivo, APIs, compartilhamento, decisões, parceiros e métricas
app/operador/                      ciclo de decisão e integração com canais/aprovação existentes
app/harness/                       adaptadores de demonstração, cenários e testes
app/web/                           entrada, caso, navegação, parceiros, dossiê, demo e resultados
app/README.md                      comandos e limites reais
BACKLOG.md                         reconciliação curta da fila
DECISIONS.md                       decisões copiadas pela integração quando aplicável
```

## Dados e artefatos

- Artefatos novos: spec 0020, briefs, código, testes, documentação curta e evidências locais fora do repo.
- Artefatos imutáveis afetados: nenhum. Fontes primárias e specs entregues permanecem intactas.
- Schema: mudanças aditivas no mecanismo já existente em `app/server/store.ts` ou arquivos vizinhos compatíveis. Não há migration publicada separada nesta rodada.
- Dados históricos: permanecem. Projeções e eventos novos não reescrevem passado.
- Bancos de teste: bancos descartáveis locais com nomes próprios. Banco de negócio não recebe teste destrutivo.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
|---|---|---|
| spec 0020 e briefs | sim | não contêm segredo nem dado pessoal novo |
| código `app/shared`, `app/server`, `app/operador` | sim | isola workspace e não loga conteúdo privado |
| código `app/harness` | sim | dados sintéticos rotulados, sem fornecedor real |
| código `app/web` | sim | links internos sem token de escrita; compartilhamento restrito por contrato |
| relatórios e capturas em `/tmp` | não versionado | evidência local, sem segredo |
| documentação de setup | sim | só variáveis e comandos públicos do repo |

## Plano de testes / verificação

- Guard: `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` com exit 0.
- Backend: `cd app && npx tsc --noEmit` e `npx vitest run --maxWorkers=1`.
- DBOS/Postgres: comandos existentes da rodada anterior, com `DATABASE_URL` de banco descartável local depois de confirmar porta.
- Harness: `cd app && DATABASE_URL=<banco local descartável> npx vitest run --config harness/vitest.config.ts --maxWorkers=1`.
- Web: `cd app/web && npm run typecheck && npm test && npm run build`.
- Browser: fluxos clicados em desktop e mobile, incluindo demo, decisão, revisão e voltar, parceiro, dossiê e drill-down.
- A11y: foco visível, navegação por teclado, contraste básico, reduced motion e responsividade em 320 px, 768 px e desktop.
- Aceite: RF1 a RF50 verificados item a item com evidência `arquivo:linha` e saída real.

## Rollout manual

1. Commitar spec, plano, tasks, checklist, briefs e mapa de frentes na branch `integra/forseti-valor`.
2. Criar worktrees novas a partir do commit da spec: `wt/valor-dominio`, `wt/valor-demo` e `wt/valor-web` quando couber.
3. Implementar domínio e servidor primeiro. Harness/demo pode avançar em paralelo apenas em `app/harness` e contratos explícitos.
4. Integrar domínio, rodar gates rápidos e só então implementar UI sobre os contratos.
5. Integrar UI e demo, rodar gates completos em sequência e validar browser real.
6. Revisão independente de código/dados e revisão visual/tarefas por agentes que não implementaram os trechos. Corrigir achados antes do relatório final.

## Desvios de complexidade

- DDL aditivo em vez de migrations separadas: é o mecanismo vigente do repo e evita criar sistema novo nesta rodada.
- PDF pelo browser em vez de fornecedor novo: suficiente para a fatia e não adiciona serviço externo.
- Poucos limiares determinísticos em vez de engine genérica: cobre a operação atual sem especular regra futura.
