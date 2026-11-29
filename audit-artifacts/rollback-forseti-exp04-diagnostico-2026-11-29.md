# Rollback - lote landing exp-04, SEO e canais (29/11/2026)

## Conteudo do lote
Commits da landing a publicar sobre `origin/main`:
- `d20817a` simulador de cenarios ficticios separado do formulario de validacao
- `1e8c65c` bloqueio de submit nativo sem JavaScript
- `331e8e3` ajuste intermediario de FAQ de contato
- `3a14e88` canais de contato, instalacao, retornos autorizados e reagendamento como cenario
- `9f98bfe` sitemap publico da landing
- `bd109ad` rotulo `Demonstracao local` no rodape
- `b03422e` descricao honesta do WhatsApp em sandbox Twilio
- `e4dfd14` limite explicito do WhatsApp ao ambiente de demonstracao

O merge `af13efe` trouxe trabalho humano de produto ja existente em `origin/main`.
Nao reverter esse merge: isso removeria codigo de produto que nao pertence ao lote da landing.

## Linha segura
`d06d4bb` e o head humano de `origin/main` antes deste push. Nao usar reset nem `d479da8`
como rollback: ambos apagariam ou ignorariam trabalho humano posterior de produto.

## Comando de rollback recomendado
Na branch de trabalho, sem reescrever historia:

```sh
git revert --no-commit e4dfd14 b03422e bd109ad 9f98bfe 3a14e88 331e8e3 1e8c65c d20817a
git commit -m "revert: rollback lote landing exp04 canais seo"
git push origin HEAD:main
```

Se o revert acusar conflito por trabalho humano posterior, abortar com `git revert --abort`
e restaurar apenas os caminhos da landing para o estado de `d06d4bb` em commit novo,
preservando todos os arquivos de produto fora de `lp/` e `app/web/public/landing/`.

## Criterio de rollback
- erro de console/rede novo em producao; ou
- painel de cenarios abrindo por submit ou lendo campo do formulario; ou
- quebra de teclado, validacao do formulario, menu mobile, modo auditoria ou inspetor; ou
- FAQ/JSON-LD prometendo WhatsApp de producao, canal ativo no deploy ou numero dedicado; ou
- sitemap invalido, redirect quebrado ou HTTP diferente de 200 nas duas paginas publicas.

## Verificacao pos-rollback
- `https://forseti-production-fcb91f35.up.railway.app/landing/` HTTP 200
- `https://forseti-production-fcb91f35.up.railway.app/landing/sobre-nos/` HTTP 200
- secao de demonstracao volta ao formulario unico sem simulador
- FAQ/JSON-LD voltam ao estado anterior ao lote, sem remover mudancas humanas de produto
