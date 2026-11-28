# Tasks: Spec 0022: UI premium, correções auditadas e microinterações

Formato: `- [x] TNNN [P] [USn] descrição: path: verificação`

## Fase 0: coordenação

- [x] T001 registrar frente, branch, worktree e paths exclusivos antes da implementação: `speckit/frentes.json`: `node scripts/frente-check.mjs` exit 0
- [x] T002 confirmar cada achado da auditoria no HEAD de implementação: auditoria UI-01 a UI-09: matriz de reprodução com arquivo:linha

## Fase 1: correções P1

- [x] T010 corrigir overflow mobile em fila, onboarding, caso e dossiê: `app/web/src/`: medidas 320/390 sem scroll horizontal
- [x] T011 separar origem sintética de propriedade da sessão e ajustar primeiro uso/demo: `app/web/src/`, contrato necessário: testes e browser
- [x] T012 corrigir tokens e contraste do onboarding escuro: `app/web/src/`: contraste medido 4,5:1
- [x] T013 nomear controles de tema e botões de ícone com estado exposto: `app/web/src/`: árvore a11y mobile e teclado
- [x] T014 invalidar dados da fila/caso/revisão no avanço, conclusão e reset da demo: `app/web/src/`: fluxo dos cinco passos sem Atualizar manual

## Fase 2: hierarquia e componentes

- [x] T020 compactar primeiro uso e mostrar caminhos de exemplo/documento no primeiro viewport: `app/web/src/`: screenshot 390x844
- [x] T021 trazer responsável, prazo, próxima ação e dossiê ao resumo do caso: `app/web/src/operacao/`: browser e testes
- [x] T022 corrigir corrida da busca durante debounce e descarte de resposta obsoleta: `app/web/src/`: testes e browser
- [x] T023 medir e separar rotas pesadas quando o grafo permitir: `app/web/src/`, `vite`: tamanhos antes/depois documentados
- [x] T024 aplicar sistema visual do briefing nos tokens e componentes alterados: `app/web/src/`: revisão visual sem achado alto

## Fase 3: microinterações e validação

- [x] T030 reutilizar família SVG e completar ícones com significado estável: `app/web/src/components/icones.tsx`, `app/web/src/operacao/icones.tsx`: revisão visual
- [x] T031 implementar animações e microinterações com reduced motion: `app/web/src/`: testes e screenshots
- [x] T032 revisar laboratório depois das mudanças: `app/web/src/laboratorio/`: índice, relatório, tentativa, comparação e mobile
- [x] T033 revisão visual independente somente leitura e correção dos achados: diff final: relatório arquivo:linha

## Gates locais

- [x] T099 typechecks, testes web pertinentes, build, browser desktop/mobile, console, acessibilidade, guard e prose com saída real
