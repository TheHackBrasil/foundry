# Ensaio local de mandatos autonomos (demo-ensaio)

Scripts de operacao da frente `demo-ensaio` (brief em
`specs/0028-evals-rastreabilidade/brief-demo-ensaio.md`). Sobem um ambiente
isolado e reproduzem o fluxo da spec 0024 de ponta a ponta: um pedido
sintetico, dois casos de pendencia, dois contatos `loopback.test`, uma
aprovacao humana e dois efeitos capturados no transporte persistido.

A fixture e o manifesto estatico ficam em `app/harness/demo-mandatos/`; o
estado efemero da execucao fica em `app/harness/demo-mandatos/.local/`
(ignorado pelo git).

## O que sobe

- `compose.postgres.yml`: Postgres 17 dedicado. Container
  `foundry-pg-demo-ensaio`, volume `foundry-demo-ensaio_pgdata` e porta
  livre em 5560+. Nao toca bancos de outras frentes.
- Servidor do app deste worktree (`tsx server/index.ts`), em porta livre
  de 3310+, com o env do manifesto: operador ativo com versao fixa,
  credencial de aprovador de ensaio e tick de pendencias curto para os dois
  casos abrirem em segundos. O fallback local de mandatos fica desligado:
  o ensaio precisa provar lideranca DBOS duravel e falha se ela nao existir.
  O processo nao herda chaves nem integracoes da shell e nao le `.env`.

## Comandos

A partir da raiz do worktree:

```bash
node scripts/demo-mandatos/iniciar.mjs    # sobe postgres + app em modo interativo (24h)
node scripts/demo-mandatos/iniciar.mjs --ensaio # sobe com a janela acelerada do harness
node scripts/demo-mandatos/preparar.mjs   # sessao demo, ingest, contatos, casos
node scripts/demo-mandatos/ensaio.mjs     # percurso completo, grava evidencia
node scripts/demo-mandatos/saude.mjs      # leitura honesta do estado
node scripts/demo-mandatos/resetar.mjs    # geracao seguinte (append-only)
node scripts/demo-mandatos/parar.mjs      # derruba so o que iniciar subiu
```

Fluxo tipico do harness: `iniciar --ensaio`, `preparar`, `ensaio`, `saude` e `parar` ao fim. Se o app já estiver no modo interativo, `preparar` reinicia só o processo do app em modo de ensaio e preserva o postgres dedicado.
`resetar` cria a geracao `g<N+1>` do mesmo namespace demo e refaz a fixture
nela; a geracao anterior segue no banco como substituida.

## Estado local

`.local/demo.env` tem as variaveis efetivas (portas descobertas,
DATABASE_URL, credencial de ensaio). `.local/manifesto.local.json` tem
namespace, casoId reais e as duas definicoes de mandato prontas para POST.
`.local/ensaio-*.json` e a evidencia de cada execucao.

## Limitacoes declaradas

- O healthcheck do Docker roda por `docker exec` e falha quando /tmp
  (tmpfs compartilhada) esta cheia; o gate de prontidao do postgres no
  `iniciar` e uma sonda TCP na porta publicada.
- `docker compose stop` preserva o volume. Para apagar o banco dedicado:
  `docker compose -p foundry-demo-ensaio -f scripts/demo-mandatos/compose.postgres.yml down -v`.
- O modo duravel exige o operador lider DBOS; o detalhe do mandato
  reporta `modoExecucao`, o `saude` lê a lideranca no log e o `ensaio`
  recusa `local_degradado` ou `sem_executor` como evidencia.
- `demo-ensaio-aprovador` e credencial de ensaio local, declarada nao
  secreta no manifesto. Nao vale para outra instancia.
