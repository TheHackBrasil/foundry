# Brief: OpenAI principal nas inferências do produto

Status: implementação local concluída nesta frente; integração e comparação ficam com o orquestrador.
Base: 66e09c3. Fatia da spec 0026. Não conclui toda a spec.

## Objetivo e contrato

O usuário pediu configurar as integrações e manter OpenAI como LLM principal
para tudo. A Railway já usa o endpoint OpenAI de chat completions e
`LLM_MODEL=gpt-6-luna`. Preservar a chave existente. Credenciais são tratadas
pelo orquestrador fora do repositório e nunca entram neste documento.

Hoje o cliente `app/server/llm.ts` atende chat, tools, contexto, sinais,
mandatos e redação. PDF lê as mesmas variáveis diretamente. O bootstrap em
`app/server/index.ts` ainda cria `criarClienteClaude` para respostas de
cobrança por e-mail e transcrições da Retell. A escolha deve passar a uma
fábrica de cliente estruturado com OpenAI como padrão. A presença de
`ANTHROPIC_API_KEY` não seleciona Anthropic automaticamente.

## Requisitos desta fatia

1. OpenAI é o provedor padrão para o cliente estruturado do operador, usando
   a configuração central `LLM_API_URL`, `LLM_API_KEY` e `LLM_MODEL`.
   Se houver override específico, ele deve ser explícito e documentado.
   Anthropic continua disponível somente por seleção explícita, por exemplo
   `OPERADOR_LLM_PROVIDER=anthropic`. Não inventar fallback automático.
2. Ambos os pontos ativos do bootstrap usam a fábrica. Auditar outros
   caminhos reais e distinguir funções exportadas sem chamada em produção.
3. Preservar saneamento de evidências, bloqueio de dados pessoais antes da
   rede, regras factuais e validação de domínio; nunca enviar payload bruto.
   Modelo não autoriza efeitos. Não mudar mandatos, contatos ou guardrails.
4. Preservar cancelamento, timeout, limite de saída, tratamento explícito de
   recusa/HTTP/JSON inválido e atribuição do modelo real. Uso medido permanece
   medido; preço ausente permanece desconhecido, nunca custo zero inventado.
5. Evitar credencial de um provedor no endpoint de outro. Configuração
   inválida falha de forma explícita e não tenta Anthropic por conta própria.
6. Não migrar o projeto inteiro para novo SDK nem refatorar módulos sem
   necessidade. Manter compatibilidade dos consumidores e dos testes.
7. Documentar a configuração sem valores secretos. Retell tem modelo remoto
   próprio; o orquestrador trata a configuração externa separadamente.

## Paths da frente

- `app/operador/agente/`
- `app/server/llm.ts`
- `app/server/llm-usage.test.ts`
- `app/server/index.ts`
- `app/server/ingest/pdf.ts` e `app/server/ingest/pdf.test.ts`, somente se
  necessário para unificar seleção de modelo, sem alterar ingestão.
- `app/.env.example`, somente documentação sem valores reais.
- Este brief e `evidencias-openai-principal.md` nesta pasta.

## Aceite e verificação

- OpenAI recebe a chamada com ambas as chaves presentes; Anthropic recebe
  zero chamadas enquanto não for selecionado explicitamente.
- Respostas sintéticas de e-mail e transcrição passam pelos validadores
  existentes; dados pessoais bloqueiam a rede; cancelamento, timeout,
  recusa, saída incompleta e JSON inválido são cobertos por testes focados.
- Não realizar inferência com documentos reais, enviar e-mail, telefonar,
  ancorar, modificar Railway/Retell ou ler arquivos privados do operador.
- Rodar testes focados e typecheck, um worker; depois repo-guard,
  prose-evals e diff --check. Preservar códigos reais de saída.
- Um revisor independente nativo do Devin revisa o diff após os gates,
  sem repetir suíte ampla. Corrigir achados antes da entrega.
- Commit local, sem push, deploy, merge em main ou edição de outra frente.

## Decisões da frente

- Configuração externa fica sob responsabilidade do Codex. Implementação
  delegada ao Devin SWE-2.1 Max com subagent nativo para revisão.
- Fontes: [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat)
  e o contrato atual do produto. Não presumir suporte a parâmetros de
  Anthropic em endpoint OpenAI.

- OpenAI ficou como padrão das duas extrações pela fábrica de cliente
  estruturado. Anthropic exige `OPERADOR_LLM_PROVIDER=anthropic`; ausência de
  provedor configurado degrada sem tentar o outro lado.
- `reasoning_effort` não é enviado quando o esforço pedido é `medium`, porque
  esse é o default documentado do endpoint. Esforço diferente continua
  explícito e pode falhar declarado em modelo que não o suporta.
- Falhas transitórias do mesmo endpoint OpenAI repetem no máximo duas vezes,
  dentro do mesmo timeout total. Não há troca de provedor nem de modelo.
- Sem tabela de preços OpenAI auditada, tokens medidos são preservados e
  `custoEstimadoBrl` fica `null`. Nenhum preço de Claude foi reutilizado.
