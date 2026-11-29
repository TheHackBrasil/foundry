# Evidencias do ensaio de mandatos (demo-ensaio)

**Data:** 2026-11-29
**Frente:** `demo-ensaio`, integrada em `foundry-wt-demo-integra`, branch `integra/demo-pronta`
**Escopo:** brief em `brief-demo-ensaio.md`; o que segue cobre os itens 1 a 8
da entrega exigida. Evidencia funcional de API/CLI, como combinado; a
auditoria visual fica para a integracao.

## Resumo do observado

| Fato | Valor observado |
| --- | --- |
| HEAD da execucao | `66e09c388bf70cee38fd85ce55eec9bf6071b62b` (reportado por `iniciar.mjs` e no JSON final) |
| Workspace demo | `demo-logistica-ensaio-4wo1f4-g4` |
| Pedido | `35261199988888000111550010000000011000000013` |
| Casos | `...013:3` (`sem_atualizacao`), `...013:2` (`entrega_sem_confirmacao`) |
| Mandato principal | `4236a997-...`, `concluido`, 2 efeitos, `intervencoesPosAprovacao: 0` |
| Mandato de pausa | `2393ac37-...`, `revogado`, 0 efeitos, intencao `cancelado` (`mandato_revogado`) |
| `modoExecucao` | `duravel` nos dois mandatos |

Os comandos, saidas e o JSON completo da execucao estao nas secoes abaixo.
O estado efemero fica em `app/harness/demo-mandatos/.local/` (fora do git);
a forma de regenerar e `iniciar -> preparar -> ensaio`; na integracao, `resetar -> ensaio` reutiliza o Postgres dedicado sem apagar geracoes.

## Contrato da fixture (item 1 e contrato com a UI)

Fonte unica: `app/harness/demo-mandatos/manifesto.json` (versionado, sem
segredos). O `manifesto.local.json` gerado guarda os valores da execucao.

- Documento: `carteira-ensaio.csv`, uma linha `chave_nf,data_prevista,status`
  com `status=em_transito` e `data_prevista` calculada para dois dias antes
  da execucao. Vira um doc `planilha` no pedido `352611...013`.
- Contatos (agenda do workspace, `PUT /api/contatos`): transportadora
  `Rodotrans Sintetica (demo)` em `ops.rodotrans@loopback.test`; fornecedor
  `Metalurgica Vale do Aco (demo)` em `expedicao.valedoaco@loopback.test`.
- Casos: abertos pelo tick real de pendencias (`PENDENCIA_TICK_MS=3000`,
  `PENDENCIA_HORAS=0.001`, dedicados a esta instancia). Doc velho abre
  `sem_atualizacao`; previsao vencida sem `entregue` abre
  `entrega_sem_confirmacao`. Dois `casoId` distintos no mesmo pedido.
- Tuplas exatas do mandato principal: `(ped, :3, ops.rodotrans@)` e
  `(ped, :2, expedicao.valedoaco@)`. Coerente com a restricao de tupla
  exata da politica: os efeitos saem exatamente para as tuplas aprovadas.
- Teste estatico: `fixture.test.ts` (5 testes) prova o CSV no parser real
  e as duas definicoes na politica real (`validarDefinicaoMandato`).

## Ambiente e modo de execucao (itens 2, 4 e 5)

- Postgres dedicado `foundry-pg-demo-ensaio` em `127.0.0.1:5560` (volume e
  projeto compose proprios). Nenhum banco de outra frente foi tocado.
- App em `127.0.0.1:3310` com env do manifesto. Operador lider DBOS no
  log (`lider, versao demo-ensaio-1`); `GET` de detalhe reporta
  `modoExecucao: "duravel"` nos dois mandatos, como exigido.
- `parar.mjs` derrubou o pid 2310113 (cwd `app/` deste worktree
  conferido antes do sinal) e parou o container. `resetar.mjs` criou a
  geracao `g2` por `POST /api/demo/reset` (append-only) e refez a fixture.

## Percurso executado (item 6)

`node scripts/demo-mandatos/ensaio.mjs`, saida resumida real:

```
[ensaio] A1.proposta_criada   mandato cc7bbf34, estado proposto, modo duravel
[ensaio] A2.aprovado          uma unica transicao do aprovador
[ensaio] A3.concluido         2 intencoes aceito, 2 efeitos, 0 intervencoes
[ensaio] B1.releitura_e_reenvio   GET x3 estavel (2,2,2); reenvio -> repetida
[ensaio] C1..C3               mandato 928fa430 aprovado; intencao aguardando
                              (vigencia_nao_iniciada) + vinculo deduplicada
[ensaio] C4.bloqueio_escopo   tupla cruzada -> ampliacao_proposta,
                              motivo combinacao_fora_do_escopo
[ensaio] D1..D3               pausado -> ativo -> revogado
[ensaio] D4.intencao_final    intencao cancelado (mandato_revogado), 0 efeitos
ensaio OK (exit 0)
```

- Uma aprovacao inicial, zero intervencoes intermediarias: exatamente uma
  transicao com `ator=aprovador`; `intervencoesPosAprovacao=0`; duas
  acoes automaticas (`aceito`, `idExterno` `loopback:<sha256>`).
- Recibos: `efeitos_capturados` via API, assuntos `Status do caso ...013:3`
  e `...013:2`, um por contato loopback.
- Reload/releitura: tres GETs seguidos estaveis; `POST /ordens` com tupla
  aprovada em mandato concluido retorna `repetida` sem efeito novo.
- Bloqueio de escopo: tupla cruzada (tudo declarado, nada aprovado) vira
  `ampliacao_proposta` com `combinacao_fora_do_escopo`, zero efeito.
- Deduplicacao entre mandatos: alvo repetido no mandato 2 produziu
  `vinculo` (`estadoOrigem: aceito`), sem segundo transporte.
- Pausa/retomada/revogacao: transicoes autenticadas pela credencial de
  ensaio; a intencao `aguardando` foi cancelada na revalidacao apos
  `retomarEm`, motivo `mandato_revogado`, nenhum efeito.

## Comandos e saidas dos scripts (item 4)

Saida final a partir de `/home/thiago/hackbrasil/foundry-wt-demo-integra`, HEAD `66e09c388bf70cee38fd85ce55eec9bf6071b62b`:

```
node scripts/demo-mandatos/iniciar.mjs   exit 0
  postgres dedicado no ar em 127.0.0.1:5560
  api http://127.0.0.1:3310, operador lider DBOS, head 66e09c3
node scripts/demo-mandatos/resetar.mjs   exit 0
  demo-logistica-ensaio-4wo1f4-g3 -> demo-logistica-ensaio-4wo1f4-g4
  1 documento, 2 contatos, 2 casos reais de pendencia
node scripts/demo-mandatos/ensaio.mjs    exit 0
  modoExecucao observado: duravel
  mandato principal: concluido, 2 efeitos, 0 intervencoes apos aprovacao
  mandato de pausa: revogado, 0 efeitos
```

`app/harness/demo-mandatos/.local/ensaio-2026-11-29T04-55-10_839Z.json`
tem os snapshots completos (`passos`, `snapshots`, `falhas: []`).

## Limitacoes declaradas (item 5 e honestidade)

- A primeira rodada da frente foi API/CLI; na integracao a auditoria de
  navegador foi feita com GPU fisica AMD e registros em
  `/home/thiago/hackbrasil/auditorias/2026-11-29-demo/visual/`.
- A sonda de prontidao do postgres e TCP, nao `docker exec` (/tmp cheia
  nesta maquina quebra o exec; documentado em `scripts/demo-mandatos/`).
- `MANDATOS_FALLBACK_LOCAL=0` na configuracao final. Sem lider DBOS a
  instancia responde `sem_executor` e `ensaio.mjs` falha antes de aceitar a
  evidencia; a execucao final observou `duravel`.
- A credencial de ensaio e nao secreta por definicao; existe so na
  instancia local descartavel.
- O tick curto de pendencias (`PENDENCIA_HORAS=0.001`) e proprio desta
  instancia dedicada; nao reproduzir em banco compartilhado.

## Roteiro de gravacao (2 a 3 min, pt-BR)

Falas curtas, acoes reais, limitacoes ditas. Sem chamada final de vendas.
Tempos aproximados entre parenteses.

**Abertura (0:00-0:20)**
"Eu vou aprovar uma vez e deixar o sistema pedir o status de dois casos
sozinho. Tudo sintetico: os e-mails terminam em loopback.test e ficam num
transporte local persistido. Nada sai para a rede."

**Fixture (0:20-0:45)** - mostra `manifesto.json` e `saude.mjs`
"Este e o ensaio. Uma carga parada: pedido com previsao vencida e sem
atualizacao. A planilha cria o pedido, a agenda guarda transportadora e
fornecedor. O tick de pendencias abriu os dois casos sozinho."

**Aprovacao e efeitos (0:45-1:25)** - roda `ensaio.mjs` ou cria pela UI
"Uma proposta de mandato, escopo com duas tuplas exatas. Eu aprovo uma
vez, com a credencial de aprovador. Olha o servidor trabalhando: primeira
ordem sai, recibo volta. Segunda ordem sai na rodada seguinte. Duas
capturas no transporte local, zero cliques depois da aprovacao. O mandato
conclui sozinho quando o escopo cobre tudo."

**Bloqueio de escopo (1:25-1:55)** - POST da tupla cruzada ou C4 do ensaio
"Se eu tentar o caso dois com o contato um, a combinacao nao foi
aprovada. O servidor nao executa: registra uma proposta de ampliacao com
o motivo exato. Zero efeito. O mesmo pedido de novo, ja coberto, vira
vinculo de deduplicacao em vez de segundo envio."

**Pausa e revogacao (1:55-2:25)** - D1 a D4 do ensaio
"Pausar, retomar e revogar tambem passam pela credencial. Com o mandato
revogado antes da vigencia, a intencao que aguardava foi cancelada na
revalidacao. Nenhum efeito saiu deste mandato."

**Fecho honesto (2:25-2:50)**
"Modo duravel: o executor rodou no workflow DBOS, nao num fallback. O que
nao apareceu aqui: interface web, contato real e transporte externo. O
loopback e simulacao explicita e o banco e descartavel. O roteiro acaba
com isso."

## Execucao dos gates

Saida real da integracao, sequencial e com worker unico onde aplicavel:

```
cwd=/home/thiago/hackbrasil/foundry-wt-demo-integra
HEAD=3bef481daf1d00b74a0c1a461c33db725c20ea66
npm --prefix app/web run typecheck                         exit 0
vitest web focado (2 arquivos, 22 testes)                  exit 0
tsc -p harness/demo-mandatos/tsconfig.json --noEmit        exit 0
vitest fixture (1 arquivo, 5 testes)                       exit 0
npm --prefix app/web run test (38 arquivos, 469 testes)    exit 0
npm --prefix app/web run build                             exit 0
```

Depois de `66e09c3` (somente recolhimento do hash do recibo e decisao D12),
o typecheck e os dois testes focados foram reexecutados com exit 0, seguidos
de build web exit 0. O ensaio final desta secao rodou exatamente nesse HEAD.
`git diff --check`, `repo-guard` e `prose-evals` tambem sairam com exit 0;
`prose-evals` mantem 13 achados leves pre-existentes e zero duros.

A suite ampla do servidor nao faz parte do recorte desta fatia. Uma execucao
exploratoria em outro worktree terminou com 18 falhas nao triadas em testes
de xlsx/revisao/LLM; ela nao foi apresentada como gate desta entrega nem
como regressao desta branch.
