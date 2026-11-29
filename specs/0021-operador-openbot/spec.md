# Spec 0021 · Operador openbot

Status: aprovada
Data: 2026-11-28
Contexto: pedido do usuário em 28/11 ("fazer tudo que der para o máximo de
wow, ousados na meta"). Continua as specs 0018 (harness), 0019 (autonomia) e
0020 (proatividade). Meta: o operador age no mundo como uma pessoa,
percebendo por mais canais, decidindo melhor e se explicando.

## Escopo

Entram: canal de portal web (agente de navegador), visão nos comprovantes
com conferência cruzada, memória semântica por transportadora, sugestão de
política com aprovação humana, priorização por risco, mais ferramentas do
Assistente IA, notificações proativas no navegador, narrador de raciocínio,
mais personas na bancada e custo por resolução no painel.

Ficam fora: WhatsApp (depende do app da Meta, externo), SMS real
(depende de fornecedor), preenchimento de formulário em portal real
(sem credencial de transportadora real), tuning de voz na Retell
(conta externa), acesso a ERP/TOTVS real.

## Requisitos funcionais

- **RF1 (portal):** canal novo `portal` no operador. Sem API nem resposta
  escrita, o operador abre um agente de navegador (playwright-core sobre o
  Chrome do sistema, sem download de navegador), entra no portal da
  transportadora, consulta o status da nota e baixa o comprovante. O acesso
  usa credencial da agenda da transportadora; o resultado entra como
  declaração com evidência (print + arquivo) e sha256.
- **RF2 (portal simulado):** a transportadora simulada do harness ganha um
  portal web próprio (login por credencial de teste, consulta por chave ou
  número da nota, status e comprovante para baixar), para o canal portal ser
  demonstrável de ponta a ponta sem terceiro real.
- **RF3 (visão):** documento de imagem ou PDF de comprovante que entra pelo
  pipeline é lido pelo Claude com visão: extrai assinatura (presente ou
  não), data, nome de quem recebeu e ressalva textual. Sem `ANTHROPIC_API_KEY`
  o documento segue o caminho atual.
- **RF4 (conferência cruzada):** o que a visão leu cruza com a declaração do
  caso (data e ressalva). Bateu: a declaração ganha o selo `conferida` na
  linha do tempo e a confiança sobe um degrau. Não bateu: vai à Revisão com
  motivo `documento_diverge`.
- **RF5 (memória semântica):** a memória por transportadora passa a emitir,
  além dos contadores da 0020, notas derivadas do ledger: canal que mais
  responde, faixa de horário com resposta, contato que respondeu e dias
  médios. Só fatos derivados de evento, sem texto cru da transportadora.
- **RF6 (sugestão de política):** quando a memória mostra canal sem resposta
  em N tentativas seguidas, o operador propõe ajuste (pular degrau, mudar
  janela) como sugestão pendente no backoffice; só vale depois de o analista
  aprovar. Recusar registra o motivo.
- **RF7 (priorização):** a fila de pendências e o resumo do operador ordenam
  por risco: previsão vencida, horas até a previsão e se já houve escalação
  no pedido. Empate mantém a ordem atual por data.
- **RF8 (assistente):** ferramentas novas no Assistente IA: `acionar_operador`
  aceita canal e mensagem ("liga agora para a JSL"), `enviar_email_operador`
  (e-mail imediato no caso), `criar_tarefa_operador`, `agendar_retorno_operador`
  e `narrar_operador` (explica em texto corrido o que o operador fez e por
  que, a partir dos motivos do ledger). Escrita continua passando por
  política e pelos limites do backoffice.
- **RF9 (notificações):** evento de escalação ou resolução dispara
  notificação do navegador quando o usuário autorizou (Notification API +
  SSE já existente). Sem permissão, nada muda.
- **RF10 (narrador):** o painel "Operador hoje" ganha a frase do motivo em
  linguagem corrida por decisão ("liguei porque 2 e-mails sem resposta"),
  montada dos dados do ledger, sem LLM.
- **RF11 (bancada):** três personas novas (resposta parcial, portal-only e
  atraso em cascata); o relatório passa a medir custo médio por resolução e
  o painel mostra o mesmo número.
- **RF12 (env):** `OPERADOR_PORTAL_ATIVO` (0 desliga), `OPERADOR_PORTAL_TIMEOUT_MS`,
  `OPERADOR_PORTAL_CREDENCIAIS` no `.env.example`; credencial real nunca no
  repo; host do portal na agenda da transportadora, fora de allowlist vai à
  revisão.

## Invariantes

1. Nada muda nos invariantes 1 a 7 da 0018: LLM não decide fato, efeito é
   determinístico, sem dado pessoal no ledger, credencial fora do repo.
2. A visão descreve o documento; quem declara é o pipeline determinístico.
   Divergência nunca grava sozinha.
3. Sugestão de política nunca se auto-aplica: sempre exige aprovação humana
   no backoffice.
4. O canal portal falha fechado: sem browser ou fora do allowlist, devolve
   o caso sem efeito e registra o motivo.
5. Playwright é dependência opcional em runtime (`playwright-core` + Chrome
   do sistema); sem ele o canal `portal` fica indisponível e o resto sobe.

## Critérios de aceite

- Bancada roda os 9 cenários com o gate de 70% e 5%, incluindo um caso
  resolvido só pelo portal simulado.
- Documento de comprovante com data divergente vai à Revisão com o motivo
  `documento_diverge`; com data igual ganha `conferida`.
- Sugestão de política aparece no backoffice pendente; aprovar muda a
  config em `operador_config`; recusar fica registrado.
- Pelo Assistente: "liga agora para a JSL sobre a nota X" resulta em caso
  acionado com a ligação na linha do tempo e a narração disponível.
- Notificação do navegador sai na escalação simulada em sessão local com
  permissão concedida.
- Painel mostra custo por resolução e a frase do motivo por decisão.
- Guard e prose-evals exit 0; testes novos por frente verdes.
