# Spec 0025: streaming e UI para autonomia por mandato

**Status:** aprovada
**Origem:** `BACKLOG.md` item 84; blueprint de SSE/GenUI e esclarecimento de autonomia em 28/11/2026.
**Data:** 2026-11-28

## Problema e resultado esperado

A interface precisa mostrar o que o sistema está autorizado a fazer, o que executou e por que parou. Texto, cards e estado durável devem continuar coerentes durante tool calling, retry, reconexão e atualização de evidência. O usuário aprova o mandato uma vez e acompanha a execução em cards; ações rotineiras cobertas não viram uma fila de confirmações.

## Fora de escopo

HTML, JavaScript ou URLs de efeito fornecidos pelo modelo; novo design system; nova biblioteca de chat; substituição do catálogo operacional por widgets genéricos; persistência de transcrição completa no servidor; implementação nesta entrega documental.

## Histórias

### US1: analista acompanha a delegação

- Dado mandato ativo Quando o sistema executa uma ação coberta Então o card mostra ação, motivo, evidência e estado observado sem exigir clique para liberar cada passo.
- Dado proposta de ampliação Quando o analista a abre Então vê o que muda no escopo e nos limites antes de aprovar uma nova versão.

### US2: analista mantém controle durante atualizações

- Dado edição local opcional de uma mensagem Quando chegam novos fatos ou troca de tentativa de texto Então o rascunho e o foco são preservados, com conflito relevante explicitado.
- Dado execução durável iniciada Quando a página recarrega Então a UI reconstrói mandato, intenções e recibos consultando o servidor.

## Casos de borda

Evento repetido, fora de ordem, incompleto ou de execução anterior; versão de protocolo desconhecida; card desconhecido; perda de conexão após efeito; texto parcial seguido de tool; guard rejeitado; várias surfaces na mesma página; zoom, teclado e reduced motion; perda de cursor de replay.

## Requisitos funcionais

- **RF1:** versionar o contrato de eventos compartilhado e validá-lo em runtime nas duas pontas. Identificar request, execução e evento; sequenciar eventos dentro da execução; identificar bloco, revisão e trecho de texto quando aplicável.
- **RF2:** representar status, delta de texto, substituição/reset de trecho, atualização de bloco, erro e término. Término informa resultado, motivo de parada e execução durável relacionada; fim da resposta do chat não significa fim do mandato.
- **RF3:** reset/substituição afeta somente o trecho de texto indicado. Preambulo abandonado, fallback e reparo não apagam cards, rascunhos, aprovações ou recibos. Texto já emitido como factual não pode ser silenciosamente reclassificado como validado.
- **RF4:** aplicar upsert de bloco por identidade e revisão; rejeitar regressão de revisão e eventos de run antigo. Separar dados do servidor, edição local e versão observada da edição. Atualização factual não promove aprovação nem sobrescreve rascunho.
- **RF5:** reconstruir estado durável após reload/reconexão. Usar replay apenas quando o servidor suportar cursor e retenção; cursor perdido exige nova projeção. Reconectar stream nunca refaz comando de escrita.
- **RF6:** reaproveitar heartbeat, limites de conexão/bytes, descarte de listeners e tratamento de cliente lento do transporte existente. Desconexão encerra observação ou geração efêmera; execução durável autorizada continua segundo seu estado. Parar execução e revogar mandato são ações explícitas distintas.
- **RF7:** manter `BlocoGenUI`/`ViewSpecV2` e catálogo A2UI operacional como fonte tipada de renderização. Mapeamento de resultado para bloco parte de dados validados no servidor; componentes e ações aceitos pertencem a lista fechada. Bloco desconhecido falha com alternativa legível e sem executar ação.
- **RF8:** apresentar card do mandato com objetivo, escopo legível, canais, vigência, limites/consumo, estado e controles de pausa, retomada e revogação. Card de execução mostra próxima ação, razão da decisão, evidência e recibo. Detalhes técnicos ficam em divulgação progressiva.
- **RF9:** no fluxo principal, ação coberta aparece como execução/acompanhamento automático. Intervenção exibe motivo e diferença de escopo quando houver proposta. O controle manual de edição permanece opcional; não duplicar renderer nativo e A2UI como dois formulários ativos.
- **RF10:** ações de UI enviam intenções tipadas à API autenticada, incluindo referências de mandato e operação. O servidor da spec 0024 deriva capacidades e faz a decisão. Campo oculto, rota visitada ou ação A2UI não concede permissão.
- **RF11:** streaming híbrido entrega imediatamente status e blocos factuais válidos; apenas texto sujeito a guard é retido até validação. Texto sem requisito factual específico mantém streaming. Texto de tentativa abandonada é substituído de forma explícita.
- **RF12:** preservar compatibilidade durante a transição com negociação/adaptador de versão explícito. Cliente não interpreta payload desconhecido como evento legado válido. A mudança não altera automaticamente o protocolo A2UI utilizado pelo catálogo.
- **RF13:** distinguir espera por janela, bloqueio por regra, alteração de mandato pendente, processamento, falha, resultado incerto e sucesso observado. Animações não inventam progresso, entrega externa ou fechamento de divergência.
- **RF14:** medir tempo até primeiro card utilizável e texto, quantidade de intervenções e custo de bundle. Comparar tarefas equivalentes; mudanças de carregamento mantêm lazy loading do renderer e não atribuem latência de mock a modelo real.

## Requisitos não-funcionais

- NFR-dados: eventos trafegam somente no workspace autorizado; snapshots públicos de teste usam dados sintéticos.
- NFR-autorização/publicação: protocolo é público; dados de operação são restritos. Nenhum evento de UI vira autorização executável por si.
- NFR-privacidade: histórico local e contexto necessário seguem a spec 0027; stream não inclui credenciais ou contatos desnecessários.
- NFR-demo: simulação identificada; estados correspondem ao ledger e aos adaptadores locais.
- NFR-a11y: contraste, foco visível, teclado, reduced motion e alternativas textuais; nomes e IDs únicos; live regions sem leitura de cada token; validar 320/390/768/1440 e zoom 200%, incluindo overflow interno do card.
- NFR-idioma: pt-BR, rótulos de trabalho logístico e identidade Forseti.

## Entidades e invariantes

`app/shared/model.ts`, `app/server/sse.ts`, `app/server/agente/compositorGenUI.ts`, `app/web/src/apiOps.ts` e `app/web/src/components/PaginaAssistenteIA.tsx` são os pontos atuais. A integração A2UI e os cards da spec 0023 são pré-requisitos. A versão do protocolo de mandato e a versão de A2UI têm ciclos separados.

## Critérios de sucesso observáveis

- [ ] Testes de parser/reducer cobrem duplicação, reordenação, versões desconhecidas, reset e eventos de execução antiga.
- [ ] Um mandato percorre ações cobertas sem confirmação intermediária e apresenta recibos na UI.
- [ ] Rascunho e foco sobrevivem a atualização de card; conflito relevante exige escolha explícita sem perda do conteúdo local.
- [ ] Reload e reconexão recompõem a execução sem novo efeito externo.
- [ ] Browser real confirma a11y, ausência de formulários duplicados, IDs únicos e ausência de clipping interno nos tamanhos definidos.
- [ ] Medições de progressividade e bundle incluem build e classificação mock/real.

## Premissas

A spec 0023 entrega a base de cards e renderer. A spec 0024 define a semântica de autorização; esta spec apenas a apresenta e transporta. Um socket desconectado não revoga um mandato.

## Perguntas abertas

Nenhuma bloqueante. O plano fixa a estratégia de compatibilidade sem criar endpoints públicos fora do escopo declarado.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md) e [análise de cobertura](analyze.md).
