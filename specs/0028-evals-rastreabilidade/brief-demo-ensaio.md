# Brief · demo-ensaio

Escopo: preparar caso sintético, ambiente reproduzível, scripts locais de
início, saúde, reset e parada, e roteiro curto de gravação. A preparação usa
APIs, executor e adaptadores reais do produto com transporte loopback
controlado. Não criar painel que imite integração.

Base: `integra/demo-pronta` em `80038fc`, com o aditamento
`specs/0025-stream-ui-tipados/aditamento-demo.md`.

## Paths exclusivos

- `app/harness/demo-mandatos/`
- `scripts/demo-mandatos/`
- `specs/0028-evals-rastreabilidade/brief-demo-ensaio.md`
- `specs/0028-evals-rastreabilidade/evidencias-demo.md`

Qualquer path novo precisa voltar ao orquestrador antes da escrita. Não
escrever componentes web, backend de mandatos, política, executor, specs
0030/0031, `BACKLOG.md`, `DECISIONS.md` ou artefatos do outro orquestrador.

## Entrega exigida

1. Fixture sintética de um problema logístico com um pedido e duas pendências
ou casos distintos, coerentes com a restrição atual de tupla exata. Contatos
nominados usam endereços `loopback.test` e ficam na agenda do workspace demo.
2. Workspace isolado válido no formato `demo-*`. Reset limitado a esse
namespace, preferindo geração append-only. Nunca apagar outros bancos,
workspaces ou dados.
3. Manifesto não secreto do ensaio com workspace, pedido, casos, contatos,
comandos, HEAD e configuração redigida. Se o manifesto tiver estado local,
ficar fora do repo; a versão versionada é só modelo sintético estático.
4. Scripts locais para preparar, iniciar, verificar saúde, resetar e parar.
Eles descobrem portas e configuração real; não inventam comando. Falham com
exit code honesto e mensagem acionável.
5. Verificação de DBOS e Postgres locais e do modo de execução retornado pela
API. Modo `duravel` precisa ser evidenciado; se for `local_degradado` ou
`sem_executor`, o roteiro diz a limitação sem esconder o aviso.
6. Percurso executável: abrir caso, criar proposta, aprovar uma vez, observar
duas ações automáticas, consultar recibos, reload sem novo efeito. Também um
bloqueio de escopo e pausa ou revogação, sem contato real.
7. Roteiro de gravação de 2 a 3 minutos em pt-BR, com falas curtas, ações e
limitações verdadeiras. Sem pitch final com voz e sem publicação.
8. Evidência em `specs/0028-evals-rastreabilidade/evidencias-demo.md` ou em
arquivos citados por ela: uma aprovação inicial, zero intervenções
intermediárias no caminho feliz, duas capturas loopback, recibos, reload
idempotente, bloqueio e pausa ou revogação.

## Contrato com a UI

Combinado no aditamento: a UI resolve nomes por `/api/pedidos`,
`/api/casos` e `/api/contatos`. A fixture cria tuplas exatas
`(pedidoId, casoId, destinatario)` e um manifesto com os mesmos valores. Não
hardcodar esses valores em componente web. Se a criação dos casos depender de
eventos do ledger, usar a fronteira real do produto ou store em script
explicitamente declarado, nunca uma API paralela.

## Leitura obrigatória

- `specs/0025-stream-ui-tipados/aditamento-demo.md`
- `specs/0024-mandatos-autonomia/spec.md`, `contratos.md` e
  `brief-implementacao.md`
- `specs/0028-evals-rastreabilidade/spec.md`, principalmente RF3 a RF6,
  RF13 e RF14
- `/home/thiago/.agents/skills/humanizer/SKILL.md`
- Skills de testes TypeScript quando disponíveis no catálogo local

## Proibido

Push, merge, edição de UI, edição de núcleo de política ou executor, contato
real, segredos, serviços pagos, LLM no núcleo do percurso, novos canais
externos, reset destrutivo e apresentação de transporte loopback como entrega
real.

## Gates

No worktree da frente, sequencialmente e com saída real:

```bash
node --check scripts/repo-guard.mjs
node scripts/repo-guard.mjs
node scripts/prose-evals.mjs
git diff --check
npm --prefix app run typecheck
./app/node_modules/.bin/vitest run --root "$PWD/app" shared server operador harness --maxWorkers=1
```

Se dependências estiverem ausentes, usar `npm ci` sem atualizar versões.
Testes pesados ficam sequenciais, um worker. Antes de rodar suíte ampla,
checar se o outro Devin está testando e registrar que a checagem foi feita.

## Reporte

Reportar commits, arquivos, contrato final da fixture, comandos com cwd e
exit code, modo de execução observado, evidências e limitações. Não marcar a
spec 0028 como concluída.

## Decisões da frente

- D-DE-01 (fixture): a montagem usa só a fronteira real do produto:
  `POST /api/demo/sessoes` (namespace `demo-*` válido), `POST /api/ingest`
  com a planilha CSV sintética e `PUT /api/contatos`. Os dois casos abrem
  pelo tick real de pendências; nada escreve no store por fora. Para o
  tick abrir em segundos, a instância dedicada sobe com
  `PENDENCIA_TICK_MS=3000` e `PENDENCIA_HORAS=0.001`, valores declarados no
  manifesto e sem efeito fora desta execução.
- D-DE-02 (infra): Postgres dedicado em container, volume e projeto
  próprios (`foundry-pg-demo-ensaio`, `foundry-demo-ensaio`), porta livre
  em 5560+. O gate de prontidão é sonda TCP, não `docker exec`: nesta
  máquina /tmp (tmpfs compartilhada) lota e o exec falha, embora o Postgres
  aceite conexão. `parar` nunca toca processo ou banco alheio.
- D-DE-03 (percurso): a pausa/retomada/revogação roda num segundo mandato
  de vigência futura curta (`segundosAteInicio: 45`). Determinístico: a
  intenção `aguardando` só é revalidada depois de `retomarEm`; com o
  mandato já revogado ela vira `cancelado` (`mandato_revogado`) com zero
  efeito. Vigor longo adiaria o cancelamento pelo mesmo motivo.
- D-DE-04 (dedupe): o mandato de pausa embute a deduplicação entre
  mandatos: seu primeiro alvo repete o alvo 1 do mandato principal e
  gera `vinculo` (`estadoOrigem: aceito`) em vez de segundo transporte.
- D-DE-05 (credencial): `OPERADOR_APROVADOR_TOKEN=demo-ensaio-aprovador` é
  credencial de ensaio declarada não secreta (mínimo de 16 caracteres
  exigido por `bearerConfere`). Existe só na instância local descartável.
- D-DE-06 (evidência): a saída estruturada do percurso é efêmera
  (`app/harness/demo-mandatos/.local/ensaio-*.json`, fora do git);
  `evidencias-demo.md` registra os valores observados da execução e como
  regenerar.
- D-DE-07 (checagem de concorrência): antes da suíte ampla, conferido que
  o outro Devin estava testando (`foundry-wt-mandatos-autonomia` e
  `foundry-wt-costuras-harness` com vitest em execução). A suíte desta
  frente rodou no worktree próprio com `--maxWorkers=1`, sem interferência
  nos processos alheios.
