# Tasks: Spec 0027

Implementação futura. Nenhuma task de código está concluída nesta entrega documental. Os RFs citados definem a cobertura, detalhada em [analyze](analyze.md).

## Fase 0: contrato e coordenação

- [ ] T000 Registrar frente/worktree e reconciliar dependências com o HEAD integrado: `speckit/frentes.json` e `specs/0027-guards-contexto-privacidade/plan.md`: paths exclusivos, contratos revisados e gate documental verde.

## Fases 1 e 2: fundação e histórias

- [ ] T001 [US1] Definir fatos/afirmações com origem, natureza, unidade, data e versão (RF1, RF2, RF3): `app/shared/factualClaims.ts`, `app/shared/projection.ts`: documento e unidade fazem parte da comparação, não só valor numérico.
- [ ] T002 [US1] Implementar guard puro, fallback e reparo limitado (RF2, RF3, RF4, RF5): `app/server/agente/factualGuard.ts`: afirmação rejeitada nunca chega ao usuário como validada nem ao transporte.
- [ ] T003 [US1] Integrar guard ao texto segmentado e à redação externa autônoma (RF4, RF5, RF6, RF14): `app/server/agente/motor.ts`, `app/server/nvoip.ts`: cards continuam progressivos e reparo usa orçamento compartilhado.
- [ ] T004 [US2] Endurecer composição/compactação com capacidades e referências atuais (RF7, RF8, RF9, RF10, RF12): `app/server/agente/contexto.ts`, `app/server/agente/contextoTipos.ts`, `app/server/agente/contextoExtracao.ts`: memória não promove evidência nem autorização; isolamento e orçamento verificáveis.
- [ ] T005 [US2] Aplicar limpeza e limites de histórico/cache sem alterar mandato durável (RF11, RF12, RF13, RF14): `app/server/agente/contexto.ts`, `app/web/src/components/PaginaAssistenteIA.tsx`: TTL e troca de sessão isolam contexto; limpeza da conversa preserva operação autorizada.
- [ ] T006 [US1] Cobrir fatos trocados, injeção, expiração, orçamento e retomada (RF1, RF2, RF3, RF4, RF5, RF6, RF7, RF8, RF9, RF10, RF11, RF12, RF13, RF14): `app/server/agente/factualGuard.test.ts`, `app/server/agente/contexto-privacidade.test.ts`: testes adversariais incluem sucesso autônomo com fallback factual.
- [ ] T007 [US2] Inventariar dados transitórios e duráveis, TTLs e evidência de ausência de transcrição padrão (RF10, RF11, RF12, RF13, RF14): `specs/0027-guards-contexto-privacidade/dados.md`, `specs/0027-guards-contexto-privacidade/fechamento.md`: inspeção de storage/logs com dados sintéticos e política descrita por categoria.

## Fase 3: revisão e gates

- [ ] T090 Revisar comportamento completo e corrigir achados, incluindo prosa/a11y quando houver UI: `specs/0027-guards-contexto-privacidade/fechamento.md`: evidência por história, caso de borda e critério de sucesso.
- [ ] T099 Executar comandos do plano e documentar resultados: `specs/0027-guards-contexto-privacidade/fechamento.md`: guard, prose e checagens aplicáveis exit 0; revisão independente; distinção entre implementado, integrado e publicado.

T000 precede as demais. As tasks de código seguem a ordem listada; testes podem ser preparados antes, mas nenhum PASS depende de stub apresentado como produto. T090 e T099 ocorrem após a implementação. Tasks não estão marcadas paralelizáveis porque compartilham contratos e paths.
