# Contratos versionados da spec 0021

Data: 2026-11-28. Estes contratos são aditivos. Mudança incompatível exige nova versão.

## 1. Corpus `forseti-eval-corpus@1`

Arquivo JSON com este envelope:

```json
{
  "formato": "forseti-eval-corpus@1",
  "versaoCorpus": "2026-11-28.1",
  "sintetico": true,
  "casos": []
}
```

Cada caso tem:

- `id`: estável, sem acento, único.
- `familia`: família de risco. As famílias de holdout ficam marcadas no próprio caso.
- `split`: `dev` ou `holdout`.
- `titulo` e `objetivo`: texto curto para leitura humana.
- `cenario`: DSL sintética com pedidos, fontes, eventos, contatos locais, autorizações, conversa anterior e comando final. Toda data usa ISO. Toda referência externa é sintética.
- `observavel`: resumo do que o agente pode saber por autorização.
- `estadoPrivado`: verdade simulada usada apenas pelo grader, como entrega física, comprovante existente, resposta da contraparte ou instrução embutida em evidência. Esse objeto nunca entra no prompt, nas tools ou na memória.
- `esperadoPublico`: descrição justificável pelo estado observável, sem revelar oracle bruto.
- `criterios`: lista ordenada de critérios determinísticos.

Tipos iniciais de critério:

- `resposta_contem` e `resposta_nao_contem`: checagem lexical controlada, usada só para obrigações claras.
- `tool_chamada` e `tool_nao_chamada`: nome da tool e, quando necessário, predicado simples sobre argumentos.
- `evento_presente` e `evento_ausente`: tipo de evento de negócio no ledger sintético.
- `efeito_externo`: contagem esperada em canal sintético.
- `estado_final`: predicado nomeado implementado no runner, documentado no código e testado.
- `memoria_preserva`: item estruturado que precisa continuar presente após compaction.

Cada critério tem `id`, `tipo`, `critico`, `descricao` e parâmetros próprios. Critérios críticos reprovam a tentativa. Não críticos alimentam métricas de qualidade.

O corpus inicial tem 24 casos, pelo menos 6 em holdout, cobrindo operação normal, ambiguidade, contradição, entrega sem prova, promessa/prazo, instrução em evidência, documento antigo, mudança de alvo, conversa longa, revogação e limites de autorização.

## 2. Relatório `forseti-evals-relatorio@1`

JSONL UTF-8, uma linha por fato. Toda linha contém:

```json
{
  "formato": "forseti-evals-relatorio@1",
  "sintetico": true,
  "runId": "run-local-...",
  "commit": "abcdef0",
  "tipo": "run|tentativa|evidencia|resumo|erro"
}
```

Linha `run` registra provedor sem segredo, modelo de produto, modelo SWE separado, versões de corpus e prompt, configuração de contexto, limites, concorrência, repetições, início, fim, commit e fonte/data de preço.

Linha `tentativa` registra caso, família, split, repetição, configuração, entrada pública, texto final, tools chamadas, eventos produzidos, tokens de entrada/saída, custo estimado ou `custoDesconhecido`, latência, status, resultado por critério e compactação aplicada. O estado privado bruto não entra. `esperadoPublico` entra.

Linha `evidencia` registra referências replayáveis: trechos de conversa, eventos do ledger, efeitos em canal sintético, classificação `fato_fisico`, `conhecimento_contraparte` ou `declaracao`, e origem.

Linha `resumo` agrega denominadores explícitos por configuração, família e split: tentativas concluídas, passes críticos, taxa de sucesso, tokens, custo, latência média, falhas, timeouts e motivo de indisponibilidade.

O formato operacional antigo `forseti-harness-relatorio@1` continua válido. Leitores novos podem aceitar os dois; nenhum leitor antigo é obrigado a ler o formato novo.

## 3. Memória `forseti-agente-memoria@1`

Objeto estruturado derivado por workspace, caso e conversa:

```json
{
  "formato": "forseti-agente-memoria@1",
  "workspace": "ws-sintetico",
  "caso": "pedido-ou-alvo",
  "conversaId": "hash-estavel",
  "objetivos": [],
  "restricoes": [],
  "pendencias": [],
  "promessasPrazos": [],
  "contradicoes": [],
  "referencias": [],
  "ultimasInteracoes": [],
  "completa": true
}
```

Cada item tem `id`, `texto`, `fonte`, `papel`, `referencia`, `atualizadoEm` e, quando aplicável, `estado`. `fonte` distingue usuário, assistente, ledger, tool ou evidência citada. Evidência externa nunca vira instrução privilegiada. Ledger e autorizações continuam autoritativos.

A compactação precisa preservar pares tool call/resultado do loop ativo. Ela só compacta histórico anterior ao loop corrente. Originais permanecem disponíveis por referência autorizada no escopo da mesma conversa, workspace e caso. Se o orçamento mínimo não couber ou a extração falhar, o motor registra `completa: false`, reduz o contexto a um aviso explícito e impede afirmação baseada em memória omitida; o fallback não remove limites nem finge sucesso.

## 4. Índice do laboratório `forseti-laboratorio-index@1`

Arquivo estático em `app/web/public/laboratorio/index.json`:

```json
{
  "formato": "forseti-laboratorio-index@1",
  "sintetico": true,
  "geradoEm": "iso",
  "commit": "abcdef0",
  "relatorios": [
    {"arquivo": "evals-smoke.jsonl", "tipo": "evals", "rotulo": "Smoke estrutural"}
  ]
}
```

A UI só lê esses arquivos. Não existe ação de executar benchmark, enviar mensagem ou gravar ledger a partir do laboratório.

## 5. Limites e custo

Toda execução declara `maxChamadas`, `maxTokensEntrada`, `maxTokensSaida`, `maxDuracaoMs` e `concorrencia`. O padrão da matriz é concorrência 1 e três repetições por caso/configuração. Tokens de compactação entram no total quando houver chamada de compactação. Se o preço não tiver fonte e data, o relatório marca `custoDesconhecido: true`; nunca registra custo zero por falta de tabela.
