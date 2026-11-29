# Plano da integração seletiva

## Ordem

1. Consolidar as entregas Devin na branch integradora. Ler os diffs de
   demo, M2 e correção local antes dos merges. Rodar guards e typechecks
   da base consolidada; registrar o hash.
2. Um subagent faz inventário somente leitura de Gui e da base. O
   orquestrador registra decisões, rotas e dependências em `inventario.md`.
3. Abrir frentes `wt/gui-dominio`, `wt/gui-ui` e `wt/gui-evals` a partir
   da mesma base registrada. Domínio publica primeiro os contratos para
   a UI e os evals; investigação e componentes independentes podem correr
   em paralelo. Não duplicar leitores de todo o repositório.
4. Integrar domínio, depois UI e evals, após revisão de cada diff. O
   orquestrador é o único escritor de conflitos na branch integradora.
   Workers não escrevem no checkout de integração.
5. Rodar aceite integrado, inspeção visual em GPU e revisão independente.
   Corrigir achados e repetir somente os checks afetados. Atualizar o
   backlog com as contribuições adiadas e suas dependências.

## Responsabilidades

| Frente | Escrita | Entrega |
| --- | --- | --- |
| gui-dominio | `app/operador/`, `app/server/`, `app/shared/`, manifests app e brief | Memória, visão, proposta de decisão, sinais e contratos protegidos |
| gui-ui | `app/web/` e brief | Canais, atualização e resumo com a UI existente |
| gui-evals | `app/harness/`, `scripts/demo-mandatos/` e brief | Regressões e ensaio positivo sobre os contratos finais |
| Integração | Índices, backlog, registro, inventário, evidências e resolução após workers | Base consolidada e resultado auditado |

Os paths exatos estão em `speckit/frentes.json`. Qualquer mudança de dono
é sequenciada pelo orquestrador antes de editar. Testes pesados, builds e
browser rodam em sequência, com um worker e lock compartilhado em
`/tmp/foundry-gui-integracao-testes.lock`.

## Verificação

Usar os comandos reais dos manifests, a fixture de demo já existente e
os testes associados aos módulos importados. A simulação Git não conta
como prova funcional. Avaliar parser/visão/memória com oráculo positivo,
e verificar ausência de bypass dos mandatos nas rotas novas.

DoD local: `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs`,
`node scripts/prose-evals.mjs`, `git diff --check`, typechecks, testes
afetados, build web e ensaio integrado. Evidências incluem códigos de
saída, hash e distinção entre transporte loopback e chamada real.

## Decisões da integração

- 2026-11-29: usuário escolheu Devin como base e autorizou incorporar
  contribuições úteis do Gui. Seleção por valor e preservação de contrato.
- Registro e integração feitos em branch isolada para preservar `main`
  e os worktrees já revisados. Não haverá merge indiscriminado de Gui.
- Usar Devin SWE-2.1 Max, inclusive nos subagents. Skills pertinentes
  instaladas, sem geração de grafo ou instalações sem necessidade.
