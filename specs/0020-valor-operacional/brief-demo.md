# Brief · valor-demo

Escopo: implementar a fundação de demonstração isolada da spec 0020 em `app/harness/`: adaptadores explícitos, cenário interativo, eventos sintéticos rotulados, relógio acelerado visível quando usado, testes de isolamento e suporte ao primeiro uso real.

Paths que esta frente pode escrever:

- `app/harness/`
- `specs/0020-valor-operacional/brief-demo.md`

Base: branch criada a partir do commit da spec 0020 na linha `integra/forseti-valor`.

Proibido: merge em `main`, push, editar fora dos paths, editar imutáveis, criar `.env*`, commitar segredo, contato externo, envio real, discagem real, expor SMTP/certificados/infra de teste como superfície pública, usar banco de produção ou colocar `if` de simulação no domínio fora da harness.

Skills a carregar antes de implementar: `typescript-clean-code`, `playwright-best-practices` para verificação orientada a fluxo quando aplicável, `antislop`, `humanizer` para texto em markdown. Se alguma não se aplicar, registre o motivo.

Modelo: SWE-2.1 Max. Se a API nativa não permitir confirmar o modelo, registre que herdou o modelo da sessão e não troque.

## Entregas obrigatórias

1. Adaptadores de demonstração explícitos nas bordas, reutilizando o modelo de contraparte e os cenários existentes.
2. Cenário interativo que cubra cobrança, resposta insuficiente, retorno prometido, revisão e conclusão.
3. Namespace de demonstração isolado, resetável e claramente rotulado como sintético. Operação real não é contaminada.
4. Relógio acelerado somente com indicação explícita; nunca apresentar como tempo real medido.
5. Testes de isolamento, reset, não duplicação e composição de métricas de demonstração separadas das reais.
6. Insumos de primeiro uso real: documentos sintéticos locais, ambiguidades revisáveis e caminho até a primeira exceção, sem exigir contato pessoal do visitante.
7. Relatório claro dos limites: nada de fornecedor real, LLM real, voz real, SMTP externo ou telefonia.

## Coordenação

A frente `valor-dominio` é dona de `app/server/` e dos contratos de API. Não edite esses arquivos. Se a demo precisar de contrato novo, descreva a necessidade no relatório e implemente em harness apenas a parte que depende de portas/adapters já existentes ou de uma interface explícita local. A integração costura o contrato depois.

## Gates da frente

- `cd app && npx vitest run --config harness/vitest.config.ts --maxWorkers=1` exit 0, ou relatório preciso de limitação ambiental com evidência.
- Se Postgres local estiver indisponível, rodar variante PGlite existente e registrar o limite sem declarar equivalência.
- `node scripts/repo-guard.mjs` exit 0 na raiz antes de devolver.

## Reporte

Concluir com evidência `arquivo:linha`, comandos e exit codes reais, cenários cobertos, limitações e decisões. Não apresentar simulação como medição real.

## Decisões da frente

