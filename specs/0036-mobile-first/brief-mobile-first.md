# Frente mobile-first

Reestruturar a base CSS e a navegação responsiva de `app/web/` para mobile-first real, cobrindo 320, 390, 768, 1024 e 1440 px na branch `wt/mobile-first` a partir de `origin/main` (`a726021`).

Paths da frente registrados em `speckit/frentes.json`: `app/web/`, `specs/0036-mobile-first/`, `specs/README.md` e `speckit/frentes.json`.

## Escopo operacional

1. Auditar os fluxos principais em 320, 390, 768, 1024 e 1440 px e capturar screenshots de linha de base em `app/web/evidencias/mobile-first/antes/`.
2. Registrar `specs/0036-mobile-first/spec.md`, este brief e a entrada da frente.
3. Migrar as folhas CSS de `app/web/src/` e o estilo injetado em `app/web/src/apiOps.ts` de desktop-first (`max-width`) para mobile-first (`min-width`), corrigindo colisão na barra `.topo` em 320 px, sobreposição do botão `Tour guiado`, tamanho de fonte de inputs (minimo 16 px em mobile), alvos de toque (minimo 44 px), safe-area/dvh em drawers e modais, e overflow interno em Pedido e Casos.
4. Auditar a vitrine (`lp/`, `site/`, `app/web/public/landing/`) em 390 px.
5. Capturar screenshots finais em `app/web/evidencias/mobile-first/depois/` e rodar typecheck, testes, build, `repo-guard` e `prose-evals`.

## Decisoes da frente

- 2026-12-10: evidências antes e depois salvas dentro de `app/web/evidencias/mobile-first/` para respeitar os paths da frente e manter proximidade com `app/web/evidencias/forseti-*.png`.
- 2026-12-10: a vitrine em 390 px (`site/index.html`, `landing/index.html`, `landing/sobre-nos/`, `landing/companion/`) apresentou zero scroll horizontal no documento; itens fora da largura pertencem a containers intencionais (ticker e barra de âncoras com scroll contido), registrados como acompanhamento sem editar `lp/` ou `site/`.
- 2026-12-10: `speckit/frentes.json` e `specs/README.md` foram incluídos na lista de paths da frente `mobile-first` (mesmo padrão adotado em `costuras-fix`) para permitir commits locais com o hook de pre-commit ativo sem burlar `frente-check.mjs`.
- 2026-12-10: a compactacao de fontes de entrada para `15 px` (`var(--fs-ui)`) e de controles de navegacao/topo (`.rail-nav-link`, `.rail-ia-flagship`, `.topo-btn`, `.busca-gatilho`, `.op .botao`, `.pagina-mandatos .botao`, `.sim-vivo-input`, `.drawer-input`, `.drawer-select`) fica restrita a `@media (min-width: 60rem) and (pointer: fine)`. Em dispositivos de ponteiro grosso (`(pointer: coarse)`), mesmo a partir de 1024 px (ex.: iPad), os campos preservam `16 px` (anti auto-zoom) e os controles preservam altura minima de `44 px`, sem regressao visual no desktop com mouse.
- 2026-12-10: os erros 403 observados em `/api/casos/<id>/{canais,linha-tempo,planos}` no recon visual decorreram do servidor de teste executado com `MAX_WRITING_WORKSPACES=0`; na API PGlite local sem essa restricao os tres endpoints retornaram 200 OK com zero erros HTTP nas capturas de Caso (`caso-390.png` e `caso-1440.png`).

## Evidencias

- Capturas antes (320, 390, 768, 1024 e 1440 px, 6 fluxos e overlays): `app/web/evidencias/mobile-first/antes/`
- Capturas depois atualizadas (320, 390, 768, 1024 e 1440 px, 6 fluxos, `caso-390.png`, `caso-1440.png`, overlays `menu`, `envio`, `revisao`, `busca` e `agenda`, mais `pedido-390-escuro.png`): `app/web/evidencias/mobile-first/depois/`
- Zero `@media (max-width: ...)` remanescente em `app/web/src/` (todas as folhas migradas para base mobile e `@media (min-width: ...)` progressivo; `@container tcard` preservado).
- Auditoria computada (`getComputedStyle`) em 320, 390, 768, 1024 (mouse e toque) e 1440 px: 0 px de overflow horizontal no documento, 0 inputs/selects/textareas abaixo de 16 px em mobile e em 1024 px toque, `.domino-col-titulos` restaurado em `display: flex` a partir de `47.5rem`, `--rail-w` em `236 px` a 1024 px e `256 px` a 1440 px, botoes de Casos e Mandatos em `36 px` no desktop `pointer: fine` e `44 px` em mobile/toque, e alvos de toque >= 44 px (`.sim-vivo-input`, `.drawer-input`, `.drawer-select`, `.resultados-controles .op-check`, `.resultado-comp > summary`, `.mesa-pedidos-todos`, `.pular`, `.rail-nav-link`, `.rail-ia-flagship`, `.topo-btn` e `.busca-gatilho`).
- Verificacao A6 em 390 px: `meta[name="viewport"]` com `viewport-fit=cover`, navegacao por Tab com `outline: 2px solid` visivel, fechamento por `Escape` no menu e na busca, `prefers-reduced-motion: reduce` preservado sem overflow, tema escuro (`rgb(14, 31, 29)` / `rgb(232, 240, 238)`) verificado e 10 de 10 imagens com atributo `alt`.
- Gates verdes no worktree: `npm --prefix app/web run typecheck`, `npm --prefix app/web run test` (49 arquivos, 572 testes), `npm --prefix app/web run build`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs`.
