# 0023: Landing Forseti e Sobre nós

**Status:** aprovada
**Data:** 2026-11-29

## Escopo

A landing de produto incorpora a versão editorial de `TheHackBrasil/Landing-page`.
O Sobre nós reúne o histórico público de `site/`, os registros de campo, o
pitch, o progresso e a equipe.

## Critérios de aceite

- A cena logística aparece maior em tela, preservando a leitura e as três maquetes.
- As mãos se alcançam depois de mais rolagem. Há uma pausa no contato antes de a
  captura atual da torre com dados demonstrativos aparecer gradualmente.
- O papel rasgado forma a fronteira visual nas duas pontas da sequência verde.
- O Sobre nós abre diretamente, preserva as seções do site original e permite
  voltar à landing. Os links principais funcionam por teclado e no celular.
- Com movimento reduzido, o painel e os links ficam acessíveis sem a sequência.
- O Railway serve a landing em `/landing/` e o botão abre `/`. Na Vercel, o botão
  usa `/produto`, que leva à demonstração publicada no Railway.

## Fronteira de publicação

`lp/` contém a página, os recursos e as ferramentas para importar o Sobre nós
e sincronizar a versão do Railway. `app/web/public/landing/` contém exclusivamente
os arquivos estáticos dessa versão. A landing não escreve na API. O formulário
demonstra validação local e informa que não envia dados.
