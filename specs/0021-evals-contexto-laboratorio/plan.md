# Plano: Spec 0021: evals operacionais, contexto e laboratório

**Spec:** `specs/0021-evals-contexto-laboratorio/spec.md` - **Data:** 2026-11-28

## Resumo

A entrega avalia o agente conversacional real em `app/server/agente/`, não um agente paralelo. O runner fica na harness porque a contraparte, o estado físico e os canais são sintéticos. O contexto candidato entra no motor real como modo configurável e permanece desligado por padrão até a evidência. A recuperação usa DBOS, Postgres e SMTP locais. O laboratório é uma superfície de leitura da web alimentada por relatórios versionados gerados localmente.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
|---|---|---|
| A1 fatia vertical | sim | Runner, contexto, recuperação e laboratório terminam em comando executável, relatório lido pela UI e gates locais. |
| A2 fronteira de dados | sim | Corpus, runner e memória respeitam workspace. Referências só retornam conteúdo autorizado para o caso e workspace da tentativa. |
| A3 escritas/domínio puro | sim | Grading, agregação, orçamento e extração estruturada ficam em funções testáveis. IO fica em runner, store e UI. |
| A4 superfície pública | sim | Spec indexada. Rotas e comandos novos entram em README quando integrados. |
| A5 dados pessoais | sim | Corpus usa pessoas, empresas e contatos sintéticos. Nenhum contato real é acionado. |
| A6 idioma/identidade/a11y | sim | Laboratório em pt-BR, segue a paleta e passa por teclado, foco, reduced motion, mobile e erros recuperáveis. |
| A7 rótulo de ilustrativo | sim | Todo relatório carrega `sintetico: true`, modelo, commit, limites, proveniência e custo fonteado. Replay é marcado como replay. |
| A8 gate local | sim | Guard, prose, typechecks, testes app/web/harness, DBOS/Postgres, build e browser real. |
| A9 ledger imutável | sim | Relatórios são artefatos novos. Nenhuma spec entregue, migration ou evento histórico é editado. |
| A10 intenção registrada | sim | Spec, plano, tasks, checklist, contratos, briefs e decisões ficam versionados. |

## Estrutura e caminhos reais

```
specs/0021-evals-contexto-laboratorio/   spec, plano, tasks, checklist, contratos e briefs
speckit/frentes.json                     frentes evals-runner, evals-contexto e evals-web
app/harness/evals/                       corpus versionado, runner, graders, agregação e testes
app/server/agente/                       contexto estruturado e integração no motor real
app/server/llm.ts                        telemetria opcional de uso sem alterar a API atual
app/harness/recuperacao*                 demonstração DBOS/Postgres/SMTP e relatório
app/web/src/laboratorio/                 laboratório visual de leitura
app/web/src/rotas.ts, App.tsx            integração da rota do laboratório
app/web/public/laboratorio/              artefatos sintéticos servidos para replay
app/README.md, BACKLOG.md                comandos reais, limites e reconciliação final
```

## Contratos congelados

Os contratos completos ficam em `contratos.md`. Pontos de estabilidade:

- `forseti-eval-corpus@1`: corpus versionado, sintético, com split `dev` ou `holdout`, entrada observável, estado privado do grader e critérios determinísticos.
- `forseti-evals-relatorio@1`: JSONL aditivo, separado do relatório operacional v1 para não quebrar leitores atuais. Toda linha traz `formato`, `sintetico`, `runId`, `commit`, `tipo` e proveniência.
- `forseti-agente-memoria@1`: memória estruturada por workspace, caso e conversa, com fonte, referência e marca de completude. Não substitui ledger nem autorização.
- `forseti-laboratorio-index@1`: índice estático da UI apontando relatórios sintéticos disponíveis.

## Provedor e credencial

O benchmark usa o caminho OpenAI-compatible de `app/server/llm.ts` quando `LLM_API_URL` e `LLM_API_KEY` estão presentes, ou o provedor real configurado no ambiente local documentado no relatório. O modelo de produto fica registrado separado do modelo SWE usado no desenvolvimento. A inspeção feita em 2026-11-28 não encontrou `LLM_API_URL`, `LLM_API_KEY`, `ANTHROPIC_API_KEY` ou `OPENAI_API_KEY` no ambiente do processo nem `.env` local fora de `.env.example`. Portanto a implementação avança com smoke estrutural e o benchmark real fica explicitamente pendente até credencial local, sem rotular mock como eval real.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
|---|---|---|
| spec, contratos e briefs | sim | sem segredo nem contato real |
| corpus e runners | sim | tudo sintético, contraparte local |
| contexto do agente | sim | fonte e referência preservadas; evidência externa continua dado citado |
| laboratório e fixtures de relatório | sim | `sintetico: true`, sem oracle bruto, sem botão que dispare custo |
| relatórios completos e screenshots em `/tmp` | não versionado | evidência local sem segredo |
| credenciais | nunca | apenas presença/ausência e nome da variável |

## Plano de testes / verificação

- Guard: `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs`.
- App: `cd app && npx tsc --noEmit` e `npx vitest run --maxWorkers=1`.
- Web: `cd app/web && npm run typecheck && npm test -- --run` ou script real vigente, e `npm run build`.
- Harness: `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1`.
- DBOS/Postgres: banco descartável local próprio, nunca o banco da sessão paralela.
- Runner: smoke de um caso antes da matriz; limites de chamadas, tokens, tempo e concorrência; relatório de indisponibilidade quando faltar credencial.
- Browser: rota do laboratório clicada em desktop e mobile, com screenshots do HEAD servido.

## Rollout manual

1. Integração congela contratos, plano, tasks e frentes.
2. Frente runner implementa corpus, grader, runner e relatório sem tocar no motor.
3. Frente contexto implementa memória/compaction e integração configurável no motor real.
4. Frente web implementa laboratório usando fixture de relatório versionada.
5. Integração combina as frentes, produz relatórios, implementa/recolhe recuperação e valida browser.
6. Revisão independente audita corpus/graders, autorização/contexto e UI. Achados bloqueantes são corrigidos antes do aceite.

## Desvios de complexidade

- Compressão inicial determinística e estrutural em vez de resumo generativo: preserva texto verbatim, fonte e referência, reduz risco de alucinação e ainda permite medir ganho de contexto.
- Relatório de evals separado do relatório operacional v1: evita quebrar leitores existentes e mantém compatibilidade por um leitor que aceita ambos.
- Fixture estática no laboratório em vez de endpoint de escrita: a UI lê evidência local e nunca dispara benchmark pago nem efeito externo.
