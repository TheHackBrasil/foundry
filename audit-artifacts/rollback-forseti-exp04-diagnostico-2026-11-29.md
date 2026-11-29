# Rollback - integracao exp-04 diagnostico de sinais (29/11/2026)

## Conteudo do lote
- 1 commit feat: simulador de cenarios ficticios na secao de contato
  (lp/src/landing.tpl, lp/public/script.js, lp/public/styles.css,
  copias geradas em app/web/public/landing/, adendo spec 0023)

## Commit anterior seguro
793f5e7 (tip da branch antes desta integracao, pos exp-03)

## Comando de rollback
git revert --no-commit <commit-do-lote> && git commit -m "revert: rollback exp-04 diagnostico"

## Criterio de rollback
- erro de console/rede novo em producao; ou
- painel de sinais abrindo por submit ou lendo campo do formulario; ou
- quebra de teclado, validacao do formulario, menu mobile, modo auditoria
  ou inspetor de versoes; ou
- overflow horizontal novo em 320px ou 390px.

## Verificacao pos-rollback
curl -s -o NUL -w "%{http_code}" https://forseti-production-fcb91f35.up.railway.app/landing/ == 200
secao de contato volta ao formulario unico de demonstracao sem simulador.
