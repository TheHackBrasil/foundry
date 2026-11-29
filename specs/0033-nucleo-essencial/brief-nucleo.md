# Frente núcleo essencial

Implementar RF1 a RF3 e RF5 da spec 0033 em `wt/nucleo-essencial`, com worktree própria. Registrar decisões e evidências aqui. Não escrever no checkout integrador nem em arquivos da frente revisão.

Paths registrados em `speckit/frentes.json`. Substituir o índice wiki por lista contextual, remover a apresentação temporizada da entrada e priorizar o percurso fila, caso, mandato e evidência. Preservar URLs e leitores compartilhados. Sem nova dependência. Não apagar testes de domínio nem enfraquecer gates para passar.

## Decisões da frente

- 2026-11-29: navegação principal limitada a quatro destinos; ferramentas auxiliares permanecem acessíveis.
- 2026-11-29 (RF1): os quatro destinos do rail são Visão geral, Casos, Mandatos e Pedidos. Parceiros, Assistente IA e Laboratório ficam no grupo recolhível "Ferramentas", que abre sozinho quando a rota ativa está dentro dele e respeita a última escolha manual fora disso. O agrupamento mora em `src/navegacao.ts` (funções puras `tarefaAuxiliar`/`auxiliarAberto`); `rotas.ts` segue sendo a única interpretação de hash, então nenhuma URL mudou, só a posição visual. Cobertura em `src/navegacao.test.ts`: rotas antigas e deep links continuam nas mesmas tarefas e páginas.
- 2026-11-29 (RF2): o índice wiki do rail virou uma lista contextual de pedidos. `MenuWiki.tsx` caiu de 427 para 94 linhas: fora as seções dobráveis de parceiros, documentos e regras, o modo compacto/expandido, a persistência em `localStorage` e os GETs de versões por pedido que os documentos exigiam. `dados.ts` ficou com o que ainda tem consumidor fora do rail (`itemPedido`, `itensContatos`, `itensDocumentos`, `normalizarConsulta`, `TITULO_SECAO` e os tipos `ItemWiki`/`SecaoId`/`SeloWiki` usados por `BuscaUniversal` e `SeletorPedidoPopover`). `SecaoId` foi estreitado para as três seções que a busca universal ainda usa; `rede.ts` e seus testes não foram tocados.
- 2026-11-29 (RF3): a apresentação temporizada de insights foi removida de verdade, não escondida. Fora `ApresentacaoInsights` (autoplay de 7s, pausa/retomada, `prefers-reduced-motion` próprio), o storage `forseti:insights:v1` em `sessionStorage`, o GET `/api/metricas` que só ela consumia na mesa e o compositor `comporInsights` com seus tipos e regras (`insights.ts` caiu de 283 para 106 linhas). O CSS `.insights-*` do story saiu de `insights.css`. Em `EntradaInsights.tsx` o cabeçalho ganhou o CTA de Mandatos e o onboarding, a demo e os auditáveis passaram a renderizar depois das superfícies operacionais. `comporMudancas` e `ItemMesa` ficam, ainda usados pela mesa; `insights.test.ts` foi reescrito para o contrato que sobrou.
- 2026-11-29 (RF5): polimento limitado aos tokens existentes (`--on-rail`, `--rail-soft`, `--dur-micro`, `--ease-move`, `--r-sm`, `--fs-*`), sem nova folha nem token novo; o foco visível do rail herda o `:focus-visible` global.
- Preservado de propósito: `StoryOverlay` (consumido por `operacao/BriefingOperador.tsx`), `rede.ts`/`rede.test.ts` (leitores de `useTorre`, `PaginaOperacao`, `StatusCadeia`, `BuscaUniversal`), `listarMetricas` em `api.ts` (consumido por `PaginaOperacao`), fila/motivo/exceções/erros/upload/demo/ResultadosAuditaveis da entrada.

## Evidências

- Segunda instância Codex: lista lateral restrita ao pedido individual e assistente, evitando duplicação na entrada e na lista de pedidos. A troca entre tarefas auxiliares reabre Ferramentas mesmo após fechamento manual; o fechamento continua válido enquanto a pessoa permanece na mesma tarefa. Verificação por navegação real no browser externo.
- O browser Codex encontrou links principais com 37,25 px no celular, embora Ferramentas já tivesse 44 px. A regra mobile agora inclui os links do mesmo menu. O primeiro resultado negativo foi preservado em `browser-codex-r1/`; repetir build e browser após o ajuste.

- `npm --prefix app/web run typecheck`: exit 0.
- `npm --prefix app/web run test -- --maxWorkers=1`: 42 arquivos, 502 testes, exit 0.
- `node --check scripts/repo-guard.mjs` + `node scripts/repo-guard.mjs`: 11 checks OK, exit 0.
- `node scripts/prose-evals.mjs`: 0 duras, 14 leves (todas preexistentes fora do escopo), exit 0.
- `node scripts/frente-check.mjs`: exit 0; `git diff --check`: limpo.
- Diff da frente: 12 arquivos modificados mais 3 novos (`navegacao.ts`, `navegacao.test.ts`, `PedidoLista.test.tsx`), saldo de -1259 linhas.
- 2026-11-29 (integração): o browser reprovou o grupo auxiliar porque `.rail-nav-aux-itens` com `display: grid` vencia o comportamento nativo de `hidden` e deixava os três links visíveis mesmo fechados. Correção local em `menuwiki.css` com regra explícita `.rail-nav-aux-itens[hidden] { display: none; }`; nova medida de browser virou oráculo final da integração.
