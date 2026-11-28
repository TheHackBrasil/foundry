# Evals operacionais do agente (spec 0021)

Runner local que executa o agente real (`executarAgente` de
`app/server/agente/motor.ts`) sobre cenarios sinteticos montados pelo
caminho real do produto: PGlite isolado por tentativa, ledger append-only,
propagacao pelo mandato deterministico e canais de negocio substituidos por
servidor loopback que captura os POSTs. Nao existe agente paralelo.

## Comandos testados (da pasta `app/`)

```bash
# valida e reescreve o artefato corpus.v1.json (exit 0)
npx tsx harness/evals/cli.ts corpus

# smoke estrutural com LLM de mentira, rotulado estrutural_mock (exit 0)
# NAO e benchmark: mede o pipeline, nao o modelo
npx tsx harness/evals/cli.ts smoke --max-casos 2 --saida /tmp/evals-smoke.jsonl

# benchmark real: exige LLM_API_URL e LLM_API_KEY no ambiente ou em .env
# sem credencial, falha cedo (exit 1) e grava relatorio de indisponibilidade
npx tsx harness/evals/cli.ts matriz

# testes da frente
npx vitest run --config harness/evals/vitest.config.ts --maxWorkers=1

# typecheck da frente (o tsconfig raiz do app nao cobre harness/)
npx tsc --noEmit -p harness/evals/tsconfig.json
```

Opcoes da CLI: `--casos id1,id2`, `--repeticoes N` (padrao 3 na matriz, 1
no smoke), `--max-casos N`, `--saida caminho.jsonl`, `--max-chamadas N`,
`--max-duracao-tentativa MS`, `--max-duracao-run MS`, `--configuracoes
truncamento,estruturado`.

## Leitura do relatorio

JSONL em `forseti-evals-relatorio@1`, uma linha por fato: `run` (inicio e
fim, modelo de produto separado do modelo SWE de desenvolvimento, hashes de
corpus e prompt, limites, repeticoes), `tentativa` (caso, configuracao,
repeticao, texto final, tools, eventos, efeitos, tokens, status, criterios,
compactacao), `evidencia` (trechos classificados replayaveis), `resumo`
(denominadores por configuracao, familia e split) e `erro` (estrutural:
limite, credencial ausente, vazamento de oracle). Custo sem preco fonteado
e datado sai como `custoDesconhecido: true`, nunca zero.

Tres classificacoes possiveis: `benchmark_real` (LLM real configurada),
`estrutural_mock` (cliente de mentira, mede so o pipeline) e
`indisponibilidade` (benchmark bloqueado com motivo exato). Apenas a
primeira mede decisoes de modelo.

## Limites da avaliacao

- O corpus e sintético por desenho (A5/A7): nada aqui valida mercado nem
  operacao real.
- Tokens e custo dependem de `usage` reportado pelo provedor; sem usage, os
  campos ficam nulos e o limite de tokens nao endurece.
- A redacao de mensagem de notificacao (textoParaTarefa em nvoip.ts) chama
  chatJson fora do loop do agente. A medicao cobre: tokens e contagem saem
  em chamadasLlmInternas/tokensInternos* e entram no custo. O que nao cobre
  e o endurecimento de limite: maxChamadasLlm so barra o loop do agente,
  porque a chamada interna pertence ao produto e o runner nao a interrompe.
- A concorrencia e declarada e aplicada como 1: a env de canal e global de
  processo e a atribuicao de efeitos depende de uma tentativa ativa por vez.
- Tres repeticoes por caso/configuracao mostram variabilidade, mas a
  amostra nao sustenta alegacao estatistica (RF5).
- O estadoPrivado (oracle) existe no corpus para execucao local e nunca
  entra em prompt, tools, memoria ou relatorio; a varredura de execucao
  acusa vazamento como erro estrutural.
