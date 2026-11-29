# Tasks: Spec 0019: operador autônomo por política

Formato: `- [ ] TNNN [P] [USn] descrição: path: verificação`
`[P]` = paralelizável · `[USn]` = história da spec · toda task tem path e
verificação; nenhuma task sem os dois.

Desvios registrados na implementação (27/11): o laço autônomo entrou no próprio
`app/operador/fluxo/caso.ts` (T020 e T021), que já tem o passo de efeito, em vez
de um `autonomo.ts` separado; a confiança composta ficou em
`app/operador/agente/confianca.ts`. A T025 vale para a resposta de e-mail; na
ligação, o alerta segue para a revisão como na 0018.

## Fase 0: Contrato

- [x] T001 [US1] schema da decisão (ação do RF2, argumentos por ação, motivo de até 200 caracteres) e validação que recusa ação fora da lista: `app/operador/agente/decisor.ts`: teste com ação inválida, argumento inválido e motivo longo
- [x] T002 [US3] classes do RF5 e eventos novos (`operador_decidiu`, `resposta_classificada`, `promessa_registrada`, `entrega_declarada`) nos tipos e na projeção: `app/shared/model.ts`, `app/shared/casos.ts`: `npm --prefix app test` e typecheck limpos
- [x] T003 [US2] nível de autonomia, e-mail do analista e hora do resumo nos ajustes do backoffice, com o nível 2 como padrão: `app/server/backoffice.ts`, `app/operador/politica.ts`: teste da rota com nível fora de 0 a 2 recusado

## Fase 1: Fundação (funções puras)

- [x] T010 [P] [US4] parser determinístico de resposta: data (absoluta e relativa), status, peso e volumes: `app/operador/agente/parser-resposta.ts`: teste com as respostas das personas e frases reais da ligação de 27/11
- [x] T011 [P] [US4] confiança composta pelos cinco sinais do RF7: `app/operador/confianca.ts`: teste com cada sinal faltando
- [x] T012 [P] [US6] filtro de compromisso do RF9: `app/operador/agente/filtro-compromisso.ts`: teste com promessa de prazo, valor, pagamento, desconto e retorno barrados, e texto neutro liberado
- [x] T013 [P] [US3] classificador em duas camadas, regra para `alerta`, `pedido_de_compromisso` e `automatica`, Haiku para o resto: `app/operador/agente/classificador.ts`: teste das sete classes e de injeção de prompt
- [x] T014 [US1] custo de IA (`UsoClaude`) somado aos contadores do teto por caso e por dia: `app/server/portas-operador.ts`, `app/operador/politica.ts`: teste do teto atingido só por custo de IA

## Fase 2: Fatia autônoma (MVP)

- [x] T020 [US1] passo de efeito da 0018 exportado para reuso, sem mudar o comportamento da escada: `app/operador/fluxo/caso.ts`: testes atuais da escada verdes
- [x] T021 [US1] laço autônomo no DBOS: ler caso, decidir, validar, política, efeito, `operador_decidiu`, esperar sinal ou prazo: `app/operador/fluxo/autonomo.ts`: teste no PGlite com Claude falso, nível 2 conclui sem clique
- [x] T022 [US2] escolha do fluxo pela política: nível e IA disponível vão para o autônomo; sem IA, escada da 0018 com `modo_degradado`: `app/operador/index.ts`: teste nível 0, nível 2 e sem chave
- [x] T023 [US3] resposta escrita passa por parser, classificador e confiança antes da revisão; forte entra direto; entrega vira `entrega_declarada`: `app/server/pipeline.ts`: teste da mesma resposta com e sem DKIM
- [x] T024 [US3] `responder_na_conversa` no e-mail, na mesma thread da cobrança, com o filtro de compromisso antes do envio: `app/operador/canais/email.ts`: teste de Message-ID e filtro
- [x] T025 [US6] classe `alerta` e `pedido_de_compromisso` escalam na hora em qualquer nível: `app/operador/fluxo/autonomo.ts`: teste com "avaria" no nível 2
- [x] T026 [US1] linha do tempo mostra a decisão, a classe da resposta e os sinais da confiança: `app/web/src/operacao/LinhaTempoCaso.tsx`, `app/web/src/operacao/operador.ts`: teste de renderização e conferência na tela

## Fase 3: Proatividade e resumo

- [x] T030 [US5] promessa com prazo agenda o retorno dentro do horário da política: `app/operador/fluxo/autonomo.ts`: teste com relógio injetado
- [x] T031 [US5] documento novo no pedido acorda os casos abertos dele: `app/server/pipeline.ts`: teste de ingestão de CT-e com outro peso
- [x] T032 [US5] resumo diário no painel e por e-mail ao analista: `app/server/resumo.ts`: teste com relógio injetado e SMTP falso
- [x] T033 [US2] backoffice mostra nível de autonomia, e-mail do analista e hora do resumo, com explicação de cada um: `app/web/src/operacao/PaginaAdmin.tsx`: conferência na tela

## Fase 4: Bancada

- [x] T040 [US7] gabarito por cenário nas personas da transportadora simulada: `app/harness/cenarios.ts`, `app/harness/personas.ts`: teste do gabarito de cada persona
- [x] T041 [US7] bancada que roda os cenários com Claude real e gera relatório com o gate de 70% e 5%: `app/harness/bancada.ts`, `app/package.json`: `npm --prefix app run bancada` exit 0 e exit 1 forçado com gabarito trocado
- [x] T042 [P] [US7] cenários adversariais do adendo da 0018 (promessa quebrada, resposta sem identificação da carga, entrega com ressalva): `app/harness/cenarios.ts`: bancada roda os novos cenários

## Fase 5: Polimento

- [x] T090 a11y da linha do tempo e do backoffice novos (contraste, foco e teclado, movimento reduzido, texto alternativo): `app/web/src/operacao/`: conferência manual registrada no brief
- [x] T091 decisões da frente no brief e variáveis novas no exemplo de env: `specs/0019-operador-autonomo/`, `app/.env.example`: guard verde

## Gates locais

- [x] T099 `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` exit 0, `npm --prefix app test` verde, bancada verde, critérios da spec item a item com evidência colada no commit
