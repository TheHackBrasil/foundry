# Tasks: Spec 0026

Implementação futura. Nenhuma task de código está concluída nesta entrega documental. Os RFs citados definem a cobertura, detalhada em [analyze](analyze.md).

## Fase 0: contrato e coordenação

- [ ] T000 Registrar frente/worktree e reconciliar dependências com o HEAD integrado: `speckit/frentes.json` e `specs/0026-runtime-tools-orcamento/plan.md`: paths exclusivos, contratos revisados e gate documental verde.

## Fases 1 e 2: fundação e histórias

- [ ] T001 [US2] Unificar schemas e acrescentar metadados de efeito/capacidade no registry (RF1, RF2, RF3): `app/server/agente/tipos.ts`, `app/server/agente/validacao.ts`, `app/server/agente/ferramentas.ts`: schema exposto e validador aceitam/rejeitam os mesmos argumentos.
- [ ] T002 [US1] Definir configuração validada e orçamento compartilhado com reservas (RF4, RF5, RF6, RF7, RF13): `app/server/config.ts`, `app/server/agente/executionBudget.ts`: relógio injetado, reservas concorrentes e uso desconhecido com limite conservador.
- [ ] T003 [US1] Propagar contexto às chamadas de provider e helpers internos (RF3, RF5, RF6, RF9, RF10, RF12, RF13): `app/server/llm.ts`, `app/server/nvoip.ts`, `app/server/agente/toolsEscrita.ts`: redação interna e retries consomem orçamento e recebem abort.
- [ ] T004 [US2] Controlar fan-out, concorrência, dedupe e síntese no motor (RF2, RF7, RF8, RF9, RF10, RF11, RF12): `app/server/agente/motor.ts`, `app/server/agente/ferramentas.ts`: execução limitada antes do disparo; fallback não repete tool concluída.
- [ ] T005 [US1] Testar deadlines, ferramentas lentas, modelo sem usage e fallback após efeito (RF1, RF2, RF3, RF4, RF5, RF6, RF7, RF8, RF9, RF10, RF11, RF12, RF13): `app/server/agente/executionBudget.test.ts`, `app/server/agente/runtime-limites.test.ts`: tempo determinístico, falha explícita e contagem real de chamadas/efeitos.
- [ ] T006 [US1] Documentar defaults, motivos de parada e capacidade por provider (RF4, RF8, RF9, RF12, RF13): `specs/0026-runtime-tools-orcamento/configuracao.md`, `specs/0026-runtime-tools-orcamento/fechamento.md`: valores têm unidade, fonte da decisão e evidência de limites.

## Fase 3: revisão e gates

- [ ] T090 Revisar comportamento completo e corrigir achados, incluindo prosa/a11y quando houver UI: `specs/0026-runtime-tools-orcamento/fechamento.md`: evidência por história, caso de borda e critério de sucesso.
- [ ] T099 Executar comandos do plano e documentar resultados: `specs/0026-runtime-tools-orcamento/fechamento.md`: guard, prose e checagens aplicáveis exit 0; revisão independente; distinção entre implementado, integrado e publicado.

T000 precede as demais. As tasks de código seguem a ordem listada; testes podem ser preparados antes, mas nenhum PASS depende de stub apresentado como produto. T090 e T099 ocorrem após a implementação. Tasks não estão marcadas paralelizáveis porque compartilham contratos e paths.
