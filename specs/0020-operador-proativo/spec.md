# Spec 0020: operador proativo, com memória, painel e conversa

**Status:** aprovada (pedido do usuário em 28/11: "implemente todas essas frentes"; padrões registrados em Clarificações)
**Origem:** proposta de 28/11 depois da spec 0019 (operador autônomo por política), comparando o operador com agentes autônomos de uso pessoal; BACKLOG 43 (transportadora como entidade) e 51 (variedade das respostas).
**Data:** 2026-11-28

Terminologia da spec 0019: "operador" é o processo automático; "analista" é a pessoa; "política" são os limites do backoffice.

## Problema e resultado esperado

Com a spec 0019 o operador decide e age sozinho dentro da política, mas só depois que um caso abre, só olha aquele caso, não lembra de nada entre um caso e outro, e a única forma de saber o que ele fez é abrir caso por caso. O analista também não tem como pedir nada a ele em português.

O resultado esperado é um operador que age antes do problema (varre a carteira e abre caso quando a previsão se aproxima sem confirmação), lembra como cada transportadora costuma responder e usa isso para escolher canal e horário, aceita aviso espontâneo da transportadora por e-mail, avisa o analista só quando escala, mostra num painel o que fez no dia e responde ao analista pelo Assistente IA: o que fez, por quê, e ações pedidas em português que passam pela mesma política.

## Fora de escopo

- WhatsApp de entrada e de saída: depende do app na Meta (T743 da 0018). A entrada espontânea desta spec é por e-mail e já nasce pronta para o WhatsApp entrar pelo mesmo caminho.
- Transportadora como entidade do pedido (BACKLOG 43): a memória desta spec é por contato da agenda (parte transportadora do workspace), sem migração de modelo.
- Aprendizado implícito sobre texto de terceiros: a memória guarda contagens e tempos, nunca texto (D7 do adendo da 0018).
- Ação do Assistente IA fora da política: pedido em português vira ação tipada e passa pelos mesmos limites; compromisso continua com o analista.

## Histórias

### US1: analista quer que o operador aja antes do problema

- **Dado** um pedido da sessão com previsão de entrega nas próximas `VARREDURA_HORAS` e sem status de entrega **Quando** a varredura roda **Então** abre uma pendência "previsão próxima sem confirmação" e, com o operador habilitado, ele assume o caso.

### US2: analista quer que o operador lembre de cada transportadora

- **Dado** tentativas anteriores com a mesma transportadora **Quando** o operador decide **Então** o contexto leva, por canal, quantas tentativas houve, quantas tiveram resposta e o tempo médio até a resposta, e o motivo da decisão pode citar isso.

### US3: analista quer aviso espontâneo da transportadora sem cobrança antes

- **Dado** um e-mail novo de um endereço da agenda da transportadora, sem cobrança aberta, que cita a nota de um pedido da sessão **Quando** ele chega **Então** vira resposta classificada e declaração pelo mesmo caminho da resposta de cobrança (forte entra, o resto vai à revisão).

### US4: analista quer ser avisado só das exceções

- **Dado** um caso escalado pelo operador ou uma resposta com alerta **Quando** isso acontece **Então** o analista recebe um e-mail curto com o pedido, o motivo e o link do caso, se o e-mail do analista estiver no backoffice.

### US5: analista quer ver o dia do operador

- **Dado** a página Operação **Quando** o analista abre o painel do operador **Então** vê as decisões do dia, casos encerrados com coleta, escalados, ligações feitas e o custo estimado de IA e contato, com os motivos das escaladas.

### US6: analista quer conversar com o operador

- **Dado** o Assistente IA **Quando** o analista pergunta "o que o operador fez no pedido X" ou "por que escalou" **Então** a resposta vem da linha do tempo, com os motivos registrados.
- **Dado** o pedido "aciona o operador no caso Y" **Quando** a política permite **Então** o operador é acionado e a resposta confirma; quando não permite, a resposta diz o motivo.

## Casos de borda

- Varredura e tick de pendência no mesmo pedido: uma pendência aberta por vez, como hoje.
- E-mail espontâneo de endereço fora da agenda: ignorado como hoje (privacidade da caixa).
- E-mail espontâneo que cita nota de outro workspace: só casa dentro do workspace do contato.
- Sem SMTP ou sem e-mail do analista: o aviso não sai e o painel mostra a escalada.
- Memória sem histórico: o contexto vai vazio e o operador decide como na 0019.
- Pedido ao Assistente para ligar a número fora da lista: barrado pela política, com o motivo.

## Requisitos funcionais

- **RF1**: Varredura proativa no tick de pendências: pedido da sessão com previsão nas próximas `VARREDURA_HORAS` (padrão 24) sem status `entregue` abre `pendencia_aberta` com motivo `previsao_proxima_sem_confirmacao`.
- **RF2**: Memória por transportadora calculada do ledger do workspace: por canal, tentativas, respostas (resposta classificada, ligação atendida) e tempo médio até a resposta; entra no contexto do decisor como `historicoTransportadora`. Só números, sem texto.
- **RF3**: E-mail espontâneo de endereço da agenda da transportadora, sem cobrança casada, que cita chave de 44 dígitos ou número da nota de um pedido do mesmo workspace, segue o caminho da resposta de cobrança (classificação, confiança, declaração ou revisão).
- **RF4**: Aviso de exceção por e-mail ao analista quando o operador escala ou uma resposta é classificada como alerta ou pedido de compromisso, com pedido, motivo e link do caso; e-mail do analista no backoffice.
- **RF5**: Painel do operador na página Operação, alimentado por `GET /api/operador/resumo`: decisões do dia, coletas concluídas, escaladas com motivo, ligações e custo estimado.
- **RF6**: Ferramentas do Assistente IA: `consultar_operador` (o que o operador fez num caso ou pedido, com motivos) e `acionar_operador` (aciona um caso pela mesma rota e política).
- **RF7**: Resumo diário (RF11 da 0019) usa o mesmo cálculo do painel e sai por e-mail ao analista no horário do backoffice.

## Requisitos não-funcionais

- **NFR-dados:** memória e painel são projeções do ledger; nada novo gravado além de eventos de pendência e avisos enviados.
- **NFR-autorização/publicação:** e-mail do analista só pelo backoffice com senha; painel só mostra a sessão.
- **NFR-privacidade:** aviso ao analista sem texto de terceiro; e-mail espontâneo só de endereço da agenda.
- **NFR-demo:** custo mostrado como estimativa (A7).
- **NFR-a11y:** painel com contraste, foco, movimento reduzido e texto alternativo (A6).
- **NFR-idioma:** pt-BR.

## Entidades e invariantes

- `app/server/pendencia.ts` (varredura), `app/operador/memoria.ts` (memória), `app/server/pipeline.ts` (entrada espontânea), `app/server/resumo.ts` (resumo, painel e aviso), `app/server/agente/toolsLeitura.ts` e `toolsEscrita.ts` (conversa), `app/web/src/operacao/` (painel).
- Invariante: toda ação pedida pelo Assistente passa pela rota e pela política do operador.
- Invariante: e-mail espontâneo só de endereço que está na agenda da transportadora do workspace.

## Critérios de sucesso observáveis

- [ ] Pedido com previsão para amanhã e sem entrega abre pendência na varredura (teste).
- [ ] O contexto do decisor traz o histórico da transportadora (teste).
- [ ] E-mail espontâneo da agenda vira resposta classificada; de fora da agenda, ignorado (teste).
- [ ] Escalada envia aviso ao analista com SMTP falso (teste).
- [ ] Painel mostra o resumo do dia na tela.
- [ ] Assistente responde o que o operador fez num caso e aciona um caso pela rota (teste das ferramentas).
- [ ] `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` exit 0; `npm --prefix app test` verde.

## Premissas

- A spec 0019 está implementada na branch `feat/0019-operador-autonomo`; esta spec segue na mesma branch.
- SMTP configurado (o mesmo das cobranças) para avisos e resumo.

## Clarificações (28/11)

- Escopo: todas as frentes propostas, menos o WhatsApp, que depende da Meta.
- Varredura: janela de 24 h, configurável por `OPERADOR_VARREDURA_HORAS`.
- Aviso de exceção e resumo: por e-mail ao endereço do analista no backoffice; sem endereço, só o painel.
- Memória: por contato da transportadora do workspace, sem entidade nova.

## Perguntas abertas

Nenhuma.
