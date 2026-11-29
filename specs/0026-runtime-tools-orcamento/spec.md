# Spec 0026: registry de tools e orçamento de execução

**Status:** aprovada
**Origem:** `BACKLOG.md` item 85; blueprint de tools, provider, limites e fallback, sob mandatos.
**Data:** 2026-11-28

## Problema e resultado esperado

O limite de rodadas não controla sozinho a quantidade de tools, chamadas internas de modelo ou tempo total. A harness precisa cumprir um orçamento de execução verificável, reservar capacidade para concluir e aplicar a mesma autorização em todos os caminhos. Tools declarativas devem tornar os efeitos e requisitos explícitos, permitindo concorrência de leitura sem multiplicar escritas ou custos.

## Fora de escopo

Trocar o motor por um loop do SDK nesta etapa; escolher cadeia fixa de modelos; liberar novo provedor por decisão do modelo; execução arbitrária de ferramenta, código ou URL; autorização por prompt.

## Histórias

### US1: analista recebe uma conclusão dentro do orçamento

- Dado modelo lento e orçamento total finito Quando o timeout ou limite é atingido Então o sistema encerra a tentativa com resultados disponíveis, motivo explícito e estado correto das operações duráveis.
- Dado múltiplas chamadas de tool Quando a rodada excede o fan-out permitido Então a harness limita a execução e contabiliza chamadas executadas, adiadas e recusadas.

### US2: operador executa com concorrência controlada

- Dado leituras independentes e escritas sobre o mesmo caso Quando o modelo as propõe Então leituras respeitam o semáforo e efeitos passam pela coordenação e política do mandato.

## Casos de borda

Modelo sem usage, silêncio entre chunks, orçamento esgotado no reparo, tool lenta ou com chamada LLM interna, cancelamento durante escrita, mesmo efeito com argumentos em ordem diferente, retry após resultado incerto, fallback com tool já executada, quota concorrente entre workers.

## Requisitos funcionais

- **RF1:** estender o registry existente com uma fonte de schema/validação de entrada, schema do resultado, tipo de efeito, capacidades exigidas, política de execução, chave de concorrência/deduplicação e mapeamento de UI quando aplicável. Usar a solução de schema escolhida no plano sem manter definições divergentes.
- **RF2:** catálogo exposto ao modelo é filtrado por capacidades derivadas no servidor, mandato vigente, contexto de caso e canal. A função executora revalida o mesmo escopo; ocultar tool no prompt não substitui o guard.
- **RF3:** tool recebe contexto mínimo de domínio, orçamento, abort e coletor de uso da execução. Não recebe autorização ampla de banco quando uma porta restrita resolve a tarefa. Tools de escrita usam o executor da spec 0024, sem autoaprovar mandato.
- **RF4:** configurar limites validados de duração total, duração por etapa/tool, primeiro chunk, ociosidade, rodadas, tools por rodada, tools totais, concorrência de leitura, chamadas LLM e tokens. Valores inválidos falham na configuração; preservar defaults existentes quando equivalentes e documentar cada novo default.
- **RF5:** orçamento é compartilhado por toda a execução, incluindo redação interna de mensagens, compactação, reparo, retries, fallback e síntese. Chamadas escondidas em helpers não contornam limites. Efeitos duráveis também consomem limites persistentes do mandato, independentemente do request que os iniciou.
- **RF6:** reservar antes de chamar modelo o limite de saída e estimativa conservadora de entrada/envelope, incluindo schemas e tools. Usage ausente permanece desconhecido; não libera reserva como zero. Reconciliar uso observado quando disponível e impedir nova chamada sem saldo conservador.
- **RF7:** aplicar limites antes do disparo, não somente contar depois. Coordenar reservas concorrentes; leituras independentes usam semáforo; escritas do mesmo caso/mandato respeitam identidade e reservas atômicas do executor.
- **RF8:** manter rodada final sem tools quando houver orçamento reservado. Sem reserva, produzir conclusão determinística com o que ocorreu, pendências e razão da parada. Não disparar síntese LLM depois do deadline para cumprir formalmente uma etapa final.
- **RF9:** definir fallback por erro elegível e configuração explícita de modelos/provedores. Troca usa orçamento restante e registra tentativa/modelo. Preservar resultados de tools já concluídas e substituir somente texto abandonado. Recusa de política, quota de mandato e estado incerto de efeito não viram retry de escrita por outro modelo.
- **RF10:** cancelar geração e chamadas pendentes de uma execução quando seu orçamento acabar, propagando abort aos adaptadores que suportarem. Cancelar a resposta do chat não equivale a revogar mandato nem desfazer efeito; tarefas duráveis seguem seu estado e orçamento próprios, visíveis na resposta final.
- **RF11:** derivar chave canônica de argumentos e identidade semântica de operação; repetição de leitura pode usar cache limitado ao contexto/versionamento. Deduplicação de escrita pertence ao executor e permanece válida entre rodadas, processos e reinícios.
- **RF12:** retornar razão de término tipada, ferramentas tentadas/executadas/recusadas, uso observado/estimado/desconhecido e operações pendentes. Dados alimentam SSE da spec 0025 e telemetria da spec 0028.
- **RF13:** registrar uma decisão de fallback ou corte de orçamento sem incluir segredos/payload bruto no log. Limites são auditáveis; o modelo não pode aumentar seus próprios limites nem os do mandato.

## Requisitos não-funcionais

- NFR-dados: sem nova persistência de conversa; reservas e efeitos duráveis ficam no domínio.
- NFR-autorização/publicação: runtime público em código; capacidades e dados de execução restritos ao workspace.
- NFR-privacidade: diagnóstico redigido sem credenciais, contatos reais ou conteúdo sensível de tools.
- NFR-demo: testes de atraso e provider indisponível são sintéticos; amostras reais usam classificação própria.
- NFR-a11y: motivo de parada chega à UI em texto acessível, sem exigir leitura de logs.
- NFR-idioma: mensagens em pt-BR; campos técnicos estáveis e documentados.

## Entidades e invariantes

`ToolAgente`, `ClienteLlmAgente`, `app/server/agente/ferramentas.ts`, `validacao.ts`, `motor.ts`, `app/server/llm.ts`, `config.ts` e `nvoip.ts` são pontos existentes. Um único controlador dirige o loop. Tempo técnico do request e autorização operacional do mandato são limites distintos que precisam ser respeitados conjuntamente.

## Critérios de sucesso observáveis

- [ ] Sequência com ferramentas acima do limite executa somente a quantidade admitida e produz conclusão explícita.
- [ ] Chamadas internas, compactação, reparo e fallback entram no mesmo orçamento.
- [ ] Usage ausente, tool travada e cancelamento não produzem espera ilimitada nem saldo fictício.
- [ ] Fallback depois de tool concluída não repete efeito; recusa de guard continua recusa.
- [ ] Concorrência respeita semáforo e saldo de mandato em teste com mais de um worker.
- [ ] Síntese usa reserva; sem reserva a conclusão determinística informa resultado parcial e motivo.

## Premissas

O motor atual já limita rodadas e oferece síntese final. A mudança estende esses mecanismos. A documentação do runner da spec 0021 registra a lacuna de orçamento nas chamadas internas de LLM, que esta spec deve fechar.

## Perguntas abertas

Nenhuma bloqueante. Valores concretos de limites são configuração de produto validada; sua escolha e medição ficam registradas antes do aceite de implementação.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md) e [análise de cobertura](analyze.md).

## Fatia: OpenAI como principal

O [brief de implementação](brief-openai-principal.md) registra a seleção
de provedor do operador, mantendo os contratos de orçamento e segurança
desta spec. Configuração externa e credenciais ficam fora do repositório.
