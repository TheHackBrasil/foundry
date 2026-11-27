# Brief · valor-domínio

Escopo: implementar a fundação de domínio e servidor da spec 0020: prioridade, consequência, ciclo de decisão, transportadoras/viagens, dossiê, compartilhamento seguro, métricas auditáveis e APIs consumíveis pela UI.

Paths que esta frente pode escrever:

- `app/shared/`
- `app/server/`
- `app/operador/`
- `app/package.json`
- `app/package-lock.json`
- `app/tsconfig.json`
- `app/vitest.config.ts`
- `app/.env.example`
- `specs/0020-valor-operacional/brief-dominio.md`

Base: branch criada a partir do commit da spec 0020 na linha `integra/forseti-valor`.

Proibido: merge em `main`, push, editar fora dos paths, editar imutáveis, criar `.env*`, commitar segredo, contato externo, envio real, deploy, apagar histórico, usar banco de produção, contornar aprovação humana ou criar workflow paralelo.

Skills a carregar antes de implementar: `typescript-clean-code`, `supabase-postgres-best-practices`, `antislop`, `humanizer` para texto em markdown, `better-writing` para strings de API quando houver. Se alguma não se aplicar, registre o motivo no relatório.

Modelo: SWE-2.1 Max. Se a API nativa não permitir confirmar o modelo, registre que herdou o modelo da sessão e não troque.

## Entregas obrigatórias

1. Fila priorizada por regra determinística: prazo vencido/próximo, janela operacional e decisão humana. Motivo explícito e campos ausentes como desconhecidos. Falha repetida de configuração consolidada.
2. Dados operacionais mínimos com fonte/autoria: janela de recebimento, responsável, prazo de resposta, tolerância quando houver regra configurada.
3. Decisão humana fundamentada e ações por setor, com autor, motivo, prazo, evidência, ciência e conclusão. Integração com canais existentes por outbox/aprovação, sem envio real nesta rodada.
4. Pelo menos um teste de divergência documental e um de entrega declarada sem comprovante. Decisão não encerra pendência física indevidamente.
5. Transportadora estável por workspace, contatos separados por transportadora, pedidos associados e agrupamento por viagem/romaneio. Resolver a colisão da unicidade atual da agenda observada em `app/server/store.ts`.
6. Aproveitar CNPJ de CT-e como candidato forte quando válido. Nome parecido não inferi identidade. Resposta ambígua vai para revisão.
7. Dossiê legível por projeção, separando declarado, confirmado, comprovado e integridade. Credencial de compartilhamento somente leitura sem poder de contestação/escrita.
8. Métricas auditáveis com unidade, janela, denominador, workspace, separação demo/real e drill-down. Retries não viram trabalho distinto. Custos só com regra/fonte adequada.
9. APIs suficientes para a UI implementar sem inventar dados.

## Testes mínimos

- Store/schema: isolamento por workspace, unicidade e aditividade.
- Prioridade: prazo vencido/próximo/ausente, janela desconhecida, decisão pendente, configuração repetida consolidada.
- Decisão: divergência documental e entrega sem comprovante.
- Transportadora: duas transportadoras no mesmo workspace, contatos independentes, CNPJ ambíguo, agrupamento de viagem, matching forte e ambíguo.
- Dossiê/compartilhamento: credencial de leitura não escreve nem contesta; outro workspace não lê.
- Métricas: composição, drill-down, exclusão demo/real e retries.

## Gates da frente

- `cd app && npx tsc --noEmit` exit 0.
- `cd app && npx vitest run shared server operador --maxWorkers=1` exit 0, ou relatório preciso de testes não relacionados que já falhavam na base com evidência.
- `node scripts/repo-guard.mjs` exit 0 na raiz antes de devolver.

## Reporte

Concluir com evidência `arquivo:linha` por entrega, testes executados com exit code real, limitações e decisões. Não declarar ponta a ponta se só testes com mocks passaram.

## Decisões da frente


## Relatório da frente

### Decisões da frente

- Prioridade determinística fica em `app/shared/prioridade.ts:102` e ordenação estável em `app/shared/prioridade.ts:146`. Campos ausentes viram estado desconhecido e não pontuam urgência; SMTP ausente vira um aviso consolidado por código em `app/shared/prioridade.ts:163` e a API aponta correção real em `app/server/rotas-valor.ts:128`.
- Entrega declarada, ciência e prova ficam separadas em `app/shared/entrega.ts:38`. `confirmar` não fecha pendência de entrega sem comprovante válido (`app/shared/casos.ts:114`); o motor exige declaração e vínculo válido (`app/shared/casos.ts:190`). Conclusão humana de ação com evidência encerra o caso com autoria em `app/server/rotas-valor.ts:265`.
- Decisões e dados operacionais usam tipos fechados e autoria em `app/shared/decisao.ts`. O schema aditivo e isolado por workspace está em `app/server/valor-store.ts:13`, com tabelas para dados, decisões, ações, transportadoras, contatos, viagens e compartilhamentos. `events` continua append-only; decisões e vínculos também viram eventos.
- Transportadoras usam CNPJ validado por dígitos e nunca nome parecido (`app/shared/transportadoras.ts:63`). CT-e usa `dados.transportadora` do próprio CT-e, não o emitente da NF-e, em `app/server/pipeline.ts:118`; ausente, inválido ou ambíguo vai à revisão. Cobranças passam a preferir o contato da transportadora vinculada em `app/server/cobranca.ts:41`.
- O matching de resposta com referências conflitantes não aplica em massa: vira revisão `referencia_ambigua` em `app/server/pipeline.ts`. CRUD, contatos independentes, viagens e cargas estão nas rotas `app/server/rotas-valor.ts:347` e `app/server/rotas-valor.ts:392`.
- Dossiê separa narrativa, estado probatório e integridade em `app/shared/dossie.ts:70`; a integridade nunca é apresentada como veracidade. Compartilhamento usa escopo `dossie_leitura`, token fora do banco em claro e filtro de segredos/contatos (`app/server/rotas-valor.ts:326`). POST com a mesma credencial falha em `app/server/rotas-valor.ts:343`.
- Métricas auditáveis ficam em `app/shared/metricas-operacionais.ts:103` e na API `app/server/rotas-valor.ts:417`: unidade, janela, denominador, origem real/seed/demo, composição e rota de drill-down. Retries são deduplicados por caso/cobrança/chave. Custo não entra como impacto real.
- Namespace de demonstração usa prefixo `demo:` (`app/shared/namespaces.ts:7`). A política recusa demo mesmo com `OPERADOR_WORKSPACES=*` (`app/operador/politica.ts:65`); cobrança SMTP e notificação Nvoip/webhook também bloqueiam efeito real (`app/server/cobranca.ts:140`, `app/server/nvoip.ts:135`).

### Evidências e testes

- `server/valor.test.ts`: 9 testes cobrindo prioridade, entrega sem prova, decisão/ciência/conclusão, dossiê read-only, transportadoras independentes, fila, métricas, CNPJ e demo. Exit 0 em execução isolada.
- `server/fase1-0017.test.ts` foi atualizado para a nova regra de entrega comprovada.
- Gates já executados nesta árvore: `cd app && npx tsc --noEmit` exit 0; `node --check scripts/repo-guard.mjs` exit 0; `node scripts/repo-guard.mjs` exit 0; `node scripts/prose-evals.mjs` exit 0.
- `cd app && npx vitest run shared server operador --maxWorkers=1` exit 0: 45 arquivos passaram, 3 foram pulados; 723 testes passaram e 21 foram pulados.

### Limitações

- Não houve envio externo real nem uso de banco de produção. Testes usaram PGlite local/em memória.
- A UI e o harness de demonstração pertencem a outras frentes; aqui ficaram contratos e bloqueio de efeitos reais no núcleo.
- O agrupamento por viagem está persistido e exposto; uma campanha outbound específica por viagem ainda depende da integração da frente de harness/UI com os canais existentes.
- O modelo executado foi o herdado da sessão pelo subagente embutido; a API nativa não expôs confirmação independente de modelo.
