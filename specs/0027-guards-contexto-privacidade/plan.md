# Plano: Spec 0027, guards factuais e contexto limitado

**Spec:** [0027](spec.md) · **Data:** 2026-11-28

## Resumo e dependências

Usa mandato/executor 0024, texto segmentado 0025 e orçamento 0026. Contexto estruturado da 0021 permanece experimental até comparação nova.

Definir fatos e afirmações tipados com fonte/versão e validadores puros por tipo de informação. Renderizar campos críticos de maneira determinística; permitir linguagem livre apenas no que não cria afirmação factual não validável. Integrar guard antes da entrega de segmento ou comunicação externa, com um reparo limitado. Contexto usa capacidades verificadas, referências e TTL; histórico efêmero e auditoria operacional recebem políticas separadas.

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

- Existente: `app/shared/projection.ts`.
- Existente: `app/server/agente/contexto.ts`.
- Existente: `app/server/agente/contextoTipos.ts`.
- Existente: `app/server/agente/contextoExtracao.ts`.
- Existente: `app/server/agente/motor.ts`.
- Existente: `app/server/nvoip.ts`.
- Existente: `app/web/src/components/PaginaAssistenteIA.tsx`.
- Novo proposto: `app/shared/factualClaims.ts`.
- Novo proposto: `app/server/agente/factualGuard.ts`.
- Novo proposto: `app/server/agente/factualGuard.test.ts`.
- Novo proposto: `app/server/agente/contexto-privacidade.test.ts`.

Documentos futuros de implementação, a criar e indexar nesta pasta: `dados.md`, `fechamento.md`. Esses arquivos ainda não existem nesta entrega de especificação.

## Dados e artefatos

Fatos com origem e resultados de guard; cache efêmero com TTL e chaves por ator/sessão/caso. No escopo inicial, conservar chat em RAM; persistência local opcional permanece desligada até definir seu TTL/limite e testes de limpeza. Retenção do ledger operacional não é alterada por limpeza do chat; documentar o comportamento existente antes de propor exclusão de evidência.

Artefatos desta rodada documental: `spec.md`, `plan.md`, `tasks.md`, `checklist.md` e `analyze.md`. O brief de integração e o mapa do programa ficam na spec 0024. Código proposto só será criado durante implementação.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs e contratos de código | sim | Sem segredo, contato real ou dado operacional privado. |
| Mandatos, intenções, recibos e dados de sessão | não | Workspace e capacidades verificados no servidor. |
| Fixtures e relatórios de aceitação | sim, após revisão | Sintéticos, rotulados e sem oracle no contexto do modelo. |

Capabilities e referências autorizadas são derivadas no servidor. Contexto e memória não validam mandato. Antes de efeito, o executor da 0024 relê a autorização; documentos e resumos nunca a concedem.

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

Habilitar guards por tipo de fato coberto e manter fallback determinístico para trechos críticos sem validação suficiente. Comparar modos de contexto no mesmo corpus; seleção do modo segue evidência de 0028. Reversão preserva proibição de afirmações críticas sem lastro.

Executar localmente em worktree próprio registrado antes da implementação, com paths exclusivos. Um implementador por grupo de arquivos compartilhados; nenhuma escrita paralela em `model.ts`, `motor.ts`, `llm.ts`, `index.ts` ou índices globais. Revisão independente e gates antes de integrar. Push, deploy e contato externo não fazem parte desta rodada.

## Desvios de complexidade

Os contratos são divididos por responsabilidade para permitir testes de falhas e implementação em ondas. Não criar outro motor, serviço de autorização em prompt ou cópia do registry. Reaproveitar os mecanismos de ledger, política e UI existentes.
