# Evidências: OpenAI principal nas extrações do operador

Status: implementação local da fatia concluída no worktree
`foundry-wt-openai-principal`, branch `wt/openai-principal`. Isto não conclui
a spec 0026 inteira e não autoriza merge. A comparação com a implementação
publicada pelo Gui fica com o orquestrador.

Base registrada no início da frente: `c0e00a6`. Nenhum push, deploy, probe
autenticado, leitura de credencial privada ou chamada real a OpenAI, Anthropic,
Retell, Railway, e-mail ou telefone foi feito. Todas as respostas de modelo
nos testes são sintéticas.

## O que mudou

- `app/operador/agente/claude.ts` ganhou o caminho OpenAI em chat completions
  por `fetch`, sem SDK novo: `response_format` com `json_schema` strict,
  `max_completion_tokens`, timeout, cancelamento, retentativa transitória no
  mesmo endpoint, leitura de `refusal`, `finish_reason`, JSON e `usage`.
- A fábrica `criarClienteEstruturadoDoEnv` escolhe OpenAI por padrão com
  `LLM_API_URL`, `LLM_API_KEY` e `LLM_MODEL`. Anthropic só entra com
  `OPERADOR_LLM_PROVIDER=anthropic`. Não há fallback automático.
- `app/server/index.ts` passou a usar a fábrica nos dois pontos ativos:
  transcrição da Retell e resposta de cobrança lida por IMAP.
- O strict mode exige todas as propriedades em `required`. Opcionais viram
  nullable no envelope e `null` volta a ser ausência antes da validação de
  domínio, inclusive em objeto aninhado. Os schemas reais de e-mail e
  transcrição foram exercidos nesse caminho.
- `reasoning_effort` não sai quando o esforço é `medium`, default documentado
  da API. Esforço diferente continua explícito. Nenhum parâmetro Anthropic,
  fallback beta ou `output_config` vai ao endpoint OpenAI.
- Sem tabela OpenAI auditada, `PRECOS_OPENAI_PADRAO` é vazio. Tokens medidos
  entram no resultado; custo fica `null`. OpenAI não expõe escrita de cache,
  então esse contador fica zero.
- `app/.env.example` documenta `OPERADOR_LLM_PROVIDER` sem valor secreto e
  explica o uso de `ANTHROPIC_API_KEY` somente no opt-in.

## Auditoria de caminhos LLM

`pdf.ts`, contexto, sinais, mandatos, view-spec, mapeamento, Nvoip e tools do
agente continuam no cliente central `app/server/llm.ts` ou em `LLM_API_URL`,
`LLM_API_KEY` e `LLM_MODEL`. A busca por Anthropic em `app/server` e
`app/operador` só encontrou o SDK em `claude.ts`, a seleção explícita da
fábrica e testes. Não houve override Anthropic oculto. O fallback de modelo
preexistente de `pdf.ts` quando `LLM_MODEL` está ausente não foi alterado.

## Verificação local

Comandos rodados no worktree real, com dependências reutilizadas pelo symlink
local `app/node_modules` apontando para o checkout principal. Esse symlink é
artefato local não versionado e não entra no commit.

```text
npm --prefix app run typecheck
exit 0
```

```text
./app/node_modules/.bin/vitest run --root "$PWD/app" \
  operador/agente/claude.test.ts operador/agente/extracao.test.ts \
  operador/canais/voz/retell.test.ts operador/canais/email.test.ts \
  server/operador-portas.test.ts server/llm-usage.test.ts \
  --maxWorkers=1 --no-file-parallelism
Test Files  6 passed (6)
Tests  110 passed (110)
exit 0
```

```text
./app/node_modules/.bin/vitest run --root "$PWD/app" \
  server/fase1-0017.test.ts --maxWorkers=1 --no-file-parallelism
Test Files  1 passed (1)
Tests  12 passed (12)
exit 0
```

Os testes focados cobrem seleção de provedor com as duas credenciais
presentes, zero chamada Anthropic no padrão OpenAI, opt-in Anthropic, ausência
de fallback, endpoint cruzado, schema strict real das duas extrações,
opcionais nullable e aninhados, dados pessoais bloqueados antes da porta,
recusa, `content_filter`, truncamento, JSON inválido, envelope inválido,
modelo ausente, timeout antes e durante a leitura do corpo, cancelamento,
HTTP 429, retentativa transitória, destino do bearer e uso com custo
desconhecido.

## Revisão independente

Revisor nativo independente em background, sem edição: veredito sem achado
bloqueante de contrato. Achados e destino:

1. Risco de `reasoning_effort` em endpoint compatível: corrigido omitindo o
   campo quando o esforço é `medium` e mantendo falha explícita para esforço
   diferente.
2. Enum de esforço: a revisão apontou `max` como inexistente, mas a referência
   atual de chat completions lista `none`, `minimal`, `low`, `medium`, `high`,
   `xhigh` e `max`, com suporte dependente do modelo. Nenhuma alteração feita.
3. Remoção de opcionais null em objeto aninhado: corrigida com limpeza
   recursiva e teste sintético.
4. Formas fora do subset strict: cobertura ampliada para `const` nullable e
   `$defs`/`definitions`; `oneOf`, `allOf` e composições não suportadas pelo
   strict continuam fora desta fatia. Os schemas de produção atuais são
   objetos planos compatíveis e estão testados.
5. Retentativas transitórias: corrigido com até duas novas tentativas para
   erro de rede, 408, 409, 429 e 5xx no mesmo endpoint, dentro do timeout
   total. Não há troca de provedor.
6. Destino do bearer: teste adicionado conferindo URL e header na porta falsa.

## Gates do repositório

Saída real registrada após a documentação final:

```text
node scripts/repo-guard.mjs
guard verde · 11 checks
exit 0
```

```text
node scripts/prose-evals.mjs
OK · 0 dura(s) · 14 leve(s)
exit 0
```

```text
git diff --check
exit 0
```

## Limitações desta entrega

- Não houve inferência real nem probe sintético contra a Railway; a aceitação
  externa e a configuração de Retell ficam com o orquestrador.
- O caminho OpenAI usa chat completions porque é o endpoint já configurado no
  produto. Não migra nada para Responses API.
- A conversão strict cobre os schemas atuais e os casos testados. Schemas
  futuros com composições fora do subset strict exigem revisão própria.
- O custo OpenAI permanece desconhecido até existir tabela auditada. Isso é
  intencional e não deve ser tratado como custo zero.
- O modelo remoto da Retell, credenciais, deploy e comparação com `80f34dd`
  não fazem parte desta frente.
