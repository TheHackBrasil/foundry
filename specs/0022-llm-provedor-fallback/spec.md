# Spec 0022 · Provedor OpenAI com ordem configurável

Status: aprovada
Data: 2026-11-29
Contexto: pedido do usuário em 29/11 ("deixar a OpenAI como fallback, ou até
como prioridade, com modelos semelhantes aos da Anthropic"). Continua as
specs 0019 (decisor) e 0021 (visão, extração). Meta: as quatro chamadas de
modelo do operador deixam de depender de uma única conta.

## Escopo

Entram: porta OpenAI no mesmo contrato `PortaMensagensClaude` (texto e
imagem, saída por JSON Schema), composição com fallback por ordem de env,
preços estimados dos modelos novos e envs documentadas.

Ficam fora: Responses API e tools da OpenAI (chat.completions cobre o uso),
streaming, PDF na OpenAI (bloco `document` falha e cai no provedor seguinte),
retry interno da porta (quem compõe decide).

## Requisitos funcionais

- **RF1 (porta OpenAI):** `portaOpenAI(apiKey, { modelo })` implementa
  `PortaMensagensClaude`: traduz o `ParamsMensagem` para
  `v1/chat/completions` (system vira `developer`, blocos `text` viram `text`,
  bloco `image` base64 vira `image_url`, `output_config.format` vira
  `response_format` json_schema estrito, `effort` vira `reasoning_effort`,
  `max_tokens` vira `max_completion_tokens`) e a resposta de volta para
  `RespostaClaude` (finish_reason stop/length/content_filter viram
  stop/max_tokens/refusal; usage vira input/output tokens). Erro HTTP ou de
  rede lança, como o SDK da Anthropic. Bloco `document` (PDF) lança
  `sem_suporte` antes de chamar a rede.
- **RF2 (fallback por ordem):** `portaComFallback(portas)` chama as portas
  na ordem enviada; erro lançado passa para a próxima; a última falha
  relança. Provedor que respondeu (mesmo com recusa ou saída inválida)
  encerra: fallback cobre quem não atendeu, não quem respondeu mal.
- **RF3 (ordem por env):** `OPERADOR_LLM_ORDEM` lista provedores
  (`anthropic,openai` por padrão). Fábrica `clienteLLMDoEnv` monta a
  composição com as chaves presentes (`ANTHROPIC_API_KEY`,
  `OPENAI_API_KEY`); sem nenhuma, o cliente nasce degradado declarado.
  Modelos por `OPENAI_MODELO_AGENTE` (padrão `gpt-6.2-sol`) e
  `OPENAI_MODELO_EXTRACAO` (padrão `gpt-6-luna`).
- **RF4 (quatro pontas iguais):** decisor do fluxo, extração do webhook da
  Retell, extração de e-mail e visão de comprovante usam a mesma composição.
- **RF5 (custo honesto):** tabela de preços ganha `gpt-6.2-sol` (US$ 2/10),
  `gpt-6-luna` (US$ 0,1/0,5) e `gpt-6.1-terra` (US$ 1/5), mesma estimativa
  A7 da tabela atual. Erro da OpenAI sem classe de SDK é classificado pelo
  `status` numérico quando presente.

## Invariantes

- O saneamento (RF25) e a fronteira `dado_pessoal_no_envio` valem igual para
  qualquer provedor: nada pessoal sai, seja qual for a chave.
- A IA continua sem criar fato (invariante 5 da 0019): os provedores só
  redigem e extraem.
- Sem `OPENAI_API_KEY` nada muda: comportamento de hoje preservado.

## Critérios de aceite

- Teste da porta prova a tradução dos params (roles, text, image_url,
  json_schema, reasoning_effort, max_completion_tokens) e da resposta
  (stop_reason, usage, model) sem chamar a rede.
- Teste do fallback prova: primeiro provedor ok responde; primeiro lança e
  o segundo responde; todos lançam e o último erro sobe.
- `OPERADOR_LLM_ORDEM=openai,anthropic` inverte a ordem; chave ausente tira
  o provedor da composição.
- Visão: `porta` composta chega em `lerComprovante` sem mudança na assinatura.
