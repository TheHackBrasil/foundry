# Contratos do primeiro marco de mandatos

Status: implementado como recorte vertical local. Este documento não fecha a spec 0024.

## Mandato versionado

A representação canônica está em `app/shared/mandate.ts`.

Campos obrigatórios:

- `versaoSchema`, atualmente `1`.
- `objetivo` humano legível.
- `escopo` fechado com pedidos, casos, destinatários e alvos explícitos.
- `acoes` e `canais` cobertos.
- `regraDestinatarios.tipo`, atualmente somente `destinatarios_explicitos`.
- `vigencia.iniciaEm` e `vigencia.expiraEm` em ISO 8601.
- `limites.maxEfeitos`, `limites.maxTentativasPorEfeito`, `limites.tetoCustoBrl` e janela opcional.
- `parada.pararEmPrimeiroBloqueio`.

Estados: `proposto`, `ativo`, `pausado`, `revogado`, `expirado` e `concluido`. Transições inválidas e versões antigas falham no servidor. O hash SHA-256 da serialização canônica identifica a versão autorizada.

No primeiro marco, o único par executável é `solicitar_status` por `email_loopback`. O adaptador é local e persistido. Destinatários precisam usar domínios sintéticos `loopback.test` ou `example.test`.

## Decisão determinística

A função pura `avaliarMandato` está em `app/shared/mandatePolicy.ts` e recebe mandato, estado, consumo, ordem e instante. Saídas:

- `permitir`: a ordem está coberta e dentro dos limites.
- `aguardar`: vigência futura ou janela fechada, com `retomarEm` calculado deterministicamente.
- `bloquear`: estado terminal, pausa, revogação, expiração ou limite batido.
- `propor_ampliacao`: ação, canal, pedido, caso ou destinatário fora do escopo aprovado.

Escopo omitido nunca é interpretado como escopo amplo. A mesma entrada produz a mesma decisão em teste, API e executor.

## Persistência

`app/server/mandateStore.ts` cria as estruturas novas:

- `mandato_versoes`: versões imutáveis da definição.
- `mandato_estados`: projeção operacional usada para lock, estado e versão atual.
- `mandato_transicoes`: trilha append-only das decisões humanas e do executor.
- `mandato_intencoes`: intenção durável por efeito, com operação, chave de efeito, conteúdo exato, hash, estado, recibo e janela de retomada.
- `mandato_decisoes`: decisões determinísticas registradas antes do efeito ou da recusa.
- `efeitos_capturados`: mundo externo local do adaptador loopback.

A reserva acontece na inserção da intenção, sob lock da linha do mandato. `workspace_id + operacao_id` e `workspace_id + efeito_key` são únicos. Repetir a mesma operação com payload diferente é conflito. Repetir o mesmo efeito lógico recupera a intenção existente.

## Executor

`app/server/effectExecutor.ts` implementa o protocolo:

1. Replaneja a lista aprovada em ordem determinística.
2. Avalia a decisão pura antes de reservar.
3. Persiste intenção antes do efeito.
4. Revalida mandato, versão, estado, vigência, limites e janela imediatamente antes do despacho, sob lock.
5. Marca `despachando` antes de chamar o transporte.
6. Grava recibo de aceite, falha ou incerteza depois da chamada.
7. Reconcilia resultado incerto consultando o transporte. Não reenvia cegamente.
8. Recupera intenções `aguardando`, `reservada`, `despachando` e `incerto` após reload ou restart.

O loopback persiste a captura antes de retornar. Nos testes, uma falha induzida depois da captura vira `incerto`; a reconciliação encontra a captura e grava aceite sem segunda captura.

## API

Rotas em `app/server/mandateRoutes.ts`:

- `POST /api/autonomia/mandatos`: cria proposta na sessão do workspace.
- `GET /api/autonomia/mandatos`: lista projeções para reload.
- `GET /api/autonomia/mandatos/:id`: detalhe com escopo, vigência, consumo, decisões, intenções, recibos, transições e capturas.
- `POST /api/autonomia/mandatos/:id/aprovar`: exige credencial de aprovador e versão exata.
- `POST /api/autonomia/mandatos/:id/pausar`, `retomar` e `revogar`: mesma capacidade e versão exata.
- `POST /api/autonomia/mandatos/:id/ordens`: submete ordem tipada à decisão, usado em teste e auditoria.
- `POST /api/autonomia/operacoes/:operacaoId/reconciliar`: reconciliação consultiva.

O cookie identifica workspace. Ele não basta para aprovar. Aprovar, pausar, retomar e revogar exigem `OPERADOR_APROVADOR_TOKEN` por Bearer, salvo quando o backoffice local explicitamente habilita aprovação aberta para demonstração. O ator registrado é `aprovador`; a execução automática registra `executor_mandato`.

## UI

`app/web/src/components/PaginaMandatos.tsx` oferece:

- criação de proposta com escopo explícito editável;
- aprovação única com credencial;
- inspeção de estado, versão, hash, escopo, vigência, tetos, consumo e intervenções;
- acompanhamento de decisões, progresso, recibos e capturas;
- pausa, retomada e revogação;
- recuperação por polling e reload.

A UI não tem botão por efeito coberto. O clique de aprovação é a única intervenção necessária no caminho positivo. O transporte é rotulado como simulação local.

## Limites conhecidos do recorte

- A rodada usa workflow DBOS quando o operador está ativo e líder. Sem líder DBOS, o fallback local de desenvolvimento usa o mesmo executor. O workflow é de rodada curta; esperas longas ainda dependem da varredura periódica, não de suspensão DBOS por horas.
- O canal real SMTP, WhatsApp, ligação e ingestão documental não foram migrados.
- Mandatos dinâmicos por predicado e ampliação versionada ainda não existem; fora de escopo só produz proposta de ampliação registrada.
- O caso controlado usa alvos sintéticos explícitos, não seleção dinâmica da projeção operacional.
