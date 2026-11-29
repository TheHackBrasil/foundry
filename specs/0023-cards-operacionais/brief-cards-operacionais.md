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

## Decisões da frente, 2026-11-28, endurecimento operacional

- D: a cobrança editável passa a gravar primeiro `notificacao_intencao` com o texto exato, a parte, a versão observada e o `operacaoId`. O envio externo e o recibo `notificacao` acontecem depois do commit. R: a aprovação humana não pode mais desaparecer se o processo cair entre validação e transporte. P: o transporte Nvoip/webhook continua sem exactly-once universal; se houver intenção sem recibo, a API responde `execucao_pendente_incerta` em vez de repetir o efeito automaticamente.
- D: existe `POST /api/notificar/revogar` para intenção ainda sem recibo. R: revogação precisa impedir retomada acidental da mesma operação. P: revogar depois do recibo não desfaz efeito externo; a API responde conflito explícito.
- D: a fila de revisão aceita correção humana de campos extraídos antes da aprovação. R: o analista consegue corrigir data, peso, volumes e status sem alterar o arquivo fiscal original. P: a correção é validada no servidor, gravada como `revisao_corrigida` com antes/depois, fonte, documento e id da revisão, e o documento aprovado carrega metadados da correção.
- D: o parser SSE de blocos valida cada tipo do catálogo GenUI. R: a regra anterior exigia `partes` em todo bloco e descartava blocos válidos de comparação, linha causal, simulação e execução. P: tipos desconhecidos e shapes essenciais inválidos continuam descartados sem derrubar o stream.

## Decisões da frente, 2026-11-28, fechamento operacional local

- D: a área persistente do caso passou a colocar ação primeiro e evidência em camadas. R: o operador precisa decidir sem atravessar explicação longa. P: simulação continua explicitamente separada da aplicação; aplicar hipótese gera uma atualização de planilha rastreável, nunca escrita silenciosa.
- D: a comparação de planos foi limitada aos canais e contatos reais cadastrados. R: a interface não pode declarar melhor plano nem prever resposta humana. P: o comparador mostra efeito real da aprovação e limitações, sem ranking comercial ou promessa de exactly-once.
- D: o catálogo A2UI permanece fechado em componentes declarados pelo servidor. R: o modelo não pode injetar HTML, URL, script ou componente arbitrário. P: o adaptador valida shape, enum e ação antes de renderizar; conteúdo inválido cai em erro controlado.
- D: a composição GenUI passou a emitir os blocos logo após cada rodada de ferramentas, antes da chamada de síntese textual. R: na medição real o primeiro cartão chegava apenas ao fim do turno quando a síntese streamava tokens. P: blocos reemitem pelo mesmo id somente quando o JSON muda; eventos repetidos atualizam o card existente em vez de empilhar cópias.
- D: o toggle da superfície A2UI usa o `target` do evento, não `currentTarget` retido. R: no Chromium real o `currentTarget` podia chegar nulo e quebrar o cartão inteiro. P: a correção é local ao componente e foi reprovada em browser.

## Decisões da frente, 2026-11-28, correção da revisão independente 99d8ac5c

- D: o webhook Nvoip passou a transportar `opcoes.mensagem` byte a byte no fluxo editável. R: aprovação humana sem o texto exato no transporte anulava a edição. P: clientes que não informam mensagem seguem o contrato anterior; o fluxo editável sempre informa.
- D: a surface A2UI é gerada no servidor/shared (`adaptarCartoesDespachoA2ui`), transportada dentro do bloco `cartoes_despacho` do SSE e processada pelo renderer com os pacotes oficiais. R: fabricar mensagens no próprio componente não era fronteira real. P: a surface convive com o cartão nativo em `details` opt-in; a revisão complementar R1 pede o renderer como implementação principal e fica como decisão aberta para a nova revisão.
- D: `/draft`, `/form`, `/status` e `/receipt` são estado local do formulário; reemissões externas só atualizam `/facts` e componentes. R: edição humana não pode ser reescrita por atualização de versão. P: quando os fatos mudam com rascunho editado, a surface avisa que o rascunho local foi preservado em vez de reconciliar silenciosamente.
- D: `execucao_resultado` é composto da projeção (intenções, recibos, revogações), não do stream transitório. R: reload tem de mostrar canal, destino, estado, texto auditado e operação. P: o bloco aparece na visão determinística sempre que houver intenção ou recibo.
- D: correção documental exige `versaoRevisao` e recusa volume fracionário e data fora do calendário. R: conflito de versão e arredondamento silencioso eram falhas de auditoria. P: `referenciaTrechoRevisao` informa tipo (`textoPreview`/`amostraCsv`/`sem_trecho_enderecavel`), escopo e hash sem fingir linha/coluna do arquivo original.
- D: `operacaoId` é obrigatório no contexto da ação A2UI; o servidor mantém fallback `srv-` apenas para clientes antigos fora do fluxo editável. R: retry sem dedupe era possível. P: retry gera operação nova com sufixo `:rN`; repetição do mesmo id retorna `repetida` sem reenviar.
- D: o comparador de conflito virou "Encaminhamento assistido" sem hardcode de parte. R: o bloco não detém operação tipada nem sabe a parte responsável; chamar de decisão era desonesto. P: o assistente prepara rascunho ou simulação e o cartão de despacho mostra destinatário antes do envio.
- D: ids da surface derivam de `surfaceKey` sanitizado. R: ids fixos duplicavam com duas surfaces abertas. P: browser real confirmou zero ids duplicados no DOM.
- D: métricas passaram a ter método reproduzível (`medir-progressividade-cards.mjs` na pasta de evidências; `app/harness` é fora do escopo da frente e o script deve subir na integração). R: número sem método não é reproduzível. P: latência medida com LLM fake determinística não é benchmark de modelo real.

## Decisões da frente, 2026-11-28, segunda revisão (5 P1)

- D: `enviar_notificacao` saiu do catálogo de tools e o nome é interceptado no dispatcher com erro `envio_direto_descontinuado`. R: efeito externo por decisão do modelo era bypass da revisão humana. P: o fluxo é preparar_notificacao, cartão, confirmação humana; mandato clássico converge para a máquina de intenção com operacaoId derivado de parte/versão e recibo deduplicado.
- D: reuso de operacaoId compara impressão completa (parte/campo/texto/versão); divergência responde 409 `operacao_conflitante`. R: idempotência não pode esconder decisão diversa sob o mesmo id. P: retry da mesma carga continua 200 repetida, coberto por teste A/B.
- D: a surface A2UI virou a implementação principal inline quando existe; o editor nativo só aparece como fallback (sem surface ou canal bloqueado). R: dois editores paralelos para a mesma cobrança violavam a decisão única. P: fallback por parte continua existindo onde não há rascunho/surface.
- D: `versaoDecisao` e `operacaoId` ficam fixados na emissão; reemissão externa atualiza só `/facts`. Conflito de versão mostra alerta com as duas versões e exige clique explícito "Revisei o texto com os dados atuais" antes de confirmar. R: autopromoção silenciosa escondia decisão tomada contra fatos velhos. P: a versão enviada é a dos fatos no confirm; o servidor continua autorizando e rejeita obsoleto. Eventos `mandato` não contam como mudança factual na checagem de versão, porque são registros do próprio comando.
- D: vazio/blank em campo numérico da correção é rejeitado em vez de virar zero. R: zero é valor factual diverso de ausência. P: zero digitado explicitamente continua aceito.
- D: layout dos cards de despacho ganhou CSS próprio com min-width:0, grid auto-fit com minmax e controles flexíveis. R: clipping interno em 390px não era coberto por ausência de overflow no documento. P: medição interna de scrollWidth/clientWidth entrou na validação browser.
- Limite revisto depois da validação browser desta rodada: a aresta de versão descrita acima não se confirmou como defeito de produto. O turno do agente não grava eventos entre a composição e o confirm no fluxo simples, a versão fixada na emissão chega igual ao totalEventos e o envio conclui com 200 `entregue` e texto byte-exato no mock. Os 404/409 de rodadas anteriores eram artefato de harness (banco vazio por corrida de setup, navegação por hash sem reload, clique por coordenada durante animação). RF19/RF20 continuam parcialmente medidos com LLM fake determinística; contraste pixel a pixel e teclado completo ficaram fora desta rodada por limite de execução, não por impossibilidade. Zoom 200% entrou nesta rodada sem clipping interno.

## Decisões da frente, 2026-11-28, fechamento da segunda revisão

- D: metadados de protocolo ("A2UI 1.0 · catálogo Forseti") saíram do formulário operacional e a linguagem passou a "Revisar mensagem", "Confirmar envio", "Enviando…", "Envio registrado". R: R1 exigia metadado de protocolo fora do fluxo de operação e linguagem de decisão. P: o catálogo continua identificado no laboratório e nos testes, não no cartão.
- D: falha de entrega (`falha_envio`) permanece fora dos motivos sem efeito; a retentativa com o mesmo operacaoId responde `repetida` sem reenviar. R: o transporte pode ter aceitado antes da queda; exactly-once honesto exige decisão humana nova para nova tentativa real. P: sonda browser com operadora em falha 500 mostrou recibo de erro honesto sem falso sucesso e replay idempotente.

## Decisões da frente, 2026-11-28, terceira revisão (6 bloqueadores)

- D: o efeito direto do mandato clássico `notificar` foi descontinuado com erro estruturado `efeito_direto_descontinuado` e orientação para o caminho de confirmação humana. R: intenção e efeito comitavam na mesma transação (crash entre transporte e commit entregava sem auditoria), pendência incerta não bloqueava e o texto saía sem revisão tipada. A máquina bifásica correta é incompatível com o enquadramento RF5 de ação+evento numa única transação, e a extração parcial reabriria as violações. P: o endpoint `/api/notificar` permanece como única máquina de efeito, bifásica e deduplicada.
- D: as regras `despacho-*` saíram de `OPS_BASE_CSS` injetado e ficaram só em `styles.css`. R: a injeção posterior sobrescrevia o fix mobile. P: a recaptura r3 expôs clipping real de outra origem: o número de pedido com 44 dígitos em `.ia-turno-comando` alargava a coluna inteira para 461px em viewport de 390px; `min-width:0` na cadeia e `overflow-wrap:anywhere` no comando zeraram os elementos largos.
- D: edição no cartão nativo sela `/form/editado` na surface. R: sem o selo o reconciliador regravava o rascunho a cada reemissão de fatos e o texto digitado se perdia. P: o selo viaja na mesma sequência de mensagens do `/draft`.
- D: surface que não sobe avisa o pai (`aoFalhar`) e o pai troca para o editor nativo de verdade. R: a nota apontava para um cartão que não existia no caminho principal. P: a troca é definitiva por cartão/parte, sem loop.
- D: conflito de operação e revogação preparam o sufixo `:rN`, mas quem cunha a operação nova é o clique explícito de confirmar depois de revisar. R: reutilizar o id conflitante era beco sem saída e cunhar automaticamente é proibido. P: `tipoFalhaNotificacao` classifica sem_efeito/conflito/outra; `falha_envio` conservadora mantém a mesma operação.
- Evidência: `browser/medicao-css-r3.json` e `r3b-*.png`, 390/320/zoom200(720css) com `piores` vazio, `overflowDoc` 0 e nenhum elemento mais largo que o viewport.

## Decisões da frente, 2026-11-28, conflito recuperável e contenção de erro

- D: `versao_obsoleta` é tratada como conflito recuperável de decisão, inclusive quando nasce do autofork da seed readonly. R: copiar o pedido para a sessão muda o contexto da decisão mesmo quando `totalEventos` coincide; reenviar automaticamente esconderia uma decisão tomada contra a seed. P: o primeiro clique só copia e bloqueia para revisão; o clique explícito "Revisei o texto com os dados atuais" copia a versão observada para `/form/versaoConfirmacao`; somente o clique seguinte de confirmação envia essa versão e cunha `:rN`. Se o 409 não trouxer `versaoAtual`, o selo `revisaoObrigatoria` continua exigindo revisão em vez de esconder o botão por coincidência numérica. O editor nativo de fallback segue a mesma máquina.
- D: `operacao_conflitante`, `aprovacao_revogada` e `versao_obsoleta` preparam sufixo de operação, mas nenhuma tentativa parte sozinha. R: reutilizar a operação conflitante é beco sem saída e criar operação sem clique é efeito automático proibido. P: `falha_envio` conservadora continua fora dessa promoção e mantém a mesma operação, porque o transporte pode ter aceitado antes da queda.
- D: `.pilula-erro` só perde o formato compacto dentro de `.despacho-card` e `.a2ui-cobranca`. R: recibos longos de erro estavam cortados no cartão, enquanto pílulas compactas fora desse contexto não deviam mudar. P: no cartão a pílula usa `white-space:normal`, `overflow-wrap:anywhere`, `min-width:0` e alinhamento de ícone; o alerta e o botão longo de revisão receberam a mesma contenção. A validação mediu 1440, 390, 320 e zoom 200 sem clipping interno nem overflow horizontal.

## Decisões da frente, 2026-11-28, paridade do fallback nativo

- D: a máquina de classificação de falha e o sufixo `:rN` ficam compartilhados entre A2UI e fallback nativo em `notificacaoRetry.ts`. R: a revisão independente 4f4b5cc6 achou divergência no fallback; duas máquinas paralelas voltariam a divergir. P: `versao_obsoleta`, `operacao_conflitante` e `aprovacao_revogada` exigem o passo separado de revisão; `sem_efeito` pode virar `:rN` sem revisão adicional; `falha_envio` conservadora mantém a mesma operação.
- D: no fallback nativo, conflito sem `versaoAtual` limpa qualquer versão revisada anterior e bloqueia a confirmação até nova observação explícita. R: reusar número antigo por coincidência seria retry presumido, não revisão. P: o clique "Revisei o texto com os dados atuais" captura a versão numérica observada e só então `decisaoEnvioNativa` libera versão promovida com `:rN`; o rascunho editado permanece intacto.

## Decisões da frente, 2026-11-28, versão congelada no fallback

- D: o fallback nativo congela `versaoDecisao` quando o cartão/editável é preparado, por parte, e não usa a versão viva da projeção como decisão inicial. R: a revisão R2 4f4b5cc6 mostrou adoção silenciosa de fatos novos antes do primeiro 409. P: divergência antes do primeiro clique entra na máquina comum como revisão pendente; a observação explícita promove a versão e a primeira operação promovida nasce `:r1`. Ausência de `versaoAtual` continua invalidando revisão anterior.
