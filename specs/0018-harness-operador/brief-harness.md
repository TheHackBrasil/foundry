# Brief · harness

Escopo: implementar a spec 0017 (harness de operações) pelas tasks de
`specs/0018-harness-operador/tasks.md`, começando pela fase 0.
Paths: os da entrada `harness` em `speckit/frentes.json`.
Base: branch `feat/0017-harness`, a partir de `ed00fd8`. O usuário pediu
o trabalho fora da `main` até a integração; o worktree `wt/harness` só
nasce se a frente precisar rodar em paralelo com outra.
Proibido: merge em main, push fora da branch, editar imutável, tocar
`.env*` real, escrever fora dos paths, credencial ou telefone real no repo.
Gate: `npm --prefix app test`, `npm --prefix app run typecheck`,
`npm --prefix app/web run typecheck` e `node scripts/repo-guard.mjs` com
exit 0.
Reporte: conclusão por task com evidência `arquivo:linha` e a saída do
gate colada no commit.

## Pendências de integração

- Os worktrees `foundry-wt-app-core`, `foundry-wt-infra` e
  `foundry-wt-operacao` continuam no disco. Os três branches estão
  integrados na `main`; remover com `git worktree remove` fica com o
  usuário.

## Spikes (T701 a T703)

Cada spike registra aqui a resposta, a fonte e o comando usado.

### T702: DBOS sobre PGlite (26/11)

Resposta: não roda. O DBOS 5.7.0 só conecta por `systemDatabaseUrl` ou por
um `Pool` do `pg` (`systemDatabasePool`, em
`app/node_modules/@dbos-inc/dbos-sdk/dist/src/dbos-executor.d.ts`), e o
PGlite não abre socket sem o `pglite-socket`, que não está nas
dependências. Os testes de fluxo usam o Postgres do
`app/docker-compose.yml`, num banco próprio (`foundry_teste_operador`, criado
pelo teste se faltar), e são pulados quando o banco não responde, então o
`npm test` continua passando sem Docker.

Versões: `@dbos-inc/dbos-sdk` 5.7.0, Postgres 17.12 (imagem
`postgres:17-alpine`), Node 22.19.0.

Estado do DBOS: schema `dbos` no mesmo Postgres do app
(`systemDatabaseSchemaName: 'dbos'`). O launch criou 14 tabelas (entre elas
`workflow_status`, `operation_outputs`, `notifications`) sem tocar o schema
`public`. O checkpoint do passo transacional fica em
`dbos.transaction_completion`, criado pela fonte de dados do ledger.

Versão do app: o DBOS só recupera fluxo pendente da mesma
`applicationVersion`; sem valor, ele calcula um hash do código e um deploy
novo deixa os fluxos antigos órfãos. O operador exige `OPERADOR_VERSAO` e não
sobe sem ela.

Comandos:

```bash
docker compose -f app/docker-compose.yml up -d
cd app
npx vitest run operador/db-dbos.test.ts operador/index.test.ts operador/fluxo/caso.test.ts
# sem banco, as suítes com Postgres aparecem como puladas:
DATABASE_URL=postgres://x:x@localhost:5999/x npx vitest run operador
```

Consequências no código (T723 a T725):

- O SDK 5.7 tira as transações do núcleo e as põe em fontes de dados
  (`@dbos-inc/dbos-sdk/datasource`). O pacote pronto para `pg` não está nas
  dependências, então `app/operador/db-dbos.ts` implementa o contrato público
  `DataSourceTransactionHandler`: evento e checkpoint na mesma transação,
  replay do checkpoint depois de queda e conferência de dono do fluxo antes
  do COMMIT.
- O `contato_iniciado` é gravado com commit próprio dentro do passo do
  efeito, logo antes da chamada ao fornecedor, porque precisa estar no banco
  antes do efeito. Passo que roda de novo e acha a intenção já gravada
  consulta o fornecedor pela chave em vez de reenviar.
- Recusa definitiva do fornecedor (`contato_falhou`) sobe de degrau como
  prazo vencido; falha ambígua sem resposta na consulta (`contato_incerto`)
  devolve o caso ao analista.
- Duas instâncias no mesmo processo não sobem o DBOS (singleton): o teste
  de liderança usa um lançador falso sobre o lock real do Postgres, e o
  lançador real sobe uma vez no teste do Fastify.

## Contas (T709)

- [ ] Anthropic
- [ ] Fluke, plano Início com número
- [ ] Telnyx, número +55 (CNPJ e comprovante de endereço)
- [ ] Meta, Cloud API de WhatsApp, só se o T703 pedir

## Decisões da frente

- DF-1 (26/11, T707): `OPERADOR_APROVACAO_VALIDADE_MIN=30` e janela no formato `OPERADOR_JANELA=8-18`; a spec não fixava os valores.
- DF-2 (26/11, T720): a declaração tem três estados na escada: `em_revisao` pausa a escada (RF18); `aceita` sem fechar o caso reinicia o prazo do degrau; o prazo da ligação conta a partir do fim da chamada (`decorridoMs: null` enquanto o contato não saiu).
- DF-3 (26/11, T721): as regras de contato (`manual` e `naoContatarIa`) valem também para o e-mail (RF8, invariante 4); lista de destinos, janela e tentativas valem só para WhatsApp e ligação; orçamento para os três canais; sem feriados, dia útil é de segunda a sexta; a janela inclui o início e exclui o fim; chegar no teto exato é permitido.
- DF-4 (26/11, T711): sem `caso_id` (T705), cada caso de pendência aberto tem direito a uma cobrança, vinculada por tempo (nascida em `abertoEm` ou depois); por isso `criada_em` passou a vir do relógio do app. Pedido entregue ou cancelado não gera cobrança até a T716 fechar o caso pela regra do RF5.
- DF-5 (26/11, T708): `testTimeout` de 20 s no `vitest.config.ts`. Testes com PGlite e socket real já rodavam perto dos 5 s isolados e estouravam por tempo com a suíte inteira em paralelo; isolados, passam antes e depois das mudanças.
- DF-6 (27/11, T760): a ligação sai pela Retell (Claude Haiku 5.5 no cérebro, voz Cartesia em pt-BR) com número próprio da Telnyx ligado por tronco SIP, porque o número comprado dentro da Retell não liga para o Brasil. Enquanto a Telnyx analisa o número brasileiro, sai de um número dos EUA.
- DF-7 (27/11, RF18): a resposta de e-mail à cobrança passa pelo mesmo schema da declaração no Claude Haiku (`extrairDeclaracaoEmail`); o teto por falta de DKIM continua no pipeline. O LLM antigo fica só como reserva sem `ANTHROPIC_API_KEY`.
- DF-8 (27/11): backoffice em `/#/admin`, com a senha `OPERADOR_APROVADOR_TOKEN`, guarda no banco (`operador_config`) os números que a IA pode contatar, a aprovação sem senha da demo e os prazos, limites e horário de contato. O banco vale por cima do env, e o ajuste vale para casos acionados depois de salvar.
- DF-9 (27/11): na demo pública `OPERADOR_WORKSPACES=*` habilita toda sessão menos a seed. `WORKSPACE_LOCAL` junta os navegadores do PC numa sessão só, e vale apenas para conexão local direta, nunca pelo túnel.
- DF-10 (27/11, RF17): o servidor registra o próprio webhook no agente da Retell ao subir (`URL_PUBLICA`); no PC, `npm run tunel` faz o mesmo com o túnel da Cloudflare. Cada ambiente usa o próprio agente.
- DF-11 (27/11, T762): o operador espera a `ligacao_concluida` antes de encerrar a escada, com limite de 30 minutos se o aviso não chegar. A consulta por chave na Retell devolve desconhecido, e o fluxo leva o caso ao analista.
- DF-12 (27/11, T762): o CDN da Retell serve a gravação como `binary/octet-stream`; o download aceita esse tipo só do host da Retell e confere os primeiros bytes de áudio antes de guardar.
- DF-13 (28/11, spec 0019): o nível de autonomia é 0, 1 ou 2 (`OPERADOR_NIVEL_AUTONOMIA`, padrão 2, ajustável no banco pelo backoffice e valendo para casos acionados depois de salvar). Em qualquer nível ficam com uma pessoa: compromisso, alerta e número fora da lista.
- DF-14 (28/11): a bancada achou um bug real. Resposta na mesma conversa da cobrança, mas citando outra nota, era gravada sem revisão; agora ela vai para a Revisão com o motivo `cita_outra_nota`.
- DF-15 (28/11, 0020 RF1): a varredura proativa abre `pendencia_aberta` quando a previsão entra nas próximas `OPERADOR_VARREDURA_HORAS` (padrão 24, 0 desliga) sem status de entrega, e o operador assume. Só uma pendência por pedido.
- DF-16 (28/11, 0020 RF3): e-mail espontâneo de endereço da agenda, sem cobrança casada, que cita a chave ou o número da nota segue o caminho da resposta à cobrança. Se aponta para mais de um pedido, não casa com nenhum.
- DF-17 (28/11, 0020 RF6): o Assistente IA ganhou `consultar_operador` (o que o operador fez, com o motivo de cada decisão) e `acionar_operador`, que passa pela mesma rota e política do botão da Operação.
- DF-18 (28/11, 0020 RF4 e RF7, 0019 RF11): os avisos ao analista usam `OPERADOR_EMAIL_ANALISTA` e `OPERADOR_HORA_RESUMO` (18h por padrão, fuso de Brasília), ambos ajustáveis no banco pelo cartão "Avisos ao analista" do backoffice; e-mail vazio desliga.
- DF-19 (28/11, T040 a T042): a bancada roda seis cenários da transportadora simulada com Claude real (Opus decide, Haiku extrai) contra um gabarito e falha com exit 1 fora do gate de 70% de resolução sem humano e 5% de resolução errada. Rodada de entrega: 100% e 0%, custo médio estimado de R$ 0,76 por caso.
- DF-20 (28/11): WhatsApp ficou fora desta entrega porque depende do app da Meta; a escada pula o degrau e registra o motivo, como na T798.
- DF-21 (28/11, T090): `.op-painel-op-abrir` ganhou o antecessor `.op-painel-op` porque `main.tsx` importa `styles.css` depois de `App.tsx`, e o `.botao-sutil` ganhava o empate de especificidade; o botão media 36px em vez dos 44px pretendidos.
- DF-22 (28/11, spec 0021, T140/T141): o canal `portal` usa `playwright-core` sobre o Chrome já instalado no host (`channel: 'chrome'`, fallback de `executablePath`), sem download de navegador: pacote normal em `package.json`, mas a ausência do Chrome é indisponibilidade do canal, não erro de boot. `OPERADOR_PORTAL_ATIVO=0` desliga inteiro; o host só abre dentro do allowlist (agenda canal `portal` + `OPERADOR_PORTAL_HOSTS` + localhost).
- DF-23 (28/11, T142): `portal` entra na escada como degrau bônus antes de `escada_esgotada`: falhar, ele devolve o caso ao degrau inicial em vez de encerrar. Preferência aprovada em `preferenciasTransportadora.canalInicial` vira o primeiro degrau para aquela transportadora.
- DF-24 (28/11, T122/T123): sugestão de política é projeção, não evento: `GET /api/operador/sugestoes` computa pendentes da memória semântica (3+ tentativas sem resposta num canal com outro respondendo, ou 80% das respostas numa faixa de horário) e `POST /api/operador/sugestoes/decidir` grava a decisão em `operador_config.ajustes.sugestoesDecididas`; aprovar aplica o ajuste em `preferenciasTransportadora`. Nada se auto-aplica: sempre exige o analista.
- DF-25 (28/11, T130 a T132): a visão descreve, quem confere é o determinístico. `documento_lido` guarda o que o Claude leu do canhoto (assinatura, data, recebedor, ressalva) e `entrega_conferida` cruza data e ressalva com a declaração do caso: igual sobe um degrau de confiança, diferente vai à Revisão com `documento_diverge`. Heurística de entrada documentada em `pipeline.ts` (marca de canhoto no nome ou caso de entrega aberto).
- DF-26 (28/11, T116): as notificações do navegador ficam num `EventSource` próprio do painel e só disparam com a aba escondida (`document.hidden`), pedidas uma vez por gesto do usuário. Sem permissão ou sem suporte, nada muda.
- DF-27 (28/11, frente E): o roteiro da ligação ganhou versão 3 com triagem por ramal, URA via `pressionar_tecla`, resposta honesta a pergunta inesperada (nunca finge ser humano) e caixa postal que desliga sem recado. A classificação de fim de chamada é determinística (`sinais.ts`): `disconnection_reason`, `call_analysis`, regexes de transcrição e duração curta sem fala, em `sinais` no payload do `ligacao_concluida` junto com `uraOpcao` e `promessaDeHorario` para a memória aprender.
- DF-28 (28/11, frente F): webhooks de entrada respondem 503 sem `OPERADOR_WEBHOOK_TOKEN`; o token é por workspace (`<workspaceId>:<segredo>` em lista), conferido em tempo constante, e corpo sem token nem é parseado (escopo com parser `*` cru). SMS entra como `resposta_classificada` canal `sms`; declaração de portal sempre vai à Revisão (`canal_sem_assinatura`, `pedido_desconhecido` ou `identidade_conflitante`), nunca grava direto.
- DF-29 (28/11, integração): `app.register` de `registrarWebhooksEntrada` precisa ser `await`ado dentro do `buildServer`: disparado com `void`, a corrida com `app.ready()` deixava injeções de teste pendentes e estourava o timeout de 20 s do `endurecimento.test.ts`. Bug achado pelo gate, não por leitura.
- DF-30 (28/11, T152): bancada da entrega com 9 cenários: 83,3% de resolução sem humano e 0% errada (gate de 70%/5%), custo médio estimado R$ 1,03 por caso e R$ 0,12 por resolução. `portal_only` resolveu só pelo portal simulado (`leitura_portal`). `atraso_cascata` escalou: depois de duas promessas quebradas o operador subiu para ligação, a persona não atende e ele devolveu ao analista. Desfecho defensável, mas o gabarito esperava `declaracao`; persistir no canal que responde ficou como melhoria registrada.
- DF-31 (28/11, T110): o `canal`/`mensagem` do `acionar_operador` valida e viaja na assinatura da porta, mas o fluxo ainda não consome a dica por caso: `EntradaFluxoCaso` não tem campo para ela. O assistente que pede "liga agora" hoje depende da autonomia decidir o canal. Melhoria registrada no BACKLOG junto com `caixa_postal` virar motivo de trocar de canal mais cedo e a `pessoa` do roteiro ganhar UI de ajuste.
- DF-32 (28/11, frente A): `agendar_retorno_operador` agenda em memória (`setTimeout` com `unref`, limite de ~23 dias): um restart perde o timer e o `mandato` na linha do tempo deixa a intenção registrada. Agenda durável ficou como item de fila.
- DF-33 (28/11): o dia do operador ganha a camada "anticipation" (padrão stories da Origin, mesmo formato da spec 0016): `BriefingOperador` é um overlay que abre sozinho uma vez por dia quando `briefingTemConteudo` (trabalho ou escalada), chaveado por `localStorage` na data da operação; o compositor `comporSlidesBriefing` é determinístico sobre o `ResumoOperador` (capa, atividade, para_voce navegável ao caso, decisões narradas, resolução com custo e CTA para o assistente). O overlay renderiza fora do `<details>` do painel: dentro, o acordeão fechado o escondia (achado na conferência ao vivo).

## Acessibilidade (T090, 28/11)

Conferência manual da linha do tempo nova, do painel "Operador hoje" e do
backoffice novo, no código e no navegador (vite 5173, servidor 3000 e
Postgres do `docker-compose.yml`, dados reais da seed):

- Contraste: o texto novo usa só tokens da casa. Piores casos calculados:
  `--text2` sobre `--surface` ≈ 5,9:1 no claro e ≈ 7,8:1 no escuro;
  `--warn` da pílula ≈ 5,9:1 e ≈ 9,3:1. Todos acima de 4,5:1.
- Foco e teclado: acordeões são `details`/`summary` nativos, abrem por
  teclado (verificado: Enter abriu o painel e o anel `:focus-visible` de
  2px apareceu). Rádios reais dentro de `label` com `role="radiogroup"`,
  inputs com `htmlFor`/`id` e ajuda por `aria-describedby`. Botões
  `<button type="button">` com alvo de 44px depois da correção do DF-21.
- Movimento reduzido: nenhuma animação nova no diff; o `scrollIntoView`
  do "Abrir caso" lê `prefers-reduced-motion` e usa `auto`.
- Texto alternativo: nenhuma imagem nem ícone novo; a UI nova é só texto.
- Achado e correção: o `min-height: 44px` de `.op-painel-op-abrir` não
  se aplicava (DF-21); verificado 44px computado após a correção.
