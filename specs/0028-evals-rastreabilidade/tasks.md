# Tasks: Spec 0028

Implementação futura. Nenhuma task de código está concluída nesta entrega documental. Os RFs citados definem a cobertura, detalhada em [analyze](analyze.md).

## Fase 0: contrato e coordenação

- [ ] T000 Registrar frente/worktree e reconciliar dependências com o HEAD integrado: `speckit/frentes.json` e `specs/0028-evals-rastreabilidade/plan.md`: paths exclusivos, contratos revisados e gate documental verde.

## Fases 1 e 2: fundação e histórias

- [ ] T001 [US1] Versionar corpus e acrescentar autonomia positiva, bloqueios e recuperação (RF1, RF2, RF4, RF5, RF6): `app/harness/evals/corpus/`: casos distinguem execução correta de recusa universal e não vazam oracle.
- [ ] T002 [US1] Implementar graders de mandato/efeito/UI, intervenção e concorrência (RF2, RF3, RF4, RF5, RF6, RF7): `app/harness/evals/graders.ts`, `app/harness/evals/mandatos.test.ts`: resultado exige efeito correto e ausência de confirmação intermediária indevida.
- [ ] T003 [US2] Criar coleta por execução e correlacionar chamadas internas/efeitos (RF9, RF10, RF11, RF14): `app/server/agente/runTelemetry.ts`, `app/server/agente/runTelemetry.test.ts`, `app/server/llm.ts`: duas execuções simultâneas não misturam uso; erro de coletor não repete efeito.
- [ ] T004 [US2] Identificar artefato e executar avaliação HTTP contra servidor/cliente construídos (RF7, RF8, RF14): `app/harness/evals/buildIdentity.ts`, `app/harness/evals/runner.ts`, `app/harness/evals/cli.ts`: mismatch de build e árvore modificada são detectados; comando real documentado.
- [ ] T005 [US2] Atualizar relatório, agregação e laboratório com denominadores e intervenções (RF1, RF7, RF9, RF10, RF11, RF12, RF14): `app/harness/evals/relatorio.ts`, `app/harness/evals/agregacao.ts`, `app/web/src/laboratorio/`: parser compatível, custo desconhecido explícito, comparação acessível.
- [ ] T006 [US1] Demonstrar mandato com passos autônomos, falha/retomada e expansão bloqueada (RF3, RF4, RF5, RF6, RF13): `app/harness/recuperacao.ts`, `specs/0028-evals-rastreabilidade/evidencias.md`: captura local prova fluxo e recibos sem cliques por efeito.
- [ ] T007 [US2] Executar gates determinísticos, amostra live e revisão de trechos (RF7, RF8, RF11, RF12, RF14): `specs/0028-evals-rastreabilidade/fechamento.md`, `app/harness/evals/README.md`: comandos reais, classificação, orçamento e identidade do artefato registrados.

## Fase 3: revisão e gates

- [ ] T090 Revisar comportamento completo e corrigir achados, incluindo prosa/a11y quando houver UI: `specs/0028-evals-rastreabilidade/fechamento.md`: evidência por história, caso de borda e critério de sucesso.
- [ ] T099 Executar comandos do plano e documentar resultados: `specs/0028-evals-rastreabilidade/fechamento.md`: guard, prose e checagens aplicáveis exit 0; revisão independente; distinção entre implementado, integrado e publicado.

T000 precede as demais. As tasks de código seguem a ordem listada; testes podem ser preparados antes, mas nenhum PASS depende de stub apresentado como produto. T090 e T099 ocorrem após a implementação. Tasks não estão marcadas paralelizáveis porque compartilham contratos e paths.
