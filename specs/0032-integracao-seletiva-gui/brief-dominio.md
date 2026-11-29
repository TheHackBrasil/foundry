# Brief: domínio da integração Gui

Base: consolidação Devin registrada pelo orquestrador. Fonte Gui:
`80f34dd`, somente leitura no checkout `foundry-wt-audit-gui`.

Executar RF2, RF3, RF4, RF6 e RF7 da spec 0032, conforme inventário aprovado
pelo orquestrador. Comparar comportamento existente antes de copiar.
Publicar contratos tipados para UI/evals antes de implementar dependências.
Integrar os módulos úteis de memória, sugestões, leitura de comprovante
e decisão; manter todo efeito na fronteira de autorização atual.

Paths: `app/operador/`, `app/server/`, `app/shared/`, `app/package.json`,
`app/package-lock.json`, `app/tsconfig.json`, `app/vitest.config.ts`, este
brief e `contratos-integracao.md`. `app/.env.example` somente exemplos
públicos sem valores reais. Não editar UI, harness, índices ou outras specs.

Aceite: testes afetados, typecheck app e guards. Provar isolamento,
permissão de inferência, OpenAI padrão, dado ausente e divergente, ausência
de efeito sem mandato e execução positiva sob mandato. Nenhum contato ou
inferência externa real. Commit local; o orquestrador integra.

## Decisões da frente

- A política por níveis do Gui não substitui mandato, intenção e recibo.
- Portal/SMS e tools de escrita sem costura completa ficam no inventário
  como adiados; não incluir handlers ativos ou código sem consumidor.
