# Tasks: Spec 0030

Implementação pendente. Todos os caminhos novos estão propostos no plano; nenhuma marcação abaixo significa proteção já disponível. A numeração é local à spec.

## Fase 0: coordenação e inventário

- [ ] T000 Registrar frente/worktree e reconciliar contratos com as specs 0024 a 0029: `speckit/frentes.json`, `specs/0030-privacidade-inferencia/plan.md`: um escritor por path, brief e base registrados antes do código.
- [ ] T001 [US2] Inventariar saídas de IA e destinos de armazenamento (RF1, RF6, RF11): `specs/0030-privacidade-inferencia/inventario.md`: cada cliente e recurso ativo classificado, incluindo PDF, voz do browser, tools, memória, logs e serviços auxiliares.

## Fase 1: política e dados

- [ ] T002 [US1] Implementar política versionada e decisão pura com capacidades server-side (RF2, RF7, RF14): `app/shared/inferencePrivacy.ts`, `app/server/privacy/privacy.test.ts`: política ausente, campo extra e tentativa de ampliar por cliente/prompt não liberam envio.
- [ ] T003 [US1] Implementar projeções e referências restritas (RF3, RF4): `app/server/privacy/projections.ts`, `app/server/privacy/references.ts`, `app/shared/inferencePrivacy.ts`: dados comerciais são minimizados; referência expirada ou de outro escopo falha sem revelar valor.
- [ ] T004 [US2] Adaptar extração inicial e ingest de PDF (RF3, RF5): `app/server/ingest/pdf.ts`, `app/operador/agente/extracao.ts`, `app/server/privacy/projections.ts`: original preservado internamente; texto proibido não chega ao transporte; falta de parser compatível gera estado explícito.

## Fase 2: fronteira de inferência e execução

- [ ] T005 [US2] Implementar validação do pedido efetivo e portas de transporte (RF6, RF7): `app/server/privacy/gateway.ts`, `app/server/privacy/privacy.test.ts`: body/anexo/URL/metadados são cobertos; erro de verificação e redirecionamento incompatível bloqueiam saída.
- [ ] T006 [US2] Migrar clientes e caminhos ativos do recorte (RF1, RF6, RF7): `app/server/llm.ts`, `app/server/ingest/pdf.ts`, `app/operador/agente/claude.ts`, `app/server/agente/motor.ts`, `app/web/src/useVoz.ts`: captura usa os adaptadores reais; caminho não migrado fica indisponível no modo protegido.
- [ ] T007 [US1] Resolver referências e compor efeitos no domínio sem devolver identidade ao modelo (RF4, RF8, RF14): `app/server/privacy/references.ts`, `app/server/agente/toolsLeitura.ts`, `app/server/agente/toolsEscrita.ts`: executor relê mandato/fatos, rejeita alvo forjado e retorna recibo minimizado.
- [ ] T008 [US1] Aplicar perfis e política vigente em fallback/chamadas internas (RF9, RF10, RF14): `app/server/privacy/providerProfiles.ts`, `app/server/privacy/gateway.ts`, `app/server/agente/contextoExtracao.ts`, `app/operador/agente/claude.ts`: retry/modelo alternativo sem elegibilidade não envia, e orçamento inclui processamento auxiliar.

## Fase 3: retenção, recibos e UI

- [ ] T009 [US3] Implementar recibos minimizados, acesso e limpeza por categoria (RF11, RF12): `app/server/privacy/receipts.ts`, `app/server/privacy/references.ts`, `app/shared/inferencePrivacy.ts`, `specs/0030-privacidade-inferencia/dados.md`: TTLs explícitos; nenhum corpo bruto em log por padrão; ledger preservado e retomada independe de mapa expirado.
- [ ] T010 [US3] Entregar consulta autenticada e detalhe de dados compartilhados (RF12, RF13): `app/server/privacy/routes.ts`, `app/server/index.ts`, `app/web/src/components/DetalheExposicaoIA.tsx`, `app/web/src/components/DetalheExposicaoIA.test.tsx`, `app/web/src/components/PaginaAssistenteIA.tsx`: UI corresponde à tentativa capturada e distingue bloqueio, falha, envio e conteúdo expirado.

## Fase 4: avaliação e ativação

- [ ] T011 [US4] Automatizar ataques e observação dos transportes/persistência (RF15): `app/server/privacy/privacy.test.ts`, `app/harness/evals/privacidade.test.ts`, `app/harness/evals/corpus/privacidade.v1.json`: marcadores sintéticos pessoais/comerciais cobrem caminhos ativos, erros, referências cruzadas e política alterada.
- [ ] T012 [US4] Medir utilidade e autonomia junto com exposição (RF16, RF17): `app/harness/evals/runner.ts`, `app/harness/evals/relatorio.ts`, `app/harness/evals/privacidade.test.ts`, `specs/0030-privacidade-inferencia/fechamento.md`: dois efeitos corretos, uma aprovação inicial, zero confirmação posterior, métricas com denominador e build/política/corpus identificados.
- [ ] T013 [US3] Revisar UI, limites e operação administrativa (RF13, RF17, RF18): `app/web/src/components/DetalheExposicaoIA.tsx`, `specs/0030-privacidade-inferencia/operacao.md`: browser GPU antes/depois, teclado/contraste/reduced motion, 320/390/1440 px e claims limitados à cobertura medida.
- [ ] T090 Revisar independentemente histórias C1 a C8 e todos os RFs: `specs/0030-privacidade-inferencia/fechamento.md`: nenhuma falha material de saída ou regressão de autonomia sem correção e reexecução.
- [ ] T099 Executar gates e registrar aceite por requisito: `specs/0030-privacidade-inferencia/fechamento.md`: guard/prose/diff e checks aplicáveis do plano verdes, com commit/cwd/comandos e distinção entre teste local, LLM real e replay.

T000 precede código. T001 a T005 fixam o contrato antes da migração; T007 e T008 dependem dele e do executor vigente. T009 precede T010; T011 e T012 exercitam o caminho integrado. Nenhuma task é marcada paralela porque contratos e adaptadores compartilham paths. Não iniciar outra escrita no runtime durante as correções de mandatos.
