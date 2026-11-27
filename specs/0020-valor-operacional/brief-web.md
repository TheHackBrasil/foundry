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

