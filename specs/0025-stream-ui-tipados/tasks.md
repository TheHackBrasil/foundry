# Tasks: Spec 0025

Implementação futura. Nenhuma task de código está concluída nesta entrega documental. Os RFs citados definem a cobertura, detalhada em [analyze](analyze.md).

## Fase 0: contrato e coordenação

- [ ] T000 Registrar frente/worktree e reconciliar dependências com o HEAD integrado: `speckit/frentes.json` e `specs/0025-stream-ui-tipados/plan.md`: paths exclusivos, contratos revisados e gate documental verde.

## Fases 1 e 2: fundação e histórias

- [ ] T001 [US1] Definir envelope versionado, eventos e adaptador de compatibilidade (RF1, RF2, RF12): `app/shared/mandateStream.ts`, `app/shared/model.ts`: fixtures antigas/novas, versões desconhecidas e payload inválido.
- [ ] T002 [US2] Implementar encoder, heartbeat, encerramento e recuperação por projeção/cursor (RF1, RF2, RF5, RF6, RF12): `app/server/sse.ts`, `app/server/index.ts`: desconexão não refaz comando nem revoga mandato; cursor ausente consulta projeção.
- [ ] T003 [US1] Emitir blocos e substituição localizada nas etapas de tool, guard e fallback (RF3, RF7, RF11, RF13): `app/server/agente/motor.ts`, `app/server/agente/compositorGenUI.ts`: card factual aparece antes da síntese; texto abandonado é substituído sem apagar bloco.
- [ ] T004 [US2] Implementar reducer e separar edição local, fatos e revisão observada (RF3, RF4, RF5, RF12): `app/web/src/mandateStreamReducer.ts`, `app/web/src/apiOps.ts`, `app/web/src/components/PaginaAssistenteIA.tsx`: eventos repetidos, atrasados e de run antigo não sobrescrevem rascunho ou foco.
- [ ] T005 [US1] Construir card de mandato e adaptar cards operacionais para acompanhamento automático (RF7, RF8, RF9, RF10, RF13): `app/web/src/components/genui/BlocoMandato.tsx`, `app/web/src/components/genui/`: aprovação de mandato seguida de ações sem confirmação; apenas um renderer ativo.
- [ ] T006 [US2] Cobrir protocolo e reducer com cenários de falha e reconexão (RF1, RF2, RF3, RF4, RF5, RF6, RF7, RF11, RF12): `app/shared/mandateStream.test.ts`, `app/web/src/mandateStreamReducer.test.ts`: fixtures executáveis e assertivas sobre texto, cards, rascunho e efeitos.
- [ ] T007 [US1] Validar a11y, controles, progressividade e bundle no fluxo real local (RF8, RF9, RF10, RF13, RF14): `specs/0025-stream-ui-tipados/evidencias.md`: browser nos tamanhos definidos, foco/contraste/reduced motion, IDs e clipping interno; métricas com build e mock/real.

## Fase 3: revisão e gates

- [ ] T090 Revisar comportamento completo e corrigir achados, incluindo prosa/a11y quando houver UI: `specs/0025-stream-ui-tipados/fechamento.md`: evidência por história, caso de borda e critério de sucesso.
- [ ] T099 Executar comandos do plano e documentar resultados: `specs/0025-stream-ui-tipados/fechamento.md`: guard, prose e checagens aplicáveis exit 0; revisão independente; distinção entre implementado, integrado e publicado.

T000 precede as demais. As tasks de código seguem a ordem listada; testes podem ser preparados antes, mas nenhum PASS depende de stub apresentado como produto. T090 e T099 ocorrem após a implementação. Tasks não estão marcadas paralelizáveis porque compartilham contratos e paths.
