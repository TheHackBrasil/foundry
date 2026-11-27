# Brief · valor-costura

Escopo: costurar domínio, servidor e harness depois da primeira integração da spec 0020. Esta frente existe para evitar que servidor e harness evoluam contratos em paralelo. Não implementa UI.

Paths que esta frente pode escrever:

- `app/shared/`
- `app/server/`
- `app/operador/`
- `app/harness/`
- `app/package.json`
- `app/package-lock.json`
- `app/tsconfig.json`
- `app/vitest.config.ts`
- `app/.env.example`
- `specs/0020-valor-operacional/brief-costura.md`

Base: branch criada a partir do HEAD integrado de `integra/forseti-valor` depois das três primeiras frentes.

Proibido: merge em `main`, push, editar fora dos paths, editar imutáveis, contato externo, envio real, telefonia real, SMTP externo, deploy, apagar histórico ou usar banco de produção. Bancos de teste devem ser locais e descartáveis.

Skills a carregar antes de implementar: `typescript-clean-code`, `supabase-postgres-best-practices`, `antislop`, `humanizer`, `better-writing`, `playwright-best-practices` somente se houver fluxo browser. Registrar o motivo quando uma skill não se aplicar.

Modelo: SWE-2.1 Max, herdado pelo perfil interno da sessão. Não usar perfis personalizados com modelo fixado em SWE-2 Max.

## Achados de integração a corrigir

1. Harness usa namespace `demo-<slug>-<hash>-g<N>` e domínio usa prefixo `demo:`. Definir um formato canônico compatível com a harness já entregue, sem deixar bypass de política. Recomendação: `demo-`, com validação estrita e geração server-side.
2. `enviarCobranca` bloqueia namespace demo, mas a demonstração local precisa usar sink SMTP loopback explícito. Permitir somente transporte local injetado e continuar bloqueando SMTP de ambiente ou host não loopback.
3. `enviarCobranca` re-resolve a agenda legada e pode sobrescrever contato/destinatário da transportadora vinculada. Preservar prioridade do contato específico da transportadora. Teste com duas transportadoras no mesmo workspace.
4. Servidor ainda não aceita namespace demo como sessão porque o cookie é UUID-only. Criar fluxo explícito server-side; não aceitar namespace arbitrário forjado pelo cliente sem criação pelo servidor.
5. Harness `--upload` está bloqueado porque a fronteira server-side não existe. Destravar apenas se o fluxo real estiver implementado e testado.

## Contrato server-side da demo para a UI

Implementar ou ajustar com este formato exato, salvo errata registrada no brief antes da UI integrar:

- `POST /api/demo/sessoes` cria sessão de demonstração, grava cookie do workspace demo e responde `{ namespace, rotulo, quota, estado }`.
- `POST /api/demo/cenarios` cria cenário sintético no namespace da sessão e responde `{ estado, proximaAcao }`.
- `GET /api/demo/cenario` responde `{ estado, proximaAcao, passos }` ou 404 quando não houver cenário.
- `POST /api/demo/cenario/avancar` executa somente a próxima ação e responde `{ estado, proximaAcao, passo }`.
- `POST /api/demo/reset` cria nova geração sem apagar eventos antigos e responde `{ namespace, estado }`.
- Todo payload inclui `sintetico: true` e rótulo legível de dado sintético.
- Relógio acelerado é declarado em campo próprio, nunca como tempo real medido.
- Nenhuma rota de demo chama adaptador real externo. Mesmo com `OPERADOR_WORKSPACES=*`, e-mail, WhatsApp, telefonia, webhook e notificações reais ficam bloqueados ou confinados a loopback local explícito.

## Entregas obrigatórias

1. Namespace canônico único em shared, harness e servidor, com teste de wildcard e teste de namespace forjado.
2. Sessão/cenário/avanço/reset da demo server-side, isolados por namespace, com quota e sem efeito externo real.
3. Cenário com cobrança, resposta insuficiente, retorno prometido, revisão e conclusão usando parsers/pipeline/projeções reais sempre que tecnicamente possível.
4. Primeiro uso real local passa pelo servidor integrado: upload, pedido, transportadora/contato, revisão de ambiguidade, primeira exceção e continuação posterior.
5. Contato correto da transportadora vinculada em criação e envio de cobrança, com duas transportadoras no mesmo workspace.
6. Dossiê compartilhado segue somente leitura; testar escrita, contestação e vazamento de contato/segredo.
7. Métricas separam real, seed e demonstração mesmo quando a sessão atual é demo.
8. Atualizar testes da harness que caracterizam comportamento legado para a semântica nova da spec.

## Gates da frente

- `cd app && npx tsc --noEmit` exit 0.
- `cd app && npx vitest run shared server operador --maxWorkers=1` exit 0.
- `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1` exit 0, ou limitação exata com evidência.
- `cd app && timeout 45s npx tsx harness/harness.ts --demo-interativa --seed costura --relatorio /tmp/valor-costura-demo.jsonl` exit 0.
- `cd app && timeout 45s npx tsx harness/harness.ts --primeiro-uso --relatorio /tmp/valor-costura-primeiro.jsonl` exit 0.
- `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` exit 0.

## Reporte

Concluir com evidência `arquivo:linha`, exit codes reais, limitações e decisões. Não declarar ponta a ponta se a UI ou browser ainda não foram costurados.

## Decisões da frente


## Relatório da frente

