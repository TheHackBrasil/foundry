# Plano: Spec 0025, streaming e experiência de mandato

**Spec:** [0025](spec.md) · **Data:** 2026-11-28

## Resumo e dependências

Depende da integração 0023 e do contrato 0024. Adaptadores de texto protegido usam 0027. Não escrever model.ts, motor.ts ou index.ts em paralelo com 0024/0026.

Evoluir EventoStreamMandato com contrato versionado e decoder explícito, mantendo uma camada de compatibilidade para o cliente anterior durante a migração. O servidor negocia a versão, emite IDs de execução/trecho/bloco e compartilha utilitários do canal SSE. O cliente usa reducer de eventos e mantém rascunho local separado. A UI do mandato oferece aprovação de escopo e controles de autonomia; os cards de execução mostram decisões e recibos. Renderer A2UI e fallback nativo compartilham estado, com apenas um formulário ativo.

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

- Existente: `app/shared/model.ts`.
- Existente: `app/server/sse.ts`.
- Existente: `app/server/index.ts`.
- Existente: `app/server/agente/motor.ts`.
- Existente: `app/server/agente/compositorGenUI.ts`.
- Existente: `app/web/src/apiOps.ts`.
- Existente: `app/web/src/components/PaginaAssistenteIA.tsx`.
- Existente: `app/web/src/components/genui/`.
- Novo proposto: `app/shared/mandateStream.ts`.
- Novo proposto: `app/shared/mandateStream.test.ts`.
- Novo proposto: `app/web/src/mandateStreamReducer.ts`.
- Novo proposto: `app/web/src/mandateStreamReducer.test.ts`.
- Novo proposto: `app/web/src/components/genui/BlocoMandato.tsx`.

Documentos futuros de implementação, a criar e indexar nesta pasta: `evidencias.md`. Esses arquivos ainda não existem nesta entrega de especificação.

## Dados e artefatos

Novo protocolo de observação versionado e projeção pública do mandato dentro do workspace. Retomada usa consulta de projeção; replay exige cursor suportado e retenção documentada. Arquivos A2UI introduzidos pela 0023 são dependências a conferir após integrar essa frente, não arquivos novos a duplicar. Nenhuma persistência de transcrição é adicionada.

Artefatos desta rodada documental: `spec.md`, `plan.md`, `tasks.md`, `checklist.md` e `analyze.md`. O brief de integração e o mapa do programa ficam na spec 0024. Código proposto só será criado durante implementação.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs e contratos de código | sim | Sem segredo, contato real ou dado operacional privado. |
| Mandatos, intenções, recibos e dados de sessão | não | Workspace e capacidades verificados no servidor. |
| Fixtures e relatórios de aceitação | sim, após revisão | Sintéticos, rotulados e sem oracle no contexto do modelo. |

Stream e consulta de projeção exigem workspace/capacidade. Ações A2UI são pedidos de intenção; aprovação e controles do mandato usam as rotas autenticadas da 0024. IDs de UI não são credenciais.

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

Disponibilizar novo decoder e emissão negociada; testar cliente antigo na janela de compatibilidade. Remover versão antiga somente com todos os chamadores migrados. Reversão mantém ledger e projeção de mandatos intactos.

Executar localmente em worktree próprio registrado antes da implementação, com paths exclusivos. Um implementador por grupo de arquivos compartilhados; nenhuma escrita paralela em `model.ts`, `motor.ts`, `llm.ts`, `index.ts` ou índices globais. Revisão independente e gates antes de integrar. Push, deploy e contato externo não fazem parte desta rodada.

## Desvios de complexidade

Os contratos são divididos por responsabilidade para permitir testes de falhas e implementação em ondas. Não criar outro motor, serviço de autorização em prompt ou cópia do registry. Reaproveitar os mecanismos de ledger, política e UI existentes.
