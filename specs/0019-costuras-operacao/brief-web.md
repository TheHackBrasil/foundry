# Brief · costuras-web

Base: branch `integra/forseti-costuras` no worktree indicado pelo orquestrador.
Spec: `specs/0019-costuras-operacao/spec.md`, `plan.md`, `tasks.md` e `checklist.md`.
Modelo: SWE-2.1 Max. Não troque de modelo.
Skills obrigatórias antes de implementar: frontend-ui-engineering, react-dev, better-accessibility, accessible-animation, better-writing, typescript-unit-testing.

## Escopo

Implementar T030 a T034: entrada como mesa permanente, stories como apresentação opcional, deep links, caso como investigação única, navegação contextual entre pedido/evidência/revisão/operador e remoção de botões cenográficos.

Pontos de atenção obrigatórios:
- Preserve identidade visual, grid e motion atuais. A tarefa é comportamento e hierarquia operacional.
- Não invente métricas. Use contratos reais já integrados na branch base.
- Não use "desde a última visita" sem marcador persistido; prefira período verdadeiro explícito.
- Deep links não podem conter token, segredo, credencial ou PII.
- Voltar da revisão restaura o caso.
- Ação só aparece quando o servidor executa de verdade.
- Cobrir carga, vazio, erro, dados parciais, teclado, foco, contraste, reduced motion e responsividade.

## Paths que esta frente pode escrever

- `app/web/`
- `specs/0019-costuras-operacao/brief-web.md`

## Critérios de aceite da frente

- Entrada mostra decisões humanas, acompanhamentos e mudanças reais com deep links específicos.
- Stories podem ser reabertos sem esconder a mesa permanente.
- Caso abre por deep link e mostra estado, motivo, responsável, prazo quando existir, próxima ação, linha do tempo e evidências.
- Revisão abre a declaração correta com fonte, trecho, campos atuais/propostos e consequência; voltar restaura contexto.
- `cd app/web && npm run typecheck` exit 0.
- `cd app/web && npm run test` exit 0.
- `cd app/web && npm run build` exit 0.
- Checklist A6 sem achado alto.

## Proibido

- Push, merge em `main`, force-push, rebase sobre trabalho de outra frente.
- Editar `.env*`, fontes primárias, specs entregues ou arquivos fora dos paths.
- Efeitos externos reais: ligação, mensagem, compra, deploy ou chamada real a fornecedor.
- Declarar revisão independente feita por você mesmo.
- Commit com trailers ou identidade diferente da configurada no clone.

## Execução

1. Leia constituição, AGENTS.md, STYLE.md, spec, plano, tasks e este brief antes de editar.
2. Carregue as skills listadas e diga no relatório quais usou.
3. Trabalhe no worktree da frente, em branch `wt/costuras-web`.
4. Faça commits atômicos locais, em pt-BR, sem trailers.
5. Rode os gates possíveis dentro da sua área e cole exit codes reais.
6. Se uma escolha rotineira não estiver coberta, siga a convenção do repo e registre em "Decisões da frente" ao final deste brief.
7. Não edite arquivos de outra frente. Se faltar contrato, implemente o que depender só da sua área e reporte o contrato necessário.

## Reporte obrigatório

- Conclusão por critério, com evidência `arquivo:linha`.
- Testes rodados, comando exato e exit code real.
- O que ficou pendente e por quê.
- Lista de commits locais.
- Decisões novas da frente.

## Decisões da frente

- D-web-01: deep links ficam `#/operacao/caso/<id>` com subalvos `/revisao(/<itemId>)` e `/plano(/<planoId>)`, mais a rota solta `#/revisao(/<itemId>)` para a fila sem caso. Só ids na URL: nenhum token, segredo ou PII (A7). Seleção pela UI grava o link com `replaceState` (setas da fila não podem encher o histórico); abrir a revisão empilha a rota e fechar faz `history.back()`; entrada direta por link fecha com `replaceState` na rota de saída. Implementação em `app/web/src/operacao/dominio.ts` (`lerRotaOperacao`, `linkCaso`, `linkCasoAlvo`, `linkRevisao`, `rotaRevisao`, `rotaSairRevisao`, `ehRotaRevisao`, `itemIdRotaRevisao`) e `app/web/src/App.tsx`.
- D-web-02: a mesa permanente é composição pura (`comporMesa` em `app/web/src/insights.ts`) sobre os GETs existentes: casos, métricas, cobranças, fila de revisão e um fanout de planos limitado aos casos ativos da sessão (teto de 12 GETs). Nenhum endpoint novo. Cada fonte cai no próprio estado (`Fonte<T>` em `EntradaInsights.tsx`): erro mantém o último dado bom com aviso explícito, nunca tela quebrada.
- D-web-03: a seção "mudanças" usa janela fixa de 24 horas explícita (`JANELA_MS`), cap de 6 itens, ordenada por data decrescente. Sem dados de mudança inventados: só `abertoEm`, `resolvidoEm`, `ultimaRespostaParceiro.em` e `respondidaEm` reais.
- D-web-04: `prazoDoCaso` lê prazo só de fontes reais: cobrança `enviada` vale `expiraEm`, plano `proposto` vale `prazo`; o mais próximo vence. Cobrança com `casoId` pertence ao caso; sem `casoId` (registro legado) vale o vínculo por `pedidoId`.
- D-web-05: consolidação por exceção canônica (RF14) lê `excecao` do GET /api/casos sem reescrever a fila: chip sob o título diz "ocorrência da mesma exceção" ou "esta exceção já apareceu N vezes" (`vezes = recorrencias + 1`), e o detalhe lista principal e irmãos (até 4) como links. Nada é escondido.
- D-web-06: com `excecoesAbertas` presente nas métricas, os cartões separam "Exceções abertas" (identidades canônicas) de "Ocorrências abertas" (casos no ledger), com ajuda dizendo que contam coisas distintas (RF13). Sem o campo, cai no cartão único "Casos abertos".
- D-web-07: revisão em contexto (`RevisaoContexto`) sobe as declarações do pedido no topo e mantém o "Restante da fila" abaixo, sem esconder item. A coluna "No pedido agora" lê `obterPedido` por pedido citado em declaração `status_declarado` (cache por pedido, invalidado quando uma decisão grava). A consequência mostrada é a real do pipeline: proposta re-roda a planilha e salva template, declaração grava no pedido e avisa o operador, documento genérico grava no ledger. Não existe ação "corrigir": a API só aceita aprovado ou descartado.
- D-web-08: a apresentação de insights continua reentrável por ação explícita ("Ver/Rever a apresentação") e abre sobre a mesa, que é permanente por padrão. Itens ligados a dados de seed ganham a pílula "exemplo" (`daSessao !== true`), pois a escrita é da sessão.
