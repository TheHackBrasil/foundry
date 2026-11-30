# Spec 0034: tour guiado da visão geral

**Status:** entregue
**Data:** 2026-11-30
**Origem:** teste ao vivo da demo em produção mostrou que o avaliador clica nas etapas e não percebe onde o efeito aterrissa. O guia escrito (`docs/tutorial-avaliadores.md`) cobre o passo a passo, mas a pessoa no app precisa de orientação na própria tela.

## Resultado esperado

Visitante novo entende onde cada peça da demo mora sem clicar a esmo: a tela destaca o elemento real de cada etapa (demonstração, checklist, envio, agenda, casos, revisão) com um cartão explicativo, na ordem em que a pessoa precisa deles.

## Requisitos e aceite

- **RF1: spotlight.** Sequência de passos com destaque no elemento real via atributo `data-tour`, cartão com título e texto ao lado do alvo, dentro da viewport.
- **RF2: navegação.** Próximo, Voltar, Pular tour, Esc fecha, foco vai para o cartão, sem animação em `prefers-reduced-motion`.
- **RF3: uma vez.** Abre automaticamente só na primeira visita à visão geral (localStorage); reabre pelo botão flutuante "Tour guiado".
- **RF4: tolerância.** Alvo ausente ou invisível é pulado nos dois sentidos; sem nenhum alvo visível o tour encerra.
- **RF5: sem backend.** Preferência de visualização fica no navegador; nenhuma rota, evento ou dado do servidor muda.

## Gates

1. Typecheck e vitest da web (helpers puros do tour testados: posição na viewport e salto de alvos invisíveis).
2. Guard e prose-evals do repositório.
