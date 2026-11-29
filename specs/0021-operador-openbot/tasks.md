# Tasks: Spec 0021: operador openbot

Formato: `- [ ] TNNN [P] [RFn] descrição: path: verificação`
`[P]` = paralelizável · dono por arquivo no plan.md: duas frentes nunca
escrevem no mesmo arquivo.

## Fase 0: Contrato (integração)

- [ ] T100 [RF1] canal `portal` em `CanalContato`/`CANAIS_CONTATO` e fonte `portal_transportadora`: `app/shared/model.ts`: typecheck limpo
- [ ] T101 [RF3] eventos `documento_lido` e `entrega_conferida` na união, em `TIPOS_OPERADOR` e rótulos pt-BR: `app/shared/model.ts`, `app/shared/rotulos-operador.ts`: typecheck e testes de rótulo
- [ ] T102 [RF12] envs `OPERADOR_PORTAL_ATIVO`, `OPERADOR_PORTAL_TIMEOUT_MS`, `OPERADOR_PORTAL_CREDENCIAIS`: `app/.env.example`: guard verde

## Fase A: Presença (assistente, painel, notificações)

- [ ] T110 [RF8] `acionar_operador` aceita `canal` e `mensagem` opcionais; valida canal na lista e id do pedido: `app/server/agente/toolsEscrita.ts`: teste com canal inválido e pedido inexistente
- [ ] T111 [RF8] `enviar_email_operador` (e-mail imediato no caso, passa por política e limites), `criar_tarefa_operador` (tarefa no pedido), `agendar_retorno_operador` (sinal/retorno agendado): `app/server/agente/toolsEscrita.ts`: teste de cada ferramenta com store falso
- [ ] T112 [RF8] `narrar_operador` em toolsLeitura: texto corrido dos motivos `operador_decidiu` do caso, sem LLM: `app/server/agente/toolsLeitura.ts`: teste com 3 decisões e motivo composto
- [ ] T113 [RF8] registrar as ferramentas no resolvedor e tipos: `app/server/agente/ferramentas.ts`, `tipos.ts`: typecheck
- [ ] T114 [RF10] narrador no painel: frase por decisão ("liguei porque 2 e-mails sem resposta"), determinística, no `PainelOperador`/`LinhaTempoCaso`: `app/web/src/operacao/PainelOperador.tsx`, `LinhaTempoCaso.tsx`, `operador.ts`, `api.ts`: teste de renderização
- [ ] T115 [RF11] custo por resolução no resumo e no painel: `app/server/resumo.ts`, `app/web/src/operacao/PainelOperador.tsx`: teste do cálculo com 2 casos e conferência na tela
- [ ] T116 [RF9] notificações do navegador na escalação/resolução: pede permissão uma vez, escuta o SSE existente, Notification API; sem permissão, nada muda: `app/web/src/operacao/notificacoes.ts`, `PainelOperador.tsx`: teste com Notification falso
- [ ] T117 [RF3] selo `conferida`/`diverge` na linha do tempo para `entrega_conferida`: `app/web/src/operacao/LinhaTempoCaso.tsx`: teste de renderização dos dois estados

## Fase B: Cérebro (memória, sugestão, risco)

- [ ] T120 [P] [RF5] `MemoriaTransportadora` estende `HistoricoTransportadora` com notas: canal que mais responde, faixa de horário (manhã/tarde/noite) por canal, último contato que respondeu: `app/operador/memoria.ts`: teste com eventos em horários e canais mistos
- [ ] T121 [P] [RF5] aceitar `portal` no `canalDe` da memória e projetar resposta do portal: `app/operador/memoria.ts`: teste com evento `resposta_classificada` de portal
- [ ] T122 [P] [RF6] `sugestao.ts` puro: dado o mapa de memórias e `sugestoesDecididas`, emite sugestões pendentes (canal sem resposta em 3+ tentativas → `canalInicial` alternativo; horário dominante → `janelaPreferida`): `app/operador/sugestao.ts`: teste dos dois tipos e de já-decidida não reaparecer
- [ ] T123 [RF6] rotas `GET /api/operador/sugestoes` (projeção por workspace) e `POST /api/operador/sugestoes/:id/decidir` (aprovar grava em `preferenciasTransportadora`, recusar grava motivo; ambos em `sugestoesDecididas`): `app/server/backoffice.ts` expondo `registrarSugestoes(app, deps)`: teste aprovar/recusar/repetir
- [ ] T124 [RF6] seção "Sugestões do operador" no backoffice: lista pendente, aprovar/recusar com motivo, mostra decididas: `app/web/src/operacao/PaginaAdmin.tsx`, `admin-api.ts`: teste de renderização e conferência na tela
- [ ] T125 [RF7] score de risco na fila de pendências: previsão vencida pesa mais, depois horas até a previsão, depois escalação prévia no pedido; empate mantém ordem atual: `app/server/pendencia.ts`: teste da ordenação com os três sinais

## Fase C: Visão e conferência

- [ ] T130 [RF3] `visao.ts`: lê imagem/PDF de comprovante com Claude (modelo do env ou padrão do repo), devolve `{assinatura, dataEntrega, recebedor, ressalva}` tipado e sanitizado; sem chave devolve null: `app/operador/agente/visao.ts`: teste com cliente falso e JSON inválido
- [ ] T131 [RF3] gancho no pipeline: documento de imagem ou PDF anexado a pedido com caso aberto chama a visão e grava `documento_lido` com evidência sha256: `app/server/pipeline.ts`, `app/server/store.ts`, `app/operador/evidencia.ts`: teste com doc falso e sem chave
- [ ] T132 [RF4] conferência cruzada: data e ressalva da visão vs. declaração do caso; igual → `entrega_conferida` resultado `conferida`; diverge → `diverge` e vai à Revisão com motivo `documento_diverge`: `app/server/pipeline.ts`, `app/shared/casos.ts`: teste dos três caminhos
- [ ] T133 [RF4] projeção dos eventos novos (declaração ganha `conferida`, divergência lista campos): `app/shared/casos.ts`: teste de projeção

## Fase D: Portal e bancada

- [ ] T140 [RF2] portal simulado da transportadora: app http próprio em porta de teste com login, consulta por chave/número, página de status e comprovante para baixar; credencial de teste fixa; rotulado como simulação: `app/harness/portal.ts`: teste subindo e consultando com http do node
- [ ] T141 [RF1] adaptador `portal.ts` do operador: `playwright-core` + Chrome do sistema (`channel: 'chrome'`, fallback executablePath comum); login com credencial da agenda/`OPERADOR_PORTAL_CREDENCIAIS`, consulta a nota, baixa o comprovante, devolve declaração + evidência; host fora do allowlist e ausência de Chrome falham fechado; `OPERADOR_PORTAL_ATIVO=0` desliga: `app/operador/canais/portal.ts`: teste com portal simulado subido e timeout curto
- [ ] T142 [RF1] canal `portal` na política (degrau entre ligação e revisão quando há portal na agenda e preferência aprovada), ação `consultar_portal` no decisor e efeito no fluxo: `app/operador/politica.ts`, `agente/decisor.ts`, `fluxo/caso.ts`, `index.ts`: teste de degrau e de caso resolvido só por portal com adaptador falso
- [ ] T143 [RF6] `preferenciasTransportadora` lida na política: `canalInicial` aprovado vira o primeiro degrau para aquela transportadora: `app/operador/politica.ts`: teste com preferência aprovada e sem
- [ ] T144 [RF11] três personas novas: resposta parcial (só e-mail, responde metade), portal-only (nunca responde escrito, só portal), atraso em cascata (promessa quebrada duas vezes): `app/harness/cenarios.ts`, `personas.ts`: teste do gabarito
- [ ] T145 [RF11] custo por resolução no relatório da bancada (soma `UsoClaude` por caso resolvido): `app/harness/bancada.ts`: relatório mostra o campo; gate inalterado

## Fase E: Integração

- [ ] T150 wiring das rotas novas (`registrarSugestoes` e o que mais vier) em `app/server/index.ts`/`rotas-operador.ts`: typecheck
- [ ] T151 gates completos: `npm --prefix app test`, typechecks, guard, prose-evals; a11y dos campos novos
- [ ] T152 bancada verde com os 9 cenários (custa créditos, rodar uma vez)
- [ ] T153 DF-22+ no `brief-harness.md`, `## Sessão N` + D-069 no DECISIONS.md, itens fechados/não-entregues no BACKLOG.md, merge na main com `FOUNDRY_INTEGRA=1`
