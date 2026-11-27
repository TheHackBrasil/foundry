# Brief · valor-demo

Escopo: implementar a fundação de demonstração isolada da spec 0020 em `app/harness/`: adaptadores explícitos, cenário interativo, eventos sintéticos rotulados, relógio acelerado visível quando usado, testes de isolamento e suporte ao primeiro uso real.

Paths que esta frente pode escrever:

- `app/harness/`
- `specs/0020-valor-operacional/brief-demo.md`

Base: branch criada a partir do commit da spec 0020 na linha `integra/forseti-valor`.

Proibido: merge em `main`, push, editar fora dos paths, editar imutáveis, criar `.env*`, commitar segredo, contato externo, envio real, discagem real, expor SMTP/certificados/infra de teste como superfície pública, usar banco de produção ou colocar `if` de simulação no domínio fora da harness.

Skills a carregar antes de implementar: `typescript-clean-code`, `playwright-best-practices` para verificação orientada a fluxo quando aplicável, `antislop`, `humanizer` para texto em markdown. Se alguma não se aplicar, registre o motivo.

Modelo: SWE-2.1 Max. Se a API nativa não permitir confirmar o modelo, registre que herdou o modelo da sessão e não troque.

## Entregas obrigatórias

1. Adaptadores de demonstração explícitos nas bordas, reutilizando o modelo de contraparte e os cenários existentes.
2. Cenário interativo que cubra cobrança, resposta insuficiente, retorno prometido, revisão e conclusão.
3. Namespace de demonstração isolado, resetável e claramente rotulado como sintético. Operação real não é contaminada.
4. Relógio acelerado somente com indicação explícita; nunca apresentar como tempo real medido.
5. Testes de isolamento, reset, não duplicação e composição de métricas de demonstração separadas das reais.
6. Insumos de primeiro uso real: documentos sintéticos locais, ambiguidades revisáveis e caminho até a primeira exceção, sem exigir contato pessoal do visitante.
7. Relatório claro dos limites: nada de fornecedor real, LLM real, voz real, SMTP externo ou telefonia.

## Coordenação

A frente `valor-dominio` é dona de `app/server/` e dos contratos de API. Não edite esses arquivos. Se a demo precisar de contrato novo, descreva a necessidade no relatório e implemente em harness apenas a parte que depende de portas/adapters já existentes ou de uma interface explícita local. A integração costura o contrato depois.

## Gates da frente

- `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1` exit 0, ou relatório preciso de limitação ambiental com evidência.
- Se Postgres local estiver indisponível, rodar variante PGlite existente e registrar o limite sem declarar equivalência.
- `node scripts/repo-guard.mjs` exit 0 na raiz antes de devolver.

## Reporte

Concluir com evidência `arquivo:linha`, comandos e exit codes reais, cenários cobertos, limitações e decisões. Não apresentar simulação como medição real.

## Decisões da frente


### D-demo-1, 2026-11-27

Namespace sintético na forma `demo-<slug>-<hash>-g<N>`. Reset não apaga ledger nem reutiliza nome: cria a geração seguinte. O controlador da harness guarda a geração anterior como histórico e aplica quota local. Evidência: `app/harness/namespace-demo.ts:48`, `app/harness/namespace-demo.ts:97`, `app/harness/namespace-demo.ts:150`.

### D-demo-2, 2026-11-27

`--upload` do orquestrador antigo fica bloqueado até o servidor aceitar namespace demo. O servidor atual só trata cookie de workspace como UUID (`app/server/index.ts:92`, `app/server/index.ts:321`), então aceitar esse caminho misturaria resposta sintética com workspace operacional comum. Bloqueio local: `app/harness/harness.ts:173`.

### D-demo-3, 2026-11-27

A demonstração interativa usa extrator determinístico somente na borda da harness. Esse double não mede nem valida LLM real. Evidência: `app/harness/extrator-demo.ts:8`, injeção em `app/harness/demo-interativa.ts:143`.

### D-demo-4, 2026-11-27

Entrega declarada ou ciência de setor não fecha pendência física sem comprovante válido vinculado. Como `app/server/` pertence a outra frente, esta frente registrou a invariante e o contrato esperado sem alterar o domínio. Evidência: `app/harness/comprovante-demo.ts:18`, `app/harness/portas-demo.ts:112`.

## Relatório da frente

### O que foi implementado

- Namespace demo determinístico, validação de formato, reset por geração, quota local e rótulo sintético. Testes de reset, quota, wildcard e métricas em `app/harness/namespace-demo.test.ts:35`.
- Guarda local contra adaptador real em workspace demo, inclusive com `OPERADOR_WORKSPACES=*`, em `app/harness/namespace-demo.ts:107`. O contrato que o servidor precisa aplicar está em `app/harness/namespace-demo.ts:13`.
- Separação auditável de métricas por origem `real`, `demonstracao`, `seed_publica` e `desconhecida`, com drill-down por caso, em `app/harness/metricas-demo.ts:40`.
- Portas explícitas de cobrança, resposta, revisão e projeção em `app/harness/portas-demo.ts:59`. A montagem recusa workspace fora da convenção demo.
- Cenário interativo programático em `app/harness/demo-interativa.ts:94`: cobrança por SMTP local, promessa insuficiente, retorno na mesma thread, descarte da promessa superada, aprovação da posição e conclusão do caso de atualização. O passo a passo é exposto por `proximaAcao()` e `executarProxima()`.
- Relógio acelerado sempre rotulado como simulado e nunca como tempo medido em `app/harness/relogio-demo.ts:19`. O passo de retorno avança 13 horas no relógio de domínio e carrega o rótulo em `app/harness/demo-interativa.ts:231`.
- Entradas de primeiro uso local: NF-e, CT-e sem referência e CT-e divergente, todos sintéticos e gerados em memória, em `app/harness/insumos-primeiro-uso.ts:81`.
- Primeiro uso real por HTTP loopback em `app/harness/primeiro-uso.ts:32` e `app/harness/primeiro-uso.ts:145`: upload de NF-e, consulta do pedido, cadastro manual da transportadora, CT-e ambíguo em revisão, descarte humano da ambiguidade, CT-e referenciado abrindo divergência e reingestão da mesma NF-e sem duplicar evento ou caso.
- CLI com `--demo-interativa` e `--primeiro-uso` em `app/harness/harness.ts:68`. Ambos aceitam `--relatorio` e emitem JSONL com `geradoEm` do relógio real do processo.
- SMTP e IMAP de teste permanecem ligados só em loopback (`app/harness/servidor-smtp.ts:146`, `app/harness/servidor-imap.ts:338`). Nenhum certificado ou porta foi exposto fora de `127.0.0.1`.

### Cobertura e evidências

- `app/harness/demo-interativa.test.ts:7`: executa as cinco etapas e confirma cobrança respondida, revisão zerada, caso `sem_atualizacao` resolvido pelo motor e cabeçalho sintético nas respostas.
- `app/harness/primeiro-uso.test.ts:10`: confirma upload real, revisão `pedido_desconhecido`, primeira exceção `volumes` e reingestão com `eventos: 0`.
- `app/harness/namespace-demo.test.ts:45`: reset cria geração nova sem apagar consumo da anterior; `app/harness/namespace-demo.test.ts:66`: wildcard não habilita adaptador real para demo; `app/harness/namespace-demo.test.ts:83`: portas demo recusam workspace operacional.
- `app/harness/namespace-demo.test.ts:101`: métricas separam real, demo, seed pública e origem desconhecida.
- `app/harness/comprovante-demo.test.ts:8`: declaração não substitui comprovante; `app/harness/comprovante-demo.test.ts:14`: ciência não conclui fato físico.
- `app/harness/integracao.test.ts:336` foi renomeado para caracterizar o comportamento legado de entrega sem comprovante. Ele não é aceite da invariante 0020.

### Comandos e exit codes reais

- `cd app && npx tsc --noEmit --project tsconfig.json`: exit 0.
- `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1`: exit 0, 13 arquivos, 49 testes passando, 1 skipped.
- O skipped é a integração Postgres/DBOS de `app/harness/integracao.test.ts:390`, pulada porque o Postgres local não estava disponível para criar `foundry_teste_harness`. PGlite cobriu os demais fluxos, mas não é equivalência de DBOS/Postgres.
- `cd app && timeout 30s npx tsx harness/harness.ts --demo-interativa --seed coleta-final --relatorio /tmp/demo-interativa.jsonl`: exit 0; relatório com 6 linhas e resumo `concluida:true`.
- `cd app && timeout 45s npx tsx harness/harness.ts --primeiro-uso --relatorio /tmp/primeiro-uso.jsonl`: exit 0; relatório com 1 linha.
- `cd app && timeout 10s npx tsx harness/harness.ts --upload http://127.0.0.1:3000/api/ingest`: exit 1 por bloqueio intencional de isolamento.
- `node --check scripts/repo-guard.mjs`: exit 0.
- `node scripts/repo-guard.mjs`: exit 0, 11 checks verdes.
- `node scripts/prose-evals.mjs`: exit 0, 0 duras e 11 leves preexistentes.

### Lacunas para valor-dominio e integração

1. O servidor precisa aceitar workspace demo explícito sem tratá-lo como sessão operacional comum, aplicar a exclusão de `demo-*` antes de adaptadores reais mesmo com wildcard e segregar métricas/listas. Contrato documentado em `app/harness/namespace-demo.ts:13`.
2. A API de decisão operacional ainda não existe. O contrato esperado está em `app/harness/portas-demo.ts:112`. O cenário interativo atual não depende dele porque conclui somente `sem_atualizacao` pela regra determinística existente.
3. A invariante de comprovante ainda não está implementada no domínio. O teste de integração existente caracteriza o fechamento legado sem prova física; a regra correta precisa ser implementada pela frente dona do servidor.
4. O primeiro uso local roda em workspace UUID isolado porque o servidor ainda não aceita namespace demo. Os dados são sintéticos e o banco é PGlite local, mas a rotulagem server-side como demo depende da lacuna 1.
5. A demonstração interativa é um stepper programático dirigido pelo CLI. Não há interface web nem teste de navegador nesta frente.
6. Não houve fornecedor real, LLM real, voz real, telefonia, SMTP externo, IMAP externo, e-mail real ou contato pessoal. O extrator LLM foi substituído somente dentro da harness.

### Skills e modelo

Skills carregadas: `typescript-clean-code`, `antislop`, `humanizer` e `playwright-best-practices`. Playwright não gerou teste porque não houve UI nem fluxo de navegador; a verificação orientada a fluxo ficou em Vitest/HTTP loopback. O texto deste relatório seguiu antislop/humanizer dentro das regras do repo. Não foi possível inspecionar modelo pela API nativa; usei a herança do perfil interno da sessão, SWE-2.1 Max, sem troca de modelo.

### Adendo de revisão, 2026-11-27

- A quota passou a ser consumida pelo cenário interativo: documento inicial, eventos de pendência e cinco passos ficam contados em `app/harness/demo-interativa.ts:106`, `app/harness/demo-interativa.ts:158` e `app/harness/demo-interativa.ts:328`.
- O primeiro uso injeta operador inerte em `app/harness/primeiro-uso.ts:23`. Assim, mesmo um shell com `OPERADOR_ATIVO` ou credenciais Retell não liga canal real nem registra webhook de voz.
- O campo do relógio foi renomeado para `esperaRealEquivalenteMs` em `app/harness/relogio-demo.ts:12`, deixando claro que é conversão de salto sintético, não espera medida.
- O bloqueio de `--upload` agora sai como erro limpo de CLI em `app/harness/harness.ts:176` e `app/harness/harness.ts:276`.
