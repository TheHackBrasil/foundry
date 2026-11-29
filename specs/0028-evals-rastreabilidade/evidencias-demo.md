# Evidencias do ensaio de mandatos (demo-ensaio)

**Data:** 2026-11-29
**Frente:** `demo-ensaio`, worktree `foundry-wt-demo-ensaio`, branch `wt/demo-ensaio`
**Escopo:** brief em `brief-demo-ensaio.md`; o que segue cobre os itens 1 a 8
da entrega exigida. Evidencia funcional de API/CLI, como combinado; a
auditoria visual fica para a integracao.

## Resumo do observado

| Fato | Valor observado |
| --- | --- |
| HEAD da execucao | `c18e32c` (reportado por `iniciar.mjs` e no JSON da evidencia) |
| Workspace demo | `demo-logistica-ensaio-1d6axdu-g1` |
| Pedido | `35261199988888000111550010000000011000000013` |
| Casos | `...013:3` (`sem_atualizacao`), `...013:2` (`entrega_sem_confirmacao`) |
| Mandato principal | `cc7bbf34-...`, `concluido`, 2 efeitos, `intervencoesPosAprovacao: 0` |
| Mandato de pausa | `928fa430-...`, `revogado`, 0 efeitos, intencao `cancelado` (`mandato_revogado`) |
| `modoExecucao` | `duravel` nos dois mandatos |

Os comandos, saidas e o JSON completo da execucao estao nas secoes abaixo.
O estado efemero fica em `app/harness/demo-mandatos/.local/` (fora do git);
a forma de regenerar e `iniciar -> preparar -> ensaio`.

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

Todos a partir de `/home/thiago/hackbrasil/foundry-wt-demo-ensaio`:

```
node scripts/demo-mandatos/iniciar.mjs   exit 0
  postgres dedicado no ar em 127.0.0.1:5560
  api http://127.0.0.1:3310, operador lider DBOS, head c18e32c
node scripts/demo-mandatos/preparar.mjs  exit 0
  sessao demo-logistica-ensaio-1d6axdu-g1; 1 doc, 2 contatos, 2 casos
node scripts/demo-mandatos/ensaio.mjs    exit 0 (evidencia JSON gravada)
node scripts/demo-mandatos/saude.mjs     exit 0 (lider, 2 mandatos, modo duravel)
node scripts/demo-mandatos/resetar.mjs   exit 0 (g1 -> g2 append-only)
node scripts/demo-mandatos/parar.mjs     exit 0 (pid e container derrubados)
```

`app/harness/demo-mandatos/.local/ensaio-2026-11-29T04-27-51_155Z.json`
tem os snapshots completos (`passos`, `snapshots`, `falhas: []`).

## Limitacoes declaradas (item 5 e honestidade)

- Evidencia de API/CLI, nao de navegador: a UI de mandatos nao foi
  auditada nesta frente (contrato do aditamento).
- A sonda de prontidao do postgres e TCP, nao `docker exec` (/tmp cheia
  nesta maquina quebra o exec; documentado em `scripts/demo-mandatos/`).
- `MANDATOS_FALLBACK_LOCAL=1` segue ligado como rede de seguranca; o modo
  observado foi `duravel`. Sem lider, o mesmo ambiente cairia em
  `local_degradado`, e o roteiro diria a limitacao.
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

## Gates da frente

Saida real da execucao final (sequencial, um worker para a suite):

(ver secao "Execucao dos gates" abaixo, atualizada no commit final)
