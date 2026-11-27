# Tasks: Spec 0019: costuras operacionais do Forseti

Formato: `- [ ] TNNN [P] [USn] descrição: path: verificação`
`[P]` = paralelizável · `[USn]` = história da spec · toda task tem path e verificação.

## Fase 0: Contrato

- [ ] T001 spec, plano, tasks, checklist, briefs e mapa de frentes commitados: `specs/0019-costuras-operacao/`, `speckit/frentes.json`, `specs/README.md`: `node scripts/repo-guard.mjs` exit 0

## Fase 1: Domínio de resposta, cobrança e exceções

- [ ] T010 [US1] taxonomia pura de resposta, compromisso de retorno e política sem prazo: `app/shared/resposta.ts`, `app/shared/resposta.test.ts`: testes de classificação e validação verdes
- [ ] T011 [US1] pipeline de e-mail classifica antes de fechar cobrança e e-mail em revisão pausa escada: `app/server/pipeline.ts`, `app/server/store.ts`, `app/server/cobranca.test.ts`: testes de resposta útil, insuficiente, automática e revisão verdes
- [ ] T012 [US1] compromisso de retorno, vencimento, rejeição de revisão e cancelamento por caso fechado integram escada DBOS: `app/server/pendencia.ts`, `app/server/portas-operador.ts`, `app/operador/fluxo/`: testes de escada e operador verdes
- [ ] T013 [US1] garantia de unicidade de cobrança aberta e guarda contra corrida: `app/server/store.ts`, `app/server/pendencia.ts`, testes: teste concorrente verde
- [ ] T014 [US2] identidade canônica e consolidação de exceções em projeção pura: `app/shared/excecoes.ts`, `app/shared/excecoes.test.ts`: testes de par invertido, recorrência e histórico verdes
- [ ] T015 [US2] ingestão registra recorrência sem duplicar exceção ativa e preserva evidência append-only: `app/server/pipeline.ts`, `app/shared/casos.ts`, testes: testes de reingestão alterada verdes
- [ ] T016 [US2] APIs de casos, métricas e entrada consolidam contagens e expõem agrupamento do caso principal: `app/server/index.ts`, `app/server/rotas-operador.ts`, testes de API: contagens consistentes verdes

## Fase 2: Harness reproduzível

- [ ] T020 [P] [US5] modelo de domínio evolutivo com livros separados, eventos de carga, relógio de domínio e ids por seed: `app/harness/dominio.ts`, testes: mesma seed reproduz mesmo resultado
- [ ] T021 [P] [US5] cenários nomeados pedidos pela spec: `app/harness/cenarios.ts`, `app/harness/personas.ts`, testes: cenários cooperativa, honesta, silêncio, contraditória e entrega sem comprovante verdes
- [ ] T022 [US5] adaptadores de e-mail e voz de teste sobre o mesmo estado de contraparte: `app/harness/`: testes de adaptador sem fornecedor real verdes
- [ ] T023 [US5] relatório JSONL exportável com runId, cenário, seed, commit, esperado/observado, evidências e rótulo sintético: `app/harness/`: teste valida campos e reprodutibilidade
- [ ] T024 [US5] integração local pelo operador real com fixture semanticamente correta e doubles declarados: `app/harness/integracao.test.ts`: teste cobre previsão, promessa, timeout, não duplicação e fechamento

## Fase 3: Entrada permanente e caso único

- [ ] T030 [US3] mesa permanente da entrada com decisões, acompanhamentos e mudanças reais: `app/web/src/components/EntradaInsights.tsx`, `app/web/src/insights.ts`, testes: estados carga/vazio/erro/parcial verdes
- [ ] T031 [US3] stories viram apresentação opcional reentrável e deep links específicos: `app/web/src/components/EntradaInsights.tsx`, `app/web/src/App.tsx`, testes: navegação por hash verde
- [ ] T032 [US4] rota e resumo persistente do caso com estado, motivo, dono, prazo e próxima ação: `app/web/src/operacao/`: testes de domínio e componentes verdes
- [ ] T033 [US4] revisão abre declaração correta com fonte, trecho, campos atuais/propostos, consequência e retorno ao caso: `app/web/src/components/DrawerRevisao.tsx`, `app/web/src/operacao/`: testes web verdes
- [ ] T034 [US4] ações sem contrato removidas ou ligadas a contrato real; nenhuma credencial em URL: `app/web/src/`: inspeção e testes verdes

## Fase 4: Documentação e convergência

- [ ] T040 [US6] README do app atualizado com setup, variáveis, canais, exemplo reproduzível, operador x harness e limites: `app/README.md`: comandos citados executados ou marcados como indisponíveis
- [ ] T041 [US6] backlog e status reconciliados, referências 0017 do harness esclarecidas como 0018 onde permitido: `BACKLOG.md`, `specs/0019-costuras-operacao/`: guard verde
- [ ] T042 revisão independente e correção de achados: diff da branch `integra/forseti-costuras`: relatório com evidência arquivo:linha
- [ ] T043 verificação browser desktop/mobile com dados sintéticos: app local: checklist A6 sem achado alto

## Gates locais

- [ ] T099 `node --check scripts/repo-guard.mjs` exit 0, `node scripts/repo-guard.mjs` exit 0, `node scripts/prose-evals.mjs` exit 0, testes/typecheck/build com saída real e critérios RF1 a RF32 verificados item a item
