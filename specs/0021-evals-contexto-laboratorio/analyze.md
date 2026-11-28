# Analyze: Spec 0021

Data: 2026-11-28

## Consistência

- A spec exige avaliar o caminho real. O plano coloca o runner na harness, mas executa `executarAgente`, tools, store e ledger reais. Não há agente paralelo.
- A spec pede comparação justa. O plano fixa mesmo modelo, corpus e limites, com três repetições e smoke.
- A spec pede recuperação sem exactly-once SMTP. O plano demonstra intenção durável, consulta e incerteza, sem promessa impossível.
- A spec pede laboratório seguro. O plano usa arquivos estáticos e UI somente leitura.

## Riscos aceitos

- Sem credencial local, o benchmark real fica pendente. Isso não bloqueia corpus, runner, contexto, recuperação, laboratório nem testes estruturais. O relatório final precisa nomear a dependência exata.
- Compressão determinística pode reter menos nuance que um resumo generativo. Foi escolhida por preservar verbatim, fonte e referência. A decisão de ativação depende do benchmark.
- O corpus versionado contém o estado privado para execução local. O runner é responsável por nunca serializar esse estado no prompt, memória, tools ou relatório público.

## Inconsistências corrigidas

- O relatório operacional v1 não será editado de forma incompatível. O formato de evals v1 é separado e os leitores novos aceitam ambos.
- A memória não é autoridade. Ela resume conversa e referências; ledger e autorizações continuam autoritativos.
- A ativação padrão do contexto não está pré-aprovada. Depende da evidência e pode permanecer experimental.
