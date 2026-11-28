# Brief: frente evals-web

Data: 2026-11-28. Branch `wt/evals-web`.

## Escopo exclusivo

Implementar o laboratório visual somente leitura em `app/web/src/laboratorio/`, a rota/navegação necessária em `app/web/src/rotas.ts` e `app/web/src/App.tsx`, e fixtures públicas em `app/web/public/laboratorio/`.

Não editar `app/server/`, `app/harness/`, `app/operador/`, documentação comum nem outros arquivos da integração.

## Skills obrigatórias

Ler e aplicar `frontend-ui-engineering`, `impeccable`, `better-accessibility` e `react-dev` antes de implementar. Para texto de interface, aplicar humanizer/antislop. Registrar no resultado quais pontos foram aplicados.

## Critérios de aceite

- Parser puro aceita `forseti-evals-relatorio@1` sem quebrar leitura do relatório operacional `forseti-harness-relatorio@1`.
- Laboratório integrado à navegação atual, em pt-BR e na identidade visual existente, não um painel desconectado.
- Lista, detalhe e comparação baseline/candidato com esperado público, observado, critérios, falhas, tokens, custo desconhecido ou fonteado, modelo, commit, limites e denominadores.
- Evidências separam fato físico, conhecimento de contraparte e declaração. Replay gravado é claramente identificado como replay.
- Superficie somente leitura. Nenhum botão executa benchmark pago, grava ledger ou causa efeito externo.
- Estados de carregamento, vazio, erro recuperável e arquivo inválido.
- Teclado, foco visível, reduced motion, mobile 320 px, desktop e contraste básico.
- Testes web passam, typecheck e build passam.
- Fixture em `app/web/public/laboratorio/` é sintética e pequena, suficiente para desenvolvimento da UI; integração substituirá ou complementará com relatórios reais.

## Restrições

Sem push, merge, deploy, contatos reais, banco de produção ou segredos. Não instalar dependência nova sem necessidade clara. Commits com identidade thisux1, sem trailers. Trabalhar apenas no worktree da frente.

## Decisões da frente

- 2026-11-28: parser e modelo normalizam o formato real emitido pelo runner integrado. Campos aditivos entram quando existem; ausência vira lacuna visível, nunca zero.
- 2026-11-28: `esperadoPublico` é exibido quando gravado no artefato. O runner integrado observado nesta data não emite esse campo, então relatórios gerados por ele mostram a lacuna. A correção pertence à integração/runner, não a esta frente.
- 2026-11-28: `truncamento` é tratado como baseline e `estruturado` como candidato porque esse é o par canônico do runner da spec. A comparação é descritiva e não afirma significância estatística.
- 2026-11-28: quando a evidência não traz `visivelAoAgente`, declaração é considerada visível ao agente e fato físico/conhecimento de contraparte são tratados como conhecimento do simulador, conforme RF13. A inferência fica rotulada na interface.
- 2026-11-28: a fixture pública é estrutural e sintética. Ela cobre comparação, custo desconhecido, abortamento por limite, critérios reprovados e as três classes de evidência, sem apresentar smoke estrutural como benchmark de modelo.
