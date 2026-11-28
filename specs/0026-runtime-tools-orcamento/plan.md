# Plano: Spec 0026, runtime limitado e tools declarativas

**Spec:** [0026](spec.md) · **Data:** 2026-11-28

## Resumo e dependências

Usa o executor 0024 e o protocolo 0025. A implementação do orçamento antecede guards com reparo e avaliação do adaptador. Alterações em llm.ts/motor.ts são sequenciais com 0027 a 0029.

Estender definirTool/ToolAgente a partir de um schema executável que gere o schema exposto ao modelo. Escolher biblioteca de schema apenas após conferir dependências do servidor; Zod do frontend não é automaticamente dependência do backend. Criar contexto de execução com orçamento compartilhado, relógio e coletor injetáveis. Encaminhar todas as chamadas internas por esse contexto. Motor controla fan-out, semáforo, reserva de síntese e fallback; o executor de domínio conserva decisões e deduplicação de efeito.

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
- Existente: `app/server/agente/validacao.ts`.
- Existente: `app/server/agente/ferramentas.ts`.
- Existente: `app/server/agente/motor.ts`.
- Existente: `app/server/agente/toolsEscrita.ts`.
- Existente: `app/server/llm.ts`.
- Existente: `app/server/config.ts`.
- Existente: `app/server/nvoip.ts`.
- Novo proposto: `app/server/agente/executionBudget.ts`.
- Novo proposto: `app/server/agente/executionBudget.test.ts`.
- Novo proposto: `app/server/agente/runtime-limites.test.ts`.

Documentos futuros de implementação, a criar e indexar nesta pasta: `configuracao.md`, `fechamento.md`. Esses arquivos ainda não existem nesta entrega de especificação.

## Dados e artefatos

Configurações técnicas novas precisam de defaults validados e documentação de unidades. Preservar valores atuais de timeout/rodadas quando equivalentes; estabelecer limites novos com cenário de carga reproduzível antes da ativação. Contador de request é efêmero; orçamento de mandato é persistente. Nenhum novo endpoint público é necessário.

Artefatos desta rodada documental: `spec.md`, `plan.md`, `tasks.md`, `checklist.md` e `analyze.md`. O brief de integração e o mapa do programa ficam na spec 0024. Código proposto só será criado durante implementação.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs e contratos de código | sim | Sem segredo, contato real ou dado operacional privado. |
| Mandatos, intenções, recibos e dados de sessão | não | Workspace e capacidades verificados no servidor. |
| Fixtures e relatórios de aceitação | sim, após revisão | Sintéticos, rotulados e sem oracle no contexto do modelo. |

Registry filtra capacidades do ator/mandato no servidor. Portas de tool não entregam credencial ampla. Fallback preserva política e escopo; estimativas de uso não são autorização para exceder um teto persistente.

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

Introduzir orçamento observável em todas as chamadas, depois ativar enforcement e limites de concorrência. Exercitar cenários antes de liberar a capacidade. Voltar cliente/configuração não remove limites nem deduplicação.

Executar localmente em worktree próprio registrado antes da implementação, com paths exclusivos. Um implementador por grupo de arquivos compartilhados; nenhuma escrita paralela em `model.ts`, `motor.ts`, `llm.ts`, `index.ts` ou índices globais. Revisão independente e gates antes de integrar. Push, deploy e contato externo não fazem parte desta rodada.

## Desvios de complexidade

Os contratos são divididos por responsabilidade para permitir testes de falhas e implementação em ondas. Não criar outro motor, serviço de autorização em prompt ou cópia do registry. Reaproveitar os mecanismos de ledger, política e UI existentes.
