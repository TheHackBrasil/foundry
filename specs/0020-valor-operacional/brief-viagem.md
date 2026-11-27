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

## Decisões da frente

1. Modelo novo em duas tabelas aditivas: `solicitacoes_viagem` ancora a thread logica (status, Message-ID, segredo, tentativas) e `solicitacoes_viagem_cargas` liga cada carga a cobrança propria (`app/server/valor-store.ts:129` e `app/server/valor-store.ts:147`). Uma solicitacao aberta por viagem e garantia de banco, por indice parcial unico (`app/server/valor-store.ts:142`), mesmo desenho da cobrança aberta por pedido da spec 0019.
2. Uma mensagem logica por envio: `enviarSolicitacaoViagem` faz uma unica chamada SMTP para o e-mail da agenda da transportadora dona da viagem (`app/server/cobranca.ts:418`). A agenda legada por parte nao participa nem como fallback; sem e-mail na transportadora, a solicitacao fica `pendente_envio` visivel. Cada carga recebe `cobranca_enviada` no proprio pedido com `solicitacaoViagemId`, o que preserva ledger individual e ancora o dedupe da metrica.
3. Message-ID deterministico `<viagem.<id>.<tentativa>.<segredo>@<dominio>` gravado antes do envio (`app/server/cobranca.ts:308`): repetir envio cortado no meio manda a mesma mensagem, e resposta a tentativa anterior casa pelo id e segredo lidos do proprio Message-ID (`app/server/cobranca.ts:325`).
4. Idempotencia em tres camadas: o indice parcial impede solicitacao aberta dupla; `criarCobrancaParaPendencia` reusa a cobrança aberta de cada pedido; o vinculo carga-solicitacao e `ON CONFLICT DO NOTHING` (`app/server/cobranca.ts:355`). Janela anti-spam olha o envio mais recente da thread e de cada cobrança ligada, entao retry dentro da janela nao envia nem grava evento novo.
5. Solicitacao reaberta cujas cobranças ligadas fecharam todas e encerrada e uma nova nasce no lugar: a viagem nunca fica presa numa thread morta. Resposta tardia a thread encerrada ainda casa pelo Message-ID, e a satisfacao individual decide o que vale.
6. Matching de resposta em `cobrancaDaResposta` (`app/server/pipeline.ts:425`): referencia forte por carga (`chave:<44>` prefixada ou chave solta, so dentro do proprio workspace) resolve pelo matching puro `casarRespostaTransportadora` (`app/server/pipeline.ts:397`); cada referencia precisa apontar para exatamente uma carga e todas convergem. Resposta que traz so o Message-ID da viagem, ou so `viagem:<codigo>` textual, e ambigua por desenho: vai para revisao com motivo `referencia_ambigua` e nunca aplica em todas as cargas. Cobrança individual citada junto com a thread precisa estar ligada a solicitacao; contradicao vira revisao. `viagem:<codigo>` textual so ancora thread quando existe exatamente uma solicitacao aberta com aquele codigo no workspace (`app/server/pipeline.ts:477`).
7. Dedupe de trabalho automatico com precedencia da mensagem logica: `solicitacao-viagem:<id>` vem antes de caso/cobrança/chave na chave de dedupe (`app/shared/metricas-operacionais.ts:132`), entao N cargas do mesmo envio contam uma unidade.
8. Compartilhamento do dossie devolve `url` legivel para humanos (`/#/dossie-compartilhado/<token>`) e `apiUrl` para o JSON bruto (`app/server/rotas-valor.ts:330`); GET do JSON e o POST 403 nao mudaram. Rotas novas: POST `/api/viagens/:id/solicitar-posicao` e GET `/api/viagens/:id/solicitacoes` (`app/server/rotas-valor.ts:424`).

## Evidencias e gates

- Testes: `app/server/viagem.test.ts` cobre os sete cenarios exigidos: duas transportadoras no mesmo workspace com contatos separados, viagem com dois pedidos, envio agrupado em mensagem unica, resposta forte `chave:<44>` aplicando so na carga citada, resposta ambigua (Message-ID da viagem e `viagem:<codigo>`) em revisao sem aplicar, retry idempotente e metrica deduplicada.
- `cd app && npx tsc --noEmit`: exit 0.
- `cd app && npx vitest run server/valor.test.ts server/cobranca.test.ts server/viagem.test.ts shared --maxWorkers=1`: exit 0, 12 arquivos, 185 testes passando.
- `node scripts/repo-guard.mjs`: exit 0. `node scripts/prose-evals.mjs`: exit 0.

## Limitacoes conhecidas

- Resposta que cita duas chaves diferentes de cargas da mesma viagem diverge no matching e vai para revisao: o recorte por carga de respostas multi-referencia fica para fatia futura, junto com o tratamento de texto citado da mensagem original (uma citacao integral da mensagem agrupada traz todas as chaves e hoje cai na revisao conservadora).
- Falha SMTP da mensagem logica marca a solicitacao `pendente_envio` com o motivo; nao ha retry cego nem escalonamento automatico, o operador decide o reenvio pela rota.
- Os eventos `cobranca_enviada` das cargas voltam no corpo do POST `/api/viagens/:id/solicitar-posicao`; a propagacao SSE dessa fatia depende da costura de UI e nao foi feita aqui.
- Sem SMTP externo, contato real ou telefonia em qualquer teste: tudo sintetico em PGlite e remetente injetado.
