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
