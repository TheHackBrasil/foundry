# Spec 0027: conversa no WhatsApp

Status: aprovada
Decisão: D-075

## Problema

O degrau WhatsApp (specs 0024 a 0026) manda uma mensagem só, a do roteiro
aprovado, e a resposta da transportadora cai no caminho genérico de
resposta por telefone (`efeitoRespostaFone`). Dois defeitos apareceram no
teste ao vivo de 29/11:

1. A resposta vai para o caso aberto mais recente do pedido, não para o
   caso cujo operador mandou a mensagem. O fluxo que esperava a resposta
   nunca acorda e escala por prazo.
2. Ninguém responde a quem respondeu. A ligação conversa (spec 0021): a
   assistente confirma, pergunta de novo, agradece e encerra. No WhatsApp
   a transportadora manda a resposta e fica sem retorno nenhum.

## Decisão

O contato aceito no WhatsApp abre uma **conversa**, como a ligação abre
uma chamada. Enquanto a conversa está aberta, toda mensagem daquele
número vai para ela (e só para ela), e cada mensagem recebida ganha
exatamente uma resposta do operador, até o encerramento, que também é uma
mensagem (agradecer e despedir). Quem escreve a resposta é um agente com
prompt fixo e versionado, nos moldes do prompt da ligação: o roteiro
aprovado define objetivo e pergunta; o agente não sai disso. A aprovação
do analista cobre a conversa inteira, como cobre a ligação inteira: as
respostas não passam por aprovação uma a uma, passam pelo filtro de
compromisso (spec 0019, RF9) e pelos limites abaixo.

No fim, a transcrição vira evidência, a declaração extraída vai para a
revisão (canal sem assinatura, como a ligação) e o fluxo do caso acorda.

## Requisitos

- RF1 (abrir): quando o fluxo grava `contato_aceito` com canal
  `whatsapp`, abre a conversa do contato (chave do contato, caso, pedido,
  workspace, destino E.164 lido do roteiro aprovado) com a mensagem do
  roteiro como primeira fala do agente. Uma conversa aberta por destino:
  a nova substitui a anterior do mesmo número.
- RF2 (rotear): mensagem de texto recebida de um número com conversa
  aberta entra na conversa e não passa pelo caminho genérico. Sem
  conversa aberta, o caminho genérico segue como hoje, e o RF11
  acrescenta o aviso fixo. Vale para os três motores (Meta, Twilio,
  Baileys).
- RF3 (sempre responder): cada mensagem recebida numa conversa aberta
  gera exatamente uma resposta. Mensagens que chegam em rajada (janela de
  alguns segundos) viram um turno só. Turnos da mesma conversa são
  processados em série.
- RF4 (agente): prompt fixo `PROMPT_CONVERSA_WHATSAPP` com as regras da
  ligação adaptadas a texto: identificar-se como assistente automática
  da Forseti em nome do embarcador, objetivo único (a pergunta do
  roteiro), perguntas curtas e fechadas, confirmar o que entendeu,
  aceitar resposta direta, anotar retorno pedido, respeitar opt-out,
  nunca prometer nem negociar, não inventar, citar a nota só pelos 4
  últimos dígitos, encerrar agradecendo. Saída estruturada:
  `{ resposta, encerrar, resultado }`, com `resultado` numa lista fechada
  (`respondida`, `sem_informacao`, `retorno_combinado`, `optout`,
  `pessoa_errada`, `em_andamento`).
- RF5 (trava): a resposta do agente passa por `filtrarCompromisso`; se
  barrar, sai a frase de encerramento padrão e a conversa encerra. Resposta
  vazia, longa demais (acima de 600 caracteres) ou saída inválida do
  modelo: mesma frase padrão. Agente indisponível: mesma frase padrão.
  A frase padrão agradece, diz que a equipe do embarcador vai verificar e
  se despede, sem compromisso.
- RF6 (limites): no máximo 6 respostas do agente por conversa; a sexta é
  sempre de encerramento. Kill switch ativo: nada é enviado e a conversa
  encerra sem resposta. O destino continua tendo de estar na lista de
  destinos permitidos.
- RF7 (encerrar): ao encerrar (decisão do agente, trava, limite, opt-out
  ou inatividade), grava `conversa_concluida` (casoId, chave, canal,
  resultado, número de mensagens de cada lado, hash da transcrição; sem
  texto nem telefone no payload), salva a transcrição como evidência
  `mensagem_whatsapp`, manda a declaração extraída para a revisão com
  fonte `whatsapp_transportadora` quando a transportadora falou algo,
  grava `contato_optout` quando ela pediu para não ser contatada e acorda
  o fluxo do pedido.
- RF8 (inatividade): conversa em que a transportadora já falou e ficou 30
  minutos sem mensagem nova encerra sem enviar nada (a última fala foi do
  agente). Conversa sem nenhuma resposta da transportadora em 24h é
  descartada sem evento: o prazo do degrau já tratou o silêncio.
  Fala da transportadora que ficou sem resposta (restart no meio da
  rajada, motor do WhatsApp fora no turno) é respondida na varredura
  seguinte, enquanto não passa dos 30 minutos.
- RF9 (fluxo): enquanto a transportadora conversa (conversa aberta com ao
  menos uma fala dela), o degrau WhatsApp espera como a ligação espera a
  chamada (`fimContatoMs` nulo); `conversa_concluida` marca o fim e o
  resultado do contato. Sem fala dela, o prazo do degrau corre como hoje.
- RF10 (registro): rótulo "Conversa no WhatsApp concluída" na linha do
  tempo; a memória da transportadora conta conversa com resposta como
  resposta do canal WhatsApp.
- RF11 (aviso sem conversa): mensagem de texto de número sem conversa
  aberta recebe, além do registro pelo caminho genérico, uma resposta
  fixa de aviso, texto único sem dado de caso, de terceiro ou
  compromisso, no máximo uma vez a cada 24h por número (o horário do
  último aviso fica em `operador_config`; sem persistência, o limite
  vale só no processo). Falha de envio não marca o número: a próxima
  mensagem tenta de novo.

## Não-escopo

- Mídia (áudio, foto, documento) na conversa: segue ignorada.
- Conversa iniciada pela transportadora sem contato do operador: não
  abre conversa; o registro segue o caminho genérico e o aviso fixo do
  RF11 responde uma vez a cada 24h.
- Edição da resposta pelo analista antes do envio.

## Riscos

- O agente escreve texto livre para terceiro sem aprovação por mensagem.
  Mitigação: prompt fixo, objetivo único do roteiro aprovado, filtro de
  compromisso por regra, teto de respostas, kill switch, frase padrão
  sem compromisso em qualquer falha. É o mesmo desenho já aceito para a
  ligação.
- O estado da conversa (com texto de terceiro) vive em `operador_config`
  enquanto ela está aberta; no encerramento vai para a evidência com
  retenção e sai da configuração.
