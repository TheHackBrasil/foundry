# Aceite local do núcleo essencial

Data: 2026-11-29. Branch: `integra/gui-sobre-devin`. Base: `bf4e209`.
Candidato de código final: `a60a366`. Segunda instância: Codex.

## Entrega

A integração Gui já havia sido aceita externamente em `fd46644`, com
27 casos sintéticos e todos os guards verdes. O registro está no
[aceite da 0032](../0032-integracao-seletiva-gui/aceite-externo.md).

Nesta rodada foram aposentados a apresentação temporizada da home, seu
timer e armazenamento de sessão, o GET de métricas exclusivo, a composição
de insights sem consumidor e seus estilos. O índice wiki perdeu as seções
duplicadas de parceiros/documentos/regras, as preferências de apresentação
e as consultas por pedido que serviam só àquele índice.

O menu principal tem Visão geral, Casos, Mandatos e Pedidos. As ferramentas
auxiliares continuam acessíveis nas mesmas URLs. A lista lateral só aparece
no pedido individual e no assistente. Entrar em outra tarefa auxiliar
reabre o grupo, mesmo após fechamento manual na tarefa anterior.

O drawer agora quebra nomes de arquivo, rótulos e ações sem corte interno.
Os alvos do menu mobile têm 44 px; o seletor considera a cascata global.
A inspeção independente das imagens confirmou a leitura e o foco visível.
Saldo de código/CSS web, excluindo testes: 992 linhas removidas. A extração
do card de revisão preserva o drawer como único dono do estado e da API.

Permaneceram: fila priorizada e seus erros/avisos, upload, casos, aprovação
por mandato, guardrails, privacidade, evidências, cache compartilhado,
briefing do operador com escopo explícito, demo isolada, resultados,
laboratório/evals e rotas antigas. Não houve mudança no código de servidor,
operador, domínio ou provedor nesta rodada. OpenAI permanece principal.

## Evidências da segunda instância

| Gate | Resultado |
| --- | --- |
| Testes web | 515/515, 42 arquivos, exit 0 |
| Integração Gui | 58/58, exit 0 |
| Mandatos adversariais | 24/24, exit 0 |
| Rotas e executor de mandatos | 26/26, exit 0 |
| Fixture estática da demo | 5/5, exit 0 |
| Typecheck app e web | exit 0 |
| Build app e web | exit 0 |
| Syntax guard, repo guard, prose evals, diff check | exit 0; 11 checks; 0 ocorrências duras |
| Browser independente | 47/47, exit 0; sem erros de página ou console |

Os 628 testes selecionados passaram. O caso positivo das rotas/executor
exige dois efeitos capturados e zero confirmações após a aprovação;
também há casos de pausa/revogação, escopo e deduplicação.

A bateria completa acima rodou sobre `48c764d`. Depois dela mudou apenas
um seletor de CSS mobile e o registro no brief. Typecheck, 515 testes web
e build web foram repetidos; o build e o browser finais incluem `a60a366`.
Não se reapresenta essa repetição como nova execução do servidor.

O browser usou Chrome 152, AMD RX 580, ANGLE/OpenGL e Mesa. Composição e
rasterização foram verificadas antes e depois, sem renderer por software.
Cobertura: desktop 1440, 390 e 320 px; claro/escuro; geometria do card e
filhos com arquivo longo; conclusão sem pedido; menu/rotas; troca entre
auxiliares; teclado/foco/Escape; reduced-motion; Agenda e Auditoria.
Contraste da ação principal: 10,81 no claro e 14,71 no escuro.

O primeiro browser Codex reprovou alvos de 37,25 px; o segundo mostrou que
o CSS global sobrepunha o ajuste inicial. Os dois controles negativos
foram preservados. O resultado final confirma 44 px no celular.

Artefatos locais fora do Git, relativos à raiz do workspace:
`auditorias/2026-11-29-nucleo-essencial/`. Incluem `verificacao-codex/`,
`browser-codex/resultado.json`, capturas e SystemInfo antes/depois,
`browser-codex-r1/`, `browser-codex-r2/`, scripts reproduzíveis e
`RESULTADO-DEVIN.md`. O Devin registrou 62 checks de browser próprios e
revisão nativa independente; Codex corrigiu os pontos residuais acima.

## Limites e continuidade

Tudo foi validado com dados sintéticos, portas falsas e serviços locais.
O ensaio Docker durável não foi reexecutado: havia volume de outra rodada.
O executor/rotas tiveram novo teste positivo local; não há nova alegação
de recuperação DBOS ou de transporte, voz e inferência de produção.

Continuam fora desta entrega a implantação privada completa, a migração
dos efeitos legados e canais adiados na 0032. O rótulo técnico de campo na
fila, reproduzido também antes desta rodada, segue registrado para uma
próxima melhoria do formatter compartilhado.

**Veredito:** aceite local concluído. Alterações permanecem locais;
nenhum push, merge em main/staging, deploy ou publicação foi realizado.
