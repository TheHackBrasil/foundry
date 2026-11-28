# Analyze: Spec 0024

Data: 2026-11-28. Escopo: coerência de spec, plano e tasks. Implementação ainda pendente.

## Cobertura RF → plano → tasks

| Requisito | Tasks | Endereço principal no plano |
| --- | --- | --- |
| RF1 (`spec.md:41`) | T001, T002, T006 | `app/shared/mandate.ts` |
| RF2 (`spec.md:42`) | T001, T006 | `app/shared/mandate.ts` |
| RF3 (`spec.md:43`) | T001, T002, T006 | `app/shared/mandate.ts` |
| RF4 (`spec.md:44`) | T001, T002, T006 | `app/shared/mandate.ts` |
| RF5 (`spec.md:45`) | T003, T006 | `app/shared/mandatePolicy.ts` |
| RF6 (`spec.md:46`) | T003, T006 | `app/shared/mandatePolicy.ts` |
| RF7 (`spec.md:47`) | T003, T005, T006 | `app/shared/mandatePolicy.ts` |
| RF8 (`spec.md:48`) | T005, T006, T007 | `app/server/mandatos.ts` |
| RF9 (`spec.md:49`) | T004, T006 | `app/server/effectExecutor.ts` |
| RF10 (`spec.md:50`) | T004, T005, T006 | `app/server/effectExecutor.ts` |
| RF11 (`spec.md:51`) | T004, T006 | `app/server/effectExecutor.ts` |
| RF12 (`spec.md:52`) | T004, T006, T007 | `app/server/effectExecutor.ts` |
| RF13 (`spec.md:53`) | T003, T006 | `app/shared/mandatePolicy.ts` |
| RF14 (`spec.md:54`) | T004, T006, T007 | `app/server/effectExecutor.ts` |
| RF15 (`spec.md:55`) | T003, T006 | `app/shared/mandatePolicy.ts` |
| RF16 (`spec.md:56`) | T002, T005, T006, T007 | `app/server/mandateStore.ts` |

Paths de teste e documentos de evidência aparecem nas próprias tasks. Caminho marcado como novo no plano será criado na implementação; esta análise não afirma sua existência atual.

## Dependências e ownership

Implementar sobre a integração validada da spec 0023. Entregar contratos de autorização antes de 0025 e 0026. A validação visual completa entra com 0025; o backend precisa provar autonomia por API e worker desde esta etapa.

T000 registra a frente e reserva paths antes do código. T090/T099 verificam critérios de sucesso, NFRs, a11y quando aplicável e gates. Não há tasks paralelas sobre arquivos compartilhados. O [brief do programa](../0024-mandatos-autonomia/brief-integracao.md) contém a ordem de integração.

## Revisão de coerência

- A autorização é a versão aprovada do mandato; efeitos cobertos não exigem confirmação humana intermediária.
- Regras de domínio, orçamento e autorização são avaliados fora do modelo. UI, contexto e SDK não concedem autoridade.
- Dependências são implementadas em ondas; os contratos podem ser preparados antes sem declarar comportamento entregue.
- Os dez artigos da constituição têm resposta no plano. Superfícies novas estão declaradas; dados de avaliação são sintéticos; artefatos entregues são preservados.
- Os critérios são intenções verificáveis. Não há benchmark, cobertura de teste ou ganho de produto apresentado como resultado desta entrega de specs.

## Resultado

Cobertura documental completa dos 16 RFs. Nenhuma inconsistência bloqueante encontrada nesta revisão de requisitos. O aceite de código depende das tasks e evidências ainda pendentes; decisões de ativação permanecem condicionadas aos gates.
