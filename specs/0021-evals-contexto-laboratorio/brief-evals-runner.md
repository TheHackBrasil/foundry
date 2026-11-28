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

D: corpus versionado em fonte TypeScript (`corpus/casos.ts`) com artefato
`corpus.v1.json` gerado deterministicamente e checagem de sincronia na CLI
(`npx tsx harness/evals/cli.ts corpus`). R: o fonte tipado valida em
compile time e o artefato versionado ancora o hash que o relatório exige.

D: cenário montado pelo caminho real do produto (PGlite isolado por
tentativa, `LedgerStore`, mandato `propagar` determinístico), sem harness
paralelo de escrita; o único desvio controlado é o servidor loopback que
substitui Nvoip/webhook e captura os POSTs. R: RF3 e a regra de ouro da
spec: medir o agente que existe, não um agente de eval.

D: concorrência declarada e aplicada como 1 sempre. R: a env de canal é
global de processo e a atribuição de efeitos exige uma tentativa ativa por
vez; a limitação fica registrada no relatório em vez de escondida.

D: chamadas internas de LLM fora do loop do agente (textoParaTarefa de
nvoip.ts usa chatJson direto) medidas pelo ouvinte de módulo de llm.ts com
filtro por função, reportadas em `chamadasLlmInternas`/`tokensInternos*` e
somadas no custo; o endurecimento de limite não as cobre e a lacuna fica
declarada no README. R: medir sem alterar comportamento do produto é
possível pela telemetria que já existia; interromper exigiria mexer em
código fora da frente.

D: relatório de indisponibilidade sai com `llmReal: false` e classificação
`indisponibilidade`. R: nenhuma chamada real aconteceu, e o booleano falso
impede leitura como benchmark mesmo sob filtro por llmReal.

D: validação de oracle em duas camadas, estática no corpus (esperado
público e cenário não carregam folhas do estadoPrivado, salvo o que já é
observável pelo cenário) e dinâmica em execução (varredura das mensagens
finais à LLM, vazamento vira erro estrutural próprio). R: RF8/RF9 exigem
que oracle nunca entre em prompt nem em relatório público.

D: testes da frente com config própria (`harness/evals/vitest.config.ts`),
porque o tsconfig e o vitest.config raiz do app não cobrem `harness/`;
typecheck dedicado em `harness/evals/tsconfig.json`. R: a frente não pode
editar configs fora dos seus paths.

Skills aplicadas: `llm-evaluation` (smoke antes da matriz, repetições sem
alegação estatística, baseline/candidato, provenance no envelope, graders
determinísticos) e `typescript-clean-code` (módulos pequenos, tipos
discriminados para critérios, funções puras em construção/grading/agregação,
sem `any`); `typescript-unit-testing` indisponível neste ambiente, padrão
de testes copiado dos testes existentes do repo.

