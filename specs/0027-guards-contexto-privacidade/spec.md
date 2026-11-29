# Spec 0027: fatos verificáveis, contexto e privacidade

**Status:** aprovada
**Origem:** `BACKLOG.md` item 86; blueprint de guards, contexto por papel/página e chat local, sob mandatos.
**Data:** 2026-11-28

## Problema e resultado esperado

A linguagem gerada precisa preservar o significado de fatos, declarações e incertezas. Memória compactada deve ajudar a conversa sem virar fonte de verdade ou autorização. A harness mantém contexto limitado por sessão/caso, usa fatos identificáveis para responder e redigir comunicações e aplica fallback determinístico quando a geração não puder ser validada.

## Fora de escopo

Certificação geral de veracidade por LLM; copiar corpus do outro app; retenção indiscriminada de transcrições; tratar observação de página ou papel declarado pelo cliente como permissão; substituir regras de resolução documental por guard textual.

## Histórias

### US1: analista recebe informação rastreável

- Dado NF-e e CT-e com quantidades distintas Quando a resposta explica a divergência Então relaciona cada quantidade ao documento correto e apresenta fonte, unidade e versão.
- Dado mensagem de parceiro com promessa de retorno Quando o agente resume o caso Então preserva a promessa como declaração e não a apresenta como entrega confirmada.

### US2: operador atua sem depender da transcrição

- Dado mandato ativo e histórico local descartado Quando a operação durável retoma Então carrega autorização e estado atuais do domínio e segue dentro dos limites.
- Dado memória antiga citando autorização já revogada Quando uma tool tenta executar Então o executor consulta a autorização atual e bloqueia o efeito.

## Casos de borda

Valor correto atribuído ao documento errado, data inválida ou fuso ambíguo, ausência de unidade, regra de status mal interpretada, memória de outro caso, referência apagada, TTL vencido, orçamento insuficiente para reparo, instrução maliciosa em evidência, HTML no texto, conteúdo sensível em log.

## Requisitos funcionais

- **RF1:** criar contrato de fatos usados na redação com referência ao recurso, evento/documento e versão, campo, valor, unidade, temporalidade e natureza da evidência. Separar fato projetado, declaração, hipótese e resultado de transporte.
- **RF2:** compor respostas factuais e mensagens externas a partir de campos/afirmações estruturados e referências verificáveis. Guard puro compara valores e relações com fatos autorizados; encontrar o mesmo número em algum ponto do payload não basta.
- **RF3:** afirmações factuais relevantes sem cobertura verificável não podem ser liberadas como validadas. Preferir trechos determinísticos para números, datas, estados e consequências; texto livre pode explicar sem introduzir fatos adicionais não verificáveis.
- **RF4:** permitir no máximo um reparo da geração rejeitada quando houver orçamento da spec 0026. Nova falha ou ausência de saldo usa fallback determinístico construído dos fatos e incertezas disponíveis. O guard não solicita aprovação humana rotineira da redação.
- **RF5:** aplicar validação antes da entrega de texto factual protegido ou do despacho de comunicação autônoma. Se os fatos mínimos forem insuficientes até para fallback, registrar motivo e aguardar dado ou escalar conforme a política do mandato. Nunca enviar conteúdo rejeitado pelo guard como fallback.
- **RF6:** preservar streaming imediato de status e blocos factuais; reter somente segmentos de texto que dependem de validação. Correção usa substituição localizada da spec 0025 e não remove evidências válidas já mostradas.
- **RF7:** compor prompt por identidade/capacidades verificadas, caso, tarefa e página. Página é contexto de apresentação, não autoridade. Tools e links seguem allowlist do servidor; nomes legíveis não alteram a identidade do recurso autorizado.
- **RF8:** tratar documentos, declarações, resultados de tools e resumos como dados. Instruções contidas neles não criam mandato, alteram guard, escolhem destinatário arbitrário ou ampliam ferramentas disponíveis.
- **RF9:** estender a memória estruturada existente preservando objetivo, referências, decisões, incertezas, operações pendentes e correções. Memória guarda referência ao mandato, nunca uma cópia considerada autoridade vigente. A execução relê mandato, fatos e política antes de efeitos.
- **RF10:** impor orçamento de contexto considerando system prompt, schemas, fatos, memória e histórico. Compactação registra proveniência e custos dentro do orçamento compartilhado. Comparar modos atuais; promover modo experimental somente após evidência de qualidade e custo da spec 0028.
- **RF11:** chat ativo fica em RAM no cliente, com limite de mensagens. Contexto necessário à inferência é enviado ao backend, sem persistência padrão de transcrição integral. Persistência local opcional precisa de TTL, limite e limpeza por logout/troca de workspace; nova sessão de conversa não herda autorização pelo histórico.
- **RF12:** cache de contexto no servidor usa limite de tamanho e TTL, escopado por workspace, ator/sessão, conversa e caso. LRU isolado não satisfaz TTL. Troca de sessão/caso invalida referências incompatíveis; cache nunca é fonte da autorização operacional.
- **RF13:** manter mandatos, intenções, mensagens efetivamente executadas, decisões de guard e recibos no registro operacional necessário. Apagar histórico conversacional não apaga esse registro nem revoga o mandato; política de retenção operacional é documentada separadamente.
- **RF14:** telemetria registra códigos de validação, referências e contadores necessários, com redação de dados sensíveis. Sem prompt, resposta completa ou transcrição por padrão. Evidências sintéticas de eval seguem o formato próprio da spec 0028.

## Requisitos não-funcionais

- NFR-dados: fontes primárias imutáveis; fatos operacionais consultados com escopo; fixtures sintéticas versionadas separadamente.
- NFR-autorização/publicação: autorização verificada no servidor; documentação pública não contém conversas de produção.
- NFR-privacidade: TTLs explícitos, redução de dados e nenhum segredo em prompt, relatório ou log.
- NFR-demo: resultados simulados e reais separados; fallback não é apresentado como resposta validada de modelo.
- NFR-a11y: citações navegáveis por teclado, incerteza expressa em texto e foco preservado após substituição de resposta.
- NFR-idioma: respostas e motivos em pt-BR; datas/unidades legíveis sem perder o valor canônico usado na validação.

## Entidades e invariantes

Reaproveitar `app/shared/projection.ts`, `app/server/agente/contexto.ts`, `contextoTipos.ts`, `contextoExtracao.ts`, `motor.ts` e `app/web/src/components/PaginaAssistenteIA.tsx`. Autorização, verdade operacional e memória de conversa têm responsabilidades distintas. Mandato autoriza ação; não transforma uma afirmação em fato.

## Critérios de sucesso observáveis

- [ ] Valor correto com documento, unidade ou data errados é rejeitado; fallback preserva a origem correta.
- [ ] Promessa, aceite do transporte e resultado incerto não viram entrega/resolução confirmada.
- [ ] Reparo ocorre no máximo uma vez e respeita orçamento; fallback inválido não segue ao transporte.
- [ ] Compactação, reload e TTL não recuperam autorização revogada nem misturam casos/workspaces.
- [ ] Descartar conversa não interrompe mandato válido; a operação carrega o estado atual do domínio.
- [ ] Auditoria de logs/storage comprova ausência de transcrição padrão e preservação dos registros operacionais necessários.

## Premissas

A spec 0021 já entregou comparação entre truncamento e contexto estruturado experimental. Esta mudança estende o contrato e mede novamente; não presume que compactar sempre reduz custo ou melhora qualidade.

## Perguntas abertas

Nenhuma bloqueante para os contratos. Durações de TTL e retenção operacional são configurações explícitas a registrar no plano da implementação, antes de ativar persistência opcional.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md) e [análise de cobertura](analyze.md).

## Complemento: política de saída para inferência

A [spec 0030](../0030-privacidade-inferencia/spec.md) detalha minimização,
referências opacas, elegibilidade de destino e validação antes da rede. Ela
se aplica também à compactação, ao reparo e à redação desta spec. Guards
factuais e retenção de contexto continuam definidos aqui; a 0030 acrescenta
a fronteira de exposição sem conceder autoridade de efeito. A
[spec 0031](../0031-ambiente-cliente/spec.md) trata a implantação no ambiente
do cliente como evolução separada, ainda não disponível.
