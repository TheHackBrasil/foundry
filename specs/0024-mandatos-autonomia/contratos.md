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

O escopo autoriza a tupla exata `(pedidoId, casoId, destinatario)` registrada em `escopo.alvos`, não os três campos de forma independente: combinação cruzada de valores individualmente declarados produz `propor_ampliacao` com motivo `combinacao_fora_do_escopo` e zero efeito. Escopo omitido nunca é interpretado como escopo amplo. A mesma entrada produz a mesma decisão em teste, API e executor.

O kill switch do operador (`operador_controle`) entra na decisão: acionado no global produz bloqueio com motivo `kill_switch_global`; acionado para o workspace produz `kill_switch_workspace`. O executor lê a chave na fronteira de decisão e na revalidação imediata antes de cada despacho, e a pausa por kill switch é transitória como a pausa humana.

O custo que vale na decisão e na reserva é o da tabela autoritativa do servidor por ação e canal (`custoAutoritativoBrl`), nunca o valor declarado pelo cliente. A rota de ordens recusa com `custo_divergente` qualquer custo informado que difira do autoritativo; custo omitido ou igual ao da tabela segue normalmente.

## Persistência

`app/server/mandateStore.ts` cria as estruturas novas:

- `mandato_versoes`: versões imutáveis da definição.
- `mandato_estados`: projeção operacional usada para lock, estado e versão atual.
- `mandato_transicoes`: trilha append-only das decisões humanas e do executor.
- `mandato_intencoes`: intenção durável por efeito, com operação, chave de efeito, conteúdo exato, hash, estado, recibo e janela de retomada.
- `mandato_decisoes`: decisões determinísticas registradas antes do efeito ou da recusa.
- `efeitos_capturados`: mundo externo local do adaptador loopback.

A reserva acontece na inserção da intenção, sob lock da linha do mandato. `workspace_id + operacao_id` é único absoluto. `workspace_id + efeito_key` é único apenas entre intenções vivas (índice parcial sobre `aguardando`, `reservada`, `despachando`, `incerto` e `aceito`): intenção `cancelado`, `falhou` ou `bloqueado` terminou sem efeito e nunca impede um mandato novo de executar o mesmo efeito lógico. Repetir a mesma operação com payload diferente é conflito.

A deduplicação só vale para efeito realmente vivo ou aceito. Quando outra intenção viva cobre o efeito canônico, o executor não cria segundo transporte e grava vínculo auditável em `mandato_efeitos_vinculados` no mandato solicitante, com a decisão de dedupe em `mandato_decisoes`. O vínculo é histórico: a cobertura só conta na conclusão enquanto a intenção de origem permanece aceita; origem terminada sem efeito faz o replanejamento executar de verdade.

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
- `POST /api/autonomia/mandatos/:id/ordens`: submete ordem tipada à decisão, usado em teste e auditoria. A fronteira de modo da aprovação vale igualmente aqui: sem líder durável e sem `MANDATOS_FALLBACK_LOCAL=1`, a rota recusa com HTTP 503 e motivo `sem_executor` antes de qualquer intenção, com zero efeito; réplica não líder nunca executa por este caminho.
- `POST /api/autonomia/operacoes/:operacaoId/reconciliar`: reconciliação consultiva.

O cookie identifica workspace. Ele não basta para aprovar. Aprovar, pausar, retomar e revogar exigem `OPERADOR_APROVADOR_TOKEN` por Bearer sempre, em qualquer modo, inclusive demonstração local: a chave `aprovacao_aberta` do backoffice vale apenas para os planos antigos do operador e não se aplica a mandatos. O ator registrado é `aprovador`; a execução automática registra `executor_mandato`.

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

- A rodada usa workflow DBOS quando o operador está ativo e líder. Sem líder DBOS, o fallback local usa o mesmo executor somente quando `MANDATOS_FALLBACK_LOCAL=1` está explicitamente configurado, modo degradado de desenvolvimento/teste sinalizado no detalhe do mandato (`modoExecucao`) e na UI; sem a chave, nenhum efeito sai por réplica ou instancia improvisada. O workflow é de rodada curta; esperas longas ainda dependem da varredura periódica, não de suspensão DBOS por horas.
- A pausa humana ou por kill switch recua a intenção ainda não iniciada para `aguardando` sem perda de trabalho; a retomada dispara recuperação mais replanejamento completo. Revogação, expiração e limite batido seguem terminais e cancelam a intenção não iniciada com zero efeito.
- O canal real SMTP, WhatsApp, ligação e ingestão documental não foram migrados.
- Mandatos dinâmicos por predicado e ampliação versionada ainda não existem; fora de escopo só produz proposta de ampliação registrada.
- O caso controlado usa alvos sintéticos explícitos, não seleção dinâmica da projeção operacional.

## Aditamento M2: ponte `/api/notificar` sob mandato em loopback (2026-11-29)

Aditamento datado que preserva o histórico acima e registra a segunda fatia implementada.

### Identidade de efeito v2

- A chave canônica do efeito passa a incluir o episódio explícito: `sha256(pedidoId:casoId:acao:canal:destinatario:episodio)`. A tentativa fica fora da chave; o payload nunca entra na chave. Payload divergente para efeito vivo é conflito por operação, nunca dedupe silencioso. Como o conteúdo mandatado é template determinístico puro da ordem, payload divergente para a mesma chave é impossível por construção nesta fatia.
- O episódio é campo opcional do alvo autorizado e da ordem (`episodio`, charset `[A-Za-z0-9._-]{1,64}`). Ausente dos dois lados significa episódio único implícito. A tupla exata de escopo passa a incluir o episódio: alvo com episódio divergente do autorizado é ampliação com zero efeito.
- A operação determinística passa a ser `op_hash(mandatoId:efeitoKey:tentativaEfetiva)`. Repetição da mesma submissão com efeito vivo cai na mesma operação e responde `repetida`. Terminal sem efeito (`falhou`, `bloqueado`, `cancelado`) numera tentativa nova até `maxTentativasPorEfeito`; além do teto a decisão é `bloquear` com motivo `limite_tentativas`. Estado `incerto` é vivo e nunca tenta de novo sozinho.
- Migração explícita v1 para v2: `ALTER TABLE mandato_intencoes ADD COLUMN IF NOT EXISTS episodio TEXT NOT NULL DEFAULT ''`. O marco é local e controlado, sem produção; dados de demonstração anteriores não se deduplicam com ordens novas.

### Contabilidade de reserva

- `aguardando`/`reservada` reservam; `despachando`/`incerto` retêm conservadoramente; `aceito` consome; `falhou`/`bloqueado`/`cancelado` antes de efeito liberam. `usoDoMandato` conta somente os cinco estados vivos. Adaptador indisponível antes da chamada é falha sem efeito e libera. Exceção depois de possível transporte é `incerto` e nunca vira retry automático.

### Pré-condições operacionais por porta

- O executor aceita a porta injetável `precondicoes(ordem, workspaceId)`, avaliada na decisão inicial e na revalidação imediata antes do despacho. Retorno não nulo vira `bloquear` com motivo `precondicao_operacional`, terminal com zero efeito. Sem injeção vale a validação sintética da decisão de escopo; a fiação de `/api/notificar` injeta a verificação de domínio sintético como defesa em profundidade.

### Modo mandatado em `/api/notificar`

- O corpo com objeto `mandato` completo (`id`, `versao`, `casoId`, `destinatario`, `episodio` opcional) ativa o modo mandatado, restrito a `solicitar_status` + `email_loopback` + destinatário sintético + `parte` igual a `transportadora`. A rota chama `EffectExecutorMandato.processarOrdem` e nunca `notificarTarefa`; nenhum evento legado `notificacao_intencao`/`notificacao` é gravado nesse modo.
- `mensagem` editada no modo mandatado é recusada com HTTP 422 `mensagem_proibida_modo_mandato`, zero intenção e zero efeito; a edição humana permanece somente no fluxo legado (RF10 aberto). Mandato parcial, `parte` divergente ou destinatário fora dos domínios sintéticos é recusado com HTTP 400 sem fallback silencioso. Mandato inexistente recebe 404; versão divergente recebe 409; mandato proposto ou fora de escopo segue a decisão pura sem criar intenção legada. Em `sem_executor` a recusa é HTTP 503 antes de qualquer validação de domínio, intenção ou efeito.
- O modo legado sem objeto `mandato` permanece inalterado como autorização manual transitória sob RF16, fora da cobertura de autonomia.
- `/api/notificar/revogar` continua apenas no fluxo legado; pausa e revogação de intenções de mandato seguem as rotas de mandato com credencial.

### Errata e refinamentos da revisão M2 (2026-11-29)

Errata datada da revisão independente, corrigindo o aditamento sem reescrever o histórico.

- **Tentativas contam por mandato**: `maxTentativasPorEfeito` limita as tentativas que o próprio mandato fez do efeito. Terminal sem efeito de um mandato nunca consome o teto de outro mandato que cubra o mesmo episódio. O dedupe por efeito vivo continua global no workspace, porque a proteção contra transporte duplo independe de quem pediu.
- **Ordem explícita das fronteiras de decisão**: (1) ampliação de escopo vale mais que tudo; (2) bloqueio duro (revogação, pausa, kill switch, ordem inválida, pré-condição) domina dedupe; (3) dedupe de cobertura factual precede limites de reserva (`limite_efeitos`, `limite_custo`, `limite_tentativas`), porque vínculo não consome custo nem efeito novo; (4) sem efeito vivo, os limites bloqueiam normalmente.
- **Falha definitiva tipada**: o adaptador sinaliza recusa definitiva antes de qualquer transporte com `FalhaDefinitivaAdapter` (ou marca `definitivaAntesDoTransporte`). O executor finaliza como `falhou` sem efeito, libera reserva e permite a tentativa numerada seguinte dentro do teto. Qualquer outra exceção depois de possível transporte permanece `incerto` e nunca é retentada automaticamente.
- **`operacaoId` não existe no modo mandatado**: a operação é sempre determinística `op_hash(mandatoId:efeitoKey:tentativaEfetiva)`. Corpo mandatado com `operacaoId` é recusado com HTTP 400 `operacao_proibida_modo_mandato`, sem fallback silencioso.
- **Corpos mistos recusados**: `acao` ou `canal` divergentes do par executável (`solicitar_status`/`email_loopback`) são recusados com HTTP 400 explícito em vez de ignorados; valores redundantes idênticos ao par são aceitos como no-op.
- **`sem_executor` precede toda validação de domínio**: no modo mandatado a fronteira de modo é a primeira verificação do handler, antes de estrutura do mandato, mensagem, parte, destinatário ou qualquer outra validação. Qualquer corpo mandatado recebe 503 sem intenção nem efeito quando não há executor.
- **`episodio` na rota de ordens**: `/api/autonomia/mandatos/:id/ordens` valida o charset e preserva o episódio na ordem; episódio inválido é recusa explícita `episodio_invalido`, nunca descarte silencioso.
- **Projeção de efeitos**: `listarEfeitos` projeta uma linha por captura física mesmo quando várias tentativas numeradas compartilham a mesma chave de efeito.
