# Brief: frente cards-operacionais

Data: 2026-11-28. Branch `wt/cards-operacionais`.

## Escopo exclusivo

Implementar a spec 0023 nos paths:

- `app/web/`
- `app/shared/`
- `app/server/`
- `specs/0023-cards-operacionais/brief-cards-operacionais.md`

Não editar BACKLOG, specs entregues, specs/README, frentes, harness/evals, documentação comum ou contratos de integração sem pedido explícito. Se um arquivo fora do escopo for indispensável, pare e reporte.

## Leitura e skills obrigatórias

Ler spec/plano/tasks da 0023, pesquisa A2UI, protótipo, revisão Codex C1-C4 e briefing UI premium. Ler a skill oficial A2UI snapshot. Aplicar `frontend-ui-engineering`, `impeccable`/`antislop-ui`, `better-accessibility`, `ui-animation`, skills de teste pertinentes e `humanizer`/copy. Browser real por agent-browser ou Playwright. Registrar uso concreto no relatório.

## Critérios principais

- Texto editado exato chega à API, validação, aprovação/auditoria e transporte local.
- Card mostra destinatário, canal, evidência, versão, revisão, confirmação e resultado.
- Repetição não duplica efeito; versão obsoleta e revogação são recusadas no servidor.
- Falha preserva rascunho; incerteza não vira sucesso; aceite SMTP não fecha divergência.
- C1-C4 corrigidos sem editar spec 0022 entregue.
- Diagnóstico curto e ação primeiro; explicação em detalhes. Não prometer streaming se só houver estudo.
- Browser real local com 320/390/desktop, temas, teclado, zoom 200%, reduced motion e console.

## Restrições

Sem push, deploy, merge em main, contatos reais, dependências A2UI nesta fatia, migração CopilotKit/AG-UI/AI SDK, benchmark pago ou segredos. Commits atômicos com identidade thisux1, sem trailers. Testes sequenciais com `--maxWorkers=1`.

## Decisões da frente

