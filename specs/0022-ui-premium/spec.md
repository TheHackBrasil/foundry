# Spec 0022: UI premium, correções auditadas e microinterações

**Status:** em progresso
**Origem:** pedido explícito do usuário em 28/11/2026; auditoria UI/UX de 28/11; briefing `/home/thiago/hackbrasil/auditorias/2026-11-28-uiux/brief-ui-premium.md`.
**Data:** 2026-11-28

## Problema e resultado esperado

A interface já permite operar casos, mas a auditoria reproduziu nove
defeitos de experiência e o usuário pediu acabamento premium com micro
detalhes, animações e ícones. Esta spec corrige primeiro os defeitos P1,
depois melhora hierarquia e componentes, e por fim aplica movimento com
reduced motion e revisão visual independente.

O resultado esperado é uma interface em que a pessoa entenda a pendência,
aja e confira a evidência com pouca leitura, em desktop e mobile, sem
perder contraste, foco, nomes acessíveis ou rótulos de dado sintético.

## Escopo

Entra: cabeçalho, navegação, busca, fila, primeiro uso, demonstração,
detalhe do caso, decisões, dossiê e laboratório. Entra também a divisão
de rotas pesadas quando o grafo permitir.

Não entra: deploy, mudança de identidade visual, nova plataforma de design,
fornecedor externo, contatos reais ou alteração de Railway.

## Requisitos funcionais

- **RF1:** corrigir overflow em 320 e 390 px sem `overflow-x: hidden`
  global. Grids e flex children usam `min-width: 0` e colunas mínimas
  adequadas; identificadores longos ficam acessíveis.
- **RF2:** separar propriedade da sessão de origem real/sintética. A demo
  não conclui uso real e mantém rótulo sintético em fila, detalhe e dossiê.
- **RF3:** corrigir contraste do onboarding escuro usando tokens semânticos
  existentes. Texto comum chega a 4,5:1 nos dois temas.
- **RF4:** nomear controles de tema e botões só com ícone, expor estado
  selecionado e manter área de toque de pelo menos 44 px.
- **RF5:** invalidar e recarregar dados afetados ao avançar, concluir ou
  reiniciar a demo, sem resposta antiga sobrescrever estado novo.
- **RF6:** compactar o primeiro uso, mostrar entrada por exemplo ou
  documento no primeiro viewport mobile e ligar a demo ao caso/evidência.
- **RF7:** trazer responsável, prazo, próxima ação e acesso ao dossiê para
  o resumo do caso; formulários acompanham a decisão escolhida.
- **RF8:** vincular busca à consulta atual, inclusive Enter durante o
  debounce, descartando seleção e resposta obsoletas.
- **RF9:** medir e reduzir o custo inicial de JavaScript separando rotas
  pesadas quando possível, com fallback estável e erro recuperável.
- **RF10:** aplicar sistema visual do briefing: tokens existentes, escala
  tipográfica, espaçamento em múltiplos de 4 px, raios, superfícies,
  estados completos, foco visível, datas relativas com absolutas e IDs
  longos legíveis.
- **RF11:** reutilizar a família SVG existente e acrescentar ícones apenas
  com significado estável, nome acessível quando interativos e alinhamento
  óptico consistente.
- **RF12:** implementar microinterações com durações e easings do briefing,
  `prefers-reduced-motion` preservado, sem animação que atrase ação crítica.
- **RF13:** revisar laboratório no navegador depois das mudanças visuais,
  inclusive mobile, teclado e comparação.
- **RF14:** validar em browser real com screenshots antes/depois, árvore de
  acessibilidade, console limpo e medidas de overflow/contraste.

## Ondas de implementação

1. Correções P1 e estados: UI-01 a UI-05.
2. Hierarquia e componentes: UI-06 a UI-09 e sistema visual.
3. Animações, microdetalhes e revisão visual independente.

Um implementador pesado por vez. A revisão visual independente é somente
leitura até produzir achados; correções entram em commits separados.

## Critérios de sucesso observáveis

- [ ] Em 320 e 390 px, `scrollWidth` não excede `clientWidth` nas telas
  alteradas e nenhuma ação essencial fica cortada.
- [ ] Demo não conta como primeiro uso real e continua identificada como
  sintética em fila, detalhe e dossiê.
- [ ] Contraste medido no navegador atinge 4,5:1 para texto comum nos
  dois temas; o caso auditado de 2,76:1 deixa de ocorrer.
- [ ] Controles de tema e botões de ícone têm nome acessível e estado
  exposto na árvore de acessibilidade mobile.
- [ ] Concluir a demo remove a pendência sem exigir Atualizar; erro de
  sincronização é explícito e recuperável.
- [ ] Entrada por exemplo ou documento aparece no primeiro viewport em
  390 x 844.
- [ ] Busca com Enter imediato nunca abre resultado da consulta anterior.
- [ ] Tamanhos de bundle antes/depois estão documentados; rotas pesadas
  separadas ou motivo técnico registrado.
- [ ] Animações respeitam reduced motion e não bloqueiam ação crítica.
- [ ] Screenshots desktop/mobile, teclado, console e gates locais ficam
  registrados no fechamento.
