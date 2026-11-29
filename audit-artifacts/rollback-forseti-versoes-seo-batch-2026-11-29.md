# Rollback - lote versoes parciais + SEO + import overrides (29/11/2026)

## Conteudo do lote
- 9b2d9d8 fix: preserva correcoes manuais do sobre nos no import via lista de overrides
- 5baf19a feat: adiciona epilogo estatico de versoes parciais ao caso krona
- 3505d8f feat: enriquece json-ld com website e idioma e corrige meta description da landing
- fix pendente: descola etiqueta de cenario ficticio do titulo em mobile (audit-note static)

## Commit anterior seguro
0cb5eec (tip de origin/main antes do push)

## Comando de rollback
git revert --no-commit <range-do-lote> && git commit -m "revert: rollback lote versoes+seo"
ou, se nenhum commit posterior depende: git push origin 0cb5eec:main --force-with-lease
(preferir revert; force so se o lote for o mais recente e sem dependentes)

## Criterio de rollback
- erro de console/rede em producao apos deploy; ou
- colisao visual da etiqueta reincidente em mobile; ou
- regressao de SEO/validacao de schema reportada.

## Verificacao pos-rollback
curl -s -o NUL -w "%{http_code}" https://forseti-production-fcb91f35.up.railway.app/landing/ == 200
secao #caso sem epilogo de versoes; meta description antiga restaurada.
