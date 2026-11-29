# Brief: implementação inicial de mandatos autônomos

Data: 2026-11-28. Branch de trabalho `wt/mandatos-autonomia`. Base de partida: `4da0cd5` em `integra/forseti-evals`, depois da integração local dos cards operacionais e do pacote documental.

## Entrega desta frente

Implementar o primeiro marco demonstrável das specs 0024, 0025 e 0028, sem declarar essas specs concluídas. Um caso e um canal controlado precisam atravessar UI, API, domínio, intenção, efeito e recibo:

1. Aprovar um mandato versionado com objetivo, escopo, canais, vigência e limites visíveis e persistidos.
2. Executar pelo menos dois passos cobertos sem confirmação humana intermediária, contando intervenções e capturando efeitos.
3. Exibir decisões, progresso, consumo, recibos e estados de espera, bloqueio, falha e resultado incerto.
4. Bloquear ação fora do mandato com motivo determinístico e zero efeito externo.
5. Revogar antes do próximo despacho e provar que ele não ocorre.
6. Interromper depois do envio e reconciliar sem reenvio cego.
7. Recarregar a UI e recuperar acompanhamento sem reenviar comando.
8. Cobrir concorrência e repetição na fronteira de idempotência e reserva.

O transporte de validação deve ser local e controlado. A recomendação do inventário é começar por e-mail SMTP falso ou adaptador loopback persistido, porque Message-ID já permite testar ambiguidade e reconciliação. Não usar Nvoip real, Retell real, contatos reais, Railway ou produção.

## Direção obrigatória

Mandato autoriza uma classe delimitada de ações. Intenção fixa um efeito concreto. Recibo registra o resultado observado. O modelo pode propor, mas não concede autorização. UI, tool, job e operador precisam convergir para o mesmo serviço de decisão e despacho.

A descontinuação do envio direto clássico permanece durante a transição. Não restaurar bypass. Cards existentes podem continuar servindo revisão manual e exceções, mas o fluxo de mandato aprovado precisa executar passos cobertos sem exigir um clique por efeito.

Replanejamento dentro do escopo e espera por janela são automáticos. Intervenção humana é para ampliar autorização, renovar vigência ou resolver exceção sem reconciliação automática. Fechar a página encerra observação, não o workflow durável.

## Leitura obrigatória

1. Constituição, `AGENTS.md`, `STYLE.md`, `speckit/frentes.md` e este brief.
2. `specs/0024-mandatos-autonomia/spec.md`, `plan.md`, `tasks.md` e `analyze.md`.
3. Partes necessárias de `specs/0025-stream-ui-tipados/spec.md` e cenários de `specs/0028-evals-rastreabilidade/spec.md`.
4. Inventário `auditorias/2026-11-28-mandatos/inventario-efeitos-59e659db.md` no workspace pai.
5. Código atual de `app/server/index.ts`, `app/server/mandatos.ts`, `app/server/nvoip.ts`, `app/server/cobranca.ts`, `app/operador/politica.ts`, `app/operador/fluxo/caso.ts`, `app/shared/projection.ts` e cards da spec 0023.
6. Skills disponíveis e pertinentes antes de implementar: domínio/SQL para persistência, testes para cenários de concorrência e recuperação, UI/acessibilidade para a superfície de mandato, humanizer para prosa se existir. Se uma skill não existir no ambiente, registrar essa ausência em vez de simular uso.

## Paths exclusivos

Esta frente pode escrever:

- `app/shared/`
- `app/server/`
- `app/operador/`
- `app/web/`
- `app/harness/`
- `app/contracts/`
- `app/package.json`
- `app/package-lock.json`
- `app/tsconfig.json`
- `app/vitest.config.ts`
- `app/.env.example`
- `specs/0024-mandatos-autonomia/`
- `specs/0025-stream-ui-tipados/`
- `specs/0028-evals-rastreabilidade/`
- `specs/0024-mandatos-autonomia/brief-implementacao.md`

Qualquer outro arquivo precisa voltar ao orquestrador antes da escrita. Não editar specs entregues, migrations já aplicadas, `.env*`, segredos, índices globais, `BACKLOG.md`, `DECISIONS.md` ou arquivos de outras frentes.

## Proibido

Push, deploy, merge em `main`, alteração de produção, tracker externo, contatos reais, leitura ou impressão de segredos. Não instalar CopilotKit, AG-UI ou AI SDK como migração de runtime. Não criar um segundo executor paralelo nem autorização baseada em prompt. Não transformar aceite de transporte em resolução de negócio. Não apresentar mock como execução real.

## Contratos esperados antes do fluxo completo

- Representação canônica e versionada de mandato, com estados proposto, ativo, pausado, revogado, expirado e concluído.
- Decisão determinística separando permitir, aguardar, bloquear e propor ampliação.
- Intenção durável ligada a mandato, versão, caso, destinatário, canal, conteúdo e decisão.
- Reserva de limite e idempotência por operação.
- Recibo e reconciliação de resultado aceito, falho, incerto ou já observado.
- Projeção/query suficiente para reload sem reenviar comando.

## Gates e evidência

Rodar sequencialmente, com cwd correto e `--maxWorkers=1` onde aplicável:

```bash
node --check scripts/repo-guard.mjs
node scripts/repo-guard.mjs
node scripts/prose-evals.mjs
git diff --check
npm --prefix app run typecheck
npm --prefix app/web run typecheck
npm --prefix app/web run build
./app/node_modules/.bin/vitest run --root "$PWD/app" shared server operador --maxWorkers=1
./app/web/node_modules/.bin/vitest run --root "$PWD/app/web" --maxWorkers=1
```

Se os comandos acima falharem por resolução de symlink ou cwd, descobrir a forma correta já usada no repo e registrar o comando real. Browser real com API, banco e transporte locais é obrigatório para o fluxo de UI. Capturar desktop e 320/390 px, foco/teclado, contraste, reduced motion e reload nos estados alterados.

Testes precisam cobrir autonomia positiva, bloqueio fora de escopo, revogação antes do despacho, concorrência de reserva, repetição idempotente e reconciliação sem duplicar efeito. Guardar logs em `auditorias/2026-11-28-mandatos/` no workspace pai, sem segredos.

## Relatório exigido

Reportar commits, arquivos alterados, critérios atendidos, comandos e exits, contagem de intervenções humanas, efeitos capturados, evidências browser e limites. Separar implementado, testado, revisado e integrado. Não marcar specs 0024, 0025 ou 0028 como concluídas por entregar o primeiro marco.

## Decisões da frente

