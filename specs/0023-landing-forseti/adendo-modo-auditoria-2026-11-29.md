# Adendo: modo auditoria da excecao

**Data:** 2026-11-29
**Spec base:** 0023, landing Forseti e Sobre nos
**Status:** implementacao candidata

## Escopo

A landing ganha uma camada opcional chamada Ler como auditor. A camada fica
desligada por padrao, nao usa backend e nao altera o conteudo principal. Ao ser
ativada, ela revela etiquetas na captura e no caso Krona que distinguem evidencia
da demonstracao, cenario ficticio, implementacao no recorte, visao operacional e
hipotese de valor.

A selecao de uma etiqueta atualiza um inspetor fixo com explicacao curta. O mesmo
inspetor mostra a cadeia ilustrada detectar, confirmar, comunicar, coordenar e
registrar, sempre identificada como cenario e nunca como certificacao
independente ou resultado medido em cliente.

## Criterios de aceite

- O modo comeca desligado e so aparece por acao explicita da pessoa visitante.
- Nenhuma etiqueta apresenta simulacao como dado medido, cliente real ou prova de mercado.
- A captura publica continua identificada como base ficticia de demonstracao.
- WhatsApp e voz continuam identificados como visao operacional, nao como implementacao comprovada.
- O inspetor pode ser operado por teclado, anuncia estado com `aria-pressed` e fecha com Escape.
- Desktop, celular comum e viewport estreito mantem pelo menos uma etiqueta alcancavel na area do caso.
- Em movimento reduzido, a camada funciona sem depender de animacao.
- Nao ha erro de console, falha de rede nova nem overflow horizontal causado pela camada.

## Evidencia da implementacao candidata

Auditoria local em `audit-artifacts/audit-mode-candidate-2026-11-29/` com desktop,
mobile 390 por 844, viewport 320 por 700 e desktop com movimento reduzido. A
execucao final registrou zero falhas: HTTP 200 nos quatro contextos, zero erros
de console, zero falhas de rede, seis etiquetas presentes, atualizacao e limpeza
do inspetor verificadas, Escape fechando o modo e nenhum overflow horizontal da
camada.

## Fronteira

Este adendo nao promete trilha de execucao real, backend de auditoria, resultado
de ROI nem validacao de mercado. Essas hipoteses continuam fora da landing ate
existir evidencia publica verificavel.
