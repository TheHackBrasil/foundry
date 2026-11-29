# Tasks: Spec 0031

Prioridade P2. Implementação pendente após 0030 e executor/runtime avaliados. Nenhuma instalação privada é declarada disponível nesta entrega.

## Fase 0: contrato e viabilidade

- [ ] T000 Registrar frente/worktree e reconciliar 0024/0026/0027/0028/0030: `speckit/frentes.json`, `specs/0031-ambiente-cliente/plan.md`: paths exclusivos e dependências estáveis antes de código.
- [ ] T001 [US1] Definir manifesto e modos com fronteiras explícitas (RF1): `app/shared/deploymentBoundary.ts`, `specs/0031-ambiente-cliente/manifesto.md`: todos os componentes, destinos e responsáveis descritos; híbrido não equivale a privado.
- [ ] T002 [US1] Implementar conector e projeções com acesso mínimo (RF2, RF5): `app/server/privacy/customerConnector.ts`: consulta por capacidade/caso; nenhum espelhamento amplo do banco ou plano de controle recebendo conteúdo não permitido.
- [ ] T003 [US1] Avaliar e integrar primeira combinação de parser/OCR/modelo (RF3): `app/server/privacy/localProvider.ts`, `specs/0031-ambiente-cliente/viabilidade.md`: licença, origem, versão e hardware registrados; ausência gera indisponibilidade sem fallback/download externo.

## Fase 1: isolamento e continuidade

- [ ] T004 [US1] Aplicar e medir controles de saída (RF4): `app/deploy/cliente/`: comandos e configuração do ambiente escolhido bloqueiam destino proibido, incluindo browser, DNS, proxy, redirects e telemetria; canal de negócio permitido continua funcional.
- [ ] T005 [US2] Ligar manifesto ao runtime, segredos e execução durável (RF5, RF6): `app/shared/deploymentBoundary.ts`, `app/server/config.ts`, `app/server/index.ts`, `app/operador/index.ts`: capacidades e credenciais do ambiente, retomada sem autoridade de histórico e sem deslocar execução para nuvem.
- [ ] T006 [US2] Definir e verificar retenção, backup e restauração (RF7): `app/server/store.ts`, `app/server/privacy/`, `specs/0031-ambiente-cliente/retencao.md`: restauração preserva estado de revogação vigente e não publica conteúdo em diagnósticos.

## Fase 2: pacote e experiência

- [ ] T007 [US1] Mostrar modo e estado efetivos na UI administrativa (RF9): `app/web/src/components/ConfiguracaoAmbiente.tsx`, `app/web/src/App.tsx`: dados vêm do manifesto ativo, permissões são server-side, sem selo ou promessa de conformidade.
- [ ] T008 [US3] Empacotar demonstração e instruções reproduzíveis (RF8): `app/deploy/cliente/`, `specs/0031-ambiente-cliente/operacao.md`: instalação, dependências, atualização e reversão executadas em ambiente descartável com fixture sintética.
- [ ] T009 [US3] Avaliar rede, utilidade e recuperação no build instalado (RF6, RF10): `app/harness/evals/ambiente-cliente.test.ts`, `app/harness/evals/runner.ts`, `specs/0031-ambiente-cliente/fechamento.md`: dois efeitos corretos, uma aprovação, zero confirmação posterior, destinos observados e tentativas proibidas bloqueadas.
- [ ] T010 [US3] Registrar custo, latência, qualidade e limites comerciais (RF3, RF9, RF10): `specs/0031-ambiente-cliente/viabilidade.md`: medição com denominadores, hardware/modelo/configuração e distinção entre laboratório e instalação de cliente.

## Revisão e gates

- [ ] T090 Revisar independentemente C1 a C6, UI e limites (RF1 a RF10): `specs/0031-ambiente-cliente/fechamento.md`: auditoria de rede e artefatos, browser GPU, contraste/teclado/reduced motion e nenhuma afirmação sem evidência.
- [ ] T099 Executar gates documentais e checks aplicáveis do plano: `specs/0031-ambiente-cliente/fechamento.md`: commit/cwd/comandos/saídas, critérios item a item e revisão independente antes de integração.

T000/T001 precedem as demais. T002/T003 fixam o conjunto inicial; T004/T005/T006 consolidam a fronteira antes da oferta visual e do pacote. T009/T010 exigem instalação reproduzível. Tasks compartilham contratos e não estão marcadas paralelas. A implementação não provisiona ambiente de cliente nem publica deploy automaticamente.
