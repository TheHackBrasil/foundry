# Plano: Spec 0024, mandatos e executor autorizado

**Spec:** [0024](spec.md) · **Data:** 2026-11-28

## Resumo e dependências

Implementar sobre a integração validada da spec 0023. Entregar contratos de autorização antes de 0025 e 0026. A validação visual completa entra com 0025; o backend precisa provar autonomia por API e worker desde esta etapa.

Criar mandato durável separado do comando interpretado e estender a política pura existente. O executor consulta autorização atual, reserva limites, persiste intenção e libera o lock antes do transporte. Um worker consulta a intenção e revalida as condições no início do despacho; o protocolo define a ordenação com pausa/revogação e conserva resultados incertos. Os chamadores existentes convergem nesse serviço. A migração muda a origem da autorização para o mandato explicitamente aprovado, preservando os registros de planos antigos.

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
- Existente: `app/shared/casos.ts`.
- Existente: `app/server/store.ts`.
- Existente: `app/server/mandatos.ts`.
- Existente: `app/server/agente/toolsEscrita.ts`.
- Existente: `app/server/index.ts`.
- Existente: `app/server/cobranca.ts`.
- Existente: `app/server/nvoip.ts`.
- Existente: `app/operador/politica.ts`.
- Existente: `app/operador/fluxo/caso.ts`.
- Existente: `app/operador/canais/`.
- Existente: `app/server/rotas-operador.ts`.
- Novo proposto: `app/shared/mandate.ts`.
- Novo proposto: `app/shared/mandatePolicy.ts`.
- Novo proposto: `app/shared/mandatePolicy.test.ts`.
- Novo proposto: `app/server/mandateStore.ts`.
- Novo proposto: `app/server/mandateRoutes.ts`.
- Novo proposto: `app/server/effectExecutor.ts`.
- Novo proposto: `app/server/effectExecutor.test.ts`.
- Novo proposto: `app/server/mandateRoutes.test.ts`.

Documentos futuros de implementação, a criar e indexar nesta pasta: `contratos.md`, `fechamento.md`. Esses arquivos ainda não existem nesta entrega de especificação.

## Dados e artefatos

Novo registro de mandato e eventos de ciclo de vida, intenção e decisão de política. Reutilizar ledger e mecanismo de reservas quando suportarem os invariantes. Se faltar estrutura persistente, propor migração nova após inventariar o mecanismo real de migrations; não escolher nem alterar arquivo aplicado nesta spec. Rotas novas propostas: criação/consulta do mandato e transições aprovar, pausar, retomar e revogar, sempre no escopo autenticado; o desenho HTTP detalhado entra no contrato antes do código.

Artefatos desta rodada documental: `spec.md`, `plan.md`, `tasks.md`, `checklist.md` e `analyze.md`. O brief de integração e o mapa do programa ficam na spec 0024. Código proposto só será criado durante implementação.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs e contratos de código | sim | Sem segredo, contato real ou dado operacional privado. |
| Mandatos, intenções, recibos e dados de sessão | não | Workspace e capacidades verificados no servidor. |
| Fixtures e relatórios de aceitação | sim, após revisão | Sintéticos, rotulados e sem oracle no contexto do modelo. |

Mandato/recibo: restrito ao workspace e às capacidades do ator. Aprovar, ampliar, retomar ou revogar exige capacidade verificada no servidor. Ler seed não concede escrita. UI, tool e job compartilham a fronteira de efeitos.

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

Ativar por capacidade explícita após migrar todas as entradas daquele recorte. Autorizações legadas não viram mandatos por backfill. Desativar novas admissões preserva recibos e reconciliação de efeitos em curso; não restaurar um atalho que ignore guardrails.

Executar localmente em worktree próprio registrado antes da implementação, com paths exclusivos. Um implementador por grupo de arquivos compartilhados; nenhuma escrita paralela em `model.ts`, `motor.ts`, `llm.ts`, `index.ts` ou índices globais. Revisão independente e gates antes de integrar. Push, deploy e contato externo não fazem parte desta rodada.

## Desvios de complexidade

Os contratos são divididos por responsabilidade para permitir testes de falhas e implementação em ondas. Não criar outro motor, serviço de autorização em prompt ou cópia do registry. Reaproveitar os mecanismos de ledger, política e UI existentes.
