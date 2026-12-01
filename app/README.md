# app/: produto Forseti

O app é a camada de coordenação do Forseti. Ele lê documentos que cada
parte já produz, monta um ledger por pedido, compara as versões e abre
exceções consolidadas. Quando uma pendência precisa de resposta, o sistema
cobra a transportadora, classifica o que volta e separa três fatos: a
mensagem chegou, a coleta foi satisfeita e a exceção foi resolvida.

Estado em 30/11/2026: no ar na Railway
(<https://forseti-production-fcb91f35.up.railway.app>), com a interface
simplificada da spec 0033 e o tour guiado da spec 0034. O passo a passo
para avaliar a demo está em
[`../docs/tutorial-avaliadores.md`](../docs/tutorial-avaliadores.md). A
harness local simula a contraparte sem usar pessoas, credenciais ou
fornecedores reais.

## Percurso essencial

A navegação prioriza Visão geral, Casos, Mandatos e Pedidos. Parceiros,
Assistente IA e Laboratório ficam em Ferramentas. O laboratório mantém
os evals e suas evidências. A apresentação temporizada da entrada e o
índice duplicado de parceiros, documentos e regras foram aposentados.

O mandato autoriza um escopo; o executor revalida as regras antes de
cada efeito coberto, sem pedir confirmação por efeito. O recorte local
tem testes positivos de uma aprovação para duas ações capturadas,
além de bloqueios por escopo, pausa, revogação e duplicidade. Isso não
comprova transporte ou inferência de produção. OpenAI permanece o
provedor principal; Anthropic exige seleção explícita.

## Partes

| Pasta | Papel |
|---|---|
| `shared/` | Tipos e regras puras: modelo canônico, projeção, divergências, casos, resposta da contraparte e consolidação de exceções |
| `server/` | API REST, Postgres append-only, SSE, ingestão, revisão, cobrança por e-mail, métricas e comprovantes |
| `server/ingest/` | Parsers de NF-e, CT-e, eventos fiscais, CSV, `.eml`, IMAP, PDF e `.xlsx` |
| `operador/` | Fluxo DBOS da escada de contato, aprovação humana, MCP interno e adaptadores de canal |
| `harness/` | Transportadora simulada local: domínio evolutivo, SMTP/IMAP reais de teste, cenários e relatório sintético |
| `web/` | Interface da torre, entrada permanente, operação de casos, revisão e admin |
| `contracts/` | Contrato `FoundryAnchor.sol` da âncora Merkle na Base Sepolia |
| `seed/` | Corpus sintético coerente, rotulado |

## Setup local

Requisitos: Node 22 ou mais novo (o deploy usa 26.8.1, fixado em
`deploy/Dockerfile`), npm e Docker para o Postgres local. Não use o
Postgres nem credenciais de produção.

```bash
cd app
docker compose up -d
cp .env.example .env
npm install
npm --prefix web install
npm run seed
npm run dev:all
```

`DATABASE_URL` é obrigatória. Com o compose padrão ela é
`postgres://foundry:foundry@localhost:5432/foundry`. `npm run dev` sobe só
o servidor; `npm run dev:all` sobe servidor e web. O servidor também serve
`app/web/dist` depois do build. No Windows, `dev:all` só roda em paralelo
pelo Git Bash ou WSL; no `cmd` e no PowerShell, abra dois terminais com
`npm run dev` e `npm --prefix web run dev`.

Sem chaves externas no `.env`, o app sobe completo para ingestão, casos,
revisão e a demonstração guiada; e-mail, WhatsApp e ligação reais só saem
com as credenciais de cada canal e `OPERADOR_ATIVO=1`.

O arquivo `.env` é ignorado pelo git. `.env.example` documenta os limites,
o operador, SMTP/IMAP, LLM, Nvoip, âncora, Retell e os kill-switches da
demo. `SEED_ON_BOOT=1` aplica a seed no boot. `MAX_WRITING_WORKSPACES=0`
bloqueia toda primeira escrita e funciona como kill-switch. A UI consulta
`GET /api/demo/estado`, que responde somente `{ "escritaDesabilitada": boolean }`,
sem criar sessão nem cookie.

Em deploy atrás de proxy, configure `CLIENT_IP_HEADER` com o cabeçalho que o
proxy sobrescreve, como `x-real-ip` na Railway. Sem essa configuração, todo o
tráfego usa o IP do proxy e cai no mesmo bucket de cota, o que pode congelar a
demo para todos. Não configure o cabeçalho sem um proxy que o sobrescreva: se o
visitante puder forjar o valor, o IP da cota é falsificável.

`RATE_LIMIT_NEW_SESSIONS_PER_10MIN` tem padrão 30. Ele limita quantas sessões
novas um IP pode fazer gravar a cada 10 minutos; a primeira escrita da sessão
conta na cota. O valor dá folga para júri ou avaliação compartilhando o mesmo
IP, enquanto `RATE_LIMIT_WRITES_PER_MIN` continua limitando o volume total de
escritas. Para ambiente mais restrito, reduza explicitamente no `.env`.

## Testes e verificação

```bash
cd app
npm run typecheck
npx vitest run shared server operador --maxWorkers=1
npm --prefix web run typecheck
npm --prefix web run test
npm --prefix web run build
npx tsc -p harness/tsconfig.json --noEmit
npx vitest run --config harness/vitest.config.ts --maxWorkers=1
```

`npm test` cobre `shared`, `server`, `operador` e a suíte web. A harness
fica de fora por usar servidores locais de transporte; rode os dois
comandos dela separadamente. Testes de DBOS que precisam de Postgres real
pulam quando o banco dedicado não está disponível.

A demonstração de recuperação usa um Postgres descartável na porta 5447,
sem dados reais e sem tocar no banco principal:

```bash
cd app
docker compose -f harness/docker-compose.recuperacao.yml up -d
npx vitest run --config harness/vitest.config.ts harness/recuperacao.test.ts --maxWorkers=1
npx tsx harness/recuperacao.ts --saida=/tmp/foundry-recuperacao.jsonl
```

Na raiz do repo:

```bash
node --check scripts/repo-guard.mjs
node scripts/repo-guard.mjs
node scripts/prose-evals.mjs
```

## Evals, recuperacao e laboratorio da spec 0021

Os evals operacionais executam o agente real sobre corpus sintetico,
PGlite isolado e canais locais. O laboratorio web publica os relatorios
estaticos em `#/laboratorio`, sem executar benchmark pago e sem acionar
canal externo.

Comandos principais, da pasta `app/`:

```bash
npx vitest run --config harness/evals/vitest.config.ts --maxWorkers=1
npx tsx harness/evals/cli.ts corpus
npx tsx harness/evals/cli.ts smoke --max-casos 2 --saida /tmp/evals-smoke.jsonl
npx tsx harness/evals/cli.ts matriz --repeticoes 3 --saida /tmp/evals-matriz.jsonl
```

A matriz real de 28/11/2026 mediu 144 tentativas com `gpt-6-luna`:
truncamento 62/72 no passe critico e 369.196 tokens de entrada;
estruturado 67/72 e 521.786 tokens de entrada. Custo ficou desconhecido
sem preco fonteado. Decisao registrada na spec: truncamento permanece
padrao; estruturado permanece experimental ate revisao de custo e
familias criticas.

A recuperacao com Postgres e SMTP locais esta publicada no mesmo
laboratorio: dois cenarios aprovados, um deles com SMTP aceito antes do
commit virando `contato_incerto` sem reenvio cego. SMTP nao oferece
exactly-once; o relatorio nao promete essa garantia.

## Canais disponíveis

| Canal | Estado |
|---|---|
| Upload pela web | Disponível para XML, CSV, `.xlsx`, PDF e `.eml` |
| IMAP/SMTP | Disponível quando configurado; use caixa de teste |
| WhatsApp e ligação do operador | Só com operador habilitado, destinos permitidos e aprovação conforme a política |
| Webhook de saída | Disponível pela agenda de contatos |
| Âncora pública de teste | Opcional, na Base Sepolia |
| Harness local | Simula a contraparte em SMTP/IMAP e voz de teste, sem fornecedor real |

Sem credenciais externas, nada sai para a rede. O operador fica desligado
por padrão (`OPERADOR_ATIVO=0`) e só age nos workspaces permitidos.

## Operador x harness

O operador é parte do produto. A escada legada por caso registra cada
passo no ledger e pede aprovação humana antes de WhatsApp ou ligação.
Essa aprovação legada não substitui nem amplia um mandato autônomo. A
harness não é o produto falando sozinho: ela é a contraparte simulada do
outro lado da linha. Ela usa os mesmos transportes locais para responder
como uma transportadora responderia.

A harness tem cenários nomeados: `cooperativa`, `retorno_prometido`,
`silenciosa`, `contraditoria` e `entrega_sem_comprovante`. O domínio da
carga evolui por tempo e eventos. A contraparte tem livros separados para
o fato físico, o que ela sabe e o que ela declarou. O relatório JSONL leva
`runId`, cenário, seed, commit, esperado, observado, evidências e rótulo
de dado sintético.

Rodar a suíte reproduzível da harness:

```bash
cd app
npx vitest run --config harness/vitest.config.ts --maxWorkers=1
```

Rodar a contraparte no terminal:

```bash
cd app
npx tsx harness/harness.ts --cenario retorno_prometido --seed demo-1 --namespace ws-demo --relatorio /tmp/forseti-harness-demo.jsonl
```

O comando imprime as variáveis SMTP/IMAP que o app deve usar. Sem
`--upload`, a resposta fica na caixa IMAP local. Com `--upload` e o cookie
da sessão, o `.eml` também entra pela borda HTTP real. O adaptador de voz
de teste usa o contrato do operador, mas substitui fornecedor, telefonia e
modelo de voz; ele não valida Retell, LLM nem voz real.

## Exemplo reproduzível mínimo

A suíte da harness é o exemplo completo que não depende de credenciais:

```bash
cd app
npx vitest run --config harness/vitest.config.ts --maxWorkers=1
```

Ela executa localmente pendência, cobrança, SMTP sink, resposta da
contraparte, classificação, revisão, compromisso de retorno, timeout e
fechamento pelo motor. O cenário DBOS completo usa Postgres real quando a
variável de teste está disponível; sem ela, esse cenário é pulado e o
resto continua executando.

## Valor operacional da spec 0020

A entrada principal virou uma fila priorizada com motivo explícito, CTA e
avisos consolidados de configuração. O caso mostra problema, prazo,
responsável, decisões por setor, ciência, conclusão e evidências. Dados
operacionais como janela de recebimento, prazo de resposta, tolerância e
responsável têm formato validado no servidor; ausência não vira suposição.

Transportadoras têm contatos próprios, viagens e romaneios. Uma
solicitação de posição por viagem envia uma mensagem lógica só ao contato
da transportadora dona da viagem, mantém cobrança e trilha por carga e
usa referência forte para aplicar resposta. Resposta ambígua vai para
revisão. Nenhum envio externo acontece sem configuração e ação humana
explícita.

O dossiê do caso tem leitura humana com problema, pendências, fontes,
valores declarados, decisões, ações e documentos. A trilha técnica fica
na verificação de integridade. O compartilhamento cria credencial somente
leitura e página pública imprimível; contato, segredo, transcrição e
identificadores internos ficam fora do objeto compartilhado.

A demonstração interativa usa namespace sintético isolado, adaptadores da
harness e rótulo de simulação. Resultados operacionais são auditáveis por
evento, separam demonstração de real e não apresentam custo padrão como
impacto medido.

## Limites restantes

- A harness não prova fornecedor real, LLM real nem voz real.
- PDF sem texto extraível ou sem LLM configurada continua indo para revisão.
- Redespacho, OCOREN e portal com login ficam fora desta entrega.
- Deploy, túnel e credenciais reais são operação manual fora dos testes.

Mais contexto de produto nas specs `specs/0010` a `specs/0019` e na fila
`../BACKLOG.md`.
