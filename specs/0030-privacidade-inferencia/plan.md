# Plano: Spec 0030

**Spec:** [exposição mínima de dados](spec.md). **Data:** 2026-11-28.

## Resumo

Criar política pura e projeções tipadas por tarefa, com referências resolvidas no domínio. Uma porta comum prepara e autoriza o pedido antes de cada transporte. Migrar os caminhos atuais, observar os pedidos efetivos e ligar recibos minimizados à UI. Retenção e orçamento continuam integrados às specs 0026 e 0027.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
| --- | --- | --- |
| A1 | sim | Primeiro recorte atravessa PDF sintético, projeção, modelo, executor, recibo e painel, com resultado operacional. |
| A2 | sim | Política, resolução de referências e leitura de recibos são autorizadas no servidor por workspace/capacidade. |
| A3 | sim | Avaliação de política é pura; preparação, armazenamento e rede têm portas e erros explícitos. |
| A4 | sim | Docs novas indexadas; futura superfície de consulta consta de RF13 e da matriz abaixo. |
| A5 | sim | Só fixtures sintéticas nesta entrega e nos evals publicados; nenhum novo contato pessoal é registrado. |
| A6 | sim | pt-BR, identidade existente, contraste, teclado, reduced motion e descrições das capturas em T013. |
| A7 | sim | Resultado de corpus não vira proteção universal; modelo real, captura local e replay são distintos. |
| A8 | sim | Gates documentais agora; runtime e revisão independente nas tasks de implementação. |
| A9 | sim | Dados originais, specs entregues e migrations aplicadas são preservados; persistência nova é aditiva. |
| A10 | sim | Spec, contratos, backlog, cobertura e tarefas precedem implementação. |

## Estrutura e caminhos reais

Existentes e a reconciliar com o HEAD da implementação:

- `app/server/llm.ts`, `app/server/ingest/pdf.ts`, `app/server/index.ts`, `app/server/store.ts`.
- `app/server/agente/motor.ts`, `toolsLeitura.ts`, `toolsEscrita.ts`, `contexto.ts`, `contextoExtracao.ts`, todos na pasta `app/server/agente/`.
- `app/operador/agente/claude.ts`, `app/operador/agente/extracao.ts`.
- `app/web/src/useVoz.ts`, `app/web/src/components/PaginaAssistenteIA.tsx`.
- `app/harness/evals/runner.ts`, `app/harness/evals/relatorio.ts` e `app/harness/evals/corpus/`.

Novos propostos, ainda não criados nesta entrega documental:

| Caminho | Responsabilidade | Tasks |
| --- | --- | --- |
| `app/shared/inferencePrivacy.ts` | Schemas, política pura, decisões, projeções e recibos públicos tipados | T002, T003, T009 |
| `app/server/privacy/projections.ts` | Montagem mínima de dados por tarefa | T003, T004 |
| `app/server/privacy/references.ts` | Mapa restrito, expiração e resolução autorizada | T003, T007, T009 |
| `app/server/privacy/gateway.ts` | Validação final, autorização por tentativa e portas de transporte | T005, T006, T008 |
| `app/server/privacy/providerProfiles.ts` | Perfis de destino e elegibilidade vigente | T008 |
| `app/server/privacy/receipts.ts` e `routes.ts`, ambos em `app/server/privacy/` | Persistência minimizada e consulta autenticada dos recibos | T009, T010 |
| `app/server/privacy/privacy.test.ts` | Regressões de política, projeção, referências e transportes | T002 a T009, T011 |
| `app/web/src/components/DetalheExposicaoIA.tsx` e `DetalheExposicaoIA.test.tsx`, na mesma pasta | Detalhe real, estados e controle de acesso da UI | T010, T013 |
| `app/harness/evals/privacidade.test.ts` e `corpus/privacidade.v1.json`, em `app/harness/evals/` | Corpus sintético, observação e oráculos de exposição/utilidade | T011, T012 |

Artefatos futuros nesta pasta: `inventario.md` (T001), `dados.md` (T009), `operacao.md` (T013) e `fechamento.md` (T012, T090, T099). Criar e indexar durante implementação. `contratos.md` já fixa invariantes, mas TTLs e schemas por tarefa precisam de valores explícitos antes da ativação.

## Dados e artefatos

Registrar versões de política e perfis com trilha de mudança; mapa de referências e payload transformado têm acesso e vida próprios. Persistência proposta reaproveita a abstração de banco existente, com schema aditivo e decisão de retenção antes de implementação. Não alterar migrations aplicadas, nem apagar ledger para atender limpeza de chat. Nenhum dado de cliente deve ser usado para montar corpus ou pedir ajuda a um agente de desenvolvimento.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Specs, contratos e código | sim | Sem dados privados ou configuração real de conta. |
| Corpus e evidência de demo | sim, após revisão | Dados sintéticos rotulados, sem segredo de execução. |
| Documento original e mapa de referências | não | Acesso por recurso/capacidade na fronteira declarada. |
| Política, perfil de conta e recibos operacionais | não | Administração e consulta autenticadas por workspace; exportação respeita a mesma política. |
| Conteúdo transformado de inferência | não por padrão | Disponibilidade efêmera quando permitida; expiração explícita na UI. |

## Plano de testes / verificação

Agora, somente documentação:

```bash
node --check scripts/repo-guard.mjs
node scripts/repo-guard.mjs
node scripts/prose-evals.mjs
git diff --check
```

Na implementação, usar os comandos existentes e as dependências locais do checkout:

```bash
npm --prefix app run typecheck
npm --prefix app run build
./app/node_modules/.bin/vitest run --root "$PWD/app" shared server operador --maxWorkers=1
npm --prefix app/web run typecheck
npm --prefix app/web run build
./app/web/node_modules/.bin/vitest run --root "$PWD/app/web" --maxWorkers=1
```

Para o runner, executar em `app/`: `./node_modules/.bin/vitest run --config harness/evals/vitest.config.ts --maxWorkers=1` e `./node_modules/.bin/tsc --noEmit -p harness/evals/tsconfig.json`. Confirmar configurações e cwd antes de rodar; não instalar nova versão por comando implícito.

Observar serialização e transporte dos adaptadores com spies/servidor de captura local, sem trocar o caminho de produto por um gerador de payload de teste. Incluir modelo real somente com dados sintéticos e destino elegível, registrando o que foi observado. Provar limpeza em erro/retry e isolamento por sessão/workspace. Não prometer observação do interior do provedor. UI exige GPU física comprovada antes/depois, imagens dos estados e os critérios da RF17. Builds e testes pesados são sequenciados.

## Rollout manual

1. Encerrar o marco de mandatos em correção e registrar ownership da frente de privacidade.
2. Inventariar saídas e fixar política, TTLs, schemas e perfis; nenhum destino real é elegível por ausência de configuração.
3. Entregar um recorte completo sintético e migrar todos os caminhos ativos desse recorte. Caminhos restantes ficam bloqueados no modo protegido e visíveis no inventário.
4. Revisar bypass, retenção e utilidade. Só anunciar o modo para o conjunto coberto e avaliado; não ativar ingest bruto por compatibilidade silenciosa.
5. Estender cobertura e rodar os mesmos critérios. Reversão por commit/configuração preserva política e pode suspender a inferência incompatível.

Esta rodada autoriza documentos. Código segue o programa de implementação e a coordenação de paths, sem push, deploy, alteração de conta, contato externo ou uso de dados reais implícito. A 0031 tem aceitação separada.

## Desvios de complexidade

Mapa de referências é necessário para recuperar dados exatos sem colocá-los no contexto do modelo. O recibo de exposição é separado do recibo de efeito porque autorizações, destinatários e retenções diferem. O primeiro recorte permanece no mesmo processo; extração de serviço ou adoção de Presidio depende de necessidade medida, sem obrigar nova plataforma.
