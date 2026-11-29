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
- Corroboração é portão no destino satisfacao: divergência ou promoção
  vazia vai a revisão (`campos_divergentes`); só os campos corroborados
  promovem. No Gui a concordância era só sinal da confiança composta.
- Memória e resumo leem `resposta_cobranca`, o tipo equivalente da base,
  no lugar do `resposta_classificada` do Gui (inexistente aqui).
- `DepsResposta.hoje` injeta a data de referência do parser (São Paulo
  por padrão), como no Gui; testes usam corpos com data completa.
- Permissão de visão vive em `operador_workspace_config`
  (`permissao_visao`), relida por chamada e negada por padrão.
- `GET /api/casos/:id/canais` responde pela mesma regra da escada
  (agenda, adaptador e allowlist); `sem_canal` distingue adaptador
  ausente de agenda vazia e `preferido` só sai quando o canal preferido
  também está autorizado.
- Comprovante identificado é sujeito à política antes dos gates de
  visão: permissão negada, visão desligada ou leitura falha abrem revisão
  com a evidência guardada e o arquivo nunca cai no `parsePdf` nem em
  outra chamada externa. `conferirEntrega` sem dado comparável sai
  `inconclusiva` com revisão `leitura_inconclusiva`; ausência de
  divergência não é conferência.
- `PUT /api/operador/permissoes/visao` escreve só no workspace da
  sessão: `workspaceId` divergente responde 403 e inválido 400.
- `sem_vinculo` virou `pedido:<pedidoId>`: sem identidade comprovada a
  memória fica por pedido e `gerarSugestoes` só emite para `transp:` e
  `contato:`, nunca preferência compartilhada.
- O decisor ganhou consumidor consultivo `POST
  /api/casos/:id/proxima-acao`: contexto do ledger filtrado pelas
  guardas do fluxo, proposta como dado, nenhum efeito.
- A espera de religar é configurável (`OPERADOR_ESPERA_RELIGAR_MIN`,
  default 5) e depois do `recv` o fluxo relê a autoridade
  (`autoridadeParaReligar`): pausa, revogação, caso fechado ou opt-out
  durante a espera encerram; incerto nunca retenta.
- Decisão de sugestão e ajuste da preferência gravam na mesma transação
  sob `pg_advisory_xact_lock` (`travarConfigWorkspace`): decisões
  simultâneas serializam e nunca se perde atualização.
