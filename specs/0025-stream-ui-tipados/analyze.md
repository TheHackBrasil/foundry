# Analyze: Spec 0025

Data: 2026-11-28. Escopo: coerência de spec, plano e tasks. Implementação ainda pendente.

## Cobertura RF → plano → tasks

| Requisito | Tasks | Endereço principal no plano |
| --- | --- | --- |
| RF1 (`spec.md:33`) | T001, T002, T006 | `app/shared/mandateStream.ts` |
| RF2 (`spec.md:34`) | T001, T002, T006 | `app/shared/mandateStream.ts` |
| RF3 (`spec.md:35`) | T003, T004, T006 | `app/server/agente/motor.ts` |
| RF4 (`spec.md:36`) | T004, T006 | `app/web/src/mandateStreamReducer.ts` |
| RF5 (`spec.md:37`) | T002, T004, T006 | `app/server/sse.ts` |
| RF6 (`spec.md:38`) | T002, T006 | `app/server/sse.ts` |
| RF7 (`spec.md:39`) | T003, T005, T006 | `app/server/agente/motor.ts` |
| RF8 (`spec.md:40`) | T005, T007 | `app/web/src/components/genui/BlocoMandato.tsx` |
| RF9 (`spec.md:41`) | T005, T007 | `app/web/src/components/genui/BlocoMandato.tsx` |
| RF10 (`spec.md:42`) | T005, T007 | `app/web/src/components/genui/BlocoMandato.tsx` |
| RF11 (`spec.md:43`) | T003, T006 | `app/server/agente/motor.ts` |
| RF12 (`spec.md:44`) | T001, T002, T004, T006 | `app/shared/mandateStream.ts` |
| RF13 (`spec.md:45`) | T003, T005, T007 | `app/server/agente/motor.ts` |
| RF14 (`spec.md:46`) | T007 | `specs/0025-stream-ui-tipados/evidencias.md` |

Paths de teste e documentos de evidência aparecem nas próprias tasks. Caminho marcado como novo no plano será criado na implementação; esta análise não afirma sua existência atual.

## Dependências e ownership

Depende da integração 0023 e do contrato 0024. Adaptadores de texto protegido usam 0027. Não escrever model.ts, motor.ts ou index.ts em paralelo com 0024/0026.

T000 registra a frente e reserva paths antes do código. T090/T099 verificam critérios de sucesso, NFRs, a11y quando aplicável e gates. Não há tasks paralelas sobre arquivos compartilhados. O [brief do programa](../0024-mandatos-autonomia/brief-integracao.md) contém a ordem de integração.

## Revisão de coerência

- A autorização é a versão aprovada do mandato; efeitos cobertos não exigem confirmação humana intermediária.
- Regras de domínio, orçamento e autorização são avaliados fora do modelo. UI, contexto e SDK não concedem autoridade.
- Dependências são implementadas em ondas; os contratos podem ser preparados antes sem declarar comportamento entregue.
- Os dez artigos da constituição têm resposta no plano. Superfícies novas estão declaradas; dados de avaliação são sintéticos; artefatos entregues são preservados.
- Os critérios são intenções verificáveis. Não há benchmark, cobertura de teste ou ganho de produto apresentado como resultado desta entrega de specs.

## Resultado

Cobertura documental completa dos 14 RFs. Nenhuma inconsistência bloqueante encontrada nesta revisão de requisitos. O aceite de código depende das tasks e evidências ainda pendentes; decisões de ativação permanecem condicionadas aos gates.
