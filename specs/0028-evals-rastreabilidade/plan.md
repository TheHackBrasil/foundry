# Plano: Spec 0028, avaliação e telemetria correlacionadas

**Spec:** [0028](spec.md) · **Data:** 2026-11-28

## Resumo e dependências

Cenários podem ser preparados após o contrato 0024; aceite completo depende de 0024 a 0027. Instrumentação em llm.ts/motor.ts e laboratório deve ser sequenciada com as demais frentes.

Evoluir corpus/graders e capturar a cadeia de autorização até o recibo real do adaptador local. Manter invariantes críticos determinísticos e observáveis positivos de autonomia. Adicionar identidade do artefato construído, não apenas commit. Migrar uso para coletor isolado por execução e correlacionar efeitos duráveis por mandato/operação. O laboratório apresenta resultados com denominadores, intervenções e distinção entre mock e modelo real.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
| --- | --- | --- |
| A1 | sim | Aceite cobre caminho completo descrito nas histórias; implementação não é declarada nesta rodada documental. |
| A2 | sim | Fronteira de dados/efeitos e matriz de autorização abaixo; UI e modelo não concedem permissão. |
| A3 | sim | Decisões puras com entradas explícitas; rede, persistência e erros tratados nos adaptadores. |
| A4 | sim | Spec indexada; novos caminhos e superfícies declarados neste plano. |
| A5 | sim | Apenas dados sintéticos nos testes e artefatos públicos; nenhum novo contato real. |
| A6 | sim | pt-BR; quando houver UI, contraste, teclado/foco, reduced motion e alternativa textual. |
| A7 | sim | Mock, medição live e indisponibilidade classificados; nenhum resultado futuro apresentado como medido. |
| A8 | sim | Gates executáveis abaixo e evidência por critério no fechamento. |
| A9 | sim | Specs entregues, migrations aplicadas e relatórios publicados são preservados. |
| A10 | sim | Intenção e cobertura registradas em spec, tasks e analyze antes do código. |

## Estrutura e caminhos reais

- Existente: `app/harness/evals/runner.ts`.
- Existente: `app/harness/evals/graders.ts`.
- Existente: `app/harness/evals/relatorio.ts`.
- Existente: `app/harness/evals/agregacao.ts`.
- Existente: `app/harness/evals/cli.ts`.
- Existente: `app/harness/evals/corpus/`.
- Existente: `app/harness/recuperacao.ts`.
- Existente: `app/server/llm.ts`.
- Existente: `app/web/src/laboratorio/`.
- Novo proposto: `app/server/agente/runTelemetry.ts`.
- Novo proposto: `app/server/agente/runTelemetry.test.ts`.
- Novo proposto: `app/harness/evals/buildIdentity.ts`.
- Novo proposto: `app/harness/evals/mandatos.test.ts`.

Documentos futuros de implementação, a criar e indexar nesta pasta: `evidencias.md`, `fechamento.md`. Esses arquivos ainda não existem nesta entrega de especificação.

## Dados e artefatos

Novo formato versionado de relatório e casos sintéticos. Manifesto de build relaciona hash do backend compilado, frontend, dependências e configuração redigida; implementar o comando real de avaliação HTTP como extensão documentada da CLI existente. Não alegar que a CLI atual já avalia o servidor construído. Relatórios novos não sobrescrevem resultados publicados da 0021.

Artefatos desta rodada documental: `spec.md`, `plan.md`, `tasks.md`, `checklist.md` e `analyze.md`. O brief de integração e o mapa do programa ficam na spec 0024. Código proposto só será criado durante implementação.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs e contratos de código | sim | Sem segredo, contato real ou dado operacional privado. |
| Mandatos, intenções, recibos e dados de sessão | não | Workspace e capacidades verificados no servidor. |
| Fixtures e relatórios de aceitação | sim, após revisão | Sintéticos, rotulados e sem oracle no contexto do modelo. |

Produto emite telemetria restrita e redigida. Exportação pública aceita somente cenários sintéticos revisados. Oracle privado fica exclusivamente no avaliador e não entra no payload do agente. Canais são loopback na avaliação live.

## Plano de testes / verificação

Nesta entrega de specs, executar somente gates documentais:

```bash
node --check scripts/repo-guard.mjs
node scripts/repo-guard.mjs
node scripts/prose-evals.mjs
git diff --check
```

Na implementação, conforme os caminhos alterados:

```bash
npm --prefix app run typecheck
npm --prefix app run build
./app/node_modules/.bin/vitest run --root "$PWD/app" shared server operador --maxWorkers=1
npm --prefix app/web run typecheck
npm --prefix app/web run build
./app/web/node_modules/.bin/vitest run --root "$PWD/app/web" --maxWorkers=1
```

Para alterações de evals/contexto, a partir de `app/`, os comandos existentes são `npx vitest run --config harness/evals/vitest.config.ts --maxWorkers=1` e `npx tsc --noEmit -p harness/evals/tsconfig.json`. Invocar binários locais instalados; não instalar outra versão para executar testes. Confirmar os comandos no worktree da implementação e registrar cwd/configuração; symlinks de dependências não podem deslocar a raiz dos testes.

Testes devem verificar comportamento e invariantes, usando relógio/canais controlados para falhas. Browser real quando houver UI, incluindo acessibilidade e estados de erro. Testes com modelo real são classificados separadamente. Critérios da spec recebem evidência específica; PASS documental não significa implementação validada.

## Rollout manual

Primeiro contratos de relatório e coleta, depois casos determinísticos, avaliação do build e amostra live com orçamento explícito. Só atualizar resultados públicos após revisão de trechos e guarda de privacidade. Falta de credencial gera indisponibilidade identificada, não PASS.

Executar localmente em worktree próprio registrado antes da implementação, com paths exclusivos. Um implementador por grupo de arquivos compartilhados; nenhuma escrita paralela em `model.ts`, `motor.ts`, `llm.ts`, `index.ts` ou índices globais. Revisão independente e gates antes de integrar. Push, deploy e contato externo não fazem parte desta rodada.

## Desvios de complexidade

Os contratos são divididos por responsabilidade para permitir testes de falhas e implementação em ondas. Não criar outro motor, serviço de autorização em prompt ou cópia do registry. Reaproveitar os mecanismos de ledger, política e UI existentes.
