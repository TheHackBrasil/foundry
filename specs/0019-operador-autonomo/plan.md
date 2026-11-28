# Plano: Spec 0019: operador autônomo por política

**Spec:** `specs/0019-operador-autonomo/spec.md` · **Data:** 2026-11-27

## Resumo

O fluxo durável da spec 0018 ganha um modo autônomo: a cada vez que o caso muda (resposta, prazo, documento novo, promessa vencida), o operador faz uma chamada estruturada ao Claude Opus que devolve uma decisão tipada (ação, argumentos, motivo). O código valida a decisão, passa a ação pela mesma política e pelo mesmo caminho de efeito da 0018 (intenção, adaptador, aceite) e grava `operador_decidiu`. Decisão estruturada por turno, e não um loop livre de ferramentas, porque cada passo fica testável, idempotente no DBOS e auditável; o agente nunca chama o adaptador direto. Sem IA, o mesmo fluxo cai na escada fixa da 0018.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
|---|---|---|
| A1 fatia vertical | sim | Fase 2 entrega uma fatia ponta a ponta (decisão, e-mail, classificação, declaração) antes de proatividade e bancada |
| A2 fronteira de dados | sim | Nível de autonomia e e-mail do analista só mudam pela rota de admin com senha (`app/server/backoffice.ts`); o agente lê o caso por portas do servidor, nunca o banco direto |
| A3 escritas/domínio puro | sim | Classificação por regra, parser, confiança, filtro de compromisso e validação da decisão são funções puras em `app/operador/`; efeitos só no passo de efeito do fluxo |
| A4 superfície pública | sim | Linha do tempo e backoffice ganham campos; nenhuma página nova; índice `specs/README.md` já tem a 0019 |
| A5 dados pessoais | sim | Contexto à IA passa por `sanearTexto`; e-mail do analista fica no banco, fora do repo; nenhuma pessoa nova citada |
| A6 idioma/identidade/a11y | sim | Rótulos em pt-BR nos tokens existentes; 4 itens de a11y conferidos na linha do tempo e no backoffice (T090) |
| A7 rótulo de ilustrativo | sim | Casos da bancada rodam com a transportadora simulada (`transp-sim.dev`) e ficam rotulados como simulação, nunca ancorados |
| A8 gate local | sim | `npm --prefix app test`, typechecks, `npm --prefix app run bancada`, `node scripts/repo-guard.mjs`, `node scripts/prose-evals.mjs` |
| A9 ledger imutável | sim | Só eventos novos e tabela de config existente; nenhum evento antigo reescrito; spec 0018 intocada |
| A10 intenção registrada | sim | esta spec |

## Estrutura e caminhos reais

```
app/operador/agente/claude.ts          (existe) cliente estruturado, reaproveitado
app/operador/agente/decisor.ts         (novo) schema da decisão, prompt, validação
app/operador/agente/classificador.ts   (novo) regra determinística primeiro, Haiku depois
app/operador/agente/parser-resposta.ts (novo) datas, status, peso e volumes por regra (P0.3)
app/operador/agente/filtro-compromisso.ts (novo) barra prazo, valor, pagamento, retorno
app/operador/confianca.ts              (novo) confiança composta por sinais
app/operador/fluxo/caso.ts             (existe) passa a exportar o passo de efeito
app/operador/fluxo/autonomo.ts         (novo) laço decidir, validar, efeito, esperar
app/operador/politica.ts               (existe) nível de autonomia e custo de IA no teto
app/operador/index.ts                  (existe) escolhe autônomo ou escada pela política
app/server/backoffice.ts               (existe) nível, e-mail do analista, hora do resumo
app/server/portas-operador.ts          (existe) leitura do caso para o agente, custo de IA
app/server/pipeline.ts                 (existe) usa parser e confiança antes da revisão
app/server/resumo.ts                   (novo) resumo diário no painel e por e-mail
app/shared/model.ts, app/shared/casos.ts (existem) eventos e projeção novos
app/web/src/operacao/LinhaTempoCaso.tsx, operador.ts (existem) decisão e motivo
app/web/src/operacao/PaginaAdmin.tsx   (existe) nível, e-mail do analista, horário
app/harness/cenarios.ts, personas.ts   (existem) gabarito por cenário
app/harness/bancada.ts                 (novo) roda cenários e gera relatório com gate
app/package.json                       (existe) script "bancada"
```

## Dados e artefatos

- Artefatos novos: eventos `operador_decidiu`, `resposta_classificada`, `promessa_registrada`, `entrega_declarada`; chaves novas em `operador_config` (`ajustes.nivelAutonomia`, `ajustes.emailAnalista`, `ajustes.horaResumo`); relatório da bancada em `app/harness/relatorios/` (fora do repo, no `.gitignore`).
- Artefatos aplicados afetados: nenhum. Eventos da 0018 continuam como estão; o modo autônomo só vale para casos acionados depois.
- Migrations: nenhuma tabela nova; `operador_config` já guarda JSON. Rollback: nível 0 no backoffice ou kill switch.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
|---|---|---|
| spec, plano e tarefas | sim | repo público (A2) |
| código do decisor e prompts | sim | sem segredo; prompt não leva dado de cliente |
| nível de autonomia e e-mail do analista | não | banco, só pela rota de admin |
| relatórios da bancada | não | gerados localmente, fora do repo |
| motivo da decisão na linha do tempo | sessão | visível só na sessão dona do caso |

## Plano de testes / verificação

- Guard: `node scripts/repo-guard.mjs` exit 0 e `node scripts/prose-evals.mjs` exit 0.
- Tipos: `npx tsc --noEmit -p app` e `npx tsc --noEmit -p app/web`.
- Unitários: decisor (schema, ação inválida, injeção), classificador (as sete classes), parser, confiança (cinco sinais), filtro de compromisso, relógio injetado da promessa.
- Integração: fluxo autônomo no PGlite com cliente Claude falso e adaptadores falsos; nível 0 contra nível 2; modo degradado sem chave.
- Bancada: `npm --prefix app run bancada` com Claude real e personas; gate de 70% e 5%.
- Manual: caso real ponta a ponta com a transportadora simulada; a11y da linha do tempo e do backoffice (A6).

## Rollout manual

1. Fases 0 a 2 na branch `feat/0019-operador-autonomo`, gate verde a cada fase.
2. Bancada verde antes da integração.
3. Integração na main com `FOUNDRY_INTEGRA=1`, diff lido, `OPERADOR_VERSAO` novo na Railway.
4. Produção sobe no nível 2 pelo padrão; se algo der errado, nível 0 no `/#/admin` ou kill switch, sem deploy.

## Desvios de complexidade

- Decisão estruturada por turno em vez de loop de ferramentas: mais código de validação, mas cada passo cabe num passo DBOS com idempotência e teste determinístico.
- Classificador em duas camadas (regra antes da IA): alerta e compromisso não podem depender só do modelo.
