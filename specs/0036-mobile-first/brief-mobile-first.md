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

## Evidencias

(A preencher na convergência final após testes, build, guards e capturas depois.)
