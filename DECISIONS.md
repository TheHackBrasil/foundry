# DECISIONS: The Foundry · HackBrasil 2026 (documento vivo)

Log cronológico de decisões, achados e pendências do projeto. Inspirado no
padrão do `worcap-hackathon` (mesma convenção D/R/P).

Regra de uso: **toda decisão, achado de pesquisa ou mudança de premissa entra
aqui no mesmo dia**, antes ou junto da mudança correspondente. Specs guardam
o "o quê" de cada entrega; este arquivo guarda a história e o "porquê" datado.

## Convenção de entrada

- **D-NNN** = decisão tomada · **R-NNN** = achado de pesquisa ·
  **P-NNN** = pendência/confirmação em aberto
- Status: `proposto` | `decidido` | `rejeitado` | `em investigação` |
  `confirmado` | `resolvido`
- Vereditos de pesquisa (R): `adotar` | `minerar` | `investigar` |
  `referência` | `descartar`
- Sessões datadas: `## Sessão N: título (data)` para blocos de trabalho.

---

## Decisões vigentes

| ID | Data | Decisão | Status | Motivo |
|---|---|---|---|---|
| D-001 | 19/11 | Repo canônico = `TheHackBrasil/foundry`; `the-foundry` (do Gabriel) fica como referência: sem permissão de escrita para esta conta | decidido | Conta tem só READ no repo antigo; renomear depende do Gabriel |
| D-002 | 16/11 | Direção de escopo: camada de coordenação entre fornecedores/operadores/financeiro-fiscal; roteirização interna fora | decidido | Call de alinhamento: ver `docs/escopo.md` |
| D-003 | 16/11 | Blockchain é opção de registro compartilhado, não requisito | decidido | Call + revisão do dossiê, adotar só se a camada exigir confiança entre desconhecidos |
| D-004 | 19/11 | Call Enviagora remarcada **sem nova data**; seção pós-call do diário fica bloqueada até acontecer | confirmado | Não publicar capítulo com resultado imaginado (A7) |
| D-005 | 19/11 | Pipeline SDD local: sem CI, sem tracker externo, fila = `BACKLOG.md`, gate = `node scripts/repo-guard.mjs` | decidido | Time pequeno + multi-harness; ver `.specify/README.md` |
| D-006 | 19/11 | Comandos speckit agnósticos em `speckit/` (não `.claude/` nem `.opencode/`) | decidido | Repo tocado por Claude Code, Devin e outros; sem duplicação |
| D-007 | 19/11 | Pitch oficial = v9 (`pitch-v9-share.mp4`); publicação via GitHub Release | decidido | Usuário confirmou versão; asset local existe |
| D-008 | 19/11 | Identidade pública = Foundry dark + laranja (`PRODUCT.md`); site reconstruído do zero nela, repo antigo só como referência de conteúdo | decidido | Família única com o pitch v9 |
| D-009 | 19/11 | Convenção DECISIONS/RULES/post-mortem do `worcap-hackathon` adotada | decidido | Auditabilidade + narrativa build-in-public |
| D-010 | 19/11 | Prosa antislop: `STYLE.md` + skills `humanizer`/`antislop-copywriting` antes de escrever + check `prose` no guard banindo travessão | decidido | Texto do repo não pode soar gerado |
| D-011 | 19/11 | `scripts/prose-evals.mjs`: evals de prosa (duro reprova, leve avisa, `--strict` reprova leve); meia-risca (U+2013) também banida, sem exceção de intervalo; registro dos docs = sóbrio, coloquialismo só em citação | decidido | Evals acharam meia-risca que o guard não pegava; voz informal rejeitada pelo time |
| D-012 | 19/11 | Site em `site/` = Astro + TypeScript + ilha React (dominó) + GSAP/Lenis; vanilla descartado a pedido ("usa frameworks modernos"). Narrativa "A Forja" em 5 estações; dominó do atraso é a peça central; isométricos substituídos por cenas em código | decidido | Escolhas do usuário nas clarifications da spec 0002 |
| D-013 | 19/11 | Redesign do site (spec 0003): estrutura editorial da referência em preto e laranja; logo oficial F+bigorna; bigorna 3D do path do logo com MSAA; stickers isométricos animados no lugar do diagrama esquemático; termômetro e temperaturas removidos | decidido | Usuário avaliou a 0002 como genérica; pediu acabamento e reaproveitar elementos da referência |
| D-014 | 19/11 | Pitch oficial passa a ser o v10 (`pitch-v10-share.mp4`), publicado na release `pitch-v10`; substitui o v9 de D-007 | decidido | Pedido do time; o site lê a release pela API e mostra o vídeo |
| D-015 | 20/11 | Fluxo único do MVP = atraso propagado; demais candidatos de `docs/escopo.md` viram tipos de evento do mesmo modelo | decidido | Melhor evidência de campo (exemplo central TOTVS) e narrativa já construída (dominó, slide BR-2048); call Enviagora passa a validar produto, não ideia |
| D-016 | 20/11 | Stack do `app/` = TypeScript ponta a ponta: Fastify, Postgres (tabela de eventos append-only, trigger anti UPDATE/DELETE), Vite + React, ethers + Hardhat, SSE | decidido | Núcleo do problema é event sourcing + integridade criptográfica; Postgres como padrão de produção desde o dia 1; toolchain on-chain TS-native |
| D-017 | 20/11 | Blockchain no MVP = ledger hash-chained + âncora Merkle em Base Sepolia + escrow contract como peça de impacto; rede permissionada e nó por empresa fora | decidido | Prova de integridade verificável sem fricção de adoção (setor não letrado); consortium chain fica como visão de arco |
| D-018 | 20/11 | Recorte operacional refinado: produto = pipeline de documentos reais (NF-e/CT-e/CC-e, e-mail, planilha) → divergência → propagação; atraso propagado vira cenário da demo dentro do motor de divergência; âncora on-chain fica (P1) cobrindo eventos não-fiscais; escrow sai para backlog; twin de nós rebaixado para P2 | decidido | Proposta de escopo do time (doc de trabalho 20/11) + análise: ingestão executa a tese TOTVS de adoção sem mudança de rotina; SEFAZ autentica docs fiscais mas não os eventos da camada; twin é aditivo visual (Schulz) |
| D-019 | 20/11 | Execução do MVP em três frentes paralelas, as da spec 0004 (`wt/app-core`, `wt/app-demo`, `wt/escopo-produto`), cada uma com worktree, dono por pasta (`speckit/frentes.json`) e brief em `specs/0004-mvp-atraso-propagado/`; hook de pre-commit versionado (guard, prose-evals, paths da frente, `main` protegida localmente); decisões de frente ficam no fim do brief da frente e `escopo-produto` ou a integração copiam para `DECISIONS.md` | decidido | Desenvolvimento com agentes em paralelo sem conflito; o protocolo antigo se contradizia (frentes não dividem arquivo, mas todas escreviam em `DECISIONS.md`). Spec 0005 |
| D-020 | 21/11 | Correções na spec 0004 e nas tasks que valem para qualquer versão do escopo: URL pública (T040) e vídeo (T042) viram P0 pelo regulamento 7.2 e 7.3; o atraso entra pela planilha do fornecedor (T031 sobe para P0) e não por CC-e (R-006); XML enviado por visitante fica isolado na sessão dele (`workspaceId`, T027) pelo regulamento 6.9; escrow fora, vale D-018 sobre D-017; o boot do Vite é da frente demo (spec 0005) | decidido | Conferência contra o regulamento e a regra fiscal em 21/11; as escolhas de escopo (âncora, IMAP, uma tela, dominó) seguem em P-006 |
| D-021 | 21/11 | Nova divisão do MVP: Thiago na `app-demo` (design); Gui na nova frente `app-infra` (servidor, banco, hospedagem, deploy, contrato da API); `app-core` fica com `app/shared/` e o ingest; Gab e Gui pesquisam campos úteis e aplicabilidade. O e-mail entra como formato (arquivo `.eml` no upload, P0) e a caixa IMAP ao vivo fica para a final ou para o P0 verde | decidido por Thiago; Gab e Gui ainda não confirmaram o e-mail | Gab acha o e-mail frágil e sem sentido. A documentação de ERPs mostra que o recurso de captura de XML por caixa de e-mail existe (Senior, Omie, Dynamics), mas não que o público-alvo o usa, e a pesquisa de campo do time não registra o uso (o Thiago confirmou em 21/11 que a frase "eles já usam caixa de e-mail" da call 2 veio de um assistente de IA); o `.eml` entrega o canal sem depender de credencial nem de hospedagem de caixa |
| D-022 | 21/11 | A base do código de `app/` é a implementação de Gui na `wt/app-core` (21/11, 00:35): `app/shared/`, `app/server/` com ledger append-only, SSE, anchor e ingest, e `app/contracts/` com Hardhat. Na integração, os conflitos em `app/shared/`, `package.json` e `tsconfig.json` foram resolvidos a favor dela. T002 e T003 de Thiago (commit `d38d173`) ficam no histórico, e o `ingerir()` e o `app/api/contrato.ts` propostos antes foram retirados, porque o despacho (`detectarTipo`) e os tipos de resposta (`app/shared/model.ts`) já existem | decidido | `tsc` limpo e 38 testes passando na integração; cobre o que a spec previa e mais (fila de revisão, simulação, IMAP, PDF); duas implementações paralelas do mesmo núcleo não se sustentam |
| D-023 | 21/11 | `GET /audit` compara o root ancorado contra os eventos que a âncora cobriu (`seq < seq` do evento `ancora`): expõe `rootAtual`, `rootHistorico`, `rootConfere` e `eventosAncorados` (`app/server/index.ts`) | decidido | O teste real na Base Sepolia expôs o bug: comparar contra todos os eventos flaggeava o próprio evento `ancora` e `rootConfere` ficava falso para sempre; teste do ataque de reescrita da cadeia cobre o cenário |
| D-024 | 21/11 | Runtime exige `DATABASE_URL` (Postgres real via Docker): sem ela, `createDb` falha com erro acionável; PGlite sai do runtime e vira só infra de teste via `createLiteDb` injetada no `buildServer`; `dotenv` carrega `.env` só no boot e no seed | decidido | Pedido do usuário: um banco só no produto; PGlite em memória segue nos testes por isolar a suite sem Docker |
| D-025 | 21/11 | IMAP só varre mensagens de hoje em diante (`IMAP_DESDE` configurável) e marca `\Seen` só quando a mensagem tinha anexo elegível processado; validado de ponta a ponta com Gmail real: `nfe-novo-pedido.xml` anexado virou o pedido `...22000000020` no ledger | decidido | A varredura original pegava todas as não lidas e marcava `\Seen` até sem anexo elegível: numa caixa pessoal com 10 mil não lidas, baixaria tudo e marcaria o e-mail do usuário como lido |
| D-026 | 21/11 | Extração de PDF via LLM validada de ponta a ponta com OpenRouter (`nvidia/nemotron-3.5-super-vl:free`, confiança 0,98): `pdf.ts` passou a normalizar a chave NF-e vindo com espaços, formato impresso do DANFE; `app/.env.example` documenta todas as envs | decidido | O teste real expôs o bug: regex `\d{44}` rejeitava a chave em grupos de 4 dígitos com espaços e mandava todo PDF para a revisão |
| D-027 | 21/11 | T029 (`.eml`) e correção da CC-e (T023) implementados: `.eml` desembrulha anexos no mesmo pipeline sem registrar cabeçalho (RF27); CC-e passou a evento de correção sem campo vigiado (R-006), e o atraso da suíte passou a vir da planilha do fornecedor | decidido | A CC-e corrigida pelo regulamento fiscal não é gatilho de atraso; a implementação anterior contradizia a spec; `.eml` era P0 pendente |
| D-028 | 21/11 | A planilha do fornecedor é só CSV no MVP: `.xlsx` e `.xls` respondem 422 pedindo CSV, no upload e dentro do `.eml`, e pelo IMAP vão para a fila de revisão; o `xlsx@0.18.5` sai do `package.json` e do lockfile. Registrada como D-025 na `main` local do Thiago, número que colide com o D-025 do Gui | decidido por Thiago; Gui a confirmar, porque o `.eml` e o IMAP dele aceitavam `.xlsx` | `xlsx@0.18.5`, a única versão instalável pela npm, tem ReDoS (CVE-2024-22363) e prototype pollution ao ler arquivo malicioso; a alternativa `read-excel-file` estourou memória e tempo com arquivos pequenos feitos à mão (um `.xlsx` de 39 KB levou cerca de 2 GB em 2,7 s), medições em D-C13 do `brief-core.md`. O juiz sobe arquivo próprio na URL pública. Custo: Excel é o formato comum de planilha e o usuário precisa exportar CSV. Caminho de volta: ler a planilha num `worker_threads` com limite de recursos e checar o zip antes de inflar |
| D-029 | 22/11 | Integração do MVP no branch `integra/mvp-final`: base `origin/main` (D-027) mais a `wt/app-infra` do Gui por merge. Da `main` local do Thiago entram `app/shared/formato.ts`, os textos pt-BR de `rules.ts` com a tarefa fiscal do atraso corrigida, o boot no Linux, o `.env.example` e a planilha só CSV (D-028). O `.eml` e a CC-e ficam com a implementação do Gui (D-027), e do Thiago entram só os testes que passam nela | decidido por Thiago, integração feita por agente; Gui a revisar os pontos do `.eml` | A CC-e do Gui passou em todos os testes de R-006 do Thiago. A divergência de R-006 estava na tarefa fiscal do atraso, que mandava "Conferir CC-e emitida para a correcao", e o `rules.ts` do Thiago a corrige. O `eml.ts` do Gui falha em 18 testes do Thiago, todos sobre pontos que ele não trata: CT-e anexado antes da NF-e cai na fila de revisão; anexo inválido depois de uma NF-e grava a NF-e e responde 422; anexo sem nome de arquivo é ignorado; e-mail aninhado ao lado de outro anexo é ignorado sem aviso; não há limite de quantidade nem de tamanho por anexo; o nome original do anexo segue no pipeline; e `.eml` sem a extensão não é reconhecido. Portar esses pontos fica para o Gui decidir |
| D-030 | 22/11 | A identidade visual das superfícies é a do Brandbook Forseti v4: petróleo `#163C38`, lavanda `#D7C5EA`, papel mineral `#F5F2EB`, cinza mineral `#52665E`; Manrope para comunicação e Geist Mono para identificadores; gramática de monólitos, cordas e camadas; voz "confiança sem ruído". Ela substitui a direção "Rota 3 Salão" e a marca "Refinada" da spec 0004 (D-W6 a D-W8) | decidido por Thiago | O Brandbook do Gabriel chegou depois do moodboard e é a fonte de verdade da marca; o trabalho anterior fica como evidência de contraste medido e de componentes |
| D-031 | 22/11 | O site `foundry/site` (projeto Vercel `the-foundry`, único site público) é re-vestido inteiro na v4 sem rota nova: o hero passa a apresentar o produto e as seções seguem com conteúdo factual preservado. Alternativas rejeitadas: `/` de produto com `/diario` separado e página `/forseti` isolada | decidido por Thiago | O diário e a apresentação do projeto já vivem nesse site e não existe segundo deploy; re-vestir uma página única custa menos que manter duas |
| D-032 | 22/11 | O logo oficial das superfícies é o vetor extraído do Brandbook v4: 5 SVGs em `forseti-brand/brandbook-v4/` (lockup petróleo e negativo, símbolo petróleo, negativo e isolado), copiados sem alteração para os assets de cada superfície. A marca "Refinada" do moodboard é aposentada e a bigorna fica só como crédito da equipe | decidido | O brandbook proíbe redigitar o wordmark e traz o desenho aprovado em vetor; extrair do PDF evita redesenho divergente |
| D-033 | 22/11 | O `app/web` fica em tema claro por padrão com o alternador preservado; o tema escuro usa a adaptação medida (fundo `#0E1F1D`, texto `#E8F0EE`, coordenação `#C9B2F0` e `#35294A`). O site fica só claro, sem alternador novo | decidido por Thiago | O brandbook não define escuro; no app o dark já existia e custa pouco manter adaptado, no site não existia e não se cria |
| D-034 | 22/11 | A lavanda clara `#D7C5EA` nunca aparece como texto, ícone de estado ou tinta de divergência; o sinal de coordenação nas telas usa o violeta profundo `#654199` (6,78:1 sobre papel) | decidido | Medido com o colorlib do R4: lavanda sobre papel dá 1,44:1 e reprova WCAG; o papel dela na marca é corda, vidro e preenchimento gráfico |
| D-035 | 22/11 | Novas frentes `site-forseti` (dona de `site/`) e `app-brand` (dona de `app/web/`), registradas em `speckit/frentes.json` com briefs na spec 0006; a frente `app-demo` é encerrada, com o trabalho integrado na `integra/mvp-final` | decidido | Divisão por superfície sem sobreposição de paths; a `app-demo` não tem trabalho aberto depois da integração |

| D-036 | 22/11 | Correção de rota: a landing do produto é um site novo do zero em `lp/` (estrutura de empresa real), com deploy Vercel próprio; o site `the-foundry` re-vestido na v4 fica como bônus (site do time). Emenda D-031, que chegou a descartar site separado | decidido por Thiago | O the-foundry apresenta a equipe; a LP apresenta o produto: são superfícies diferentes |
| D-037 | 23/11 | Hospedagem do app no Railway Hobby: um projeto `forseti` com dois serviços, o app construído por `app/deploy/Dockerfile` (build Vite + servidor Fastify na mesma imagem, `tsx` em produção, seed no boot, porta pela env `PORT`) e um Postgres oficial na rede privada (`DATABASE_URL` por reference variable). Sem bucket e sem volume próprio do app: o ledger fica no Postgres e o app é efêmero. `CLIENT_IP_HEADER=x-real-ip`; heartbeat e reciclagem do SSE contra o teto de stream do proxy (`SSE_HEARTBEAT_MS=20000`, `SSE_MAX_CONNECTION_MS=600000`, `SSE_MAX_BYTES=524288`) | decidido por Thiago | Heroku e Supabase saíram na pesquisa de hospedagem da sessão anterior; o Railway sobe app e banco num projeto, resolve a escolha de P-008, e o smoke público já rodou na URL gerada |
| D-038 | 23/11 | URLs públicas: a demo do app responde em `https://forseti-production-fcb91f35.up.railway.app` (domínio gerado pelo Railway) e a LP em `https://forseti-br.vercel.app` (a `forseti.vercel.app` estava tomada por outro projeto; `forseti-br` foi a escolha do usuário). O `the-foundry-alpha.vercel.app` segue como site da equipe | decidido por Thiago | A LP precisava linkar a demo real; os domínios gerados são o que existe sem contratar domínio próprio |
| D-039 | 23/11 | Spec 0008 `blindagem-publica` aprovada: correção dos achados das cinco auditorias independentes (SOLID, segurança, TypeScript, testes, brandbook). Decisões dela: planilha solitária vira `pedido` mínimo na projeção; quota de sessões com teto por IP por janela e cap global; os itens de marca em `site/` entram na frente `hardening` | decidido por Thiago | A planilha é o papel de ERP/WMS e pode chegar antes da NF-e (RF6 da spec 0004); o por-IP cobre abuso concentrado e o global cobre o distribuído; a `site-forseti` está parada |
| D-040 | 23/11 | Spec 0007 `camada-ai-operacional` aprovada: a LLM é camada de acesso e universalidade, nunca de verdade (três empregos fechados: traduzir intenção para ação tipada de conjunto fechado, extrair campos de documento sem parser, escrever texto para humanos). Tudo que ela toca vira evento auditável ou cai na fila de revisão, no padrão de `pdf.ts`. Mandatos executam só pelo motor determinístico e gravam evento `mandato` por pedido alvo; `propagar` é repropagação idempotente; contatos por workspace com bootstrap por `fone` de emitente; Nvoip desligada por padrão (`NVOIP_NOTIFY_ON_TASK` global); sinal consultivo respeitando R-006; contrato `view-spec` com front reservado ao usuário | decidido por Thiago | O núcleo determinístico (ledger, comparação, regras) é o fosso; a LLM é a portaria. A tese do produto aplicada a si mesma: comando agentic auditável |
| D-041 | 23/11 | O `.xlsx` volta por emenda de D-028: `exceljs` em versão pinned (>7 dias de publicação) dentro de `worker_threads` com `resourceLimits` e checagem estrutural do zip antes de inflar (o caminho de volta que a própria D-028 declara); o worker converte a planilha em texto CSV com valores formatados e o `parseCsv` segue como único parser tabular; layout desconhecido vai para a revisão com mapeamento coluna a campo proposto por LLM, e o mapeamento aprovado persiste como template por `(workspace, remetente)` | decidido por Thiago | `exceljs` resolve a serial de datas (precisa de `numFmt`); converter para CSV reaproveita parser, mapeamento e testes existentes; a escolha da LLM para layout é aprovada com revisão humana, nunca escrevendo dado |
| D-042 | 23/11 | Novas frentes `hardening` (spec 0008, dona de `app/` e três paths de `site/`), `ai-ingest`, `ai-mandatos` e `ai-web` (reservada, só contrato `view-spec`) em `speckit/frentes.json`. Ordem dura: a 0008 integra inteira antes das frentes da 0007 | decidido | A blindagem corrige a base que a camada AI vai usar (lock de idempotência, helper doc->tarefas, `ItemRevisao`); `ai-web` fica sem código porque a renderização do `view-spec` é do usuário com outro agente |
| D-043 | 23/11 | `wt/hardening` integrada na `main` após revisão independente ("aprova com ressalva", nada bloqueando). Na integração: `smoke.mjs` corrigido para a fila sem `workspace_id` (D-H7 do brief); `propagar` ganhou guarda `Object.hasOwn` porque `REGRAS_PROPAGACAO[d.campo]` resolvia membros de `Object.prototype` vindos do body de `/api/simulate` (mesma classe de bug do RF3, lado do servidor); `aprovarRevisao` passou a checar `eventoExiste` na mesma transação (dois itens irmãos aprovados não gravam o documento duas vezes). Restantes achados do reviewer viraram itens 20 a 23 do `BACKLOG.md` | decidido | O guard e a dedupe são a mesma classe de correção que a própria spec pediu; fazer fora deixaria o padrão conhecido vivo numa rota pública |
| D-044 | 23/11 | `wt/ai-mandatos` e `wt/ai-ingest` integradas na `main`, as duas após revisão independente com rodada de correção. O reviewer de mandatos achou um bloqueio real: `executarMandato` lia `eventoExiste` antes do advisory lock (a mesma corrida que a spec 0008 corrigiu no pipeline); `travarPedido` agora abre a transação por pedido. Também corrigidos na rodada: guard de tipo/`Object.hasOwn` em `aplicarMapeamento`, `JanelaFixa` por IP na rota `view-spec`, testes dos três motivos restantes de `nao_entregue`, `{"texto":123}` como 400 e `notificarTarefa` que nunca lança. Na ingest: `exigirCabe` na revisão do xlsx e o teste do diretório central mentiroso (a defesa real é o `resourceLimits` do worker). Decisões das frentes em D-043 a D-058 do `brief-ai-mandatos.md` e D-G1 a D-G4 do `brief-ai-ingest.md`; follow-ups conscientes nos itens 25 do `BACKLOG.md` | decidido | Revisão independente pegou o padrão de corrida no código novo antes do juiz; a frente `ai-web` segue reservada (T150), renderização do `view-spec` é do usuário |
| D-045 | 24/11 | GenUI v2 (retroativo, sessão 17): `ViewSpecV2` com blocos tipados renderizados por `PalcoGenUI`, stream SSE `/api/mandatos/stream` com eventos `etapa`/`tool`/`texto_delta`/`bloco`/`fim`, `/api/notificar` determinístico e motor de shaders WebGL/GLSL próprio em `web/src/shaders/` | decidido por Thiago | Onda 2 implementada por Thiago com outro agente; registro entrou depois porque a sessão não passou pelo fluxo de frentes |
| D-046 | 24/11 | Spec 0009 implementada (retroativo, sessão 17): agente conversacional ReAct em `app/server/agente/` com 9 tools internas (leitura e escrita), multi-turn com histórico por sessão, streaming token a token, recuperação de erro de tool e seed somente leitura | decidido por Thiago | A conversa é o formato que o juiz espera de "AI"; as tools leem e escrevem pelo motor determinístico, mantendo o ledger como única verdade |
| D-047 | 24/11 | Correção dos dois P1 da revisão da onda 2: saída de tool viaja dentro da chave `evidencia` e o system prompt a trata como dado citado (injeção cross-visitante); match aproximado de pedido exige 4+ caracteres e `endsWith`, com `pedido_ambiguo` listando candidatos (escrita no pedido errado) | decidido | Achados bloqueantes do reviewer independente; corrigidos e deployados na sessão 17 |
| D-048 | 24/11 | P2/P3 da revisão da onda 2 corrigidos: saída de tool no contexto limitada a 8k caracteres; tools novas recusadas quando o cliente aborta (escrita em voo conclui, decisão documentada); `destino` de contato mascarado em contexto e no payload `fim`; chamada de tool idêntica no mesmo turno devolve `chamada_duplicada`; `max_completion_tokens` nas chamadas do agente; `parseEventoStream` valida shape de `ev.bloco`; helpers `codigoCurtoPedido`/`alvoIgual` deduplicados; lock de `enviar_notificacao` encurtado (projeção fora da tx); `JanelaFixa` documentado como por processo; `engines.node >=20.3` (AbortSignal.any) | decidido | Rodada de fechamento da revisão; cada item saiu do relatório do reviewer, não de iniciativa nova |
| D-049 | 24/11 | Webhook como canal da agenda (spec 0012): contato com `canal: 'webhook'` tem `destino` = URL http(s) validada e a tarefa sai por POST JSON direto, sem Nvoip; `NVOIP_NOTIFY_ON_TASK` governa só a provedora, a URL cadastrada pela sessão dispara sempre na propagação. Guard SSRF recusa loopback/privado/link-local na escrita e no envio (sem resolução de DNS, limitação assumida). Pesquisa de transportadoras entregue em `docs/transportadoras-rastreio.md` (backlog 32): 20 URLs testadas ao vivo, top 5 = Correios, Braspress, Jamef, Jadlog e SSW multi-carrier | decidido | Webhook responde a pergunta universal de integração sem depender de provedora nem credencial; agenda já modelava canal+destino, o canal novo reaproveita tabela, API e despacho existentes |
| D-063 | 26/11 | Harness de operações (spec 0017, aprovada em 26/11): operador como módulo no mesmo processo do app, sem serviço novo, com DBOS Transact sobre o mesmo Postgres e lock de líder; escada fixa e-mail, WhatsApp, ligação e humano; consulta e e-mail sem aprovação, WhatsApp e ligação com OK humano, compromisso nunca pelo agente; SDK da Anthropic com Claude Opus 5.5 (decisão) e Haiku 5.5 (extração); MCP só de leitura preso ao caso; teste comparativo de voz com Fluke, ElevenLabs, Retell, Telnyx, LiveKit e GPT-Live | proposto | Escolhas do usuário em 26/11 (estrutura sem amarra ao modelo gratuito, fatia fina e-mail, WhatsApp e ligação, ligação com aprovação, testar todos os candidatos de voz) e pesquisas da sessão: DBOS grava checkpoint e ledger na mesma transação sem servidor novo; Temporal Cloud fica como plano B |
| D-064 | 26/11 | Postgres fica; o item 37 (migrar para Turso) está avaliado e descartado. Isolamento segue por `workspace_id` | decidido | O ledger depende de trigger PL/pgSQL, inclusive para TRUNCATE (`app/server/store.ts:115-131`); o Turso não tem PL/pgSQL, trigger de TRUNCATE nem NOTIFY, e nem DBOS nem Temporal rodam sobre ele (docs.turso.tech, docs.dbos.dev) |
| D-065 | 26/11 | Frentes integradas encerradas em `speckit/frentes.json` (`app-core`, `app-infra`, `hardening`, `ai-ingest`, `ai-mandatos`, `app-brand`, `ai-web`, `app-operacao`, `v2-*`, `polish-*`, `motion-fisica`, `adapt-generica`); ficam `site-forseti` e `escopo-produto`, e abre a `harness` da spec 0017 com paths por arquivo. Trabalho no branch `feat/0017-harness` até a integração, a pedido do usuário | decidido | Todos os branches `wt/*` estão integrados na `main` (conferido em 26/11); as entradas antigas sobrepunham `app/server/`, `app/shared/` e `app/web/` com a frente nova |

## Pendências

| ID | Item | Por quê | Status |
|---|---|---|---|
| P-001 | Nova data da call com Rafael Born (Enviagora) | Define o fluxo único do MVP + destrava capítulo do diário | aberto |
| P-002 | Pergunta ao contato TOTVS: na gestão multi-fornecedor, dói mais documento fiscal, atraso propagado ou contrato/pagamento? | Cada resposta vira um MVP diferente | aberto |
| P-003 | Liz confirmada como 4ª integrante? | Liz saiu do time (Thiago, 20/11); time de 3. Site e docs ainda citam a Liz como pendente | resolvido |
| P-004 | Renomear `foundry` → `the-foundry` se o Gabriel liberar o nome? | Nome mais limpo; não urgente | aberto |
| P-005 | Regras oficiais do HackBrasil | Regulamento oficial lido em 20/11 (R-005, `RULES.md`); restam formato da final (enviado aos finalistas) e nomes dos jurados (até 30/11) | resolvido |
| P-006 | Escolhas de escopo em aberto, cada uma com dono: âncora em Base Sepolia antes de 30/11 (T025) ou só na final, com recibo de hash no alerta antes (Gui); cinco visões por papel (T004, T014) ou tela única com seletor de parte (Thiago); dominó e twin antes de 30/11 ou na final (Thiago); caixa IMAP ao vivo (T030): o `.eml` já está decidido em D-021, falta confirmar com Gab e Gui | A spec 0004 foi fechada na call, que terminou às 02:55 de 20/11; o plano revisado é das 03:03, depois dela. A seção 10 do PDF lista as diferenças linha a linha. As correções de regulamento e fiscal já entraram (D-020) | aberto |
| P-007 | Quem integra as frentes na `main`, e se o GitHub passa a exigir PR para a `main` (D-005 hoje proíbe proteção de branch) | Com três pessoas e agentes em máquinas diferentes, o hook local não protege a `main` remota | aberto |
| P-008 | Stack e hospedagem: decidida e no ar (D-037, D-038). Soak de SSE contra a URL Railway passou em 23/11; o 422 no lugar de 413 foi corrigido na spec 0008 (T226, `file.file.truncated`); resta re-rodar o smoke público após o redeploy e observar custo no plano Hobby até 12/12 | Demo no ar é entregável (regulamento 7.2 e 7.3); Postgres na rede privada e heartbeat de SSE já configurados | aberto |
| P-009 | OCOREN como segundo canal de atraso: arquivo EDI PROCEDA que a transportadora envia ao embarcador (registro 342, código 02 "entrega fora da data programada"), ligado ao pedido por CNPJ do emissor, série e número da NF | O registro não traz a chave de 44 dígitos e o layout varia por versão e por embarcador (R-007); entra como P1 se o Gab confirmar | aberto |
| P-010 | Antes da URL pública, o servidor ainda precisa resolver duas coisas. CORS aberto e escrita sem autenticação (D-C11 do `brief-core.md`): qualquer visitante decide item da fila de revisão da seed (testado ao vivo em 22/11) e ancora pedido da seed que não tem cópia na sessão dele (leitura de `app/server/index.ts`), então a seed não é só leitura. E o cancelamento gravado com fonte `cce`: ele aparece como "CC-e" nas tarefas, e uma CC-e posterior zera o estado da fonte; no seed, a planilha que chega depois não diverge do `cancelada`. Resolvidos em 22/11: isolamento por sessão (D-I1 a D-I3 do `brief-infra.md`), boot no Linux, `xlsx` (D-028) e CC-e (R-006, D-027) | O juiz sobe arquivo próprio na URL pública (regulamento 6.9 e 7.2); dono: Gui (app-infra) para CORS e autenticação, `app-core` para o cancelamento. Fechada na blindagem (spec 0008, D-043): decisão em item da seed responde 403 e âncora em pedido da seed idem, provado no smoke | resolvido |

## Achados de pesquisa

| ID | Item | O que é | Veredito |
|---|---|---|---|
| R-001 | Padrão `worcap-hackathon`: DECISIONS.md (D/R/P) + ADR estável + manifesto com fonte/licença/hash + post-mortem + REPRODUCE | Conjunto de auditabilidade provado em hackathon real | adotar |
| R-002 | Transcrição da call (16/11): decisão de direção já tomada aos ~41min; detalhes operacionais (etiquetas, kits, NF, cascata financeira) | Fonte primária: `docs/transcricao-call-2026-11-16.txt` | referência |
| R-003 | Especialista em armazéns (Insper): roteirização já saturada de soluções; RFID/auto-empilhadeira caros demais p/ PME | Reforça D-002 | referência |
| R-004 | Emiteaí: emissão de doc de rota ~5 min; também gestão financeira/operacional; sem blockchain | Concorrente/referência de comparação: diferenciação em aberto | investigar |
| R-005 | Regulamento oficial ([hackbrasil.com/regulamento](https://hackbrasil.com/regulamento), atualizado em 18/11): quatro critérios de mesmo peso (execução técnica, implementação técnica, impacto, qualidade da comunicação); fase online julgada por repo, demo e vídeo de até 3 min do produto; top 5 por trilha com nota mínima 20/40 vai à final presencial de 12/12; congelamento de 30/11 a 12/12 | Detalhe item a item em `RULES.md`; o FAQ fala em "apresentação", o regulamento (que prevalece) diz "comunicação" | adotar |
| R-006 | Regras fiscais do cenário de atraso: CC-e não corrige data de emissão ou de saída (Convênio SINIEF s/nº 1970, art. 7º, §1º-A); cancelamento de NF-e em regra até 24h e sem circulação da mercadoria (Ajuste SINIEF 07/05); evento de insucesso na entrega do CT-e (110190) | Fontes e consequência em `docs/plano-mvp.pdf`, seção 02; contador confirma antes de virar regra do motor | investigar |
| R-007 | OCOREN (PROCEDA, versão 3.1 de 15/05/2000): arquivo de texto com registros de 120 caracteres (000, 340, 341, 342, 343); o 342 traz CNPJ do emissor da NF (posição 4, 14 dígitos), série (18, 3), número da NF (21, 8), código da ocorrência (29, 2), data DDMMAAAA (31, 8), hora (39, 4) e texto livre (45, 70); o código 02 é "entrega fora da data programada" na tabela de ocorrências da Senior | Fonte: layout PROCEDA (`ocoren.pdf` da Senior) e [manual de EDI da Senior](https://documentacao.senior.com.br/gestao-de-fretes-gko/7.01/manual-processos/edi.htm). A TOTVS publica layout próprio e existem versões posteriores; não li esses | referência; entra no motor só se P-009 for aceito |

---

## Sessões

### Sessão 1: pesquisa consolidada + repo novo (19/11)

- Repo `TheHackBrasil/foundry` criado; commit inicial `fc8eb46` com docs de
  pesquisa (`specs/0001`, entregue).
- Dossiê reposicionado: visão de arco (capacidade ociosa como *dado* na
  camada), não escopo de MVP: ver `docs/escopo.md` § leitura candidata.

### Sessão 2: pipeline SDD local (19/11)

- `.specify/` + `speckit/` + `AGENTS.md` + `scripts/repo-guard.mjs` +
  `DECISIONS.md` + `RULES.md` implantados; guard verde (10 checks).
- Convenção de frentes paralelas para trabalho com agentes: `speckit/frentes.md`.
- 3 audits read-only de subagentes executados; correções aplicadas:
  posição canônica do `checklist` (antes do `plan`, só risco), status
  `implementada` atribuído no `implement`, índice de `docs/` virou check do
  guard, imutabilidade A9 derivada do HEAD (adulterar Status no worktree
  não anula a proteção: testado), links em code fence ignorados, assets de
  HTML checados, `node --check` em todo `.js` versionado.

### Sessão 3: antislop + evals de prosa (19/11)

- `STYLE.md` criado + check `prose` no guard; ~200 travessões limpos dos
  docs mutáveis. Artefatos A9 fora da regra (história congelada).
- `scripts/prose-evals.mjs`: primeira rodada achou 4 meia-risca (U+2013,
  `A1 a A10`) que o guard não cobria: guard e STYLE.md estendidos, ban
  virou total. Também um falso positivo ("de ponta a ponta"), corrigido
  no regex.
- `humanizer` rodado em `docs/escopo.md`: trocou metáfora de estoque e
  auto-elogio por linguagem direta; registro ajustado para sóbrio.

### Sessão 4: redesign do site (19/11)

- Feedback do usuário: a 0002 parece template gerado. Spec 0003 criada
  e decisão D-013 registrada.
- Escopo: estrutura editorial, logo oficial, bigorna com MSAA, stickers
  isométricos e mapa ASCII; termômetro, palavras vazadas e HUD saem.
- Deploy, release do pitch e capítulo pós-call seguem fora.

### Sessão 5: escopo do MVP fechado e frentes abertas (20/11)

- Escopo decidido sem esperar a call Enviagora nem a resposta TOTVS:
  a evidência disponível já apontava o atraso propagado; a call passa
  a validar produto com demo, não ideia.
- Spec 0004 aprovada com plano, tasks e 3 briefs de frente:
  `wt/app-core`, `wt/app-demo`, `wt/escopo-produto`. Divisão de pessoas
  por frente fica a cargo do time.
- Blockchain reposicionada: de "plataforma onde tudo roda" para
  propriedade do registro (cadeia de hashes + âncora pública +
  escrow). Justificativa: a coordenação se resolve com a camada de
  eventos; a chain prova integridade entre empresas que não confiam
  uma na outra.
- Recorte refinado (D-018) a partir da proposta de escopo do time:
  o MVP passa a ser o pipeline de documentos reais + motor de
  divergência, com o atraso propagado como cenário da demo; âncora
  em Base Sepolia mantida (P1) para os eventos não-fiscais; escrow e
  twin de nós viram backlog/P2.
- Item 7 do BACKLOG fechado; item 8 (build do MVP) abre a semana.

### Sessão 6: regulamento, hook das frentes e integração com a spec 0004 (20/11)

- Regulamento oficial lido e conferido item a item (R-005, `RULES.md`).
  Mudou prioridades: demo no ar e vídeo do produto viram P0; o fator
  wow ao vivo vai para a final de 12/12; o site deixa de disputar tempo.
  Detalhe, errata e afirmações sem fonte em `docs/plano-mvp.pdf`.
- A spec 0004 do Gui já estava na `origin/main` (fechada na call). O
  plano revisado e a spec divergem em pontos de regulamento e fiscal:
  reconciliação em aberto (P-006), stack e hospedagem em aberto (P-008).
- Frentes (D-019, spec 0005): worktrees antigos (`domino`, `fx`, `site`)
  removidos, já mergeados; esqueleto próprio (`apps/`, `packages/`)
  descartado em favor do `app/` da spec 0004; frentes `wt/app-core`,
  `wt/app-demo`, `wt/escopo-produto`; hook em `scripts/hooks/`.
- Liz saiu do time (informado por Thiago, 20/11): P-003 resolvido, time
  de 3.

### Sessão 7: correções da spec 0004 e início do código (21/11)

- Sobre o "doc de mvp" da call: o Thiago respondeu "o pdf". A call
  terminou às 02:55 (cabeçalho da transcrição, horário de Brasília) e o
  `docs/plano-mvp.pdf` é das 03:03, então a call fechou o documento do
  Gui. Entraram na spec só as correções que valem para qualquer versão
  (D-020); as escolhas de escopo ficaram em P-006 para o Gab.
- Branches remotas `wt/core`, `wt/demo` e `wt/produto` apagadas, com
  autorização do Thiago.
- Integração real: o mercado troca documento (NF-e, CT-e, arquivo EDI
  PROCEDA, planilha, e-mail), não API de ERP. OCOREN lido no layout
  original (R-007, P-009).
- D-021: frente `app-infra` criada (spec 0005, RF4 e RF6). O
  `package.json` e os scripts passam para a infra; os contratos são
  `ingerir()` (core para infra) e `app/api/contrato.ts` (infra para demo);
  as dependências do ingest foram instaladas na integração.
- Evidência sobre o e-mail: a documentação de ERPs mostra captura de XML
  por caixa de e-mail (eDocs da Senior lê caixa POP/IMAP, a Omie tem
  endereço dedicado, o Dynamics importa de e-mail) e a lei deixa o meio
  de envio do XML livre entre as partes. A pesquisa de campo do time não
  registra o uso; a ideia veio de uma IA consultada na call de 20/11.
- Durante a sessão, Gui empurrou na `origin/main` (regra de identidade de
  commit) e na `origin/wt/app-core` (primeira versão completa do código).
  Integrado sem force (D-022): `tsc` limpo e 38 testes passando. As
  pendências reais estão em P-010 e no cabeçalho do `tasks.md`.

### Sessão 8: âncora real na Base Sepolia, Postgres real e integração app-core (21/11)

- Ambiente de testnet montado do zero: carteira descartável
  `0x2151fD2DD17c8dB3914F888a322EE70F9606d64b` (chave só no `.env`
  local), ETH de teste via faucet CDP (Alchemy/QuickNode exigiam saldo
  na mainnet; pk910 paga só Ethereum Sepolia). Contrato `FoundryAnchor`
  deployado em `0x5CA2F67E27257D2f67E703fe7bF81865d481FF03`.
- Âncora real confirmada: tx
  `0xd5691de312cb1d486304df92dee78043cef0f1eb236f957e0bb075717f683f84`
  sobre 73 eventos do seed. O primeiro uso real da rede expôs e motivou
  o fix de D-023.
- Docker Desktop + WSL2 instalados; `app/docker-compose.yml` sobe
  `postgres:17-alpine`. Validado ao vivo: 74 eventos persistidos,
  UPDATE/DELETE/TRUNCATE rejeitados pelas triggers no psql do
  container, dados intactos após restart do server e `rootConfere: true`.
- Runtime passa a exigir `DATABASE_URL` (D-024); `npm start` funciona
  com o `.env` local via `dotenv`. Suíte: 40 testes, guard e
  prose-evals verdes na `wt/app-core` antes do merge.
- Item de P-006 encaminhado: âncora na Base Sepolia antes de 30/11 está
  feita e tem recibo público em `sepolia.basescan.org`.

### Sessão 9: IMAP ao vivo com Gmail real (21/11)

- Canal de e-mail provado na prática: app password do Gmail em
  `imap.gmail.com:993`, polling de 30 s, anexo `.xml` ingerido e
  mensagem marcada como lida. Evento `nfe` criou o segundo pedido do
  sistema; `/api/pedidos` e o DBeaver refletem.
- Fix D-025 nasceu do uso real: protege caixa pessoal de varredura em
  massa e de marcação indevida de lidas. Segredos ficam só no `.env`
  local; `imap-test.mts` com credencial inline foi removido antes de
  qualquer commit.

### Sessão 10: LLM real na extração de PDF (21/11)

- OpenRouter configurado com modelo gratuito; DANFE sintético ingerido
  via `/api/ingest` produziu 20 eventos no pedido novo (doc + divergências
  + tarefas). Ollama fica como plano B local para o dia da banca.
- Bug encontrado e corrigido no caminho (D-026): chave com espaços.
  Item de revisão residual descartado após o reprocessamento.

### Sessão 11: `.eml` e semântica correta da CC-e (21/11)

- `app/server/ingest/eml.ts` com mailparser: fixture `email-nfe.eml`
  gera o mesmo pedido do XML solto, provado ao vivo no server.
- `cce-atraso.xml` virou `cce-correcao.xml` (correção de endereço);
  CC-e não declara `previsaoEntrega` nem `atrasada`, registrando a
  correção só em `dados` para trilha. Suíte: 41 testes.

### Sessão 12: integração do MVP (22/11)

- Branch `integra/mvp-final` criado da `origin/main` (`5e0aff7`), com a
  `origin/wt/app-infra` (`22cb7d0`) por merge e os commits da `main`
  local do Thiago reaplicados por cima (D-029). Nada foi enviado ao
  GitHub.
- Os testes do Thiago rodaram contra o código do Gui antes de qualquer
  porte: dos 54, passaram 33. Depois dos commits mantidos passam 36, e
  os 18 que falham são todos do `.eml` (D-029).
- Boot no Linux: com o `index.ts` da `wt/app-infra`,
  `PORT=3917 npm start` saía com código 0 em 2 s sem escutar. Com o fix,
  o servidor sobe e responde em `/api/health`.
- Verificação ao vivo em Postgres 16 num contêiner descartável: NF-e,
  CT-e, planilha, CC-e e `.eml` ingeridos; `GET /api/pedidos` e
  `/api/pedidos/:id` filtram por sessão (a outra sessão recebe 404); o
  SSE entrega o evento só à sessão do cookie, nos dois sentidos; CT-e e
  planilha enviados em paralelo no mesmo pedido não bifurcaram a cadeia
  (ao fim, `seq` de 1 a 42 sem buraco e audit `valida: true`); UPDATE,
  DELETE e TRUNCATE são recusados pelas triggers; `.xlsx` responde 422.
- `npx vitest run`: 8 arquivos e 88 testes passando; `tsc --noEmit`
  limpo; guard e prose-evals com exit 0. O `npm audit` cai de 4 para 3
  vulnerabilidades com a saída do `xlsx` e ainda acusa
  `@fastify/static@8.3.0` (high), dependência da `wt/app-infra`.

### Sessão 13: identidade Brandbook v4 registrada (22/11)

- O Brandbook Forseti v4 do Gabriel (`Forseti_Brandbook_V04-1.pdf`)
  chegou depois da direção "Rota 3" do moodboard e passa a reger as
  superfícies (D-030): paleta, tipografia, gramática formal, voz e
  motion definidos pela marca.
- O logo oficial saiu do próprio PDF por extração vetorial (D-032):
  lockup e símbolo nas versões petróleo e negativo, sem redesenho.
- O site `the-foundry` é re-vestido inteiro sem rota nova (D-031) e o
  app segue claro por padrão com o alternador preservado (D-033). A
  lavanda clara fica fora de texto e estado (D-034), medido.
- Spec 0006 aprovada com as frentes `site-forseti` e `app-brand`
  registradas em `speckit/frentes.json` (D-035); a `app-demo` é
  encerrada após a integração na `integra/mvp-final`.

### Errata da Sessão 13 (22/11, mesma data)

- O entendimento inicial de "adaptar o site" cobria só o
  `the-foundry`. Corrigido: a LP do produto nasce do zero em `lp/`
  como site de empresa real (D-036); o trabalho do the-foundry fica.

### Sessão 14: integração das frentes v4 e primeiro deploy público (23/11)

- Merge `integra/mvp-final2` na `main`: traz o app na identidade v4
  (frente `app-brand`, aprovada em revisão independente), o fix do
  stream SSE após o cookie de sessão, o endurecimento da demo pública
  (seed só leitura, rate limit, limites por sessão) e o runtime de
  produção (`tsx` em dependência, seed no boot, `@fastify/static`
  corrigido).
- Conflitos do merge: 19 arquivos. Código de `app/` e specs 0004
  resolvidos a favor da linha integra, que já tinha reconciliado as
  contribuições da `main` (D-029); `DECISIONS.md` ficou com a versão
  da `main` (superset: D-030 a D-036). A referência "D-025" da
  planilha nas specs da `main` era defasada: a canônica é D-028.
- Merge `wt/site-forseti` na `main`: traz `site/` revestido (bônus,
  site da equipe) e a LP nova em `lp/` (D-036). Único conflito:
  `brief-site-forseti.md`, resolvido pela versão da frente (superset
  com D-S1 a D-S19 e a verificação das duas superfícies).
- Railway (D-037): projeto `forseti`, Postgres online em iad, serviço
  do app com `DATABASE_URL` por reference variable e domínio gerado.
  Smoke público `app/deploy/smoke.mjs`: 10 de 11 verdes; a falha é o
  422 no lugar de 413 para upload acima do limite, registrada em P-008.
- Vercel (D-038): LP deployada no projeto `forseti-br` com `DEMO_URL`
  real e `SITE_URL`/`og:` absolutos; `forseti.vercel.app` indisponível.
- Pendente: soak de SSE na URL pública, push da `main` (ainda local)
  e a correção do 413.

### Sessão 15: cinco auditorias, specs 0007 e 0008 aprovadas (23/11)

- Cinco auditorias independentes sobre a `main` integrada: SOLID e
  arquitetura, segurança da demo pública, TypeScript e qualidade,
  testes e cobertura, conformidade com o Brandbook v4 nos dois sites.
  Achados altos confirmados no código: race de idempotência no ingest
  (`pipeline.ts` checa `eventoExiste` antes do advisory lock de
  `store.ts`), bypass de quota por rotação de cookie, lookup de
  `ROTULO_STATUS` que resolve via `Object.prototype`, IMAP sem
  listener de `error` e classificação por regex na mensagem, campos
  da LLM sem validação de tipo (`peso_kg:"12kg"` vira `NaN`),
  `/api/simulate` que diverge de `diverge()` e `pedido: null` com
  planilha solitária. Zero vulnerabilidade de dependência nos dois
  `package.json`; XXE e ReDoS testados e negados.
- Spec 0008 `blindagem-publica` (D-039): corrige o que o juiz pode
  disparar (P0/P1) e o polimento que ele lê (P2), frente única
  `hardening`, integra primeiro.
- Spec 0007 `camada-ai-operacional` (D-040, D-041): mandatos em
  pt-BR viram ações tipadas do conjunto fechado executadas pelo motor
  e gravam evento `mandato` por pedido; agenda de contatos com
  bootstrap por `fone` dos XMLs; notificação Nvoip desligada por
  padrão; sinal consultivo de corpo de e-mail e CC-e; `.xlsx` volta
  pela conversão para CSV em worker blindado (D-041); layout
  desconhecido resolve por mapeamento proposto pela LLM com
  aprovação na revisão e template por remetente; contrato
  `view-spec` com front reservado ao usuário.
- Frentes novas em `speckit/frentes.json` (D-042): `hardening`,
  `ai-ingest`, `ai-mandatos`, `ai-web` (reservada).
- O conceito "cadeia viva" (dominó por evento real + simulate) ficou
  registrado no `BACKLOG.md` item 19, sem implementação nesta rodada.

### Sessão 16: camada AI operacional implementada e integrada (23/11)

- Spec 0008 entregue pela frente `hardening`: todos os achados das
  cinco auditorias corrigidos, revisão independente aprovada, redeploy
  com smoke público 11/11 (D-043). P-010 resolvida.
- Spec 0008 e 0007 implementadas por subagentes com critérios de
  aceite anotados antes e revisão independente depois de cada frente,
  como pedido pelo usuário.
- `wt/ai-mandatos`: tipos novos (`mandato`, `sinal`, `notificacao`),
  `llm.ts`, `sinal.ts`, `POST /api/mandatos` com ações tipadas do
  conjunto fechado e evento auditável por pedido, agenda `contatos`
  com bootstrap por `fone`, `nvoip.ts` desligada por padrão,
  `viewspec.ts`, `mapeamento.ts` + `templates` por remetente. O
  reviewer achou e a rodada corrigiu: corrida de `propagar` sem lock
  (mesmo padrão do RF1 da 0008), guard de protótipo em
  `aplicarMapeamento`, cota por IP no `view-spec`, motivos de
  `nao_entregue` testados, `notificarTarefa` que nunca lança (D-044).
- `wt/ai-ingest` em duas rodadas: `.xlsx` volta por worker com
  `resourceLimits` + checagem de zip antes de inflar, `exceljs` 4.4.0
  pinned, worker emite CSV e `parseCsv` segue único; validação de
  tipo nos campos da LLM do PDF; fios: sinais de `.eml`/CC-e,
  `NVOIP_NOTIFY_ON_TASK`, revisão com proposta de mapeamento e
  template por remetente, bootstrap por `fone` fiscal (D-044, D-G1 a
  D-G4).
- `app/deploy/smoke.mjs` atualizado: `.xlsx` legítimo agora entra
  (200), o falso segue 422, agenda de contatos e mandatos checados.
- Reservada: frente `ai-web` (T150), renderização do `view-spec` é do
  usuário com outro agente.
- Redeploy com a camada AI: `railway up` precisa do link dentro de
  `app/` (link na raiz do repo sobe o arquivo errado e o build falha
  sem achar `deploy/Dockerfile`); smoke público 14/14 na URL de
  produção: `.xlsx` legítimo entra (26 eventos), falso recusa 422,
  `/api/contatos` responde com a seed, `/api/mandatos` devolve 503
  declarado sem LLM configurada.

### Sessão 17: onda 2 da camada AI, agente conversacional e revisão retroativa (24/11)

Registro retroativo: a "onda 2" foi implementada pelo usuário com
outro agente entre 23/11 e 24/11 sem sessão contemporânea no arquivo.
Esta sessão documenta o que está no git (`577fe36`..`66d4e25`) e o que
foi verificado ao vivo em produção em 24/11.

- Conversa natural sobre a operação: o front responde perguntas
  abertas, lê a seed e aplica lentes `view-spec` por papel; UX com
  perguntas em 1 clique e barra única de visão GenUI (`577fe36`,
  `b27d851`); correção de leitura: mandatos somente leitura leem
  eventos do workspace dono da seed (`888adde`).
- GenUI v2 (D-045): `ViewSpecV2` e stream SSE no
  `GET /api/pedidos/:id/view-spec?v=2`; `/api/notificar` como rota
  determinística de notificação (sem consumo de cota LLM, registra
  `notificacao` sempre); seed realista (`e9f8550`).
- Front v2 da Torre: motor WebGL/GLSL compartilhado com 7 shaders
  minerais da marca (`e12ce81`); blocos GenUI nível 2+ (Palco,
  GrafoDomino, SimuladorVivo) e drawers operacionais (`79638b3`);
  página dedicada `#/ia` com fundo fluido GLSL (`3265f46`,
  `1cd1b85`); redesign híbrido da Torre com trilhos dobráveis
  (`a596e7f`); reforma craft: materialidade mineral/papel, motion
  60fps, tipografia editorial (`c4399b5`, `202c1a1`, `9eabc59`,
  `30a57b2`).
- Spec 0009 implementada (D-046): o agente conversacional ReAct
  (`app/server/agente/`) roda um loop LLM com 9 tools internas
  tipadas sobre o motor determinístico; `POST /api/mandatos/stream`
  devolve SSE multi-turn com eventos `etapa`/`tool`/`texto_delta`/
  `bloco`/`fim`; histórico viaja no corpo da requisição (servidor não
  guarda conversa); tools de escrita exigem pedido explícito do
  usuário; o `POST /api/mandatos` da spec 0007 segue congelado.
- Fixes de compatibilidade LLM: `reasoning_effort: none` no
  `chatComTools` para `gpt-6-luna` (`2eb1a1b`); schemas JSON
  universais e log de diagnóstico HTTP da LLM (`78a167f`); streaming
  token a token real (`c4e8a62`).
- Verificado ao vivo em 24/11: `POST /api/mandatos/stream` em
  produção devolve SSE com `etapa`/`tool` executando
  (`listar_pedidos` -> "3 pedidos visíveis").
- Smoke público estendido nesta sessão: `view-spec` (contrato da
  lente), `/api/notificar` (declarado sem Nvoip) e
  `/api/mandatos/stream` (SSE declarado, 503 sem LLM).
- Revisão independente da onda 2 fechada nesta sessão: a onda não
  tinha passado pelo fluxo frente+reviewer das specs 0007/0008.
  Veredito REQUEST_CHANGES com dois P1, corrigidos na hora (D-047):
  (a) conteúdo de documentos ingeridos entrava verbatim no contexto
  do agente, abrindo injeção cross-visitante; a saída de tool agora
  viaja dentro da chave `evidencia` e o system prompt ensina a
  tratá-la como dado citado, nunca instrução (`motor.ts`). (b)
  `resolvedor.ts` aceitava alvo de 1 a 3 caracteres e `includes` no
  sufixo: match aproximado agora exige 4+ caracteres e `endsWith`,
  e referência que casa mais de um pedido devolve `pedido_ambiguo`
  com os candidatos em vez de chutar. P2/P3 restantes foram para o
  BACKLOG item 36. Pontos confirmados pela revisão: zero XSS,
  escritas só pelo motor com advisory lock, seed somente leitura em
  dois níveis, cleanup de recursos (WebGL/AudioContext/listeners)
  impecável.
- Processo: specs 0007, 0008 e 0009 tinham `Status: rascunho` apesar
  de implementadas e deployadas; status corrigidos nesta sessão.
  BACKLOG reconciliado: itens 19, 26 e 35 entregues pela onda 2
  (GrafoDomino+SimuladorVivo, `useVoz`+`VisualizadorVoz` na barra,
  reforma craft) e movidos para Feito.

### Sessão 18: rodada de fechamento da revisão da onda 2 (24/11)

- Implementados os P2/P3 que a sessão 17 mandou para o BACKLOG item
  36 (D-048), todos saídos do relatório do reviewer:
- `motor.ts`: saída serializada de tool limitada a 8.000 caracteres
  com sufixo `[SAIDA TRUNCADA]`; a segunda chamada idêntica no mesmo
  turno devolve erro estruturado `chamada_duplicada` em vez de
  executar duas vezes (duas `enviar_notificacao` iguais disparavam
  dois envios); o contexto das tools agora carrega `signal` do
  cliente e o mapa `pedidoId -> workspaceId` resolvido no turno.
- `ferramentas.ts`: `executarTool` recusa com `abortado` quando
  `ctx.signal.aborted`, então nenhuma tool nova começa depois da
  desconexão do cliente; escrita já em voo conclui, decisão
  documentada no código.
- `toolsLeitura.ts`/`toolsEscrita.ts`: `destino` de contato sai
  mascarado por `destinoParcial` tanto no contexto da LLM quanto no
  payload `fim`; `enviar_notificacao` projeta a tarefa fora do lock
  (a tx segura o advisory só para enviar->registrar).
- `llm.ts`: `OpcoesChatAgente.maxTokens` com `MAX_TOKENS_PADRAO` de
  1.500 como `max_completion_tokens` nas chamadas do agente.
- `apiOps.ts`: `parseEventoStream` passa a validar shape de
  `ev.bloco` (objeto com `tipo` string e `partes` em lista) antes de
  devolver; evento malformado não derruba a trilha.
- `index.ts`: `pedidoId` no corpo limitado a 120 caracteres nas
  duas rotas que aceitam o campo.
- `EvidenciaLateralIA.tsx`: `codigoCurtoPedido` e `alvoIgual` locais
  removidos, agora importados de `assistente/conversaUtils.ts` e
  `genui/helpers.ts`; `PaginaAssistenteIA.tsx` mantém snapshot de
  projeção só nos três turnos mais recentes.
- `protecao.ts`: `JanelaFixa` documentado como contagem por
  processo (com réplicas, o limite efetivo multiplica);
  `package.json` declara `engines.node >=20.3` por causa de
  `AbortSignal.any` em `llm.ts`.
- Gates: `tsc --noEmit` limpo; 87 testes de servidor e 74 de web
  verdes; `repo-guard` e `prose-evals` ok. BACKLOG item 36 movido
  para Feito.

## Sessão 19

- Integração dos fixes de Windows do Gui: `xlsx.worker.ts` autocontido
  (import `./csv.js` não resolvia no worker tsx em Windows; worker com
  grafo mínimo de imports é também mais seguro para input hostil) e
  `boot.test.ts` com testes de caminho POSIX sob `runIf(!win32)`.
  Lockfile sincroniza `engines.node >=20.3` (D-048). Suíte no Windows:
  20 falhas para 0.

## Sessão 20

- Spec 0012 rascunhada a partir do áudio transcrito do contato da
  TOTVS (24/11): agente de cobrança de status por e-mail, com
  pendência por tempo, claim `status_declarado` e evidência DKIM
  ancorada. Status `rascunho`: aguarda aceite do time antes de
  implementação. O áudio fecha a pendência P-002 e deve entrar
  formalmente pela frente escopo-produto.
| D-050 | 24/11 | UX v2 em tres frentes disjuntas (spec 0014): v2-torre (tiling FLIP, templates, grafo limpo: THE-15/18/19), v2-painel (evidencia autonoma com GenUI + mini-descricao via SSE do agente: THE-16/17), v2-menu (rail estilo mini-Wikipedia: THE-20). `App.tsx`, `styles.css`, `genui/` e `shaders/` ficam com a integracao; cada frente cria seu proprio `.css`; server/shared fora do escopo (territorio app-operacao), mini-descricoes reusam `/api/mandatos/stream` | decidido | Video do produto (THE-8, 30/11) precisa da UI pronta; o feedback do usuario quebrou a onda 2 em quatro frentes executaveis |

## Sessao 21

- Orquestracao do plano v2 do Linear: board reconciliado (issues novas
  THE-11 a THE-28 estavam todas Backlog/sem assignee), sobreposicoes
  mapeadas (THE-23 = spec 0013/THE-30; THE-22 = spec 0010 da frente parceira;
  THE-21 estende o motor ReAct da 0009, nao e agente novo).
- Spec 0014 + frentes v2-torre/v2-painel/v2-menu registradas; tres
  implementadores em worktrees disjuntas, integracao fia `App.tsx`.

- Integracao das frentes v2 na main (merge limpo, arquivos disjuntos):
  v2-torre (THE-15 arestas sob demanda, THE-18 tiling FLIP com drag por
  pointer e teclado, THE-19 vistas por template), v2-menu (THE-20 rail
  mini-Wikipedia com agenda e revisao fiadas aos drawers reais) e
  v2-painel (THE-16 painel que deriva secoes do contexto + micro-blocos
  GenUI, THE-17 mini-descricao ao vivo via SSE do agente com cache por
  alvo). Icones novos fundidos em components/icones.tsx; classes orfas
  do split antigo removidas de styles.css; decisoes das frentes em D-T1
  a D-T6, D-M1 a D-M7 e D-P1 a D-P8 dos briefs da spec 0014. Gates na
  main integrada: tsc limpo, 143/143 testes web, vite build, guard 11/11.

## Sessao 22

- Rodada 1 de polimento de motion do tiling (feedback "muito cru" do
  usuario): a section do card vira o slot comprometido (contorno
  tracejado enquanto a peca voa); peca interna recebe o transform do
  pointer, lift via propriedade `scale` CSS que compoe com o transform;
  FLIP reescrito como visual-vs-commit com cancel da animacao em voo
  (fim dos saltos em reordenacao rapida); destino com histerese (slot so
  troca dentro da caixa do vizinho ou claramente mais perto que o slot
  atual); assentamento com curva de overshoot suave (320ms); entrada com
  stagger por posicao; collapse ganha fade interno.

- Correcao de desempenho da rodada 1 (feedback "desempenho horrivel"):
  o useLayoutEffect do FLIP media e re-disparava animacoes a CADA render
  (SSE pulsa constante -> respawn perpétuo de WAAPIs de 300ms); agora o
  efeito so mede em mudanca real de layout (ordem/ocultos), pointermove e
  coalescido por requestAnimationFrame e animacoes/frames tem cleanup no
  unmount.

- Tiling vira grid de verdade (pedido do usuario): largura variavel por
  card: `layout.spans` persistido por pedido, alca de resize no canto
  (pointer + setas/Home/End, role=separator com aria-valuenow), span min
  por card em CARD_META; `grid-auto-flow: dense` retile automatico
  preenchendo vaos; vista custom salva spans; FLIP cobre o reflow.

## Sessao 23

### D-059: polimento da Torre guiado por auditoria multi-persona

- Auditoria read-only com 5 subagentes especialistas (motion com video a
  60fps, visual, acessibilidade WCAG, usabilidade Nielsen, performance com
  medicoes), cada um com skills dedicadas do ecossistema (review-animations,
  impeccable, ux-accessibility-audit, ux-heuristics,
  react-component-performance) e browser isolado por sessao nomeada do
  agent-browser. Verificacao independente da integracao confirmou no
  codigo: bug da assinatura de vistas (presets nunca reativam apos span
  customizado, desvio de D-T5), arraste travavel sem safety net, pill de
  largura sem semantica APG, coluna morta do packing em viewport largo e
  drop do drag sem settle (teleporte medido de ate 779px em um frame).
- Decisoes do usuario: arestas do grafo domino com opacity por volta de
  0,2 em repouso (revisita THE-15 sem trair o espirito); movimento fluido
  sempre (continuidade visual obrigatoria, nunca snap; o custo de longtask
  e aceito e a performance vem de memoizacao, rede e refs, nao de cortar
  animacao); execucao em waves paralelas como na spec 0014.
- Spec 0015 registrada com 3 frentes na wave A, arquivos disjuntas:
  polish-motor (motor do grid: settle real no drop, arraste estavel sem
  reordenacao com pointer parado, safety net de pointer, ciclo de
  ResizeObserver quebrado, setas espaciais 2-D, ordem DOM igual a visual,
  splitter APG, packing sem coluna morta, auto-scroll, collapse como
  transacao unica), polish-vistas (assinatura sem spans para presets,
  densidade como segmented control, reset e undo com toast, vista padrao
  global, vista salva completa, foco devolvido, colisao Fiscal vezes dois,
  badge de ocultos) e polish-fluxo (memoizacao real, dedup de rede sem
  tocar o servidor, formatters Intl cacheados, pulsos sem espelho, tarefas
  agrupadas por setor, roving tabindex, timestamp compacto).
- Contrato tolerante entre motor e vistas: prop opcional
  `aoDefinirDensidade` definida nos dois briefs.
- Wave B (polish-superficie: escala tipografica, marmore, elevacao,
  preludio) detalhada apos a integracao da wave A, por natureza
  transversal a styles.css e tokens.css.

- Integracao da wave A na main (merges limpos, arquivos disjuntos):
  polish-motor (settle real no drop medido frame a frame, arraste estavel
  com histerese de ancora, safety net window-level, ciclo de ResizeObserver
  quebrado com freeze temporal, setas espaciais 2-D, ordem DOM igual a
  visual, splitter APG, passo elastico anti-coluna-morta, auto-scroll,
  collapse em transacao unica, arestas 0,2, reduced-motion com fade curto),
  polish-vistas (lente por template na assinatura, densidade radiogroup,
  reset e undo com toast, vista global, vista salva completa via sidecar,
  foco devolvido, zona Layouts mata a colisao Fiscal, badge de ocultos) e
  polish-fluxo (GETs /api de 32 para 7 num reload, mega useMemo fatiado por
  card, memo nos 7 wrappers, pulsos derivados sem espelho, tarefas por
  setor com disclosure, roving tabindex com tab stops de 118 para 76,
  timestamp compacto). Fiacao de integracao no TorreGrid: salvarVista
  captura recolhidos/densidade (vista autocontida), restaurarVista para o
  Desfazer de exclusao, pedidoId e aoAnunciar passados a barra. Gates na
  main integrada: tsc limpo, 202/202 testes web, vite build, guard 11/11.
  Verificacao end-to-end no browser: aresta 0,2 medida, preset reativa
  apos span (bug V1 morto), separator APG com aria-valuenow.

## Sessao 12
- wave B (spec 0015, polish-superficie): superficie premium entregue. Escala
  tipografica consolidada em 6 degraus via tokens, pesos em 600/700, controles
  interativos travados em 28px, veios de marmore finos e direcionais com
  opacidade reduzida (claro 0.085, escuro 0.05), textura nunca aninhada,
  interior dos cards sem sombra empilhada. S9 (cap de largura do grid)
  revertido na implementacao: margin-inline auto desliga o stretch do grid
  item e a largura intrinseca colapsa a zero porque os filhos sao absolutos.
  Verificacao visual nos dois temas com screenshots antes/depois.

## Sessao 13
- wave C (spec 0015): motion-fisica integrada. Causa raiz do flicker era a
  reordenacao de nos DOM no mesmo commit do retarget (transicao suprimida),
  nao o easing; ordem DOM agora atrasa ate a torre assentar. Duracao de
  retile proporcional ao deslocamento (340ms base + 0.35ms/px, teto 680ms),
  curva material-standard sem velocidade inicial, piso de 380ms nos siblings
  durante arraste.
- adapt-generica integrada: camada estrutural adaptacao.css com gramatica
  data-adapt (trilho/grade/tabela/lista + papeis essencial/corredor/ponte/
  aux/meta). Cards futuros adaptam por formato sem hardcode por componente.
  GrafoDomino e o primeiro cidadao; pisos duros de 624px removidos.

## Sessao 26/11 (wave adversarial + backlog da call)

D-062: backlog enriquecido por recon. Itens 38-49 entram na fila a partir
da transcricao da call de alinhamento (26/11), enriquecidos por dois
agentes de recon com evidencia arquivo:linha e verificados por reviewer
independente (nenhuma citacao falsa; 3 imprecisas corrigidas antes do
commit). Ordem por dependencia e impacto na demo, decisao do usuario.
Spec 0016 (entrada de insights) aberta para o item 38, o maior gap do
pitch: jurado leigo decide em segundos e a entrada atual nao prova valor.
Correcoes cirurgicas da wave adversarial de QA integradas na mesma sessao:
span elastico nao infla largura explicita (a pill nunca mais mente),
histerese do arraste em espaco de grid (teleporte do drop no auto-scroll),
phantom drag, user-select no unmount, ghost frame de remocao, ocultos
restaurados no Escape.

## Sessão 24: harness de operações, spec 0017 (26/11)

D-063 e D-064: spec 0017 aberta em rascunho a partir do item 47, do
áudio da TOTVS e do documento de análise de mercado e arquitetura.
Escolhas do usuário: estrutura sem amarra ao modelo gratuito de produção;
banco por critério técnico, de preferência Postgres (D-064 mantém o
Postgres e fecha o item 37); primeiro corte é a fatia fina
em que um caso percorre e-mail, WhatsApp e ligação de teste até virar
declaração; consulta e e-mail saem sozinhos, WhatsApp e ligação esperam
OK; testar todos os candidatos de voz. Cinco levantamentos paralelos
(regras do speckit, mapa do código, backlog e decisões, infraestrutura,
voz e telefonia) sustentam o plano. Achados do mapa que entram como
trabalho da spec: cobrança fora do ledger, agenda com um contato por
parte, resposta que não fecha o caso de pendência, IMAP que só casa
cobranças da seed e possível cobrança nova a cada tick depois de
respondida ou expirada. Restam cinco perguntas abertas na spec antes do
status `aprovada`.

## Sessão 25: operador com ligação e backoffice, spec 0017 (27/11)

D-066: integração da frente `harness` na main (26 commits, revisão do diff
sem segredo nem dado pessoal, guard e prose-evals verdes, 652 testes do
servidor e 249 da interface). Entra o degrau de ligação pela Retell com
número próprio da Telnyx (DF-6), a leitura da resposta de e-mail pelo
Claude (DF-7) e o backoffice em `/#/admin` com números liberados,
aprovação sem senha da demo, prazos, limites e horário no banco (DF-8).
A demo pública habilita toda sessão com `OPERADOR_WORKSPACES=*` (DF-9),
e o webhook da Retell é registrado pelo próprio servidor (DF-10). A
fatia fina rodou com contato do time: e-mail real, ligação aprovada e
atendida, declaração extraída, revisada e gravada, com casos e tarefas
derivados. A T798 segue aberta porque o WhatsApp ainda não tem canal; a
escada pula o degrau e registra o motivo.

D-067: na integração, a main já tinha a spec 0017 do chrome simples,
aberta em paralelo no mesmo dia. Para não mexer no trabalho daquela
frente, o harness de operações passa a ser a spec 0018
(`specs/0018-harness-operador/`). Comentários de código, commits e as
decisões D-063 a D-066 que citam "spec 0017" para o harness se referem
a esta spec 0018.

## Sessão 26: operador autônomo e proativo, specs 0019 e 0020 (28/11)

D-068: integração da branch `feat/0019-operador-autonomo` na main (22
commits, revisão do diff sem segredo nem dado pessoal, guard e
prose-evals verdes, 698 testes do servidor e 276 da interface). Entram
o operador autônomo por política com níveis 0 a 2 no backoffice
(DF-13), a leitura da resposta em classes com confiança composta e
gravação direta das fortes, a varredura proativa de previsão (DF-15),
a memória por transportadora no contexto do decisor, o e-mail
espontâneo pelo caminho da resposta (DF-16), as ferramentas do
operador no Assistente IA (DF-17), os avisos e o resumo diário ao
analista (DF-18), o painel "Operador hoje" na Operação e a bancada com
gabarito e gate de 70% e 5% (DF-19). A bancada achou e a entrega
corrigiu o bug da resposta que cita outra nota (DF-14); a conferência
de acessibilidade achou e corrigiu o alvo de 44px do "Abrir caso"
(DF-21). O WhatsApp segue fora por depender do app da Meta (DF-20).
Pendente fora do repo: trocar `OPERADOR_VERSAO` para `prod-2` na
Railway, porque o passo do fluxo mudou e a versão antiga não retoma
fluxos novos.

## Sessão 27: operador openbot, spec 0021 (28/11)

D-069: integração da branch `feat/0021-operador-openbot` na main (9
commits, revisão do diff sem segredo nem dado pessoal, guard e
prose-evals verdes, 849 testes do servidor e 290 da interface, 367 do
operador). O operador ganha um portal do navegador como canal
(playwright-core sobre o Chrome do host, allowlist e fail-closed,
DF-22 e DF-23), visão nos comprovantes com conferência cruzada contra
a declaração (`documento_lido` + `entrega_conferida`, divergência à
Revisão, DF-25), memória semântica por transportadora e sugestões de
política que o analista aprova no backoffice (DF-24), webhooks de
entrada de SMS e portal com token por workspace (DF-28), voz mais
conversada com URA, caixa postal e sinais determinísticos de fim de
chamada (DF-27), ferramentas novas do operador no Assistente IA, o
narrador da decisão na linha do tempo, notificações do navegador e o
custo por resolução no painel. A bancada com 9 cenários passou no gate
(83,3% de resolução sem humano, 0% errada, R$ 1,03 por caso; `atraso_cascata`
escalou e a melhoria ficou no item 56). Duas falhas conhecidas fora do
repo: confirmar na Retell os formatos de `call_analyzed` e
`general_tools`, e credenciais de portais reais na Railway.
WhatsApp segue fora por depender do app da Meta.

## Sessão 28: landing da Forseti (29/11)

D-070: `lp/` passa a usar a landing editorial do produto e oferece a
página Sobre nós com o registro público da The Foundry. O Railway serve
uma cópia estática em `/landing/` e o botão abre a aplicação já publicada
na raiz. A fronteira e o roteiro de verificação estão na [spec 0023](specs/0023-landing-forseti/spec.md).

## Sessão 29: whatsapp pela Cloud API da Meta (29/11)

D-071: o degrau WhatsApp sai do papel com a Cloud API da Meta e o número
de teste que ela fornece por app (sem verificação de empresa, cobre a
demo; a produção com número próprio continua pedindo a verificação que
motivou "WhatsApp segue fora" na Sessão 27). O adaptador
`criarCanalWhatsappCloud` aplica a regra de janela do fornecedor de forma
honesta: texto livre dentro da janela de 24h, e fora dela o erro 131047
troca para o template `forseti_contato` com o mesmo texto em {{1}}:
o analista aprova um texto e é esse texto que chega. O webhook
`/api/operador/webhooks/whatsapp` atende o GET de verificação da Meta e
o POST assinado por X-Hub-Signature-256 (META_WA_APP_SECRET), deduplica
pelo wamid e despeja a mensagem no caminho do SMS inbound
(`efeitoRespostaFone` parametrizado pela via: canal whatsapp, fonte
whatsapp_transportadora, origem whatsapp). A workspace da mensagem se
resolve pela agenda entre as candidatas de META_WA_WORKSPACE. Statuses
de entrega e mídia ficam fora (respondem 200/202 sem efeito). Ficou
registrado em [spec 0024](specs/0024-whatsapp-cloud-api/spec.md).

D-072: o WhatsApp ganha um segundo motor por env: `WA_BAILEYS=1` sobe
uma sessão pareada pelo protocolo do WhatsApp Web
(`@whiskeysockets/baileys`), porque a conta de teste da Meta veio
travada com BUSINESS_VERIFICATION_NEEDED (erro 131031, verificação de
empresa exigida até para o número de teste) e o usuário não tem chip
secundário nem eSIM. O adaptador repete as fronteiras da 0024 (política,
roteiro aprovado, mesmo textoWhatsapp) e troca só o transporte: texto
livre a qualquer destinatário, sem janela nem template. A sessão
(creds + keys do Signal, serializadas com BufferJSON) vive em
operador_config e sobrevive ao redeploy da Railway; o pareamento sai
por código de 8 caracteres (WA_BAILEYS_NUMERO) ou QR no log, e o
`loggedOut` limpa a linha e pede pareamento novo. O inbound chega pelo
próprio socket (`messages.upsert`), passa pelo mesmo
`efeitoRespostaFone`/dedupe da via whatsapp e sabe distinguir o eco do
próprio envio da resposta na conversa consigo mesmo (número pareado =
destinatário). Declarado na spec e no .env.example: protocolo não
oficial, número sujeito a ban, dedicar um número; quando a verificação
da Meta aprovar, o degrau volta à 0024 sem mexer no fluxo. Registrado em
[spec 0025](specs/0025-whatsapp-baileys/spec.md).

D-073: o WhatsApp ganha um terceiro motor por env: `TWILIO_*`
configurado sobe o adaptador do sandbox da Twilio e vence os demais
drivers. Motivo: a verificação da Meta continua pendente (D-072) e o
pareamento da 0025 funcionou uma vez e foi revogado: a Meta detectou
o cliente não-oficial na conta recém-criada e passou a recusar novos
links. O sandbox da Twilio usa um número compartilhado já verificado
pela Meta: é o único caminho oficial que funciona sem verificação de
empresa, cobrindo a demo enquanto o CNPJ aprova. O destinatário dá
opt-in com `join <código>` e a janela de 24h se abre com a última
mensagem dele. O adaptador repete as fronteiras da 0024 (política,
roteiro aprovado, mesmo textoWhatsapp) e o webhook assinado
(X-Twilio-Signature, HMAC-SHA1 sobre a URL exata + params) entra no
mesmo `efeitoWhatsapp`/dedupe da via whatsapp. Telnyx, a conta que já
existia, tem API de WhatsApp mas é BSP oficial: exige a mesma
verificação Meta, não resolve. Registrado em
[spec 0026](specs/0026-whatsapp-twilio/spec.md).

D-074 (errata de D-073): o chip não foi banido pela Meta. A sessão
pareada caía no restart por três bugs do `whatsapp-baileys.ts`: o reset do
`loggedOut` trocava `auth.state.creds` mas o `persistir` seguia gravando
o objeto antigo (o restart logava com chave errada e levava 401); o
código de pareamento era pedido de novo a cada QR, invalidando o que a
pessoa digitava; e qualquer close com pareamento pela metade (`creds.me`
sem `account`) religava fazendo login em vez de registro. Corrigido: o
reset recarrega o auth inteiro, um código por socket, e close sem
`account` recomeça do zero. Com isso o chip pareou por código e a
sessão sobreviveu ao restart. A Baileys subiu para 7.0.0-rc14 (a `latest`
do npm; a 6.7.24 virou `legacy`): conversa nova chega endereçada por
`@lid` e a 6.x não casava a sessão do Signal entre `@lid` e o número,
então a resposta ao envio do operador falhava ao decifrar. O parser lê
o número em `key.remoteJidAlt`. Sobre a Twilio (D-073): conta paga criada
no console novo não tem sandbox (só o console legado tem) e o número do
fluxo "Try out WhatsApp" some no upgrade, então ela só serve com
remetente próprio registrado na Meta; o motor da Twilio segue no código,
desligado por env. `TWILIO_CONTENT_SID` passa a mandar template com o
texto em {{1}} quando configurado.

D-075: resposta no WhatsApp deixa de cair no caso errado e passa a virar
conversa. Antes, o caminho genérico (`efeitoRespostaFone`) prendia a
mensagem ao caso aberto mais recente do pedido, não ao caso que contatou
o número, e o leitor determinístico só entendia status de transporte.
Agora o `contato_aceito` de canal whatsapp abre uma conversa do contato
(chave, caso, pedido, workspace e destino lidos do roteiro aprovado,
estado em operador_config); enquanto ela existe, toda mensagem daquele
número entra nela antes do caminho genérico, nos três motores (Meta,
Twilio e Baileys respondem com texto livre na janela do inbound). Cada
mensagem recebida gera exatamente uma resposta do agente, como na
ligação: rajada vira um turno, turnos vão em série, o prompt
`PROMPT_CONVERSA_WHATSAPP` é fixo e espelha o roteiro da ligação, e a
aprovacao do analista cobre a conversa inteira. A saída passa por
`filtrarCompromisso`, tamanho e forma; qualquer falha sai na frase
padrão de encerramento e fecha. Teto de 6 respostas, kill switch e
lista de destinos seguem valendo. Ao encerrar grava
`conversa_concluida` sem texto nem telefone, a transcrição vira
evidência whatsapp, a declaração extraída vai à revisão com fonte
whatsapp_transportadora, opt-out vira `contato_optout` e o fluxo
acorda. Enquanto a transportadora conversa, o degrau espera como na
ligação (`fimContatoMs` nulo via `fimDaConversa`); sem fala dela o
prazo corre como antes. Varredura de 60s fecha conversa parada há 30
minutos e descarta sem evento a que nunca teve resposta em 24h.
Registrado em [spec 0027](specs/0027-conversa-whatsapp/spec.md).

D-076: o teto do ajuste "contatos por número por dia" (`tentativasDia`,
backoffice) sobe de 10 para 100, a pedido do dono do produto: com várias
divergências abertas da mesma transportadora no dia, 10 tentativas somando
todos os casos travavam o operador cedo demais. O padrão do env segue 2
(`OPERADOR_TENTATIVAS_DIA`); o valor alto é escolha explícita no
backoffice, e a política continua barrando ao chegar nele.

D-077: quem escreve para o número do operador no WhatsApp sem conversa
aberta recebe um aviso fixo (RF11 da spec 0027): texto único, sem dado
de caso nem compromisso, no máximo um por número a cada 24h, marcado em
`operador_config`. Antes a mensagem só seguia o caminho genérico e a
pessoa ficava sem retorno nenhum. O registro genérico continua igual;
o envio é melhor esforço e falha não conta para o limite.

D-078: a consolidação das duas linhagens (`integra/gui-sobre-devin` com
o núcleo essencial e os mandatos, `origin/main` com o operador
autônomo, landing e WhatsApp) acontece em branch própria
(`integra/main-consolidada`), sem reescrever nenhum dos dois lados.
Esta decisão entrou como D-074 na branch de integração e foi renumerada
aqui porque `origin/main` já usou D-074 a D-077.
Quatro decisões estruturantes. Primeira: a numeração 0019 a 0027
colide de forma deliberada, porque as linhagens se numeraram em
paralelo; os diretórios se distinguem pelo slug, a nota no índice de
specs documenta as duas linhas e o repo-guard passa a aceitar só as
colisões ali listadas, mantendo erro para qualquer duplicata nova.
Segunda: a spec 0033 não regride, ou seja, nada de apresentação
temporizada nem auto-abertura; o PainelOperador é aposentado e suas
partes vivas (card de recap, linha de notificações) viram ports
manuais na PaginaOperacao, e a apresentação de insights abre só por
botão na EntradaInsights. Terceira: o núcleo do operador vira união
tipada, com os nomes canônicos da linha Gui (classificarRespostaGui,
proporProximaAcao) convivendo com aliases da linha autônoma
(classificarResposta, decidirProximaAcao), memória com as duas
taxonomias de classe, emissão dos dois eventos de resposta
(resposta_cobranca e resposta_classificada) e o retry determinístico
de ligação rodando antes da decisão do agente; falhaDeRede segue a
0032 (invalid_destination é dado errado, não falha de rede) e o teste
que esperava o contrário foi corrigido. Quarta: harness em união, com
a infraestrutura de roteiros/personas da linha autônoma restaurada e
as duplicatas silenciosas do auto-merge removidas (MONTADORES com
chave duplicada, visão em duas pilhas, eventosDoWorkspaceDesde em
sobrecarga dupla).

D-079: a lista de destinos permitidos aceita `*` como entrada literal,
liberando qualquer telefone valido em E.164. Motivo: a demo publica em
producao precisa que cada avaliador receba WhatsApp e ligacao no
proprio numero sem pre-cadastro; o risco (qualquer visitante faz o
chip contatar terceiros) foi assumido conscientemente para a demo.
O `*` vale igual no env `OPERADOR_DESTINOS_PERMITIDOS` e na lista do
backoffice; `destino_invalido` continua barrando o que nao e E.164.
Janela de contato aberta em 0-24 no env de prod, com o checkbox
"todos os dias" do backoffice cobrindo sabado e domingo, e prazos de
escada encurtados (e-mail 0,5h, WhatsApp 0,25h) para o avaliador ver
a escada inteira dentro da sessao.

D-080: o guia do avaliador (`docs/tutorial-avaliadores.md`) documenta
os dois caminhos da demo em producao: a demonstracao guiada de cinco
etapas, toda sintetica, e o fluxo real com os tres canais no aparelho
do proprio avaliador. O kit publico de exemplos (nfe-ok, cte-ok,
planilha.csv) e usado como fonte divergente deliberada: a NF-e e o
CT-e divergem em volumes e peso na mesma chave, abrindo os casos que
o avaliador aciona.

D-081: o tour guiado da visao geral (spec 0034) usa spotlight sobre o
elemento real de cada peca da demo via atributo `data-tour`, abre uma
vez na primeira visita (localStorage) e reabre por botao flutuante.
Alvo ausente ou invisivel e pulado nos dois sentidos; sem nenhum alvo
o tour encerra. Preferencia de visualizacao fica no navegador; nada
de backend muda.

D-082: o tour ganha um segundo roteiro, `demo`, disparado por
"Iniciar/Reiniciar demonstracao" e reabrível a cada geração do
cenario. O passo do tour aceita `hash` e navega para a pagina antes
de medir o alvo, com retentativa de medida enquanto a rota sob
demanda carrega. Registrado como errata datada na spec 0034
(entregue), nao como edicao do texto original.

D-083: o `*` de D-079 so existia na politica de execucao e na
normalizacao do backoffice; os demais portoes de destino seguiam a
lista literal. `destinoPermitido` em `operador/politica.ts` centraliza
a regra e passa a valer nos sete pontos que consultavam a lista:
leitura de canais do caso (UI), `lerCanais` da escada (execucao), a
conversa inbound do WhatsApp e os quatro adaptadores (Baileys,
Twilio, Meta Cloud, Retell). Sem o ajuste, `destinos=["*"]` ainda
barrava WhatsApp e ligacao com `destino_nao_permitido`.

D-084: o handshake do Baileys passa a usar a versao real do cliente
web (`fetchLatestWaWebVersion`, lida do sw.js em producao) em vez do
pin de `fetchLatestBaileysVersion`, que le o Defaults da branch e
atrasa o cliente real: a Meta recusava o pin 1043857760 com close 405
antes de qualquer QR. Fingerprint `macOS/Desktop` e pin aceito por
ultimo (1056633114) cobrem a falha da busca. Diagnosticado ao vivo:
a variante com a versao real emitiu QR e codigo de pareamento.
