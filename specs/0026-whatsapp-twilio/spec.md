# Spec 0026: WhatsApp via Twilio sandbox

Status: implementado
Decisão: D-073

## Problema

A Meta trava o número de teste da WABA nova com `BUSINESS_VERIFICATION_NEEDED`
(erro 131031) até a verificação de empresa aprovar, o que leva dias. O
pareamento por sessão não-oficial (spec 0025) funcionou uma vez e foi
revogado: a Meta detectou o cliente e passou a recusar novos links na
conta recém-criada.

## Decisão

Terceira forma do canal `whatsapp`: o **sandbox da Twilio**, número
compartilhado (`whatsapp:+14155238886` por padrão) que a Twilio já manteve
verificado junto à Meta. Funciona sem verificação de empresa, o
destinatário dá opt-in com `join <código>`, e cobre a demo hoje. Mesmas
fronteiras da spec 0024 (política de destinos, roteiro aprovado por hash,
mesmo texto).

## Requisitos

- RF1: `configWhatsappTwilioDoEnv` lê `TWILIO_SID`, `TWILIO_TOKEN`,
  `TWILIO_WA_FROM` (default `whatsapp:+14155238886`); sem sid+token, null.
- RF2: `criarCanalWhatsappTwilio` envia por
  `POST /2010-04-01/Accounts/{sid}/Messages.json` (Basic sid:token,
  form-urlencoded `From`, `To`, `Body`); `idExterno` = `sid` da resposta.
  Mesmas recusas do degrau Meta (canal, destino, roteiro) mais
  `twilio_<code>` para erros 4xx; 5xx lança (incerto, o fluxo retenta).
  `consultar` = `desconhecido`.
- RF3: seleção: `TWILIO_*` configurado vence Baileys e Meta; `WA_BAILEYS=1`
  vence Meta; sem nenhum, `sem_canal`.
- RF4: webhook `POST /api/operador/webhooks/twilio/whatsapp`: corpo
  form-urlencoded (`From=whatsapp:+E164`, `Body`, `MessageSid`), assinatura
  `X-Twilio-Signature` = base64(HMAC-SHA1(token, url + params ordenados)),
  tempo constante; 401 sem assinatura válida, 503 sem token.
- RF5: a URL assinada é `TWILIO_WEBHOOK_URL` quando configurada; senão
  reconstruída de `x-forwarded-proto`/`x-forwarded-host` + path.
- RF6: mensagem válida deduplica pelo `MessageSid` no espaço `whatsapp` e
  segue o `efeitoWhatsapp` compartilhado (agenda decide a workspace entre
  `META_WA_WORKSPACE`; `whatsapp_transportadora` na revisão). Mídia e
  corpo vazio: 200 sem efeito. Sem efeito: 202 + motivo; dedupe desfeito
  em falha interna para a reentrega processar.
- RF7: limites declarados: corpo ≤32KiB, texto ≤4000, `MessageSid` no
  formato `SM` + 32 hex, `From` `whatsapp:+` + 8 a 15 dígitos.

## Não-escopo

- Produção Twilio (WABA própria, templates, status de entrega, custo).
- Número dedicado e branding: o remetente é o número do sandbox.

## Riscos

- Sandbox serve demo e teste; produção real continua sendo a spec 0024
  (Meta verificada) ou uma WABA própria na Twilio.
- O opt-in do sandbox expira; a janela de 24h segue a última mensagem do
  destinatário. Fora dela, envio recusa com `twilio_<code>` declarado.
