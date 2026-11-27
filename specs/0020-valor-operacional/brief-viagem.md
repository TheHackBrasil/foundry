# Brief da frente valor-viagem

## Escopo

Fechar a fatia de servidor da RF33 e o compartilhamento legível do dossiê, sem UI e sem mexer em harness. Skills aplicáveis: `typescript-clean-code`, `typescript-unit-testing`, `supabase-postgres-best-practices`, `humanizer` para prosa e `antislop`.

## Entregas obrigatórias

1. Uma solicitação de posição por viagem/romaneio cobre várias cargas da mesma viagem com uma única mensagem lógica, sem misturar workspaces, transportadoras ou destinatários.
2. O envio usa contato da transportadora dona da viagem; duas transportadoras no mesmo workspace não podem herdar o contato errado pela agenda legada.
3. Cada carga mantém cobrança/ledger próprios, mas a mensagem lógica compartilhada precisa ser deduplicada nas métricas de trabalho automático.
4. Resposta com referência forte a uma carga (`chave:` explícita ou chave NF-e de 44 dígitos) atualiza só essa carga. Referência só da viagem, Message-ID do grupo ou texto ambíguo vai para revisão e nunca aplica indiscriminadamente a todas as cargas.
5. Retry/repetição não cria cobrança aberta duplicada nem infla métrica.
6. Link de compartilhamento do dossiê deve apontar para uma rota legível pela interface (`/#/dossie-compartilhado/<token>`), enquanto `/api/dossie-compartilhado/<token>` continua JSON para verificação; POST com a credencial segue 403.
7. Testes server/shared comprovam: duas transportadoras, viagem com dois pedidos, envio agrupado, resposta forte correta, resposta ambígua em revisão, retry idempotente e métrica deduplicada.
8. Atualize este brief com decisões, evidências `arquivo:linha`, gates e limitações.

## Limites

- Não usar SMTP externo, contato pessoal, telefonia ou fornecedor real.
- Não alterar `main`, não push, não merge.
- Commits atômicos com identidade `thisux1`; sem trailers.
- Rodar typecheck e testes server/shared afetados com `--maxWorkers=1`; capturar exit codes reais.
