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

Nenhuma ainda.
