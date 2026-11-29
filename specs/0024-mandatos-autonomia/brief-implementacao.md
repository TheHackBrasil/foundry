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

- D-0024-F01, 2026-11-28: o primeiro marco usa escopo fechado por alvos explícitos e o par `solicitar_status` + `email_loopback`. O transporte é um loopback persistido em banco, rotulado como simulação local. Nenhum contato real ou adaptador externo entra no recorte.
- D-0024-F02, 2026-11-28: a reserva de limite é materializada pela intenção durável, inserida sob lock da linha do mandato. `operacao_id` e `efeito_key` são únicos por workspace. Repetição equivalente recupera a intenção; payload diferente na mesma operação é conflito.
- D-0024-F03, 2026-11-28: aprovação usa workspace da sessão mais credencial Bearer de aprovador verificada no servidor, com versão exata do mandato. A UI pode criar proposta e observar, mas não concede capacidade.
- D-0024-F04, 2026-11-28: o replanejamento executa no máximo um efeito novo por rodada e reavalia a lista aprovada após cada recibo. Isso cria uma fronteira real de revogação entre os passos sem exigir confirmação humana intermediária.
- D-0024-F05, 2026-11-28: a rodada de execução e recuperação é registrada como workflow DBOS em `app/operador/fluxo/mandato.ts` quando o operador está ativo e líder. Sem operador líder, o fallback local usa o mesmo `EffectExecutorMandato` para desenvolvimento e testes PGlite; não existe segundo serviço de decisão ou despacho.
- D-0024-F06, 2026-11-28: fora de escopo gera `propor_ampliacao` com delta e zero efeito. Ampliação versionada e predicado dinâmico de seleção ficam fora deste marco.

- D-0024-F07, 2026-11-28, errata de D-0024-F01: o escopo fechado autoriza somente a tupla exata `(pedidoId, casoId, destinatario)` aprovada em `escopo.alvos`. Valores válidos isoladamente não se combinam em um alvo novo.
- D-0024-F08, 2026-11-28, errata de D-0024-F02: `workspace_id + efeito_key` é único apenas entre intenções vivas ou aceitas. Intenção cancelada, falha ou bloqueada sem efeito não impede um mandato novo de executar o mesmo efeito lógico.
- D-0024-F09, 2026-11-28: o custo de decisão e reserva vem da tabela autoritativa do servidor por ação e canal. Custo declarado pelo cliente só é aceito quando omitido ou idêntico ao autoritativo; divergência é recusada antes da decisão.
- D-0024-F10, 2026-11-28: o kill switch global e por workspace entra na decisão inicial e na revalidação imediata antes de cada despacho. Bloqueio por pausa ou kill switch é transitório para intenção ainda não iniciada; revogação, expiração e limite seguem terminais.
- D-0024-F11, 2026-11-28: `despachando` participa da recuperação. A reconciliação consulta a captura ou recibo observável e não reenvia cegamente um efeito possivelmente iniciado.
- D-0024-F12, 2026-11-28, errata de D-0024-F05: fallback local não é implícito. Ele só existe com `MANDATOS_FALLBACK_LOCAL=1`, é reportado como `local_degradado` na API e sinalizado na UI. Sem líder durável e sem essa chave, o modo é `sem_executor` e a rota de ordens recusa antes de criar intenção.
- D-0024-F13, 2026-11-28: deduplicação entre mandatos só usa intenção viva ou aceita e grava vínculo auditável com operação e mandato de origem. Cobertura sem efeito aceito não fecha o mandato solicitante nem libera transporte duplicado.
