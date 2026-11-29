# Inventário de proveniência da integração Gui

**Data:** 2026-11-29
**Fonte Gui:** `80f34dd`, 43 commits desde `46fae30`, checkout de auditoria somente leitura.
**Base:** `0d6f984`, consolidação local de `b7a04b2`, `26a08fb`, `bbbee73` e `38d494a`.

Este inventário agrupa os commits por família. Equivalente significa comportamento encontrado na base, não apenas arquivo homônimo. A decisão vale para esta rodada; adiado não é rejeitado, é dependência explícita.

## Famílias e decisões

| Família | Commits Gui de origem | Equivalente na base | Decisão | Motivo |
| --- | --- | --- | --- | --- |
| Specs 0019 e 0020 do operador autônomo | `915d273`, `ba65630`, `43ee217`, `f45d771`, `4124f86`, `137cb5d` | Specs locais 0017 a 0028 cobrem harness, plano aprovado, compromissos e mandato versionado, com contrato diferente | Já coberto em parte; não importar specs nem política por nível | A numeração colide e a autoridade da base é mandato versionado. Apenas comportamentos complementares entram por código com proveniência |
| Parser, confiança, classificação e decisor | `e46aeb2`, `30665e0`, `4b3b497` | `app/shared/resposta.ts` já classifica resposta e destino; `app/operador/agente/extracao.ts` extrai declarações; não existe decisor tipado como proposta nem confiança composta de cinco sinais | Integrar adaptado | Valor em corroboração determinística, confiança explicável e proposta tipada. Não usar autoconfiança da IA nem permitir efeito por sugestão. Corroborar cada campo promovido, corrigindo o achado de interseção ampla |
| Correções do fluxo autônomo | `a4c9528`, `1f9082e`, `cd62b70` | `app/operador/fluxo/caso.ts` e `portas-operador.ts` já revalidam caso, compromissos e sinais; a espera específica após falha telefônica e alguns despertares não têm a mesma regra | Integrar o que for complementar | Espera curta após falha de rede telefônica evita escala prematura. Despertar por resolução e aviso anterior preservados quando não abrirem bypass |
| Atualização da tela após ação e revisão | `aa0e81a`, `2530702` | A operação usa SSE/pulsos, mas a revisão ainda pode exigir refresh manual em alguns caminhos | Integrar na frente UI | Melhoria local de sincronia, sem efeito externo |
| Resumo do dia e custo operacional | `c50a638`, parte de `6a3979a` e `e8c6339` | Existe telemetria de uso e custo parcial, não existe resumo consolidado por workspace/período para briefing | Integrar adaptado | O briefing precisa de dados reais. Custo desconhecido permanece `null`/parcial, nunca zero implícito. Envio automático de e-mail fica adiado |
| Memória por transportadora | `8888aeb`, `432c5bd` | Não há projeção equivalente por transportadora nem memória no contexto de decisão | Integrar | Projeção derivada de eventos, isolada por workspace, sem texto livre e sem autoridade própria |
| Promessa, resposta na conversa e documento novo acordando operador | `200e221` | A base já implementa compromissos, cumprimento por documento e sinais em `pipeline.ts`/`portas-operador.ts` | Já coberto | Comportamento central já existe com contrato local; só ajustar lacunas comprovadas em testes |
| Varredura proativa de previsão sem confirmação | `eefa6e9` | `app/server/pendencia.ts` já detecta pendências operacionais e casos | Comparar e integrar só lacuna comprovada | Evitar segunda varredura paralela. Se o caso específico não existir, entra como regra de pendência |
| E-mail espontâneo citando nota | `6a395fa`, `a6c00bf` | `processarRespostaEml` casa respostas e `shared/resposta.ts` trata destino; não há parser determinístico de nota citada igual ao Gui | Integrar correção de nota divergente | Resposta que cita outra nota deve ir a revisão; promoção automática só com a nota correta e campos corroborados |
| Assistente consultando/acionando operador | `acc028c`, parte de `e8c6339` | O agente conversacional local já usa tools e o operador existe, mas tools novas de efeito do Gui não têm costura com mandato | Adiar tools de escrita; avaliar leitura/narração sem efeito | Criar pendência ou sugerir próximo passo não autoriza contato. Não importar envio automático nem tool que registra mandato depois do envio |
| Painel do operador e avisos | `6a3979a`, `92f38f4` | `app/web/src/operacao/` já tem painel operacional e linha do tempo | Integrar só dados/ações que sustentem canais, atualização e briefing | Não duplicar painéis nem redesenhar a aplicação |
| Bancada do operador | `223028f` | Harness local e evals existem, sem os mesmos cenários Gui | Integrar cenários que acrescentem oráculo | Útil para regressões de classificação, memória, visão e autoridade |
| Spec 0021 openbot | `bc56360`, `95572a2` | Specs locais tratam de harness e mandatos; a numeração Gui colide | Não importar spec; usar como fonte de código | A referência normativa desta rodada é a spec 0032 local |
| Eventos/contrato de visão e portal | `600b71d` | Modelo local não conhece `portal` nem eventos de visão | Integrar visão; portal adiado | Visão é prioritária sob política explícita. Portal depende de navegador, credenciais, allowlist e executor |
| Tools de fala do assistente, narração e notificações | `e8c6339` | Linha do tempo já narra eventos; tools de escrita podem produzir efeito paralelo | Adiar tools de escrita e envio; avaliar narração somente leitura | Nenhuma rota de efeito sem mandato. Notificação do navegador só por escolha explícita e não é prioridade funcional |
| Memória semântica e sugestões de política | `432c5bd` | Não há equivalente completo | Integrar corrigido | Armazenamento e consulta por workspace; corrigir chave nome/id e não copiar configuração global. Sugestão aprovada altera preferência operacional, nunca mandato nem destino autorizado |
| Visão em comprovantes | `05b5ac8` | Não há leitura visual equivalente; pipeline tem revisão de documentos | Integrar adaptado | Usar OpenAI central, inferência permitida por workspace, documentos sintéticos. Divergência vai a revisão; declaração divergente nunca vira fato automático |
| Portal por navegador | `ea70159` | Sem equivalente | Adiar | Depende de credenciais, transporte, allowlist, privacidade e executor completo. Não ativar handler paralelo |
| Voz conversada e sinais de fim de chamada | `5d8e688` | `roteiro-ligacao.ts` e `retell.ts` existem na base, sem a classificação determinística completa do Gui | Integrar correções comprovadas | Roteiro e classificação são domínio útil quando não criam envio novo. Sem chamadas reais nesta rodada |
| Webhooks SMS/portal | `2a97e86`, `df80200` | `operador/webhooks.ts` existe para canais atuais; SMS/portal não têm contrato completo de transporte e privacidade | Adiar | Entrada externa nova exige token, dedupe, workspace, privacidade e costura no executor. Dependência documentada |
| Briefing do operador | `37185b1`, `2eb05cc`, `ba9763a`, `ea8b48d` | Não há briefing consolidado equivalente; entrada de insights já existe na base | Integrar adaptado | Abertura por ação explícita, estado persistente quando útil, sem overlay automático que interrompa. Aproveitar dados de resumo do domínio |
| Correções de preferências | `ea8b48d`, `a29328d`, `d3a0142` | Sem sistema equivalente | Integrar junto com memória/sugestões | Resolver chave estável, aplicação no fluxo e isolamento por workspace; preferência não altera autoridade |
| Canais por caso | `e44268b` | Linha do tempo mostra ações, mas não há faixa consolidada de canais por caso | Integrar na UI | Expor canais previstos/usados com dados do contrato, ícone e texto acessível |
| OpenAI/fallback Gui | `be53141`, `80f34dd` | Base Devin `b7a04b2` já tem OpenAI padrão por `LLM_*`, Anthropic opt-in, contratos 14/14, sem fallback automático | Já coberto; não importar composição Gui | Incorporar visão/decisão ao cliente Devin, sem duas fábricas concorrentes nem custo desconhecido virando zero |


## Refinamentos do recon read-only

O recon independente confirmou a estrutura dos lotes e acrescentou estes recortes de implementação:

- `alerta` e `pedido_de_compromisso` são classes úteis do classificador Gui porque escalam de forma determinística. Entram como complemento da taxonomia local, não como substituto.
- `parser-resposta.ts` entra como segunda opinião determinística. A promoção automática exige concordância campo a campo e a citação da nota correta.
- A fila do operador pode ser ordenada por risco e a varredura pode abrir pendência de `previsao_proxima_sem_confirmacao`; ambas criam pendência/proposta, nunca contato direto.
- E-mail espontâneo da transportadora pode entrar pelo caminho de resposta somente quando casa agenda do workspace e nota correta; ambiguidade vai a revisão.
- Sinais determinísticos de voz para caixa postal, URA e falha de rede são correção de domínio útil. A espera antes de religar permanece sem efeito externo adicional.
- O envio automático de resumo ou exceção por SMTP permanece adiado. O resumo serve ao produto e ao briefing, não a transporte novo.
- O narração determinística de decisões pode entrar como leitura da trilha, desde que não execute tools de escrita.
- `acionar_operador` só poderá existir como chamada à rota autorizada de mandato/fluxo. Não entra como efeito direto.

Esses refinamentos não ampliam o recorte além da spec 0032; detalham como as famílias já selecionadas devem ser adaptadas.

## Recorte de implementação aprovado

1. Domínio: memória semântica, sugestões e preferências por transportadora isoladas por workspace; parser/confiança/classificação com corroboração por campo; decisor somente como proposta tipada; correções de nota divergente e espera telefônica; visão de comprovantes por OpenAI central sob permissão executável de inferência; resumo do operador com custo fiel.
2. UI: faixa de canais por caso, atualização após revisão e briefing sob ação explícita usando o contrato de domínio. Preservar mandatos, cards, laboratório e navegação atuais.
3. Evals: cenários de memória e isolamento, comprovante sintético permitido/negado/divergente/ausente, provedor configurado, proposta sem autoridade, uma aprovação com duas ações cobertas, pausa/revogação, reload e dedupe.

## Adiamentos com dependência

- Portal por navegador: depende de contrato de transporte, credenciais, allowlist, privacidade e executor. Fonte `ea70159`.
- Webhooks SMS/portal: dependem de token por workspace, privacidade, dedupe e costura de entrada. Fontes `2a97e86`, `df80200`.
- Tools de escrita do assistente, envio automático de resumos e contatos por IA: dependem de mandato/executor e não entram como efeito paralelo. Fontes `acc028c`, `e8c6339`, parte de `c50a638`.
- Notificações do navegador: podem entrar depois como preferência explícita do usuário; não bloqueiam esta entrega. Fonte `e8c6339`.
- Portal demo e cenários que dependem do portal: acompanham o adiamento do portal. Fontes `ea70159`, `37185b1`.

## Invariantes aplicados à seleção

- Não importar `q.mts`, `q2.mts` nem artefatos de debug.
- Não importar autoaprovação por nível de autonomia nem uso de memória/sugestão/resposta da IA como autoridade.
- Toda proposta do decisor passa pela decisão determinística de mandato antes de efeito.
- `/api/notificar` preserva modo legado e modo mandatado M2, com retry, incerteza e dedupe.
- OpenAI permanece padrão por `LLM_*`; Anthropic só opt-in. Não há fallback automático entre provedores.
- Visão só envia mídia quando houver permissão executável de inferência no workspace. Ausência de permissão degrada com motivo.
- Preferências, memórias, sugestões e resumos são sempre projetados ou armazenados por workspace.
