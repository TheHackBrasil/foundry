# Spec 0024 · Canal WhatsApp pela Cloud API da Meta

Status: aprovada
Data: 2026-11-29
Contexto: pedido do usuário em 29/11 ("adicionar o WhatsApp na
funcionalidade, qual a forma mais fácil"). A decisão registrada na 0021
("WhatsApp segue fora por depender do app da Meta") vale para a conta
verificada de produção; o número de teste que a Meta fornece a cada app
de desenvolvedor não pede verificação de empresa e cobre a demo. Continua
a spec 0017 (degrau whatsapp na escada, RF11) e a 0021 (webhooks de
entrada, fonte `whatsapp_transportadora` já no modelo).

## Escopo

Entram: adaptador de canal `whatsapp` sobre a Cloud API (POST
`/messages` no `graph.facebook.com`), com a regra de janela do
fornecedor aplicada de forma honesta (texto livre dentro da janela de
24h, template fora); webhook `/api/operador/webhooks/whatsapp` com a
verificação GET da Meta (`hub.challenge`) e POST assinado por
`X-Hub-Signature-256`, cujas mensagens de texto entram pelo mesmo caminho
do SMS inbound (`resposta_classificada` + fila de revisão).

Ficam fora: status de entrega (`statuses` do webhook fica só no dedupe),
mídia recebida (áudio, imagem, documento), múltiplos números por app,
conta verificada de produção e template próprio quando o texto padrão
bastar à demo.

## Requisitos funcionais

- **RF1 (adaptador):** `criarCanalWhatsappCloud({ config, destinosPermitidos,
  lerRoteiro, fetch? })` implementa `AdaptadorCanal` com `canal:
  'whatsapp'` e `fornecedor: 'meta'`. `enviar` repete a checagem da
  política (RF8: destino E164 na lista permitida), exige `hashRoteiro` e
  lê o roteiro da evidência (RF11); roteiro de canal diferente recusa
  `roteiro_indisponivel`. O texto sai do roteiro aprovado (saudação com
  pessoa quando houver, empresa e a pergunta fechada, nota pelos últimos
  dígitos, nunca a chave de 44).
- **RF2 (janela honesta):** o envio tenta `type: 'text'` (janela aberta,
  texto idêntico ao roteiro aprovado). Erro `131047` da Meta (destinatário
  fora da janela) troca para `type: 'template'` com o mesmo texto em
  `{{1}}` do corpo (`META_WA_TEMPLATE`, padrão `forseti_contato`,
  idioma `pt_BR`); qualquer outro erro vira `recusado` com o código.
  Resposta ok traz `messages[0].id` como `idExterno`.
- **RF3 (webhook verificado):** GET responde `hub.challenge` quando
  `hub.mode` é `subscribe` e `hub.verify_token` casa com
  `META_WA_VERIFY_TOKEN`; caso contrário 403. POST exige
  `X-Hub-Signature-256` = `sha256=` + HMAC-SHA256 do corpo bruto com
  `META_WA_APP_SECRET`, comparado em tempo constante (a Meta não manda
  timestamp: sem janela de replay no verificador deste fornecedor).
- **RF4 (efeito igual ao SMS):** cada mensagem `text` de
  `entry[].changes[].value.messages[]` deduplica pelo `wamid` e segue o
  fluxo do SMS inbound: remetente precisa ser contato de telefone da
  parte transportadora na agenda do workspace, o caso aberto se resolve
  pelas notas citadas no texto, e a resposta passa pelo mesmo
  classificador (`resposta_classificada` com `canal: 'whatsapp'`) com
  declaração da fonte `whatsapp_transportadora` na revisão, nunca fato
  direto.
- **RF5 (workspace por env):** a chamada da Meta não traz workspace;
  `META_WA_WORKSPACE` lista os candidatos e o remetente conhecido decide:
  exatamente um candidato com o número na agenda segue, zero ou mais de
  um vira `sem_efeito` com motivo no log. Sem a env o POST responde 503.
- **RF6 (fica declarado):** sem `META_WA_TOKEN` e
  `META_WA_PHONE_NUMBER_ID` o canal não sobe e a faixa de canais mostra
  `sem_canal` como hoje; `consultar` devolve `desconhecido` (a entrega
  chega por webhook e fica fora do escopo).

## Invariantes

- O roteiro aprovado continua sendo o que sai (RF11): o analista aprova o
  texto e o texto aprovado é o que a Meta recebe, como texto ou como
  `{{1}}` do template.
- Nada grava fato confirmado: a resposta do WhatsApp é declaração de
  canal sem assinatura por mensagem e para na revisão como as demais.
- Sem chaves novas o comportamento é o de hoje: whatsapp segue
  `sem_canal` na faixa e a escada pula o degrau.

## Critérios de aceite

- Teste do adaptador prova: texto livre vai na janela; `131047` troca
  para template com o texto em `{{1}}`; recusas de política, canal e
  roteiro não chamam a rede.
- Teste do webhook prova: GET aceita o desafio com o token certo e nega
  com o errado; POST assinado gera `resposta_classificada` e item de
  revisão da fonte `whatsapp_transportadora`; assinatura errada responde
  401; remetente desconhecido responde 202 sem efeito.
- A faixa `/api/casos/:id/canais` mostra `whatsapp` `ok` num caso
  transportadora quando as envs estão presentes.
