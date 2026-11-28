# Brief: frente cards-operacionais

Data: 2026-11-28. Branch `wt/cards-operacionais`.

## Escopo exclusivo

Implementar integralmente a spec 0023 nas cinco ondas nos paths:

- `app/web/`
- `app/shared/`
- `app/server/`
- `specs/0023-cards-operacionais/brief-cards-operacionais.md`

Não editar BACKLOG, specs entregues, specs/README, frentes, harness/evals, documentação comum ou contratos de integração sem pedido explícito. Se um arquivo fora do escopo for indispensável, pare e reporte.

## Leitura e skills obrigatórias

Ler spec/plano/tasks da 0023, `/tmp/foundry-devin-a2ui-direcao.md`, pesquisa A2UI, protótipo e README, revisão Codex C1-C4, briefing UI premium e skill oficial A2UI. Aplicar `frontend-ui-engineering`, `impeccable`/`antislop-ui`, `better-accessibility`, `ui-animation`, skills de teste pertinentes e `humanizer`/copy. Browser real por agent-browser ou Playwright. Registrar uso concreto no relatório.

## Execução obrigatória por ondas

1. Reproduzir e corrigir C1-C4; ligar mensagem editada à operação real com contrato, validação, aprovação, auditoria e transporte local.
2. Implementar cards de divergência/decisão, cobrança editável e execução/resultado persistente.
3. Criar área persistente e entrega progressiva da primeira UI útil sem apresentar dado parcial como final.
4. Integrar A2UI 1.0 real com catálogo próprio, adaptador, SSE, API autenticada, segurança de lista permitida, lazy loading e bundle medido.
5. Implementar revisão documental, simulação e comparação dentro das capacidades reais do domínio.

Não encerrar após a onda 1. Se um limite externo real impedir continuidade, commite o que estiver verde e reporte o ponto exato de retomada.

## Critérios principais

- Texto editado exato chega à API, validação, aprovação/auditoria e transporte local.
- Repetição não duplica efeito; versão obsoleta e revogação são recusadas no servidor.
- Falha preserva rascunho; incerteza não vira sucesso; aceite SMTP não fecha divergência.
- Cards persistem após reload e atualizam sem empilhar cópias, perder foco ou apagar edição.
- A2UI não executa HTML/JS/URL/ferramenta arbitrária; servidor continua autorizando.
- Diagnóstico curto e ação primeiro; explicação em detalhes. Texto livre permanece quando a pergunta não pede operação.
- Browser real local com 320/390/768/1440, temas, teclado, zoom 200%, reduced motion e console.
- Medir bundle inicial/chunks antes/depois, tempo até primeiro card utilizável, turnos/cliques e fidelidade da edição.

## Restrições

Sem push, deploy, merge em main, contatos reais, migração CopilotKit/AG-UI/AI SDK, segundo LLM para UI sem necessidade medida, benchmark pago ou segredos. Commits atômicos com identidade thisux1, sem trailers. Testes sequenciais com `--maxWorkers=1`.

## Decisões da frente

- 2026-11-28: skills aplicadas: frontend-ui-engineering para estados e composição, impeccable e antislop-ui para hierarquia e prosa, better-accessibility para foco, contraste, reduced motion e live regions, ui-animation para motion mínimo, humanizer e better-writing para rótulos, skills de teste TypeScript e browser para validação. A skill oficial A2UI foi seguida no ponto crítico: o renderer usa os pacotes instalados e o contrato do README, não código escrito de memória.
- 2026-11-28: o texto editado da cobrança virou parte do contrato de `/api/notificar` com `mensagem`, `versao` e `operacaoId`. A versão observada é `totalEventos` da projeção; a deduplicação acontece dentro da trava do pedido e varre o ledger antes de rejeitar por versão, porque a própria notificação muda a versão. Essa ordem preserva retry seguro sem transformar o primeiro efeito em conflito falso.
- 2026-11-28: a primeira UI útil passou a ser emitida antes da síntese textual final no motor do agente. O teste de ordem do SSE foi atualizado porque a nova ordem é requisito da spec, não regressão.
- 2026-11-28: execução e resultado usam projeção do ledger, não estado de stream. O card é recriado após reload e mostra canal, destino, motivo, texto auditado e operação quando existirem. Aceite de transporte continua apenas aceite de transporte, sem fechar divergência.
- 2026-11-28: A2UI entrou como fatia isolada e carregada sob demanda no cartão de cobrança. O catálogo contém apenas `CobrancaOperacional`; o adaptador emite `createSurface`, `updateDataModel` e `updateComponents` v1.0 com ação nomeada, versão dinâmica e operação idempotente. Nenhum HTML, script, URL ou componente arbitrário do modelo é aceito.
- 2026-11-28: C1 foi corrigido movendo a regra de reduced motion para depois das animações da demo. C2 usa token `--on-ok` por tema. C3 colocou namespace, pedido sintético e quota em `Detalhes técnicos` e tirou SMTP local do rótulo principal. C4 depende de recaptura final estável.
- 2026-11-28: a revisão documental profunda, comparação de planos com alternativas de domínio e a área persistente do caso ainda não receberam implementação nova nesta frente. O comparador ganhou decisão explícita por ação e a simulação já existente permanece separada de execução. Esses itens não devem ser declarados completos na integração sem trabalho adicional.
