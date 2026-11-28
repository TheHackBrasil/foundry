# Brief: frente ui-premium

Data: 2026-11-28. Branch `wt/ui-premium`.

## Escopo exclusivo

Implementar integralmente a spec 0022 em três ondas: correções UI-01 a UI-05, hierarquia/componentes UI-06 a UI-09 e microinterações. A frente pode escrever em:

- `app/web/`
- `app/shared/`
- `app/server/`
- `specs/0022-ui-premium/brief-ui-premium.md`

Não editar `BACKLOG.md`, `specs/README.md`, `speckit/frentes.json`, specs entregues, documentação comum, harness/evals ou arquivos de integração sem pedido explícito. Se um arquivo fora dessa área for indispensável, pare e reporte antes de editar.

## Skills obrigatórias

Ler e aplicar antes da implementação: `impeccable`, `antislop` ou `antislop-ui`, `ui-animation`, `frontend-ui-engineering`, `better-accessibility` e `humanizer`/`antislop-copywriting` para copy. Usar `agent-browser` ou Playwright na validação. Registrar no relatório como cada skill mudou a implementação.

## Critérios de entrega

- Confirmar UI-01 a UI-09 no HEAD inicial e registrar matriz de reprodução arquivo/tela.
- Corrigir overflow sem `overflow-x:hidden` global; medir 320, 390 e 768 px.
- Separar origem sintética de propriedade da sessão por contrato aditivo quando necessário. Demo não conta como uso real e fica rotulada em fila, detalhe e dossiê.
- Medir contraste composto nos dois temas; texto comum atinge 4,5:1.
- Controles de tema e botões de ícone têm nome acessível, estado e área mínima de 44 px.
- Avançar, concluir ou resetar demo invalida e recarrega fila/caso/revisão sem resposta antiga sobrescrever a nova.
- Compactar primeiro uso, nomear etapas reais da demo, ligar conclusão ao caso/evidência.
- Trazar responsável, prazo, próxima ação e dossiê no resumo do caso, sem inventar dados ausentes.
- Corrigir Enter durante debounce e respostas obsoletas da busca.
- Medir bundle antes/depois e separar rotas pesadas quando o grafo permitir.
- Aplicar sistema visual, ícones existentes e microinterações exatamente conforme `/tmp/foundry-ui-premium-brief.md`, com reduced motion.
- Revisar laboratório depois das mudanças, inclusive comparação, replay, deep links, mobile e teclado.
- Validar com API e banco locais reais, não só preview estático. Somente dados sintéticos.

## Gates mínimos na frente

Sequenciais, com memória controlada:

- `cd app/web && npm run typecheck`
- `cd app/web && npm test -- --maxWorkers=1`
- `cd app/web && npm run build`
- testes server/shared afetados por contrato/demo com `--maxWorkers=1`
- `node --check scripts/repo-guard.mjs`
- `node scripts/repo-guard.mjs`
- `node scripts/prose-evals.mjs`
- `node scripts/frente-check.mjs` quando houver commit staged na branch
- `git diff --check`

## Restrições

Sem push, deploy, merge em main, contatos reais, credenciais em saída, dependências desnecessárias ou alteração Railway. Commits atômicos com identidade thisux1, sem trailers. Não usar `overflow-x:hidden` como remendo nem testes que só repetem classe CSS.

## Decisões da frente

- 2026-11-28: após revisão independente, operação, admin, pedidos e parceiros permanecem no pacote inicial porque são rotas centrais da operação e separá-las exigiria nova validação de prefetch, fallback e navegação profunda. Laboratório e assistente, citados como pesados na auditoria, já estão separados e recuperáveis.

- 2026-11-28: proveniência passou a ser contrato aditivo (`proveniencia`) separado de posse (`daSessao`). Dado de demonstração continua sintético mesmo quando está no workspace da sessão; seed público vira exemplo somente leitura.
- 2026-11-28: o overflow foi corrigido na geometria dos grids e no conteúdo longo, sem remendo global de `overflow-x`. A gaveta móvel também saiu da área rolável.
- 2026-11-28: primeiro uso ficou compacto por padrão e a demonstração mostra as cinco etapas reais do harness, com conclusão ligada a caso e evidências. Avançar, concluir ou resetar invalida fila, caso e revisão.
- 2026-11-28: laboratório e assistente viraram rotas sob demanda com fallback de espaço estável e erro recuperável. O pacote inicial caiu de 864,35 kB minificado e 247,39 kB gzip para 706,09 kB e 202,11 kB gzip; laboratório e assistente ficaram em chunks separados.
- 2026-11-28: movimento usa transform, opacity e stroke, com redução de movimento honrada. Não foram usados confetes, som nem métricas inventadas.

