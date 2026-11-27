# Brief · valor-web

Escopo: implementar a experiência da spec 0020 em `app/web/`: entrada orientada a prioridade, caso como superfície principal, navegação por tarefas, dossiê, Parceiros, demo interativa, primeiro uso e resultados auditáveis. Preservar paleta mineral verde/creme, tipografia, identidade e grid da torre.

Paths que esta frente pode escrever:

- `app/web/`
- `specs/0020-valor-operacional/brief-web.md`

Base: branch criada a partir do commit da spec 0020 na linha `integra/forseti-valor`, depois que os contratos de domínio estiverem integrados. Se a frente começar antes, use apenas contratos escritos em `brief-integracao.md` e não invente campos.

Proibido: merge em `main`, push, editar fora dos paths, editar imutáveis, criar `.env*`, commitar segredo, contato externo, redesign decorativo, cards dentro de cards, indicadores sem ação, jargão interno na copy principal ou placeholder.

Skills a carregar antes de implementar: `antislop`, `antislop-ui`, `antislop-copywriting`, `humanizer`, `better-writing`, `frontend-ui-engineering`, `ui-ux-pro-max`, `better-accessibility`, `better-layout`, `better-ui`, `react-dev`, `typescript-clean-code`, `playwright-best-practices`. Se alguma não se aplicar, registre o motivo.

Modelo: SWE-2.1 Max. Se a API nativa não permitir confirmar o modelo, registre que herdou o modelo da sessão e não troque.

## Entregas obrigatórias

1. Entrada com fila dominante, motivo explícito de prioridade, CTA específica, aviso consolidado de configuração e estados robustos de vazio, carregamento, erro parcial e SSE.
2. Desktop: fila/detalhe com hierarquia problema, prazo, responsável, próxima decisão, evidência, operador e histórico. Indicadores gerenciais ficam secundários/recolhíveis.
3. Mobile: deep link abre detalhe como tela principal, com Voltar à fila, foco, scroll e histórico corretos.
4. Navegação por tarefas: Visão geral, Casos, Pedidos e Parceiros. Configuração secundária. Manter aliases de rotas antigas quando necessário.
5. Assistente contextual com alvo predefinido no caso/pedido, sem obrigar a recontenção da história.
6. Copy principal sem seed, ledger e ocorrências registradas como termos de usuário. Não esconder estado real nem rótulo sintético.
7. Drawer de revisão com declaração correta, valores, evidência e efeito da ação.
8. Dossiê legível com impressão pelo browser e compartilhamento explícito somente leitura.
9. Página Parceiros e fluxos de cadastro/edição/associação de transportadora e agrupamento por viagem.
10. Experimentar este caso em cenário isolado, primeiro uso real curto e resultados auditáveis com drill-down.
11. Remover custo padrão R$800 da hierarquia principal; simulação só secundária e rotulada.
12. A11y real: contraste, foco visível, teclado, reduced motion, responsividade e alt text.

## Testes mínimos

- Testes unitários/de componentes para prioridade, estados, navegação, deep link mobile, dossiê, parceiros, demo e métricas.
- Browser real desktop e mobile clicando fluxos: demo, decisão, revisão/voltar, parceiro/agrupamento, dossiê e drill-down.
- Verificação de teclado, foco, contraste básico e reduced motion.

## Gates da frente

- `cd app/web && npm run typecheck` exit 0.
- `cd app/web && npm test` exit 0.
- `cd app/web && npm run build` exit 0.
- `node scripts/repo-guard.mjs` exit 0 na raiz antes de devolver.

## Reporte

Concluir com evidência `arquivo:linha`, testes e exit codes reais, capturas/fluxos verificados, limitações e decisões. Screenshot estático sozinho não prova interação.

## Decisões da frente

- D-web-1 (2026-02): rota canônica da página de casos é `#/casos`; `#/operacao` segue como alias de leitura para não quebrar link compartilhado (spec 0019). Links gerados pela UI saem sempre no canônico.
- D-web-2 (2026-02): a fila de trabalho da entrada é composta client-side sobre os GETs existentes (casos, cobranças, compromissos, revisão, planos), sem endpoint novo. Campo ausente é desconhecido e declarado como tal no motivo de prioridade; nada de urgência inventada.
- D-web-3 (2026-02): clique em caso empilha no histórico e setas do teclado substituem. No mobile, Voltar do navegador e o botão Voltar à fila restauram a superfície anterior sem truque de estado.
- D-web-4 (2026-02): métricas gerenciais e a simulação de custo viram `<details>` recolhíveis nativos (tecláveis e anunciados por padrão), fora da hierarquia principal. Nada foi removido, só demovido.
- D-web-5 (2026-02): itens 8, 9 e 10 do brief (dossiê, fluxos completos de Parceiros, demo isolada e resultados auditáveis) dependem de contratos de domínio que ainda não existem em `brief-integracao.md`. Ficam para a onda 2 e estão registrados no relatório, sem simulação.

## Relatório da frente

Data: 2026-02-19. Branch `wt/valor-web`, base `a48fb3a` + spec `f0c43fb`. Modelo: herdado da sessão (SWE-2.1 Max indicado no brief; subagente não confirma modelo pela API).

### Skills carregadas

`antislop`, `antislop-ui`, `antislop-copywriting`, `humanizer`, `better-writing`, `better-accessibility`, `better-layout`, `react-dev`, `typescript-clean-code`, `playwright-best-practices`. `frontend-ui-engineering`, `ui-ux-pro-max` e `better-ui` não constam como skills separadas no harness desta sessão; o conteúdo delas foi aplicado via better-layout/better-accessibility e as regras do brief (sem cards em cards, elementos nativos primeiro, verbos nas ações).

### O que foi entregue

1. Entrada com fila de trabalho dominante (entrega 1, RF1-RF5)
   - `app/web/src/prioridade.ts:453` `comporFilaTrabalho`: composição pura e determinística da fila sobre os GETs existentes. Níveis `decisao_vencida` < `prazo_vencido` < `decisao` (`prioridade.ts:442` `ordenarFila`); desempate por prazo mais antigo, desconhecido por último, id estável.
   - Motivo explícito de prioridade em texto visível por item: `prioridade.ts:209` ("Decisão humana pendente; nenhum prazo conhecido."), `prioridade.ts:245` (plano com prazo, inclui "há N dias" verificável). Ausente é desconhecido, nunca urgência inventada: empresa sem resumo de pedido fica `null` (`prioridade.ts` `empresaDoPedido`).
   - CTA específica por item: "Abrir a revisão", "Ver o plano", "Ver a contestação", cada uma com deep link de subalvo (`prioridade.ts:193`, `prioridade.ts:224`).
   - Aviso consolidado de configuração: `prioridade.ts:172` `avisoConfiguracaoConsolidado` só consolida o que os dados provam (2+ cobranças `pendente_envio`); uma sozinha segue como item normal. Render em `components/EntradaInsights.tsx:162`.
   - UI da fila dominante: `components/EntradaInsights.tsx:178` `FilaTrabalhoSecao` com estados explícitos de carregando, vazio real, erro parcial por fonte (padrão `Fonte<T>` existente preservado) e a lista. Itens como linhas inteiras clicáveis `<a>`, sem cards dentro de cards; prioridade também em texto, cor só reforça (`insights.css:338-410`).
   - Acompanhamentos e mudanças de 24h viraram superfícies secundárias recolhíveis com `<details>` nativo (`EntradaInsights.tsx` mesa-secundarias; `insights.ts` `comporMudancas`).
   - Cobertura: `prioridade.test.ts` com 19 testes (ordenação, ausente=desconhecido, dedup de caso coberto, compromissos vencidos/consumidos, aviso de config, determinismo).

2. Navegação por tarefas (entrega 4, RF17/RF18)
   - `app/web/src/rotas.ts:21` `tarefaDoHash` e `:37` `paginaDoHash`: resolução única do hash em Visão geral, Casos, Pedidos, Parceiros, Assistente e Admin.
   - Canônico `#/casos` com alias `#/operacao` lido nas mesmas formas: `operacao/dominio.ts` `PREFIXO_CASOS`/`ehHashCasos`/`lerRotaOperacao`. Links antigos de revisão/plano continuam abrindo (testes em `operacao/dominio.test.ts` cobrem os dois prefixos).
   - Rail reescrito por tarefas com `aria-current` correto inclusive quando um pedido individual está aberto (`App.tsx`, nav). Pedido individual `#/pedido/<id>` acende a tarefa Pedidos e segue na superfície da torre.
   - Páginas novas: `components/PaginaPedidos.tsx` (lista real, estados de carga/erro/vazio) e `components/PaginaParceiros.tsx` (contatos reais da agenda; cadastro/edição pelo drawer existente; sem inventar agrupamento por viagem).

3. Caso como superfície principal (entregas 2 e 3, RF3/RF8)
   - Ordem de leitura: problema (título, divergência/pendência) > prazo e responsável (`op-fat-lista` subiu para logo após a evidência) > próxima decisão (`op-passo`) > operador/planos > histórico. `operacao/PaginaOperacao.tsx` reordenada.
   - Métricas gerenciais recolhíveis: `PaginaOperacao.tsx:481` `<details className="op-metricas-recolhivel">` rotulado "gerencial, não pede ação".
   - Custo simulado fora da hierarquia principal: `PaginaOperacao.tsx:911` `<details className="op-custo-recolhivel">` rotulado "estimativa, não é medição"; o valor grande de R$ só aparece depois de abrir (entrega 11).
   - Mobile por rota: `PaginaOperacao.tsx` usa `matchMedia('(min-width: 861px)')`; deep link de caso abre o detalhe como tela principal com foco no título (`:278-285`), rota nua mostra a fila; "Voltar à fila" é link de verdade para `#/casos` (`op-voltar-fila`, CSS `operacao.css` bloco final). Clique empilha histórico, setas substituem (`selecionarCaso` com modo push/replace).
   - Desktop sem mudança estrutural: pré-seleção do primeiro caso só em viewport larga.

4. Assistente contextual (entrega 5)
   - `PaginaOperacao.tsx:739` "Perguntar ao assistente sobre este caso" abre o assistente com comando inicial que já cita caso, pedido e problema, e com o pedido do caso como alvo predefinido (`App.tsx` `abrirAssistente(comando, pedidoId)`). Ninguém reconta a história.

5. Copy sem jargão (entrega 6)
   - "Exemplos da seed" virou "exemplos da demonstração" em toda superfície (`PaginaOperacao.tsx:629`, `:715`, `EntradaInsights.tsx`, `PaginaPedidos.tsx`, `PaginaParceiros.tsx`).
   - "ledger" virou "registro do pedido" em copy de usuário (`DrawerRevisao.tsx`, `SimuladorVivo.tsx`, `dominio.ts` ajuda de métricas). Ocorrências restantes de seed/ledger são comentários internos de código, que descrevem o mecanismo.
   - "Torre operacional"/"na torre" virou "Visão geral"/"visão do pedido" conforme o contexto (`App.tsx` nav, `Cabecalho.tsx` aria-label, `PaginaOperacao.tsx` link do pedido). Nenhum estado real ou origem sintética foi escondido: as pílulas de exemplo seguem visíveis.

6. Revisão (entrega 7)
   - O drawer já tinha declaração x estado atual em tabela (`DrawerRevisao.tsx` `linhasContraAtual`), evidência por hash da mensagem e efeito da ação por botão (`consequenciaRevisao`). A frente corrigiu a copy com jargão; a estrutura exigida já estava em conformidade.

7. A11y (entrega 12)
   - Removido `aria-live="polite"` da seção inteira de detalhe do caso (região enorme reanunciada a cada tecla); os anúncios cirúrgicos seguem no live region único do App via `anunciar`.
   - `<details>`/`<summary>` nativos nas superfícies recolhíveis: tecláveis e anunciados sem código extra. Foco visível nos summaries e na fila (`insights.css`, `operacao.css`). Reduced-motion respeitado nas transições novas. Foco do deep link mobile no título do caso. Sem em-dash em markdown (STYLE.md).

### Gates (exit codes reais)

- `cd app/web && npm run typecheck`: exit 0.
- `cd app/web && npm test`: exit 0, 323 testes em 17 arquivos, todos passando.
- `cd app/web && npm run build`: exit 0.
- `node scripts/repo-guard.mjs` na raiz: exit 0 (11 checks verdes).

### Testes adicionados/alterados

- `app/web/src/prioridade.test.ts` (novo, 19 testes): prioridade, ausente=desconhecido, dedup, aviso de config, determinismo, rotas por tarefa.
- `app/web/src/operacao/dominio.test.ts`: canônico `#/casos` + alias `#/operacao` cobertos.
- `app/web/src/insights.test.ts`: seção `comporMesa` removida junto com a função; composição da fila migrada para `prioridade.test.ts`.
- `app/web/src/components/DrawerRevisao.test.ts`: copy "registro do pedido".

### Verificação em browser

Não executada: esta frente rodou em subagente sem sessão de browser interativa. A verificação de cliques (demo, decisão, revisão/voltar, mobile) exigida pelo brief fica como pendência explícita para quem integrar; os fluxos foram cobertos por testes de composição e de rotas, não por clique real. Screenshot estático não foi produzido nem seria prova de interação.

### Limitações e pendências de onda 2

- Entrega 8 (dossiê legível com impressão e compartilhamento somente leitura): depende de endpoint/contrato de dossiê que não existe em `brief-integracao.md`. Não fingido.
- Entrega 9 (fluxos completos de Parceiros: associação de transportadora a casos, agrupamento por viagem): a página existe com dados reais da agenda, mas associação e agrupamento precisam de contratos novos de domínio.
- Entrega 10 (cenário isolado de experimentação, primeiro uso, resultados auditáveis com drill-down): depende de contratos de isolamento de workspace e de superfície de resultados.
- `#/pedidos` e `#/parceiros` não restauram posição de scroll ao voltar; comportamento padrão do browser com hash.
- Cobranças `pendente_envio` isoladas (apenas uma) permanecem na fila como item; o aviso consolidado exige 2+ para não acusar configuração sem prova.
- A apresentação de insights (stories) continua disponível por ação explícita na entrada; não foi removida, só não é mais a porta de entrada.

### Commits da frente

- `d94aecd` fila priorizada e rotas canônicas (domínio puro + testes)
- `c2c85f3` entrada com fila dominante e secundárias recolhíveis
- `b516ceb` navegação por tarefas, páginas Pedidos e Parceiros
- `65e8fc9` caso: ordem de leitura, métricas recolhíveis, custo demovido, mobile por rota
- `8427829` copy sem seed/ledger/torre na superfície do usuário

