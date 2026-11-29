# Rollback - lote integracao exp-01 + exp-02 + exp-03 + doca (29/11/2026)

## Conteudo do lote
- 10bd05b fix: contem botao do formulario de contato em telas de 320px
- 4fca267 feat: redesenha como-funciona em palco dividido e ancora painel de auditoria
- a47552c feat: adiciona inspetor de simulacao sem/com versao compartilhada ao epilogo
- 9000026 chore: remove travessao proibido da nota de rollback (nao funcional)
- 9fab352 chore: nota de rollback do lote exp-01 exp-02 (nao funcional)
- 793f5e7 feat: polimento 320px do sobre nos com header opaco trilha nav e folga de ancoras
- 2a46b11 fix: recolhe doca do auditor no epilogo em telas estreitas
- f589eb4 chore: amplia rollback do lote (nao funcional)
- cb6b98b fix: alinha copy aos limites honestos de canal escopo e autorizacao
- e770606 fix: oculta acionador do auditor enquanto inspetor visivel em tela estreita

## Commit anterior seguro
54af352 (tip de origin/main antes deste push)

## Comando de rollback
git revert --no-commit 54af352..HEAD && git commit -m "revert: rollback lote landing exp01 exp02 exp03 doca"
(drop da camada do inspetor isoladamente = reverter so a47552c; drop do polimento do Sobre nos isoladamente = reverter so 793f5e7; drop do recolhimento da doca isoladamente = reverter so 2a46b11; drop da copy de honestidade isolada = reverter so cb6b98b; drop do ocultamento do acionador = reverter so e770606)

## Criterio de rollback
- erro de console/rede novo em producao; ou
- colisao ou recorte visivel no redesign de como-funciona em qualquer tamanho; ou
- inspetor/painel de auditoria quebrando teclado ou leitura mobile; ou
- copy nova contradizendo limites de honestidade constatado em revisao; ou
- header, trilha de navegacao ou ancora do Sobre nos escondendo conteudo em mobile.

## Verificacao pos-rollback
curl -s -o NUL -w "%{http_code}" https://forseti-production-fcb91f35.up.railway.app/landing/ == 200
curl -s -o NUL -w "%{http_code}" https://forseti-production-fcb91f35.up.railway.app/landing/sobre-nos/ == 200
secao como-funciona volta ao layout de trilha anterior; epilogo de versoes sem inspetor; Sobre nos volta ao header e nav anteriores.
