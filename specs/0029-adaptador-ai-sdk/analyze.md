# Analyze: Spec 0029

Data: 2026-11-28. Escopo: coerência de spec, plano e tasks. Implementação ainda pendente.

## Cobertura RF → plano → tasks

| Requisito | Tasks | Endereço principal no plano |
| --- | --- | --- |
| RF1 (`spec.md:28`) | T001, T002 | `app/package.json` |
| RF2 (`spec.md:29`) | T002, T003 | `app/server/llmAiSdk.ts` |
| RF3 (`spec.md:30`) | T001, T002, T003 | `app/package.json` |
| RF4 (`spec.md:31`) | T002, T003 | `app/server/llmAiSdk.ts` |
| RF5 (`spec.md:32`) | T001, T002, T003 | `app/package.json` |
| RF6 (`spec.md:33`) | T003 | `app/server/llm-conformidade.test.ts` |
| RF7 (`spec.md:34`) | T004 | `specs/0029-adaptador-ai-sdk/decisao.md` |
| RF8 (`spec.md:35`) | T002, T003 | `app/server/llmAiSdk.ts` |
| RF9 (`spec.md:36`) | T004 | `specs/0029-adaptador-ai-sdk/decisao.md` |

Paths de teste e documentos de evidência aparecem nas próprias tasks. Caminho marcado como novo no plano será criado na implementação; esta análise não afirma sua existência atual.

## Dependências e ownership

Executar depois dos contratos e evals de 0024 a 0028. Prioridade P2; não bloqueia a entrega da autonomia. Pode terminar com adaptador experimental e decisão de manter o cliente atual.

T000 registra a frente e reserva paths antes do código. T090/T099 verificam critérios de sucesso, NFRs, a11y quando aplicável e gates. Não há tasks paralelas sobre arquivos compartilhados. O [brief do programa](../0024-mandatos-autonomia/brief-integracao.md) contém a ordem de integração.

## Revisão de coerência

- A autorização é a versão aprovada do mandato; efeitos cobertos não exigem confirmação humana intermediária.
- Regras de domínio, orçamento e autorização são avaliados fora do modelo. UI, contexto e SDK não concedem autoridade.
- Dependências são implementadas em ondas; os contratos podem ser preparados antes sem declarar comportamento entregue.
- Os dez artigos da constituição têm resposta no plano. Superfícies novas estão declaradas; dados de avaliação são sintéticos; artefatos entregues são preservados.
- Os critérios são intenções verificáveis. Não há benchmark, cobertura de teste ou ganho de produto apresentado como resultado desta entrega de specs.

## Resultado

Cobertura documental completa dos 9 RFs. Nenhuma inconsistência bloqueante encontrada nesta revisão de requisitos. O aceite de código depende das tasks e evidências ainda pendentes; decisões de ativação permanecem condicionadas aos gates.
