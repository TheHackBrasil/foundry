# Frente revisão legível

Implementar RF4 e RF5 da spec 0033 em `wt/revisao-legivel`, com worktree própria. Paths registrados em `speckit/frentes.json`. Não escrever nos arquivos da frente núcleo nem no checkout integrador.

O defeito aparece na captura `final-ui-retomada/movel-320-concluir.png`: nomes e textos cortados no card embora a página não tenha overflow. Corrigir a causa de dimensionamento de grid/flex e quebra de texto, sem esconder conteúdo com overflow hidden. CSS atual de drawer está no literal de `apiOps.ts` e nos overrides de `styles.css`. Preservar fluxo, MIME, CSP e semântica de comprovante sem pedido. O teste final deve medir o card e seus filhos em 320/390 px.

## Decisões da frente

- 2026-11-29: tratar o corte interno como defeito de leitura; largura da página isoladamente não serve como oráculo.
