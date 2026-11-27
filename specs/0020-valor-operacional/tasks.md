# Tasks: Spec 0020: valor operacional e experiência Forseti

Formato: `- [ ] TNNN [P] [USn] descrição: path: verificação`
`[P]` = paralelizável · `[USn]` = história da spec · toda task tem path e verificação.

## Fase 0: Contrato

- [ ] T001 spec, plano, tasks, checklist, briefs e mapa de frentes commitados: `specs/0020-valor-operacional/`, `speckit/frentes.json`, `specs/README.md`: `node scripts/repo-guard.mjs` exit 0
- [ ] T002 recon independente de domínio, UI e harness consolidado em decisões de contrato: `specs/0020-valor-operacional/brief-integracao.md`: decisões registradas sem bloquear implementação

## Fase 1: Fundação de domínio e servidor

- [ ] T010 [US2] modelo puro de consequência operacional, prioridade e decisão humana: `app/shared/`: testes unitários verdes
- [ ] T011 [US2] schema aditivo para dados operacionais, decisões, ações e confirmações com workspace: `app/server/store.ts`: testes de store verdes
- [ ] T012 [US2] APIs e projeções de decisão, ações por setor, ciência e conclusão: `app/server/`: testes de API verdes
- [ ] T013 [US2] integração do ciclo com cobrança, compromissos e aprovação humana sem workflow paralelo: `app/server/`, `app/operador/`: testes de divergência documental e entrega sem comprovante verdes
- [ ] T014 [US5] entidades de transportadora, contato por transportadora, viagem e romaneio sem colisão da agenda: `app/server/store.ts`, `app/shared/`: teste com duas transportadoras verde
- [ ] T015 [US5] ingestão aproveita CNPJ de CT-e como candidato forte e manda ambiguidade para revisão: `app/server/ingest/`, `app/server/pipeline.ts`: testes verdes
- [ ] T016 [US5] APIs de CRUD, associação de pedido, agrupamento por viagem e matching forte de resposta: `app/server/`: testes de não duplicação e correlação verdes
- [ ] T017 [US4] projeção de dossiê legível com declarado, confirmado, comprovado e integridade separada: `app/shared/`, `app/server/`: testes verdes
- [ ] T018 [US4] credencial de compartilhamento somente leitura com escopo mínimo e testes de impossibilidade de escrita: `app/server/`, `app/shared/comprovante.ts`: testes de autorização verdes
- [ ] T019 [US7] eventos e projeções de métricas auditáveis, separação demo/real, drill-down e custo fonteado: `app/server/`, `app/shared/`: testes de métricas verdes
- [ ] T020 [US1] API de fila priorizada com motivo, CTA, aviso consolidado de configuração e estados parciais: `app/server/`, `app/shared/`: testes verdes

## Fase 2: Demonstração e primeiro uso

- [ ] T021 [P] [US6] adaptadores de demonstração explícitos na harness para cobrança, resposta insuficiente, retorno prometido, revisão e conclusão: `app/harness/`: cenário verde sem fornecedor real
- [ ] T022 [P] [US6] namespace/reset/quota de demonstração e rótulos sintéticos sem contaminar operação real: `app/harness/`, contratos definidos por T020: testes de isolamento verdes
- [ ] T023 [US6] relógio acelerado visível quando usado e eventos claramente sintéticos: `app/harness/`: teste e inspeção verdes
- [ ] T024 [US6] fluxo de primeiro uso real com upload, pedido, transportadora, contato, revisão de ambiguidade e primeira exceção: `app/server/`, `app/harness/`: teste local verde
- [ ] T025 [US6] roteiro curto de teste de usabilidade para analista e instrumentação local sem contato externo: `specs/0020-valor-operacional/roteiro-usabilidade.md`: documento existe e passa no guard

## Fase 3: UI de prioridade, caso e navegação

- [ ] T030 [US1] entrada com fila dominante, motivo de prioridade, CTAs específicas e aviso consolidado: `app/web/src/components/`, `app/web/src/insights.ts`: testes web verdes
- [ ] T031 [US1] estados de carregamento, vazio, erro parcial e SSE robustos: `app/web/src/`: testes web verdes
- [ ] T032 [US3] desktop com fila/detalhe e hierarquia de caso aprovada: `app/web/src/operacao/`: testes e inspeção verdes
- [ ] T033 [US3] mobile deep link abre detalhe primeiro, com Voltar à fila, foco, scroll e histórico: `app/web/src/operacao/`: teste browser mobile verde
- [ ] T034 [US3] navegação por tarefas Visão geral, Casos, Pedidos e Parceiros, aliases de rotas antigas e configurações secundárias: `app/web/src/App.tsx`: testes de navegação verdes
- [ ] T035 [US3] assistente contextual com alvo predefinido em caso/pedido: `app/web/src/`: teste verde
- [ ] T036 [US3] copy principal sem seed, ledger e ocorrências registradas; drawer de revisão com declaração, valores, evidência e efeito: `app/web/src/`: testes e revisão de copy verdes
- [ ] T037 [US3] a11y e responsividade da navegação/caso, incluindo teclado, foco, contraste e reduced motion: `app/web/src/`: inspeção browser sem achado alto

## Fase 4: UI de dossiê, parceiros, demo e resultados

- [ ] T040 [US4] página/drawer de dossiê legível, impressão pelo browser e compartilhamento explícito: `app/web/src/`: testes web verdes
- [ ] T041 [US5] página Parceiros com contatos, pedidos, compromissos, histórico e ações: `app/web/src/`: testes web verdes
- [ ] T042 [US5] UI de cadastro/edição/associação de transportadora e agrupamento por viagem: `app/web/src/`: testes web verdes
- [ ] T043 [US6] ação Experimentar este caso e superfície da demo isolada com próximos passos claros: `app/web/src/`: teste browser verde
- [ ] T044 [US6] primeiro uso real curto na UI com feedback de arquivos aceitos/rejeitados e continuação posterior: `app/web/src/`: teste browser verde
- [ ] T045 [US7] visão de resultados auditáveis com drill-down, unidade, janela, denominador e separação demo/real: `app/web/src/`: testes web verdes
- [ ] T046 [US7] remoção do custo padrão da hierarquia principal e simulação rotulada como secundária: `app/web/src/`: inspeção e testes verdes

## Fase 5: Integração, documentação e convergência

- [ ] T050 integração das frentes na branch `integra/forseti-valor`: worktrees da rodada: diff lido e guard verde
- [ ] T051 README do app atualizado com contratos, demo, primeiro uso, métricas e limites: `app/README.md`: comandos citados executados ou marcados indisponíveis
- [ ] T052 backlog, índice de specs e decisões reconciliados: `BACKLOG.md`, `specs/README.md`, `DECISIONS.md` ou briefs: guard verde
- [ ] T053 revisão independente de código/dados por agente que não implementou: diff final: relatório com evidência arquivo:linha
- [ ] T054 revisão independente visual/tarefas por agente que não implementou: browser desktop/mobile: relatório com evidência e achados
- [ ] T055 correção de achados bloqueantes e repetição dos gates afetados: arquivos corrigidos: gates verdes

## Gates locais

- [ ] T099 `node --check scripts/repo-guard.mjs` exit 0, `node scripts/repo-guard.mjs` exit 0, `node scripts/prose-evals.mjs` exit 0, suíte app, harness, DBOS/Postgres, typechecks, testes web, build e browser com saída real; RF1 a RF50 verificados item a item
