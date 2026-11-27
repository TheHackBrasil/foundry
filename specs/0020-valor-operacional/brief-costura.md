# Brief · valor-costura

Escopo: costurar domínio, servidor e harness depois da primeira integração da spec 0020. Esta frente existe para evitar que servidor e harness evoluam contratos em paralelo. Não implementa UI.

Paths que esta frente pode escrever:

- `app/shared/`
- `app/server/`
- `app/operador/`
- `app/harness/`
- `app/package.json`
- `app/package-lock.json`
- `app/tsconfig.json`
- `app/vitest.config.ts`
- `app/.env.example`
- `specs/0020-valor-operacional/brief-costura.md`

Base: branch criada a partir do HEAD integrado de `integra/forseti-valor` depois das três primeiras frentes.

Proibido: merge em `main`, push, editar fora dos paths, editar imutáveis, contato externo, envio real, telefonia real, SMTP externo, deploy, apagar histórico ou usar banco de produção. Bancos de teste devem ser locais e descartáveis.

Skills a carregar antes de implementar: `typescript-clean-code`, `supabase-postgres-best-practices`, `antislop`, `humanizer`, `better-writing`, `playwright-best-practices` somente se houver fluxo browser. Registrar o motivo quando uma skill não se aplicar.

Modelo: SWE-2.1 Max, herdado pelo perfil interno da sessão. Não usar perfis personalizados com modelo fixado em SWE-2 Max.

## Achados de integração a corrigir

1. Harness usa namespace `demo-<slug>-<hash>-g<N>` e domínio usa prefixo `demo:`. Definir um formato canônico compatível com a harness já entregue, sem deixar bypass de política. Recomendação: `demo-`, com validação estrita e geração server-side.
2. `enviarCobranca` bloqueia namespace demo, mas a demonstração local precisa usar sink SMTP loopback explícito. Permitir somente transporte local injetado e continuar bloqueando SMTP de ambiente ou host não loopback.
3. `enviarCobranca` re-resolve a agenda legada e pode sobrescrever contato/destinatário da transportadora vinculada. Preservar prioridade do contato específico da transportadora. Teste com duas transportadoras no mesmo workspace.
4. Servidor ainda não aceita namespace demo como sessão porque o cookie é UUID-only. Criar fluxo explícito server-side; não aceitar namespace arbitrário forjado pelo cliente sem criação pelo servidor.
5. Harness `--upload` está bloqueado porque a fronteira server-side não existe. Destravar apenas se o fluxo real estiver implementado e testado.

## Contrato server-side da demo para a UI

Implementar ou ajustar com este formato exato, salvo errata registrada no brief antes da UI integrar:

- `POST /api/demo/sessoes` cria sessão de demonstração, grava cookie do workspace demo e responde `{ namespace, rotulo, quota, estado }`.
- `POST /api/demo/cenarios` cria cenário sintético no namespace da sessão e responde `{ estado, proximaAcao }`.
- `GET /api/demo/cenario` responde `{ estado, proximaAcao, passos }` ou 404 quando não houver cenário.
- `POST /api/demo/cenario/avancar` executa somente a próxima ação e responde `{ estado, proximaAcao, passo }`.
- `POST /api/demo/reset` cria nova geração sem apagar eventos antigos e responde `{ namespace, estado }`.
- Todo payload inclui `sintetico: true` e rótulo legível de dado sintético.
- Relógio acelerado é declarado em campo próprio, nunca como tempo real medido.
- Nenhuma rota de demo chama adaptador real externo. Mesmo com `OPERADOR_WORKSPACES=*`, e-mail, WhatsApp, telefonia, webhook e notificações reais ficam bloqueados ou confinados a loopback local explícito.

## Entregas obrigatórias

1. Namespace canônico único em shared, harness e servidor, com teste de wildcard e teste de namespace forjado.
2. Sessão/cenário/avanço/reset da demo server-side, isolados por namespace, com quota e sem efeito externo real.
3. Cenário com cobrança, resposta insuficiente, retorno prometido, revisão e conclusão usando parsers/pipeline/projeções reais sempre que tecnicamente possível.
4. Primeiro uso real local passa pelo servidor integrado: upload, pedido, transportadora/contato, revisão de ambiguidade, primeira exceção e continuação posterior.
5. Contato correto da transportadora vinculada em criação e envio de cobrança, com duas transportadoras no mesmo workspace.
6. Dossiê compartilhado segue somente leitura; testar escrita, contestação e vazamento de contato/segredo.
7. Métricas separam real, seed e demonstração mesmo quando a sessão atual é demo.
8. Atualizar testes da harness que caracterizam comportamento legado para a semântica nova da spec.

## Gates da frente

- `cd app && npx tsc --noEmit` exit 0.
- `cd app && npx vitest run shared server operador --maxWorkers=1` exit 0.
- `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1` exit 0, ou limitação exata com evidência.
- `cd app && timeout 45s npx tsx harness/harness.ts --demo-interativa --seed costura --relatorio /tmp/valor-costura-demo.jsonl` exit 0.
- `cd app && timeout 45s npx tsx harness/harness.ts --primeiro-uso --relatorio /tmp/valor-costura-primeiro.jsonl` exit 0.
- `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` exit 0.

## Reporte

Concluir com evidência `arquivo:linha`, exit codes reais, limitações e decisões. Não declarar ponta a ponta se a UI ou browser ainda não foram costurados.

## Decisões da frente

### D-costura-1, 2026-11-27

O namespace canônico é `demo-<slug>-<hash>-g<N>`, com prefixo `demo-` e validação estrita em `app/shared/namespaces.ts:5` e `app/shared/namespaces.ts:56`. Qualquer nome com prefixo `demo-`, mesmo malformado, fica fora de adaptadores reais; só namespaces válidos podem virar sessão server-side. Essa escolha corrige a divergência com o antigo `demo:` sem abrir bypass de política.

### D-costura-2, 2026-11-27

Sessões demo nascem só pelo servidor. O cookie `foundry_ws` com nome demo vale depois de duas checagens: formato canônico e registro persistido em `demo_sessoes` (`app/server/index.ts:334`). Um nome bem formado, mas nunca criado pelo servidor, cai num workspace UUID novo e as rotas `/api/demo/*` respondem 403. Evidência de teste: `app/server/demo.test.ts:137`.

### D-costura-3, 2026-11-27

O reset é append-only. Ele cria `g<N+1>`, grava `substituido_por` na geração anterior e troca o cookie. Eventos do namespace antigo permanecem no ledger (`app/server/demo-store.ts:121`, `app/server/demo.ts:154`). O teste confirma que a trilha antiga continua legível (`app/server/demo.test.ts:118`).

### D-costura-4, 2026-11-27

Workspace demo não lê SMTP do ambiente. Envio só passa quando remetente e transporte são injetados juntos e o host é `127.0.0.1`, `::1` ou `[::1]` (`app/server/cobranca.ts:153`, `app/server/cobranca.ts:168`). `localhost` fica fora da lista porque depende de resolução de nome. Essa restrição é deliberada e testada em `app/server/cobranca.test.ts:213`.

### D-costura-5, 2026-11-27

Quando o CT-e vincula uma transportadora, só a agenda dessa transportadora participa da cobrança. A agenda legada por parte não completa e não sobrescreve esse destinatário, tanto na criação quanto na re-resolução de envio (`app/server/cobranca.ts:39`, `app/server/cobranca.ts:61`, `app/server/cobranca.ts:191`). Sem e-mail nessa transportadora, a cobrança fica `pendente_envio` com motivo visível; não há fallback para outra transportadora. O teste com duas transportadoras está em `app/server/cobranca.test.ts:177`.

### D-costura-6, 2026-11-27

`--upload` segue bloqueado na CLI (`app/harness/harness.ts:176`). Esse caminho solto de `.eml` não provaria o ciclo de cobrança e poderia sugerir SMTP ambiental. O primeiro uso real faz upload pela API integrada e a demo guiada usa `/api/demo`; esses dois caminhos cobrem a necessidade sem destravar um atalho ambíguo.

### D-costura-7, 2026-11-27

O primeiro uso local agora começa com `POST /api/demo/sessoes` e faz upload dentro do namespace demo emitido pelo servidor (`app/harness/primeiro-uso.ts:94`, `app/harness/primeiro-uso.ts:158`). Os arquivos são sintéticos e locais, mas passam pelo pipeline HTTP real. `workspaceIsolado` só é verdadeiro quando o cookie corresponde ao namespace demo validado (`app/harness/primeiro-uso.ts:213`).

## Relatório da frente

### O que foi implementado

- Namespace canônico compartilhado em `app/shared/namespaces.ts:5`, com geração determinística por seed e entropia opcional em `app/shared/namespaces.ts:35`. `namespaceResetado` incrementa a geração em `app/shared/namespaces.ts:80` e `origemWorkspace` separa real, seed, demonstração e desconhecida em `app/shared/namespaces.ts:94`.
- Persistência server-side em `demo_sessoes`, com DDL aditiva, restrição de formato, quota e transação de reset em `app/server/demo-store.ts:13`, `app/server/demo-store.ts:101` e `app/server/demo-store.ts:121`.
- Serviço demo com mutex por namespace, sink SMTP loopback compartilhado e quota em `app/server/demo.ts:69`. A criação usa entropia server-side para impedir que duas visitas com a mesma seed dividam estado (`app/server/demo.ts:96`).
- Rotas registradas em `app/server/index.ts:952`. O hook de sessão honra cookie demo somente se ele existir no registro do servidor (`app/server/index.ts:334`).
- Cenário interativo com cobrança, resposta insuficiente, retorno prometido, revisão e conclusão em `app/harness/demo-interativa.ts:97`. O envelope SMTP é achado pelo Message-ID da cobrança, não pela última mensagem do sink, evitando mistura entre sessões (`app/harness/demo-interativa.ts:168`).
- Relógio acelerado em campo próprio, com `tempoRealMedido:false` e rótulo explícito. O passo de retorno mostra esse campo na prova da CLI.
- Primeiro uso real por HTTP loopback em `app/harness/primeiro-uso.ts:153`: cria sessão demo, sobe NF-e por `/api/ingest`, consulta pedido, cadastra contato manual, manda CT-e órfão para revisão, descarta a ambiguidade, ingere CT-e referenciado, abre divergência e reingere a NF-e sem duplicar eventos.
- Dossiê compartilhado filtra payload sensível e chaves aninhadas com token, segredo, senha ou authorization (`app/shared/dossie.ts:36`, `app/shared/dossie.ts:51`). O teste cobre escrita, contestação indevida, vazamento de contato e segredo (`app/server/valor.test.ts:105`).
- Métricas mantêm origem separada e passam a incluir demonstração quando a sessão atual é demo (`app/server/rotas-valor.ts:417`, `app/server/rotas-valor.ts:439`). Testes: composição em `app/server/valor.test.ts:171` e sessão demo em `app/server/demo.test.ts:108`.
- Entrega declarada sem comprovante não fecha pendência física. A caracterização em PGlite está em `app/harness/integracao.test.ts:336`.

### Contrato final das rotas de demo

- `POST /api/demo/sessoes`: cria sessão, grava cookie e responde `namespace`, `rotulo`, `quota`, `estado` e `sintetico:true` (`app/server/demo.ts:210`).
- `POST /api/demo/cenarios`: cria o cenário e responde `estado`, `proximaAcao` e `sintetico:true` (`app/server/demo.ts:217`).
- `GET /api/demo/cenario`: responde `estado`, `proximaAcao`, `passos` e `sintetico:true`; sem cenário, responde 404 (`app/server/demo.ts:223`).
- `POST /api/demo/cenario/avancar`: executa uma única ação e responde `estado`, `proximaAcao`, `passo` e `sintetico:true` (`app/server/demo.ts:230`).
- `POST /api/demo/reset`: cria geração nova, troca cookie e responde `namespace`, `estado`, `quota` e `sintetico:true` (`app/server/demo.ts:245`).
- Passos e estado carregam `rotulo` igual a `dado sintetico de demonstracao`. O relógio tem campo próprio e nunca é apresentado como tempo real medido.
- Nenhuma rota chama adaptador externo real. O único transporte de e-mail aceito no cenário é o sink SMTP em loopback injetado pelo servidor.

### Cobertura e evidências

- `app/server/demo.test.ts:28`: ciclo completo da API, 404 inicial, cinco passos únicos, contrato de relógio, métricas em sessão demo, reset append-only e segunda tentativa de reset com 409.
- `app/server/demo.test.ts:137`: seed inválida, unicidade por entropia server-side e cookie forjado sem autorização.
- `app/server/cobranca.test.ts:177`: duas transportadoras no mesmo workspace conservam destinatários independentes na criação e no envio.
- `app/server/cobranca.test.ts:213`: demo rejeita SMTP de ambiente, ausência de injeção, host externo e `localhost`; aceita só injeção loopback explícita.
- `app/harness/namespace-demo.test.ts`: validação estrita, quota, reset e bloqueio de adaptador real com wildcard, incluindo nome malformado com prefixo demo.
- `app/harness/primeiro-uso.test.ts`: fluxo real local dentro de namespace demo server-side.
- `app/harness/integracao.test.ts:336`: declaração de entrega sem prova não fecha `entrega_sem_confirmacao`.
- `app/server/valor.test.ts:105`: dossiê somente leitura e sem segredo/contato; `app/server/valor.test.ts:171`: métricas por origem.

### Comandos e exit codes reais

- `cd app && npx tsc --noEmit`: exit 0.
- `cd app && npx vitest run shared server operador --maxWorkers=1`: exit 0; 46 arquivos passaram, 3 foram pulados; 728 testes passaram e 21 foram pulados.
- `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1`: exit 0; 13 arquivos passaram; 49 testes passaram e 1 foi pulado.
- `cd app && timeout 45s npx tsx harness/harness.ts --demo-interativa --seed costura --relatorio /tmp/valor-costura-demo.jsonl`: exit 0. A prova final tem namespace demo, cinco passos concluídos, cobrança respondida e relógio declarado como não medido.
- `cd app && timeout 45s npx tsx harness/harness.ts --primeiro-uso --relatorio /tmp/valor-costura-primeiro.jsonl`: exit 0. A prova final tem `workspaceIsolado:true`, upload real por HTTP, revisão órfã descartada, exceção `pesoTotal` aberta e reingestão com `eventos:0`.
- `node --check scripts/repo-guard.mjs`: exit 0.
- `node scripts/repo-guard.mjs`: exit 0; 11 checks verdes.
- `node scripts/prose-evals.mjs`: exit 0; 0 duras e 11 leves preexistentes.

### Limitações e avisos para a UI

- O estado operacional do stepper fica em memória do processo. Sessão, quota e reset persistem em banco, mas uma reinicialização do servidor perde a instância viva do cenário; `GET /api/demo/cenario` volta a responder 404 até criar outro cenário. A UI deve tratar isso como expiração da sessão interativa, não como perda do ledger.
- O sink SMTP loopback é compartilhado pelo processo e vive até o encerramento do servidor. Cada mensagem é correlacionada por Message-ID, então sessões simultâneas não trocam thread.
- O primeiro uso roda em PGlite local e namespace demo. Ele prova pipeline HTTP, parser, projeção, revisão e casos; não prova Postgres nem DBOS.
- O teste pulado na harness é a variante Postgres/DBOS dependente de Postgres local. Não declarei equivalência nessa camada.
- Não houve browser nem UI nesta frente. Não declarei ponta a ponta visual. A UI precisa lidar com cookie `foundry_ws`, trocar o cookie após reset e mostrar `rotulo`, `quota` e `relogio` como campos sintéticos.
- Não houve SMTP externo, IMAP externo, telefonia, webhook real, contato pessoal, deploy, push ou banco de produção.
- `--upload` segue bloqueado por decisão registrada. O fluxo de upload funcional é o primeiro uso via `/api/ingest`; o ciclo de cobrança guiado é `/api/demo`.

### Skills e modelo

Skills carregadas: `typescript-clean-code`, `supabase-postgres-best-practices`, `antislop`, `humanizer` e `better-writing`. `playwright-best-practices` foi lida como exigida para fluxo browser, mas não gerou teste porque esta frente não implementou UI nem browser. Banco recebeu DDL aditiva, constraints e transações pequenas; não houve migration destrutiva. O modelo foi o herdado pelo perfil interno da sessão, SWE-2.1 Max; a API nativa não expôs confirmação independente.

