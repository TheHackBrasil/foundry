# Spec 0025 · Canal WhatsApp via sessão pareada (Baileys)

Status: aprovada
Data: 2026-11-29
Contexto: a 0024 entregou o canal WhatsApp pela Cloud API, mas a Meta
travou a conta de teste recém criada com `BUSINESS_VERIFICATION_NEEDED`
(erro 131031), exigindo verificação de empresa até para o número de
teste. O usuário não tem chip secundário nem dispositivo com eSIM e
pediu a forma mais rápida. O caminho é parear um número próprio como
dispositivo (a biblioteca é a `@whiskeysockets/baileys`, protocolo do
WhatsApp Web): sem verificação, sem template, texto livre para qualquer
destinatário. Declarado: protocolo não oficial, número sujeito a ban;
quando a verificação da Meta aprovar, o mesmo degrau volta a ser servido
pelo adaptador da 0024 sem mexer no fluxo (mesma interface
`AdaptadorCanal`).

## Escopo

Entram: adaptador `whatsapp` alternativo selecionado por env
(`WA_BAILEYS=1`), socket persistente com sessão salva em
`operador_config` (sobrevive redeploy), pareamento por código de 8
caracteres (`requestPairingCode` com `WA_BAILEYS_NUMERO`) e por QR no
log, mensagens de texto recebidas entrando no mesmo `efeitoRespostaFone`
da via whatsapp (sem webhook HTTP), incluindo o caso de conversa
consigo mesmo (número pareado = destinatário).

Ficam fora: mídia recebida e enviada, grupos, status de leitura,
reconexão com backoff sofisticado além da retomada padrão, múltiplos
números pareados e qualquer uso que disfarce o protocolo não oficial.

## Requisitos funcionais

- **RF1 (driver por env):** `WA_BAILEYS=1` seleciona o adaptador Baileys
  no lugar do Cloud API (quando ambos configurados, o Baileys vence;
  sem nenhum dos dois o degrau segue pulado, declarado). Envs novas:
  `WA_BAILEYS` (liga) e `WA_BAILEYS_NUMERO` (DDI+DDD do número que vai
  parear, usado só para emitir o código de 8 caracteres; sem ela o QR
  sai no log). As workspaces candidatas do inbound seguem as de
  `META_WA_WORKSPACE`, compartilhadas com o webhook da Meta.
- **RF2 (sessão no banco):** o estado de autenticação (creds + keys do
  Signal) vive serializado com `BufferJSON` numa linha de
  `operador_config` (`wa_baileys_auth`), escrita transacional em fila a
  cada `creds.update` e a cada `keys.set`. Boot com sessão válida não
  pede pareamento; `loggedOut` limpa a linha e pede pareamento novo.
- **RF3 (pareamento):** com `WA_BAILEYS_NUMERO` e creds não registradas,
  o socket emite `requestPairingCode` e loga o código de 8 caracteres
  (o usuário digita em WhatsApp, Aparelhos conectados, Conectar com
  número de telefone). Sem o número, o QR cru e a versão ASCII saem no
  log. Reconexão automática em qualquer `connection: close` que não seja
  `loggedOut`.
- **RF4 (adaptador):** `criarCanalWhatsappBaileys` implementa
  `AdaptadorCanal` com `canal: 'whatsapp'` e `fornecedor: 'baileys'`.
  `enviar` repete as checagens da 0024 (canal, destino na lista
  permitida, `hashRoteiro`, roteiro do canal whatsapp) e manda o mesmo
  `textoWhatsapp` como texto livre ao JID `digitos@s.whatsapp.net`.
  `idExterno` é o `key.id` da mensagem enviada. Socket ainda não pronto
  ou envio falho lança: resultado incerto, o fluxo consulta e retenta
  como na Meta. `consultar` devolve `desconhecido` (entrega chega pelo
  próprio socket, fora do escopo). Sem chave de idempotência no envio:
  mesma ressalva da 0024.
- **RF5 (inbound sem HTTP):** `messages.upsert` do tipo `notify` com
  texto (`conversation` ou `extendedTextMessage`) chama `aoMensagem(de,
  texto, id)`, que o servidor liga ao mesmo `efeitoRespostaFone` com a
  via whatsapp e ao dedupe pelo id da stanza (espaço `whatsapp`,
  compartilhado com o webhook: ids distintos não colidem). Mensagem
  `fromMe` só vira entrada quando o destinatário é o próprio número
  pareado (conversa consigo mesmo) e o id não está entre os enviados
  pelo adaptador: assim a resposta da "transportadora" no self-chat
  entra, e o eco do próprio envio não.
- **RF6 (ciclo de vida):** o socket sobe uma vez por processo (o
  deployment roda uma réplica; duas sessões do mesmo número se
  desconectam entre si, o que a condição `loggedOut` cobre). Fecha no
  `onClose` do servidor.

## Invariantes

- O roteiro aprovado continua sendo o que sai (RF11 da 0017): o texto
  é o `textoWhatsapp` da 0024, idêntico ao da Meta, sem template.
- Nada grava fato confirmado: inbound é declaração da fonte
  `whatsapp_transportadora` na revisão, como na 0024.
- Sem `WA_BAILEYS=1` nada muda: o adaptador Meta continua selecionado
  quando suas envs existem, e sem env nenhuma o degrau segue `sem_canal`.

## Critérios de aceite

- Teste do adaptador prova: destino fora da lista, canal errado e
  roteiro ausente recusam sem tocar o socket; socket indisponível lança
  (incerto); envio ok devolve `aceito` com `idExterno`.
- Teste da sessão prova: creds e keys sobrevivem a salvar/recarregar
  com `BufferJSON` (roundtrip), `keys.set` mescla e apaga, e a escrita
  é serializada.
- Teste do parser de entrada prova: mensagem `notify` de texto vira
  `{de, texto, id}`; `fromMe` de eco próprio é ignorada; `fromMe` da
  conversa consigo mesmo vira entrada; mídia e chamadas ficam fora.
- A faixa `/api/casos/:id/canais` mostra `whatsapp` `ok` com
  `WA_BAILEYS=1`, mesmo sem as envs da Meta.
