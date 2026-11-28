# Tasks: Spec 0021: evals operacionais, contexto e laboratório

Formato: `- [ ] TNNN [P] [USn] descrição: path: verificação`

## Fase 0: contratos e coordenação

- [x] T001 spec, plano, tasks, checklist e contratos congelados: `specs/0021-evals-contexto-laboratorio/`: guard e prose exit 0
- [ ] T002 frentes, worktrees e briefs registrados com paths exclusivos: `speckit/frentes.json`, `specs/0021-evals-contexto-laboratorio/brief-*.md`: `node scripts/frente-check.mjs` exit 0 em cada branch
- [x] T003 telemetria opcional de uso e limites no cliente LLM sem quebrar API atual: `app/server/llm.ts`, `app/server/llm-usage.test.ts`: testes verdes

## Fase 1: runner, corpus e graders

- [ ] T010 [P] [US1] corpus v1 com 24 casos sintéticos e holdout revisável: `app/harness/evals/corpus/`: validador de schema e testes verdes
- [ ] T011 [P] [US1] construtor de cenário usa caminho real do ledger/store e canais locais: `app/harness/evals/cenario.ts`: testes de isolamento verdes
- [ ] T012 [P] [US1] graders determinísticos recebem estado privado e nunca expõem oracle: `app/harness/evals/graders.ts`: testes adversariais verdes
- [ ] T013 [US1] runner executa `executarAgente` real, smoke antes da matriz, limites e três repetições: `app/harness/evals/runner.ts`: smoke ou relatório de credencial ausente
- [ ] T014 [US1] relatório JSONL v1 com run, tentativa, evidência, resumo e erro: `app/harness/evals/relatorio.ts`: testes de contrato verdes
- [ ] T015 [US1] agregação baseline/candidato por família, split, tokens, custo e latência: `app/harness/evals/agregacao.ts`: testes verdes

## Fase 2: contexto estruturado

- [ ] T020 [P] [US2] memória estruturada com fonte, referência e completude: `app/server/agente/contexto.ts`: testes unitários verdes
- [ ] T021 [P] [US2] compactação incremental preserva restrições antigas, prazos, contradições e pares tool call/resultado: `app/server/agente/contexto.ts`: testes de múltiplos ciclos verdes
- [ ] T022 [US2] referência autorizada por workspace/caso/conversa sem vazar evidência ou oracle: `app/server/agente/`: testes de autorização verdes
- [ ] T023 [US2] integração configurável no motor real com baseline truncamento e candidato estruturado: `app/server/agente/motor.ts`: testes do motor verdes
- [ ] T024 [US2] comportamento explícito de orçamento insuficiente ou falha de compactação: `app/server/agente/`: testes verdes

## Fase 3: recuperação demonstrável

- [ ] T030 [US3] cenário falha antes do efeito e retomada sem duplicar SMTP: `app/harness/recuperacao.ts`: relatório reproduzível verde
- [ ] T031 [US3] cenário SMTP aceito antes do commit vira incerto sem reenvio cego: `app/harness/recuperacao.ts`: um SMTP observado e ledger consistente
- [ ] T032 [US3] aprovação revogada/expirada e mudança de composição preservam recorte autorizado: `app/harness/recuperacao.ts`, testes existentes: evidência ligada no relatório
- [ ] T033 [US3] transporte e ledger conferidos no relatório sem promessa de exactly-once: `app/harness/recuperacao.ts`: relatório JSONL verde

## Fase 4: laboratório visual

- [ ] T040 [P] [US4] parser puro dos relatórios operacional v1 e evals v1: `app/web/src/laboratorio/`: testes verdes
- [ ] T041 [P] [US4] lista, detalhe e comparação baseline/candidato com denominadores e proveniência: `app/web/src/laboratorio/`: testes web verdes
- [ ] T042 [US4] replay identificado separa fato físico, conhecimento e declaração: `app/web/src/laboratorio/`: testes e inspeção verdes
- [ ] T043 [US4] rota integrada, navegação, estados vazio/erro/carregando e superfície somente leitura: `app/web/src/`: testes web verdes
- [ ] T044 [US4] a11y, mobile, teclado, foco, reduced motion e cliques reais: `app/web/src/laboratorio/`: screenshots atuais sem achado alto

## Fase 5: integração, benchmark e fechamento

- [x] T050 incorporar correções finais de `integra/forseti-valor` e resolver conflitos preservando escopos: branch integradora: diff lido e gates rápidos verdes
- [ ] T051 benchmark real ou relatório preciso de credencial ausente, com smoke e matriz dentro dos limites: `app/harness/evals/`: JSONL e custo fonteado
- [ ] T052 decidir ativação padrão do contexto com base na evidência: `app/server/agente/`, spec: decisão registrada
- [ ] T053 revisão independente de corpus/graders, autorização/contexto e UI: diff final: relatório arquivo:linha
- [ ] T054 README, BACKLOG, spec e decisões atualizados com comandos reais: `app/README.md`, `BACKLOG.md`, spec: guard e prose verdes
- [ ] T055 cobertura RF -> task -> evidência registrada: spec ou relatório final: todos RF1-RF18 com evidência ou limite explícito

## Gates locais

- [ ] T099 `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs`, `node scripts/prose-evals.mjs`, typechecks, testes app/web/harness, DBOS/Postgres, build e browser com saída real
