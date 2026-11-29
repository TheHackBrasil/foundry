# Rollback - lote integracao exp-01 + exp-02 (29/11/2026)

## Conteudo do lote
- 10bd05b fix: contem botao do formulario de contato em telas de 320px
- 4fca267 feat: redesenha como-funciona em palco dividido e ancora painel de auditoria
- a47552c feat: adiciona inspetor de simulacao sem/com versao compartilhada ao epilogo
- 9000026 chore: remove travessao proibido da nota de rollback (nao funcional)

## Commit anterior seguro
54af352 (tip de origin/main antes deste push)

## Comando de rollback
git revert --no-commit 54af352..HEAD && git commit -m "revert: rollback lote exp-01 exp-02"
(drop da camada do inspetor isoladamente = reverter so a47552c)

## Criterio de rollback
- erro de console/rede novo em producao; ou
- colisao ou recorte visivel no redesign de como-funciona em qualquer tamanho; ou
- inspetor/painel de auditoria quebrando teclado ou leitura mobile.

## Verificacao pos-rollback
curl -s -o NUL -w "%{http_code}" https://forseti-production-fcb91f35.up.railway.app/landing/ == 200
secao como-funciona volta ao layout de trilha anterior; epilogo de versoes sem inspetor.
