# Plano: Spec 0022: UI premium, correções auditadas e microinterações

**Spec:** `specs/0022-ui-premium/spec.md`  
**Data:** 2026-11-28

## Resumo

A frente implementa as nove correções auditadas e o acabamento visual do briefing sem trocar a identidade do produto. A prioridade é corrigir dados e estados antes de polimento: overflow mobile, origem sintética, contraste, nomes acessíveis e sincronização da demo. Depois entram hierarquia, busca, bundle, ícones e microinterações. A validação usa API e banco locais, dados sintéticos e browser real.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
|---|---|---|
| A1 fatia vertical | sim | Demo, fila, caso, busca, dossiê e laboratório precisam funcionar contra API e banco locais. |
| A2 fronteira de dados | sim | A correção de origem separa propriedade da sessão de proveniência real ou sintética na camada de contrato, não só na copy. |
| A3 escritas/domínio puro | sim | Filtros, corrida de busca, proveniência e seleção de estados ficam em funções testáveis quando possível. |
| A4 superfície pública | sim | Spec, frente, brief e fechamento ficam indexados. Nenhuma rota nova sem necessidade. |
| A5 dados pessoais | sim | Somente dados sintéticos locais. Nenhum contato real ou produção. |
| A6 idioma/identidade/a11y | sim | pt-BR, identidade existente, contraste medido, foco, teclado, mobile e reduced motion. |
| A7 rótulo ilustrativo | sim | Demo e exemplos continuam rotulados como sintéticos mesmo quando pertencem à sessão. |
| A8 gate local | sim | Typecheck, testes, build, guard, prose, diff e browser real com evidências. |
| A9 imutável | sim | Specs 0020 e 0021 entregues não são editadas. Correções entram na 0022. |
| A10 intenção registrada | sim | Spec, plano, tasks, checklist, frente, brief e relatório final. |

## Caminhos e frente

A frente `ui-premium` escreve em `app/web/`, `app/shared/`, `app/server/` e no próprio brief da spec. A abrangência é necessária porque UI-02 pode exigir contrato de proveniência e UI-05 pode exigir sincronização da demo. Nenhuma outra frente está ativa. Integração fica com `BACKLOG.md`, `specs/README.md`, `speckit/frentes.json`, documentação comum e relatório final.

## Estratégia por ondas

1. Confirmar reprodução dos achados no HEAD atual e medir bundle inicial.
2. Onda 1: UI-01 a UI-05, primeiro com testes de comportamento ou contrato quando couber.
3. Onda 2: UI-06 a UI-09, hierarquia, sistema visual e laboratório.
4. Onda 3: microinterações da tabela, reduced motion, gravação curta e revisão independente.
5. Integração local, gates divididos e fechamento.

## Riscos e limites

- A divisão de bundle depende do grafo de importação. Se uma rota não puder ser separada sem reescrita grande, o motivo e a medida ficam registrados.
- Correções de contrato precisam preservar clientes existentes. Campos novos são aditivos.
- Movimento não pode atrasar ação crítica nem criar dependência nova.
- Não há deploy nem alteração da versão publicada nesta rodada.

## Verificação

- Web: typecheck, testes com `--maxWorkers=1`, build e análise de chunks antes/depois.
- Server/shared: testes afetados por contrato, demo e casos.
- Browser real com API e banco local isolado: 320, 390, 768 e 1440 px; claro/escuro; teclado; reduced motion; zoom 200% nas telas críticas.
- Evidências duráveis fora do repo em diretório da rodada, com screenshots e gravação curta.
- Guard, prose, frente-check e `git diff --check` antes da integração final.
