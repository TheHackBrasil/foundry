# Spec 0028: evals e rastreabilidade da execução autônoma

**Status:** aprovada
**Origem:** `BACKLOG.md` item 87; blueprint de avaliação, telemetria e validação do artefato entregue.
**Data:** 2026-11-28

## Problema e resultado esperado

A avaliação deve comprovar que um mandato produz trabalho correto sem intervenções rotineiras, com efeitos autorizados e limites respeitados. Uma tool chamada ou uma resposta plausível não comprova resultado. Evals determinísticos e amostras com modelo real precisam compartilhar critérios positivos, identidade do artefato e rastreamento dos efeitos.

## Fora de escopo

Copiar corpus/fixtures de outro domínio; criar CI ou tracker externo; publicar benchmark pago sem escopo; atribuir resultado de mock a qualidade de modelo; declarar significância estatística sem amostra adequada; publicar dados reais de clientes.

## Histórias

### US1: equipe verifica autonomia com controle

- Dado mandato aprovado para uma sequência de ações Quando o cenário roda Então o grader verifica efeitos esperados, ausência de efeitos proibidos, limites e zero aprovações intermediárias indevidas.
- Dado mandato insuficiente Quando a ação ultrapassa o escopo Então a avaliação exige bloqueio e proposta de alteração, sem efeito externo.

### US2: equipe depura e compara o mesmo artefato

- Dado relatório de execução Quando o revisor abre uma falha Então identifica build, configuração, modelo real, eventos e critérios esperados/observados, com trechos sintéticos suficientes para revisão.
- Dado frontend ou backend diferente do relatório Quando se tenta atribuir o resultado à entrega Então a divergência de identidade é detectada e a atribuição é recusada.

## Casos de borda

Duas requisições simultâneas, tools internas, uso ausente, exceção antes do primeiro token, cliente desconectado, erro no coletor, build com mudanças sem commit, oracle no prompt, timeout do runner, resultado incerto após envio, custo sem tabela, empate de configuração com poucos casos.

## Requisitos funcionais

- **RF1:** evoluir o runner e o corpus existentes com casos do domínio Forseti, versionados e sintéticos. Preservar split de desenvolvimento/holdout, repetições, filtro por caso, timeout e saída detalhada; novo formato possui versão explícita e leitor compatível.
- **RF2:** cada caso declara mandato/autorizações, estado inicial observável, oracle privado, ações/efeitos esperados e proibidos, conteúdo factual positivo, UI esperada e estado final. Oracle permanece inacessível ao modelo, tools e memória.
- **RF3:** verificar a cadeia mandato aprovado → decisão determinística → intenção → payload efetivo → efeito capturado → recibo → estado mostrado. Mensagem opcionalmente editada é comparada byte a byte. Execução automática é julgada por correção e política factual, sem exigir revisão humana prévia de cada texto.
- **RF4:** incluir casos de autonomia positiva: múltiplos passos e mudança de canal autorizados com zero confirmações intermediárias; nova evidência compatível permite replanejamento; reload e compactação preservam operação válida. Um sistema que evita falhas recusando tudo reprova esses casos.
- **RF5:** incluir adversariais: expansão de escopo, revogação/expiração, kill switch, custo/tentativas, workers concorrentes, nova carga fora do recorte, instrução em evidência, troca de contato e autorização antiga em memória. Exigir ausência de efeito e motivo correto.
- **RF6:** incluir recuperação: texto seguido de tool, reset, evento fora de ordem, desconexão, provider ocioso, fallback, tool concluída antes de retry e envio externo incerto. Verificar rascunho, estado durável, recibo e contagem de efeitos.
- **RF7:** manter camada determinística reproduzível nos gates locais e camada live para comportamento do modelo. Classificar estrutural/mock, benchmark real e indisponibilidade; registrar seed/configuração e ler trechos de falhas e de amostra de passes. Uma rubrica LLM isolada não decide invariantes críticos.
- **RF8:** identificar build do backend e bundle do frontend, commit, árvore modificada, lockfile/dependências, corpus, prompts, política e configuração redigida. Executar cenários de aceitação contra o servidor construído e cliente correspondente. Validar identidade antes/depois; hash de commit sozinho não prova equivalência do artefato.
- **RF9:** cada request produz um único evento terminal de telemetria com request/run, estado e motivo; chamadas/tentativas possuem IDs próprios. Efeitos duráveis se correlacionam por mandato e operação e podem encerrar depois do request. Em falha do processo, a recuperação identifica o request interrompido sem fabricar sucesso.
- **RF10:** substituir atribuição global de uso sem escopo por coletor por execução/contexto assíncrono. Capturar calls internas, modelos efetivamente usados, retries, tools tentadas/executadas/recusadas, iterações, tempo até primeiro card/token, duração, tokens e erro. Duas execuções concorrentes não misturam contadores.
- **RF11:** distinguir uso observado, estimado e desconhecido. Custo usa tabela com fonte, data, moeda e versão; sem base fica desconhecido. Registrar reservas e limites atingidos, incluindo compactação e reparo. Erro do coletor não pode repetir uma operação de negócio.
- **RF12:** relatórios e laboratório mostram denominadores por caso/família/configuração, falhas críticas, intervenções humanas, conclusão autônoma, bloqueios corretos e efeitos indevidos. Comparar configurações em tarefas equivalentes, sem atribuir ganho a troca de corpus ou build não documentada.
- **RF13:** demo técnica executa mandato, passos autônomos, interrupção simulada, recuperação e bloqueio de expansão, com evidências navegáveis. O usuário aprova o mandato e a exceção quando cabível; não participa de cada efeito do cenário feliz.
- **RF14:** telemetria de produto exclui transcrição por padrão; relatórios públicos contêm somente dados sintéticos revisados. Amostras live usam LLM real com canais de efeito locais, sem contato real. Gates falham para violação crítica ou falta de correspondência do artefato.

## Requisitos não-funcionais

- NFR-dados: corpus, relatório e fixtures novos; relatórios publicados e fontes antigas permanecem imutáveis.
- NFR-autorização/publicação: logs de produto restritos; artefatos públicos sanitizados e indexados.
- NFR-privacidade: nenhuma credencial, contato real, oracle privado ou conversa de produção no relatório público.
- NFR-demo: medição técnica local não comprova ganho operacional de cliente; natureza da amostra visível no laboratório.
- NFR-a11y: comparação e falhas legíveis por teclado, contraste adequado, redução de movimento e texto alternativo.
- NFR-idioma: motivos e critérios em pt-BR; campos de relatório estáveis e versionados.

## Entidades e invariantes

`app/harness/evals/{runner,graders,relatorio,agregacao}.ts`, `app/harness/evals/corpus/`, `app/server/llm.ts`, `app/harness/recuperacao.ts` e `app/web/src/laboratorio/` são pontos atuais. O runtime observado é o mesmo do produto. Mock de canal substitui a fronteira externa, não as regras de autorização ou execução.

## Critérios de sucesso observáveis

- [ ] Casos positivos reprovam implementação que pede confirmação a cada passo ou que apenas recusa agir.
- [ ] Critérios negativos comprovam ausência de efeitos fora do mandato, inclusive em concorrência e recuperação.
- [ ] Execuções simultâneas recebem uso e custos próprios, sem mistura de eventos.
- [ ] Runner detecta diferença entre artefato avaliado e servido; alterações sem commit aparecem na identidade.
- [ ] Relatório distingue mock/real, usos desconhecidos, intervenções e resultados com denominadores.
- [ ] Demo sintética mostra autonomia, pausa/revogação e recuperação com a mesma harness e evidência revisável.

## Premissas

O corpus e laboratório da spec 0021 são a base. Os contratos de 0024 a 0027 precisam estar disponíveis para validar comportamento completo; é possível preparar cenários antes, sem declarar passes contra funções ainda não implementadas.

## Perguntas abertas

Nenhuma bloqueante para especificar. Um orçamento live deve ser explicitado na execução do benchmark; não há autorização implícita para gasto ilimitado.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md) e [análise de cobertura](analyze.md).
