# Brief · costuras-harness

Base: branch `integra/forseti-costuras` no worktree indicado pelo orquestrador.
Spec: `specs/0019-costuras-operacao/spec.md`, `plan.md`, `tasks.md` e `checklist.md`.
Modelo: SWE-2.1 Max. Não troque de modelo.
Skills obrigatórias antes de implementar: typescript-clean-code, typescript-unit-testing, typescript-e2e-testing.

## Escopo

Implementar T020 a T024 dentro de `app/harness/`: domínio evolutivo, conhecimento separado do fato físico, cenários nomeados, relógio de domínio, ids por seed, adaptadores de e-mail e voz de teste, relatório exportável e integração local.

Pontos de atenção obrigatórios:
- A harness fala pelas bordas ou portas; nada de `if` de simulação no núcleo.
- Use o contrato de voz existente ou um adaptador de teste executável com o mesmo estado; declare exatamente o que foi substituído.
- Não implemente fornecedores reais de voz nem outro discador.
- Reset é namespace novo; nunca apagar ledger de negócio.
- Corrija a fixture da integração: previsão não vem de NF-e; use fonte semanticamente válida como planilha.
- Não afirme validação de LLM/voz real com stub.

## Paths que esta frente pode escrever

- `app/harness/`
- `specs/0019-costuras-operacao/brief-harness.md`

## Critérios de aceite da frente

- Cenários cooperativa, honesta sem informação/retorno prometido, silêncio/escalada, informação contraditória e entrega declarada sem comprovante existem e têm testes.
- Relatório exportável inclui runId, cenário, seed, commit, esperado, observado, evidências e rótulo sintético.
- Integração cobre previsão, promessa, timeout, não duplicação e fechamento, ou o bloqueio de contrato externo fica explícito.
- `cd app && npx tsc -p harness/tsconfig.json --noEmit` exit 0.
- `cd app && npx vitest run --config harness/vitest.config.ts` exit 0.

## Proibido

- Push, merge em `main`, force-push, rebase sobre trabalho de outra frente.
- Editar `.env*`, fontes primárias, specs entregues ou arquivos fora dos paths.
- Efeitos externos reais: ligação, mensagem, compra, deploy ou chamada real a fornecedor.
- Declarar revisão independente feita por você mesmo.
- Commit com trailers ou identidade diferente da configurada no clone.

## Execução

1. Leia constituição, AGENTS.md, STYLE.md, spec, plano, tasks e este brief antes de editar.
2. Carregue as skills listadas e diga no relatório quais usou.
3. Trabalhe no worktree da frente, em branch `wt/costuras-harness`.
4. Faça commits atômicos locais, em pt-BR, sem trailers.
5. Rode os gates possíveis dentro da sua área e cole exit codes reais.
6. Se uma escolha rotineira não estiver coberta, siga a convenção do repo e registre em "Decisões da frente" ao final deste brief.
7. Não edite arquivos de outra frente. Se faltar contrato, implemente o que depender só da sua área e reporte o contrato necessário.

## Reporte obrigatório

- Conclusão por critério, com evidência `arquivo:linha`.
- Testes rodados, comando exato e exit code real.
- O que ficou pendente e por quê.
- Lista de commits locais.
- Decisões novas da frente.

## Decisões da frente

- D-h01: os livros do dominio ficam em `harness/dominio.ts`, separados do ledger do app: `fato`, `conhecimento`, `declarado` e o quarto opcional `redespacho`. A carga evolui por eventos agendados (`agendar` + `avancar`), e o livro de conhecimento só muda por evento `informacao`: a divergencia entre o que aconteceu e o que a contraparte sabe e real, nao encenada.
- D-h02: relogio de dominio proprio (`RelogioDominio`) controla so o conteudo da contraparte. Prazo do DBOS, `DBOS.recv` e `Date.now` de infra seguem no relogio real; nenhum double de tempo toca timeout de infraestrutura.
- D-h03: ids e texto derivam de seed textual (`criarRng` mulberry32 sobre hash FNV, `GeradorIds` por namespace+escopo, `variante` por hash de seed+chave). Reset e namespace novo (workspace `sim-*` por execucao); o historico do dominio e append-only e nao tem operacao de apagar.
- D-h04: cenarios nomeados usam o nome do comportamento esperado: `cooperativa`, `retorno_prometido`, `silenciosa`, `contraditoria`, `entrega_sem_comprovante`. A decisao da persona le o estado dos livros (nao o numero da mensagem); a redacao varia por seed e por chave contextual.
- D-h05: o adaptador de voz de teste declara que substitui a API da Retell (create-phone-call), telefonia, STT/TTS e o agente de voz (LLM). Mantem reais: contrato `AdaptadorCanal`, `configWebhookRetell`, `processarWebhook`, `aoFimDaLigacaoRetell`, evidencias por hash, fila de revisao e sinais ao fluxo. O `fornecedor` do adaptador e `retell` para o handler real encontrar a tentativa.
- D-h06: a fixture da integracao nasce de `ingerir('carteira.csv')`: a `previsaoEntrega` do pedido vem de uma planilha real (fonte semanticamente valida), nao de um evento `nfe` sintetico.
- D-h07: Postgres local do repo (porta 5432) esta ocupado por outro servico sem a porta publicada para esta frente; a frente subiu um container proprio `foundry-pg-harness` em `127.0.0.1:5446` com a mesma imagem do compose (`postgres:17-alpine`) e credenciais `foundry/foundry`. A suite le `HARNESS_DATABASE_URL` (fallback `DATABASE_URL` e o padrao do repo) e cria o banco `foundry_teste_harness`; sem banco, o describe DBOS e pulado pelo mesmo padrao `skipIf` dos testes do operador.
- D-h08: doubles documentados no teste: extrator regex (substitui `chatJson`/LLM do pipeline), `resolverDkim` com chave gerada no teste (substitui DNS), `ClienteClaude` falso (substitui Anthropic na extracao da transcricao), adaptador de voz (substitui Retell e afins). Nenhum double finge validacao de LLM ou de voz real.
