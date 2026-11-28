# Tasks: Spec 0029

Implementação futura. Nenhuma task de código está concluída nesta entrega documental. Os RFs citados definem a cobertura, detalhada em [analyze](analyze.md).

## Fase 0: contrato e coordenação

- [ ] T000 Registrar frente/worktree e reconciliar dependências com o HEAD integrado: `speckit/frentes.json` e `specs/0029-adaptador-ai-sdk/plan.md`: paths exclusivos, contratos revisados e gate documental verde.

## Fases 1 e 2: fundação e histórias

- [ ] T001 [US1] Fixar versão e registrar capacidades/documentação aplicáveis ao provider atual (RF1, RF3, RF5): `app/package.json`, `app/package-lock.json`, `specs/0029-adaptador-ai-sdk/compatibilidade.md`: instalação e tipos compatíveis; nenhuma credencial exposta.
- [ ] T002 [US1] Implementar adaptador de passo único e seleção reversível (RF1, RF2, RF3, RF4, RF5, RF8): `app/server/llmAiSdk.ts`, `app/server/agente/tipos.ts`, `app/server/config.ts`, `app/server/llm.ts`: um dono do loop, abort/orçamento/usage preservados e nenhum efeito executado pelo SDK.
- [ ] T003 [US1] Executar conformidade cruzada e evals equivalentes (RF2, RF3, RF4, RF5, RF6, RF8): `app/server/llm-conformidade.test.ts`, `app/harness/evals/runner.ts`: tools fragmentadas, interrupção, uso ausente e efeito anterior não repetido.
- [ ] T004 [US1] Medir e registrar decisão e fronteiras de reutilização (RF7, RF9): `specs/0029-adaptador-ai-sdk/decisao.md`, `specs/0029-adaptador-ai-sdk/fechamento.md`: resultados com build/configuração, regressões, dependências e manutenção; adoção justificada.

## Fase 3: revisão e gates

- [ ] T090 Revisar comportamento completo e corrigir achados, incluindo prosa/a11y quando houver UI: `specs/0029-adaptador-ai-sdk/fechamento.md`: evidência por história, caso de borda e critério de sucesso.
- [ ] T099 Executar comandos do plano e documentar resultados: `specs/0029-adaptador-ai-sdk/fechamento.md`: guard, prose e checagens aplicáveis exit 0; revisão independente; distinção entre implementado, integrado e publicado.

T000 precede as demais. As tasks de código seguem a ordem listada; testes podem ser preparados antes, mas nenhum PASS depende de stub apresentado como produto. T090 e T099 ocorrem após a implementação. Tasks não estão marcadas paralelizáveis porque compartilham contratos e paths.
