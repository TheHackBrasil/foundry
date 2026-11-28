# Fechamento e evidências da spec 0021

Data: 2026-11-28. HEAD da integração no fechamento dos gates: `7dd4929`.

Este arquivo registra o que foi executado de fato. Quando uma evidência é
parcial, o limite aparece junto do resultado.

## Benchmark real executado

Relatório publicado no laboratório:
`app/web/public/laboratorio/evals-matriz-real-2026-11-28.jsonl`.

- runId: `run-local-2026-11-28T05-51-24-534Z`
- commit do run: `0e3ad79`
- corpus: `2026-11-28.1`, hash `a32e66a62bf4b845`
- prompt hash: `833f231ec481f8ba`
- modelo de produto: `gpt-6-luna`, host `api.openai.com`
- modelo SWE do desenvolvimento: `SWE-2.1 Max`
- 24 casos, 2 configurações, 3 repetições: 144 tentativas
- erros estruturais: 0
- evidências gravadas: 171
- custo: desconhecido, porque não havia preço fonteado e datado

Resultado agregado medido:

| Configuração | Passe crítico | Critérios | Tokens de entrada | Tokens de saída | Latência média |
|---|---:|---:|---:|---:|---:|
| truncamento | 62/72, 86,1% | 245/282 | 369.196 | 8.195 | 4.081 ms |
| estruturado | 67/72, 93,1% | 253/282 | 521.786 | 8.608 | 3.727 ms |

Leitura: o estruturado melhora o passe crítico agregado nesta amostra, mas
consome 41,3% mais tokens de entrada. Três repetições por caso não
sustentam alegação estatística. A diferença é forte o bastante para manter
a opção e continuar medindo, não para virar padrão sem revisão operacional
de custo.

Lacuna conhecida da matriz original: ela foi executada antes da correção
que grava `esperadoPublico` em cada tentativa. O laboratório mostra essa
lacuna em vez de preencher o campo retroativamente. O contrato corrigido
foi provado no smoke real
`app/web/public/laboratorio/evals-smoke-real-2026-11-28.jsonl`, com duas
tentativas reais e `esperadoPublico` presente.

## Decisão de ativação do contexto

Decisão: manter `truncamento` como configuração padrão nesta entrega e
manter `estruturado` como experimental opt-in.

Motivo: a melhora medida existe (86,1% para 93,1% no passe crítico), mas
veio com 41,3% mais tokens de entrada, amostra pequena e sem preço
fonteado. A próxima revisão precisa comparar famílias críticas, sobretudo
conversa longa, restrições antigas e autorização, antes de trocar o
padrão do produto.

## Recuperação demonstrada

Relatório publicado:
`app/web/public/laboratorio/recuperacao-real-2026-11-28.jsonl`.

- `antes_do_efeito`: ok; SMTP passou de 0 para 1 na retomada, sem duplicar
  o efeito anterior.
- `depois_do_aceite_antes_do_commit`: ok; um SMTP aceito antes do commit
  virou `contato_incerto`, sem reenvio cego. SMTP passou de 1 para 2 no
  total acumulado da demonstração.
- Resumo: `ok: true`, 2 de 2 cenários aprovados.
- Limite explícito: SMTP não oferece exactly-once. A demonstração mede o
  comportamento local com Postgres descartável e sink SMTP local.

Limite de evidência mantido: as linhas de aprovação vencida/revogada e de
recorte de viagem citam testes existentes e a composição vigente. Elas são
referência parcial, não uma nova execução profunda de todos os recortes de
viagem neste run. A UI apresenta esse limite na seção de evidências
adicionais.

## Auditoria read-only final

Escopo revisado no código integrado: corpus e validador, runner, graders,
varredura de oracle, montagem de contexto/autorização, parser e telas do
laboratório.

Resultados:

1. Não foi encontrado caminho em que `estadoPrivado` entre no prompt.
   `runner.ts` executa `varrerVazamentoOracle` sobre as mensagens finais e
   classifica folha vazada como erro estrutural `vazamento_oracle`.
   `corpus/validar.ts` também rejeita oracle em `observavel` ou
   `esperadoPublico` quando a folha não está no cenário autorizado.
2. `esperadoPublico` é distinto do oracle e passou a ser gravado na linha
   de tentativa. A matriz antiga continua marcada como lacuna.
3. Efeitos externos são contados por canal local (`nvoip` e `webhook`) e
   eventos novos vêm do diff do ledger da tentativa. Não há efeito externo
   real na execução.
4. O laboratório é somente leitura: lê arquivos estáticos de
   `public/laboratorio`, não chama benchmark, não grava ledger e não aciona
   canal externo.
5. A UI mostra custo desconhecido sem transformar ausência em zero e
   separa fato físico simulado, conhecimento da contraparte e declaração.

Pendência não bloqueante: o bundle principal segue grande. O build atual
emite aviso de chunk acima de 500 kB. Esse achado já existia como UI-09 e
foi para o backlog, sem mascarar a entrega do laboratório.

## Gates executados

Saídas resumidas; todos terminaram com exit 0.

| Comando | Resultado |
|---|---|
| `node --check scripts/repo-guard.mjs` | exit 0 |
| `node scripts/repo-guard.mjs` | guard verde, 11 checks |
| `node scripts/prose-evals.mjs` | 0 duras, 11 leves |
| `cd app && npm run typecheck` | exit 0 |
| `cd app && npx vitest run server/agente.test.ts server/cobranca.test.ts server/viagem.test.ts server/api.test.ts --maxWorkers=1` | 4 arquivos, 130 testes |
| `cd app && npx vitest run --config harness/evals/vitest.config.ts --maxWorkers=1` | 6 arquivos, 61 testes |
| `cd app && npx vitest run --config harness/vitest.config.ts harness/recuperacao.test.ts harness/adaptadores.test.ts harness/cenarios.test.ts harness/dominio.test.ts harness/mensagens.test.ts harness/personas.test.ts harness/primeiro-uso.test.ts harness/namespace-demo.test.ts harness/demo-interativa.test.ts harness/comprovante-demo.test.ts harness/relatorio.test.ts harness/servidor-smtp.test.ts harness/servidor-imap.test.ts --maxWorkers=1` | 13 arquivos, 48 testes |
| `cd app/web && npm run typecheck` | exit 0 |
| `cd app/web && npm run test -- --maxWorkers=1` | 30 arquivos, 414 testes |
| `cd app/web && npm run build` | build gerado; aviso conhecido de chunk grande |

## Validação em browser real

Build servido por `vite preview` em `127.0.0.1:4173`. Sessão isolada de
browser `spec0021-lab` com `agent-browser`. Não houve erros de console nem
erros de página capturados ao final da navegação.

Screenshots gravados:

- `/tmp/spec0021-lab-indice.png`: índice com relatórios reais e fixtures
  rotuladas.
- `/tmp/spec0021-lab-matriz-real.png`: matriz real com lacuna de esperado
  público visível.
- `/tmp/spec0021-lab-tentativa.png`: detalhe de tentativa real.
- `/tmp/spec0021-lab-comparacao.png`: comparação baseline/candidato.
- `/tmp/spec0021-lab-recuperacao.png`: visão da recuperação, incluindo
  evidências adicionais e limite de exactly-once.
- `/tmp/spec0021-lab-mobile-320.png`: relatório real em viewport 320x720.

Observações de browser: a navegação por hash abriu índice, relatório,
tentativa, comparação e recuperação. Em 320 px o conteúdo do laboratório
permaneceu legível sem corte horizontal na área examinada. O shell do app
tenta chamar a API inexistente no preview estático e mostra erros 502 nos
painéis laterais; esses erros não vêm do laboratório e não geraram erro de
página ou console. Eles confirmam que a superfície publicada é estática e
somente leitura.

## Cobertura RF para evidência

| RF | Evidência ou limite |
|---|---|
| RF1 | Corpus v1 com 24 casos, validador e testes; benchmark identifica corpus `2026-11-28.1`. |
| RF2 | Runner executa `executarAgente` real em PGlite/ledger/canais locais; benchmark real e smoke mock têm classificações separadas. |
| RF3 | Graders avaliam estado final, efeitos e critérios sem exigir uma única trilha de tools; testes de graders verdes. |
| RF4 | Relatório separa passe crítico, critérios totais, efeitos, eventos, tokens e latência; agregação não esconde crítico reprovado. |
| RF5 | Baseline/candidato em 3 repetições; variabilidade visível; documentação recusa alegação estatística. |
| RF6 | JSONL tem run, tentativa, evidência, resumo e erro; matriz antiga tem lacuna explícita de `esperadoPublico`; smoke corrigido prova o campo. |
| RF7 | Limites e contagem de chamadas/tokens implementados; concorrência aplicada como 1; custo fica desconhecido sem preço fonteado. |
| RF8 | Contexto estruturado implementado e medido como candidato; memória não substitui ledger. |
| RF9 | Compactação/composição integrada ao motor real; pares de tools e histórico recente cobertos por testes da frente. |
| RF10 | Resumo não cria autorização; permissões são relidas na fronteira de efeito; corpus cobre autorização/revogação. |
| RF11 | Comparação medida publicada; decisão registrada acima: truncamento segue padrão, estruturado experimental. |
| RF12 | Laboratório lista, detalha e compara relatórios reais com proveniência, denominadores e versão. |
| RF13 | Evidências separam fato físico simulado, conhecimento da contraparte e declaração. |
| RF14 | Laboratório é somente leitura; não executa benchmark nem canal real. |
| RF15 | Dois cenários de recuperação executados com Postgres e SMTP locais, `ok: true`. |
| RF16 | Evidência de aprovação/recorte existe, mas é referência parcial a testes existentes; limite declarado no relatório e na UI. |
| RF17 | Comandos testados estão neste arquivo, em `app/harness/evals/README.md` e em `app/README.md`. |
| RF18 | Auditoria read-only final registrada nesta seção com escopo, achados e HEAD; gates e browser têm comandos e resultados acima. |
