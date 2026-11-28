# Plano: Spec 0029, experimento de adaptador AI SDK

**Spec:** [0029](spec.md) · **Data:** 2026-11-28

## Resumo e dependências

Executar depois dos contratos e evals de 0024 a 0028. Prioridade P2; não bloqueia a entrega da autonomia. Pode terminar com adaptador experimental e decisão de manter o cliente atual.

Implementar um cliente alternativo na interface existente, com chamada única por passo e normalização de eventos/usage. Consultar documentação da versão fixada antes do código. Deixar o motor responsável por tools, efeitos e orçamento. Avaliar com os mesmos casos e configuration fingerprints; registrar compatibilidade e decisão de adoção. A manutenção do catálogo UI, guard e runner continua no domínio.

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

- Existente: `app/server/agente/tipos.ts`.
- Existente: `app/server/llm.ts`.
- Existente: `app/server/config.ts`.
- Existente: `app/package.json`.
- Existente: `app/package-lock.json`.
- Existente: `app/harness/evals/runner.ts`.
- Novo proposto: `app/server/llmAiSdk.ts`.
- Novo proposto: `app/server/llm-conformidade.test.ts`.

Documentos futuros de implementação, a criar e indexar nesta pasta: `compatibilidade.md`, `decisao.md`, `fechamento.md`. Esses arquivos ainda não existem nesta entrega de especificação.

## Dados e artefatos

Dependências fixadas e arquivo de adaptador novos. Nenhuma migração de banco, endpoint ou retenção de conversa. Configuração de escolha de cliente é explícita e redigida nos relatórios.

Artefatos desta rodada documental: `spec.md`, `plan.md`, `tasks.md`, `checklist.md` e `analyze.md`. O brief de integração e o mapa do programa ficam na spec 0024. Código proposto só será criado durante implementação.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs e contratos de código | sim | Sem segredo, contato real ou dado operacional privado. |
| Mandatos, intenções, recibos e dados de sessão | não | Workspace e capacidades verificados no servidor. |
| Fixtures e relatórios de aceitação | sim, após revisão | Sintéticos, rotulados e sem oracle no contexto do modelo. |

SDK não recebe poder de ampliar mandato ou executar tools fora do motor. Configuração de provider e credenciais ficam no servidor. Recursos próprios de aprovação não introduzem clique por efeito coberto.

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

Opt-in local; comparar paridade antes de qualquer seleção padrão. Reversão afeta novas chamadas; intenções já persistidas conservam identidade e reconciliação. Extração de pacote depende de dois consumidores efetivos e de decisão posterior documentada.

Executar localmente em worktree próprio registrado antes da implementação, com paths exclusivos. Um implementador por grupo de arquivos compartilhados; nenhuma escrita paralela em `model.ts`, `motor.ts`, `llm.ts`, `index.ts` ou índices globais. Revisão independente e gates antes de integrar. Push, deploy e contato externo não fazem parte desta rodada.

## Desvios de complexidade

Os contratos são divididos por responsabilidade para permitir testes de falhas e implementação em ondas. Não criar outro motor, serviço de autorização em prompt ou cópia do registry. O adaptador experimental é reversível; extração de pacote fica condicionada a uso real em dois apps.
