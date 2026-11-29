# Adendo: simulador de cenarios ficticios na secao de contato

**Data:** 2026-11-29
**Spec base:** 0023, landing Forseti e Sobre nos
**Status:** implementacao candidata

## Escopo

A secao de contato da landing passa a ter duas unidades separadas. A primeira e
um simulador local de cenarios ficticios: a pessoa visitante escolhe um entre
tres cenarios ilustrativos (divergencia entre NF-e e CT-e, janela rigida de doca,
parceiro sem portal) e um painel mostra os sinais do exemplo, as fontes que
seriam consultadas e somente os setores que receberiam o alerta naquele exemplo.
A segunda unidade e o formulario de demonstracao de validacao local, preservado
pela spec base, agora com titulo, microcopy e mensagens explicitas de
demonstracao.

A simulacao roda somente no navegador. Nao usa backend, nao coleta dados, nao
le nem preenche nenhum campo do formulario, nao infere cenario por texto livre
e nao abre no submit. O campo de texto livre de gargalo sai da variante porque
nao existe finalidade real para a resposta.

## Criterios de aceite

- O painel comeca escondido e so abre por escolha explicita de um cenario ficticio.
- Clicar no mesmo cenario desmarca e esconde o painel; Limpar simulacao tem o mesmo efeito.
- O painel fica imediatamente apos os botoes de cenario e antes dos campos de identificacao.
- O painel nunca contem nome de empresa nem texto digitado pela pessoa visitante.
- Os rotulos CENARIO FICTICIO e SIMULACAO LOCAL aparecem no proprio painel, sempre visiveis quando aberto.
- O painel exibe apenas os setores prioritarios do cenario escolhido.
- Nenhum texto promete ROI, economia, validacao de mercado ou WhatsApp como canal ativo.
- Botoes de cenario tem pelo menos 44 px de altura e operam por teclado.
- O submit valido do formulario apenas confirma a validacao local e nao abre nem altera o painel.
- A validacao de campos obrigatorios e o foco no primeiro erro continuam intactos.
- Menu mobile, modo auditoria e inspetor de versoes seguem sem regressao.
- Em movimento reduzido os controles funcionam sem depender de animacao.

## Fronteira

Execucao local, cenarios ficticios, sem backend, sem coleta, sem ROI, sem
validacao de mercado. O simulador nao e diagnostico individual: e uma leitura
ilustrada de metodo. Remover o formulario por completo fica registrado como
candidato de experimento futuro ou revisao de spec, fora desta rodada.

## Fontes de decisao

- Veredito adversarial de Crivo (cortes obrigatorios), 2026-11-29.
- Gate de copy v2 de Fabula (`gate-copy-exp-04-diagnostico-v2-2026-11-29.md`),
  documento controlador de copy, reconciliado com Crivo.
- Plano tecnico `exp04-diagnostico-integracao-2026-11-29.md`.
