# Tasks: Spec 0024

Implementação futura. Nenhuma task de código está concluída nesta entrega documental. Os RFs citados definem a cobertura, detalhada em [analyze](analyze.md).

## Fase 0: contrato e coordenação

- [ ] T000 Registrar frente/worktree e reconciliar dependências com o HEAD integrado: `speckit/frentes.json` e `specs/0024-mandatos-autonomia/plan.md`: paths exclusivos, contratos revisados e gate documental verde.

## Fases 1 e 2: fundação e histórias

- [ ] T001 [US1] Definir contrato canônico do mandato, estados, versão e escopo explícito (RF1, RF2, RF3, RF4): `app/shared/mandate.ts`, `app/shared/model.ts`: testes de schema, transições e rejeição de autorização derivada de texto externo.
- [ ] T002 [US1] Implementar persistência e rotas de aprovação/controle com identidade e capacidade verificadas (RF1, RF3, RF4, RF16): `app/server/mandateStore.ts`, `app/server/mandateRoutes.ts`, `app/server/index.ts`: API recusa outro workspace, papel insuficiente, versão antiga e migração implícita.
- [ ] T003 [US2] Compor decisão pura de mandato, política, fatos, instante, reservas e condições de parada (RF5, RF6, RF7, RF13, RF15): `app/shared/mandatePolicy.ts`, `app/operador/politica.ts`, `app/shared/casos.ts`: mesma entrada produz mesma decisão; espera, bloqueio e ampliação têm saídas distintas.
- [ ] T004 [US3] Implementar reserva/intenção, despacho revalidado, idempotência e reconciliação (RF9, RF10, RF11, RF12, RF14): `app/server/effectExecutor.ts`, `app/server/store.ts`: dois workers respeitam saldo; falha após transporte não duplica; conteúdo executado corresponde à intenção.
- [ ] T005 [US1] Migrar entradas de efeito para o mesmo serviço e documentar cobertura de chamadores (RF7, RF8, RF10, RF16): `app/server/mandatos.ts`, `app/server/agente/toolsEscrita.ts`, `app/server/index.ts`, `app/server/cobranca.ts`, `app/server/nvoip.ts`, `app/operador/fluxo/caso.ts`, `app/operador/canais/`, `app/server/rotas-operador.ts`: mesma operação por UI, tool e job obedece às mesmas decisões e deduplicação.
- [ ] T006 [US2] Cobrir autonomia positiva, concorrência, revogação e replanejamento (RF1, RF2, RF3, RF4, RF5, RF6, RF7, RF8, RF9, RF10, RF11, RF12, RF13, RF14, RF15, RF16): `app/shared/mandatePolicy.test.ts`, `app/server/effectExecutor.test.ts`, `app/server/mandateRoutes.test.ts`: matriz inclui múltiplos efeitos cobertos sem confirmação e expansão bloqueada.
- [ ] T007 [US3] Registrar contrato HTTP/eventos, limites da garantia e sequência de migração (RF8, RF12, RF14, RF16): `specs/0024-mandatos-autonomia/contratos.md`, `specs/0024-mandatos-autonomia/fechamento.md`: inventário completo de entradas e evidência por critério.

## Fase 3: revisão e gates

- [ ] T090 Revisar comportamento completo e corrigir achados, incluindo prosa/a11y quando houver UI: `specs/0024-mandatos-autonomia/fechamento.md`: evidência por história, caso de borda e critério de sucesso.
- [ ] T099 Executar comandos do plano e documentar resultados: `specs/0024-mandatos-autonomia/fechamento.md`: guard, prose e checagens aplicáveis exit 0; revisão independente; distinção entre implementado, integrado e publicado.

T000 precede as demais. As tasks de código seguem a ordem listada; testes podem ser preparados antes, mas nenhum PASS depende de stub apresentado como produto. T090 e T099 ocorrem após a implementação. Tasks não estão marcadas paralelizáveis porque compartilham contratos e paths.
