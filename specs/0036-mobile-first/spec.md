# 0036: Arquitetura mobile-first no app Forseti

Status: implementada
Data: 2026-12-10

## Contexto

O frontend do Forseti (`app/web/`) nasceu com base desktop-first e acumulou dezenas de media queries `max-width` fragmentadas (350, 380, 420, 440, 480, 520, 560, 640, 720, 760, 768, 860, 960, 980, 1020, 1100, 1120, 1179 e 1239 px) espalhadas por 11 folhas de estilo e pelo CSS injetado em `app/web/src/apiOps.ts`.

A auditoria inicial em navegador real (320, 390, 768, 1024 e 1440 px) revelou falhas concretas no celular:

1. Em 320 px, a barra superior `.topo` acumula seis controles na mesma linha; o botão de revisão sobrepõe a lupa da busca universal em 24 px e impede o clique.
2. O botão flutuante `Tour guiado` (`.tour-abrir`, `z-index: 290`) cobre o botão de envio do Assistente IA em 390 px, o botão primário de Mandatos em 320 px e permanece sobreposto a modais (`z-index: 65`) e drawers (`z-index: 60`).
3. Inputs, selects e textareas em Entrada, Pedido, Casos e Mandatos usam `14.5 px` a `15 px` em telas estreitas, disparando auto-zoom no iOS Safari.
4. Controles clicáveis em 320, 390 e 768 px ficam abaixo de 44 px de altura ou largura (`.mesa-btn-discreto` 34 px, `.rail-btn-enviar` 36 px, `.busca-gatilho` 40 px em 768 px, `.paleta-input` 24 px, `.torre-arraste`/`.torre-toggle` 28 px, `.op-canal` 34 px).
5. Em 320 px, `.sim-vivo-grade` em Casos estoura a largura do card (342 px), e a faixa de abas `.abas` em Pedido ultrapassa a largura visível sem contenção clara.
6. Em `app/web/index.html`, falta `viewport-fit=cover` para aplicação segura de `env(safe-area-inset-*)` em telas com recorte e barra de gestos.

## Escopo

- Migrar as folhas de estilo de `app/web/src/` e o bloco de estilos de `app/web/src/apiOps.ts` para base mobile-first (320 px sem overflow horizontal) com escala progressiva por media queries `min-width`.
- Consolidar os breakpoints em degraus previsíveis (`30rem`/480 px, `40rem`/640 px, `48rem`/768 px, `60rem`/960 px e `77.5rem`/1240 px, com degraus locais apenas onde o conteúdo exigir, como 1100 e 1180 px).
- Garantir navegação superior e gaveta lateral utilizáveis de 320 a 960 px, sem sobreposição de controles em `.topo` e com fechamento consistente do menu em `App.tsx` alinhado ao mesmo corte do CSS.
- Garantir alvos de toque de no mínimo 44 px em mobile/tablet (até 768 px e ponteiro grosso) e `font-size: 1rem` (16 px) nos campos de entrada em telas menores que 960 px.
- Ajustar drawers, modais, paleta de busca e o botão `.tour-abrir` para respeitar `100dvh`, `safe-area-inset-*`, hierarquia de `z-index` (nunca acima de modais ou drawers) e área do composer no Assistente IA.
- Preservar integralmente a leitura em desktop 1024 e 1440 px sem regressão visual em relação às evidências existentes (`app/web/evidencias/forseti-1440-claro.png`).
- Atualizar `app/web/index.html` com `viewport-fit=cover`.
- Auditar a vitrine (`lp/`, `site/`, `app/web/public/landing/`) em 390 px e registrar achados como follow-up ou ajuste isolado barato.

## Fronteira

- Nenhuma alteração de API, banco, migrations, regras de domínio ou contratos de dados.
- Nenhuma nova dependência de npm.
- Nenhum push, merge, deploy ou publicação.
- Specs entregues e artefatos de `.specify/immutable.txt` permanecem intactos (A9).
- Os quatro itens de A6 (contraste, foco e navegação por teclado, `prefers-reduced-motion`, texto alternativo) e o suporte a `forced-colors: active` permanecem preservados.

## Criterios de aceite

### Largura 320 px (celular estreito, reflow WCAG 2.2)

- Scroll horizontal do documento igual a 0 px em Entrada (`#/`), Pedidos (`#/pedidos`), Pedido (`#/pedido/<id>`), Casos (`#/casos/caso/<id>`), Assistente (`#/ia/<id>`), Mandatos (`#/mandatos`), menu mobile, modal de envio, drawer de revisão e paleta de busca.
- Zero sobreposição entre botões na barra `.topo`; a busca universal abre por clique direto sem interceptação.
- Matriz de fontes, simulador vivo e tabelas de revisão exibem leitura empilhada em 1 coluna sem corte de texto à direita.
- Inputs, selects e textareas visíveis possuem fonte de pelo menos 16 px.
- Botões, links de ação e controles visíveis no fluxo principal possuem alvo de toque de pelo menos 44 px.
- O botão `Tour guiado` não cobre o composer do Assistente IA nem aparece acima de modais ou drawers abertos.

### Largura 390 px (celular padrão)

- Scroll horizontal igual a 0 px em todos os fluxos principais e overlays.
- Todos os alvos de toque interativos dos fluxos principais atingem pelo menos 44 px de altura (e 44 px de largura em botões de ícone).
- Campos de entrada mantêm fonte de pelo menos 16 px.
- Drawers (Revisão, Agenda, Auditoria) e modais (Envio, Busca) respeitam `100dvh` e `env(safe-area-inset-bottom)`.

### Largura 768 px (tablet retrato)

- Navegação lateral segue em gaveta acessível até 960 px; barra `.topo` exibe busca e ações sem corte.
- Scroll horizontal igual a 0 px em todos os fluxos principais e overlays.
- Controles de toque mantêm altura mínima de 44 px e inputs mantêm fonte de pelo menos 16 px.

### Largura 1024 px e 1440 px (desktop)

- Monólito lateral `.lateral` fixo à esquerda a partir de 960 px (236 px em 960 a 1120 px; 256 px acima de 1120 px).
- Paridade visual preservada em 1440 px com a linha de base de `app/web/evidencias/forseti-1440-claro.png`: matriz tabular horizontal em colunas, grid da torre em múltiplas colunas, cabeçalho desktop com Revisão, Agenda, Busca centralizada e seletor de tema.
- Scroll horizontal igual a 0 px.

### Acessibilidade e gates (A6 e A8)

- Contraste, foco visível (`:focus-visible`), navegação por teclado (Escape fecha overlays e devolve foco), `prefers-reduced-motion: reduce`, `forced-colors: active` e `alt` em mídia preservados.
- `npm --prefix app/web run typecheck` e `npm --prefix app/web run test` terminam com exit 0.
- `npm --prefix app/web run build` termina com exit 0.
- `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` terminam com exit 0.
- Evidências visuais antes e depois salvas em `app/web/evidencias/mobile-first/`.

## Decisoes da frente

- D-001: adotar `min-width` em degraus progressivos (`30rem`, `40rem`, `48rem`, `60rem`, `77.5rem`) mantendo o corte do menu lateral em 960 px (`60rem`) para preservar tablet 768 px em gaveta e desktop 1024 px com monólito lateral.
- D-002: em telas abaixo de `30rem` (480 px), ocultar `.topo-atalho-rota` na barra superior (a rota de Assistente IA segue como primeiro item do menu lateral) e compactar o seletor de tema para um único botão alternador, liberando espaço para Menu, Marca, Busca e Revisão conviverem com alvo de 44 px e zero colisão em 320 px.
- D-003: reduzir `z-index` de `.tour-abrir` abaixo de overlays (`z-index: 35`, inferior ao menu lateral em 50, drawers em 60 e modais em 65) e ocultá-lo sobre a rota do Assistente IA em telas menores que 960 px, onde o composer fixo ocupa a base.
