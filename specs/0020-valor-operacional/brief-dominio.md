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

