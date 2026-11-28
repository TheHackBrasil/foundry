# Tasks: Spec 0022: UI premium, correções auditadas e microinterações

Formato: `- [ ] TNNN [P] [USn] descrição: path: verificação`

## Fase 0: coordenação

- [ ] T001 registrar frente, branch, worktree e paths exclusivos antes da implementação: `speckit/frentes.json`: `node scripts/frente-check.mjs` exit 0
- [ ] T002 confirmar cada achado da auditoria no HEAD de implementação: auditoria UI-01 a UI-09: matriz de reprodução com arquivo:linha

## Fase 1: correções P1

- [ ] T010 corrigir overflow mobile em fila, onboarding, caso e dossiê: `app/web/src/`: medidas 320/390 sem scroll horizontal
- [ ] T011 separar origem sintética de propriedade da sessão e ajustar primeiro uso/demo: `app/web/src/`, contrato necessário: testes e browser
- [ ] T012 corrigir tokens e contraste do onboarding escuro: `app/web/src/`: contraste medido 4,5:1
- [ ] T013 nomear controles de tema e botões de ícone com estado exposto: `app/web/src/`: árvore a11y mobile e teclado
- [ ] T014 invalidar dados da fila/caso/revisão no avanço, conclusão e reset da demo: `app/web/src/`: fluxo dos cinco passos sem Atualizar manual

## Fase 2: hierarquia e componentes

- [ ] T020 compactar primeiro uso e mostrar caminhos de exemplo/documento no primeiro viewport: `app/web/src/`: screenshot 390x844
- [ ] T021 trazer responsável, prazo, próxima ação e dossiê ao resumo do caso: `app/web/src/operacao/`: browser e testes
- [ ] T022 corrigir corrida da busca durante debounce e descarte de resposta obsoleta: `app/web/src/`: testes e browser
- [ ] T023 medir e separar rotas pesadas quando o grafo permitir: `app/web/src/`, `vite`: tamanhos antes/depois documentados
- [ ] T024 aplicar sistema visual do briefing nos tokens e componentes alterados: `app/web/src/`: revisão visual sem achado alto

## Fase 3: microinterações e validação

- [ ] T030 reutilizar família SVG e completar ícones com significado estável: `app/web/src/components/icones.tsx`, `app/web/src/operacao/icones.tsx`: revisão visual
- [ ] T031 implementar animações e microinterações com reduced motion: `app/web/src/`: testes e screenshots
- [ ] T032 revisar laboratório depois das mudanças: `app/web/src/laboratorio/`: índice, relatório, tentativa, comparação e mobile
- [ ] T033 revisão visual independente somente leitura e correção dos achados: diff final: relatório arquivo:linha

## Gates locais

- [ ] T099 typechecks, testes web pertinentes, build, browser desktop/mobile, console, acessibilidade, guard e prose com saída real
