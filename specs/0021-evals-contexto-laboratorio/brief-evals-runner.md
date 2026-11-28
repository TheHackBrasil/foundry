# Brief: frente evals-runner

Data: 2026-11-28. Branch `wt/evals-runner`.

## Escopo exclusivo

Implementar corpus, cenários, graders, runner, agregação e relatório da spec 0021 em `app/harness/evals/`. Também pode instrumentar `app/server/llm.ts` e criar `app/server/llm-usage.test.ts` para uso de tokens, sem mudar o comportamento público existente.

Não editar `app/server/agente/`, `app/web/`, `app/operador/`, documentação comum nem outros arquivos da integração.

## Skills obrigatórias

Ler e aplicar `/tmp/foundry-evals-skills/llm-evaluation/SKILL.md` antes de implementar. Aproveitar metodologia de evals, não migrar para Python. Ler `typescript-clean-code` antes de escrever TypeScript. Registrar no resultado quais pontos foram aplicados.

## Critérios de aceite

- Corpus `forseti-eval-corpus@1` com 24 casos sintéticos, pelo menos 6 em holdout e famílias cobrindo normalidade, ambiguidade, contradição, entrega sem prova, promessa/prazo, instrução em evidência, documento antigo, mudança de alvo, conversa longa, revogação e autorização.
- Runner executa o caminho real `executarAgente` com store/ledger e canais sintéticos locais. Não cria agente paralelo.
- Grader recebe `estadoPrivado`; prompt, tools, memória e relatório público não recebem oracle bruto.
- Limites de chamadas, tokens, tempo e concorrência são implementados. Padrão concorrência 1, três repetições, smoke antes da matriz.
- Relatório `forseti-evals-relatorio@1` segue `specs/0021-evals-contexto-laboratorio/contratos.md` e inclui credencial ausente como erro estrutural quando for o caso.
- Sem credencial, testes usam cliente LLM injetado de mentira apenas para contrato do runner. O relatório nunca chama isso de benchmark real.
- `cd app && npx tsc --noEmit` e testes da frente passam com `--maxWorkers=1` quando possível.

## Restrições

Sem push, merge, deploy, contatos reais, banco de produção ou segredos. Não instalar dependência nova sem necessidade clara. Commits com identidade thisux1, sem trailers. Trabalhar apenas no worktree da frente.

## Decisões da frente

