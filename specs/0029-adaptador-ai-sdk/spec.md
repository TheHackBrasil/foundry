# Spec 0029: adaptador de provider e avaliação do AI SDK

**Status:** aprovada
**Origem:** `BACKLOG.md` item 88; proposta de reaproveitar infraestrutura de streaming/tools sem perder o domínio de mandatos.
**Data:** 2026-11-28

## Problema e resultado esperado

O cliente de modelo atual pode ser comparado com uma implementação usando AI SDK na fronteira `ClienteLlmAgente`. O experimento precisa demonstrar paridade de streaming, uso, tools, cancelamento e orçamento, mantendo mandato e guardrails no domínio. A troca de padrão depende dessa evidência; a spec entrega um adaptador avaliável e uma decisão registrada.

## Fora de escopo

Migrar toda a harness de uma vez; aninhar dois loops de tools; trocar Railway por exigência do SDK; importar regras de negócio de outro app; adotar cadeia fixa de modelos; extrair pacote genérico sem dois consumidores comprovados; implementação nesta rodada documental.

## Histórias

### US1: equipe compara clientes sob o mesmo contrato

- Dado o mesmo corpus, build-base e configuração de modelo Quando alterna o cliente legado e o adaptador Então os relatórios permitem comparar invariantes, latência, uso e erros sem trocar o executor de mandatos.
- Dado regressão do adaptador Quando se desativa a opção experimental Então novas chamadas usam o cliente anterior sem repetir ou perder operações duráveis.

## Casos de borda

Sem usage, tools fragmentadas no stream, saída parcial seguida de erro, provider incompatível, modelo reportado diferente do solicitado, aborto sem suporte do provedor, retomada depois de tool concluída, dependência incompatível com Node/TypeScript, lockfile alterado.

## Requisitos funcionais

- **RF1:** implementar adaptador atrás de `ClienteLlmAgente` mantendo seleção por configuração explícita e cliente atual disponível. Registrar versão exata das dependências no lockfile e compatibilidade com os ambientes reais do repo.
- **RF2:** o motor existente conserva o controle das rodadas, tools e efeitos na primeira etapa. O SDK não executa automaticamente tools de domínio fora desse controle, nem inicia loop multi-step aninhado.
- **RF3:** adaptar texto, argumentos/resultados de tools, motivo de término, erros, usage e identidade do modelo ao contrato interno. Propagar orçamento, timeout e abort; recursos ausentes no provider são declarados e testados.
- **RF4:** manter mandato, política, intenção, idempotência, guard factual e auditoria independentes da biblioteca. Se houver mecanismo de aprovação de tool no SDK, ele não adiciona confirmação por efeito já coberto nem substitui a aprovação do mandato.
- **RF5:** fallback é uma política configurada na camada adequada. Documentar se é implementado no adaptador ou por um gateway escolhido; não presumir que qualquer provider oferece fallback entre modelos. Todo custo e tentativa entra no orçamento e na telemetria comuns.
- **RF6:** executar testes de conformidade dos dois clientes e evals equivalentes da spec 0028, incluindo ausência de usage, tool interrompida, texto parcial, timeout e operação já concluída. Registrar diferenças aceitáveis antes de comparar; invariantes de autorização e efeitos exigem paridade total.
- **RF7:** medir dependências, manutenção do código de transporte, tempo de resposta, uso e regressões. Decisão documenta adotar, manter experimental ou rejeitar, com resultados e limites. Nenhuma promoção automática por popularidade da biblioteca ou por um smoke estrutural.
- **RF8:** rollout é opt-in, com reversão de configuração para novas execuções; operações em curso mantêm sua identidade e estado. Migração não reprocessa intents antigas nem altera conteúdo do mandato.
- **RF9:** documentar fronteiras reutilizáveis de protocolo, provider, registry, guard e UI sem mover todo o repo para `/kernel`. Extrair pacote somente após um segundo consumidor real validar o mesmo contrato; domínio, prompts, corpus, limites e cadeia de modelos continuam por aplicação.

## Requisitos não-funcionais

- NFR-dados: nenhum corpus ou código privado do outro app é importado; experimento usa fixtures próprias.
- NFR-autorização/publicação: configuração e credenciais de provider permanecem no servidor; documentação pública contém apenas nomes e exemplos sintéticos.
- NFR-privacidade: sem transcrição ou payload sensível automático na telemetria do SDK.
- NFR-demo: comparação distingue provider real, mock e resultado indisponível.
- NFR-a11y: contrato de UI permanece compatível; mensagens de falha mantêm texto acessível.
- NFR-idioma: relatórios e decisão em pt-BR; termos técnicos mantidos quando necessários.

## Entidades e invariantes

`app/server/agente/tipos.ts` define `ClienteLlmAgente`; `app/server/llm.ts` é a implementação atual. O adaptador proposto será um arquivo novo do servidor. Há um único dono do loop e um único executor autorizado de efeitos.

## Critérios de sucesso observáveis

- [ ] Adaptador é selecionável e reversível, sem alterar protocolo de UI ou repetir efeitos.
- [ ] Conformidade e evals cobrem tools, streaming, abort, usage desconhecido e fallback.
- [ ] Nenhum cenário coberto pelo mandato introduz confirmação adicional por exigência do SDK.
- [ ] Decisão inclui versão avaliada, resultados comparáveis, regressões e custo de dependência/manutenção.
- [ ] Documentação separa responsabilidades da biblioteca e garantias do domínio, sem promessa de fallback universal.

## Premissas e fontes

A documentação oficial consultada em 28/11/2026 descreve streaming/timeouts e aprovação de tools: [streamText](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text) e [tool calling](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling). Fallback do AI Gateway é uma capacidade específica dessa integração: [model fallbacks](https://vercel.com/docs/ai-gateway/models-and-providers/model-fallbacks). A implementação deve consultar a documentação da versão efetivamente instalada e fixar essa referência no relatório.

## Perguntas abertas

Nenhuma bloqueante para o experimento especificado. A adoção como padrão é resultado dos critérios do RF7, não uma premissa.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md) e [análise de cobertura](analyze.md).
