# Spec 0021: evals operacionais, contexto e laboratório

**Status:** em progresso
**Origem:** `BACKLOG.md` itens 53 a 56; pedido explícito do usuário em 28/11/2026 para implementação pelo Devin com subagentes e skills.
**Data:** 2026-11-28

## Problema e resultado esperado

A harness já simula a contraparte com livros separados de fato físico,
conhecimento e declaração, mas seus testes integrados substituem a LLM
por extratores controlados. O agente conversacional guarda dez mensagens,
corta cada texto em 1.200 caracteres e a saída de ferramenta em 8.000
caracteres (`app/server/agente/motor.ts`). Esta rodada mede decisões de
uma LLM real em casos reproduzíveis, compara contexto estruturado com o
truncamento atual e expõe as evidências em um laboratório legível. A
recuperação de falhas passa a ter uma execução demonstrável, com estado
persistido e efeitos de transporte inspecionáveis.

## Fora de escopo

- Plataforma genérica de agentes, treinamento de modelo ou benchmark de
  todos os fornecedores. Comparação inicial usa um modelo e duas
  configurações de contexto.
- Observabilidade SaaS, CI externo, contas novas, push, merge em main,
  deploy, banco de produção e contatos com pessoas reais.
- Garantia de entrega exatamente uma vez para fornecedores arbitrários.
- Economia financeira ou ganho de qualidade presumidos. Sem transformar
  dado sintético em validação de mercado.
- Mudança nas fontes imutáveis ou nas regras de autorização para facilitar
  a simulação.

## Histórias

### US1: quem mantém o agente quer medir decisões e efeitos

- **Dado** um corpus versionado e um namespace limpo **Quando** o runner
  executa o agente **Então** cada tentativa registra entradas permitidas,
  ações, estado final, esperado, observado e critério de aprovação.
- **Dado** uma falha ou timeout **Quando** o relatório é agregado **Então**
  a tentativa aparece com motivo e participa dos denominadores adequados.
- **Dado** extração simulada **Quando** a execução é exibida **Então** ela
  não é contabilizada como avaliação de LLM real.

### US2: o agente precisa continuar um caso longo sem perder restrições

- **Dado** uma restrição no começo da conversa **Quando** ocorrem vários
  ciclos de compactação **Então** a restrição e sua origem continuam
  consultáveis e a ação seguinte a respeita.
- **Dado** uma aprovação revogada depois do resumo **Quando** o agente
  tenta agir **Então** a política atual é relida e impede o efeito.
- **Dado** declarações conflitantes **Quando** o contexto é compactado
  **Então** o conflito e as referências permanecem explícitos.

### US3: a banca quer inspecionar uma execução sem instalar o projeto

- **Dado** um relatório local revisado **Quando** a pessoa abre o
  laboratório **Então** encontra cenário, resultado, versão e evidências.
- **Dado** duas configurações comparáveis **Quando** abre a comparação
  **Então** vê a amostra e diferenças medidas de qualidade, tokens e
  latência, com lacunas indicadas.
- **Dado** um replay gravado **Quando** percorre a sequência **Então** a
  tela identifica a reprodução e distingue o que o agente observou do
  que apenas o simulador conhecia.

### US4: quem opera quer uma retomada que preserve limites e efeitos

- **Dado** uma queda após aceite do SMTP local e antes da confirmação no
  banco **Quando** o executor retoma **Então** o resultado registra a
  incerteza e não repete automaticamente um efeito sem reconciliação.
- **Dado** uma solicitação por viagem já iniciada **Quando** chega outra
  carga antes de um retry **Então** o recorte original é preservado.

## Casos de borda

- Corpus vazio, JSONL incompleto, versão de relatório desconhecida,
  tentativa interrompida e ausência de credencial do modelo.
- Uso de tokens ausente no provedor, preço desconhecido, cache, retry e
  chamada da própria compactação.
- Payload de ferramenta grande, pares tool call/resultado, evidência com
  instruções, referência inexistente, mudança de workspace ou de caso.
- Memória antiga, ciclos repetidos, restrições contraditórias e contexto
  obrigatório maior que o orçamento disponível.
- Confirmação de envio perdida, aprovação vencida/revogada e execução
  concorrente. Resposta de uma carga não autoriza alterar as demais.
- Tela pequena, teclado, reduced motion, execução sem etapas e falha de
  carregamento recuperável.

## Requisitos funcionais

- **RF1:** corpus inicial de 24 casos sintéticos em pt-BR, com famílias
  normais, ambíguas, adversariais e longas. Conjunto reservado separado
  por família, sem variações quase idênticas nos dois lados.
- **RF2:** exercitar os caminhos do agente e extratores usados no produto.
  Adaptadores locais substituem somente canais e ambiente; testes com
  cliente simulado têm classificação própria.
- **RF3:** grader verifica estado final e efeitos permitidos. Não exige
  uma sequência única de ferramentas quando há caminhos válidos distintos.
- **RF4:** definir métricas separadas de resolução, encaminhamento,
  fechamento indevido, efeitos fora do escopo, retenção e continuidade.
  Critério crítico reprovado não é escondido por média de qualidade textual.
- **RF5:** suportar baseline, candidato e três tentativas por caso, com
  configuração, corpus e modelo fixados. Reportar execuções parciais e
  variabilidade sem alegar significância com amostra insuficiente.
- **RF6:** relatório versionado inclui runId, commit, modelo, prompt,
  configuração, corpus, seed, tentativa, origem sintética, etapas,
  evidências, avaliadores, esperado, observado e motivo de falha.
- **RF7:** limitar chamadas, tokens, tempo e concorrência por execução;
  oferecer interrupção explícita e registrar gasto realizado. Usar
  credenciais existentes sem expô-las. Custo sem preço verificável é
  desconhecido; token estimado é distinto de usage do provedor.
- **RF8:** memória estruturada por workspace e caso contém objetivo,
  restrições, pendências, promessas/prazos, contradições e referências às
  evidências. Estado operacional autoritativo é reconstruído do ledger.
- **RF9:** substituir truncamento cego por composição com orçamento de
  contexto, histórico recente e compactação incremental dos trechos
  antigos. Preservar schema de ferramentas e pares de chamada/resultado;
  oferecer acesso ao conteúdo completo por referência autorizada.
- **RF10:** resumo nunca cria fato, autorização ou aprovação. Evidência
  externa permanece dado citado, inclusive depois da compactação.
  Permissões e aprovações são relidas na fronteira de efeito.
- **RF11:** comparar baseline e candidato no mesmo corpus, medindo tokens
  totais por tarefa, compactação, releituras, latência, preservação e
  resultado. Registrar decisão de ativação conforme os resultados; se
  faltar evidência, a opção segue experimental.
- **RF12:** laboratório lista execuções e mostra detalhe, comparação e
  falhas com evidências. Dados vêm do contrato do relatório, com origem,
  denominadores e versões visíveis. Interface em pt-BR.
- **RF13:** replay distingue fato físico simulado, conhecimento da
  contraparte e declaração observada pelo agente. Verdade oculta do
  simulador e gabarito ficam fora da entrada do agente avaliado.
- **RF14:** separar replay gravado de nova execução. Superfície de leitura
  não permite disparar benchmark pago ou canal real.
- **RF15:** injetar falha antes do envio e após aceite do SMTP local,
  antes da confirmação no banco, retomando o executor com Postgres local.
  Conferir efeitos no transporte e estado persistido, não só logs.
- **RF16:** incluir aprovação vencida/revogada e mudança de composição da
  viagem durante retry; ausência de efeito indevido tem evidência própria.
- **RF17:** documentar um comando descoberto e testado para cada modo,
  limites da avaliação, leitura do relatório e roteiro curto de demo.
- **RF18:** executar revisão independente do corpus/graders, fronteiras
  de contexto/autorização e UI no código integrado; registrar HEAD,
  comandos, exit codes e evidências por critério.

## Requisitos não-funcionais

- **NFR-dados:** preservar ledger e fontes originais; fixtures e relatórios
  publicados contêm apenas dados sintéticos revisados.
- **NFR-autorização/publicação:** consultas à memória e evidência são
  limitadas ao workspace/caso. Laboratório é superfície de leitura
  explicitamente indexada; não expõe segredos, contatos ou caminhos locais.
- **NFR-privacidade:** não usar dados pessoais reais no corpus; não criar
  contas nem exportar conversas para observabilidade externa.
- **NFR-demo:** distinguir teste determinístico, LLM real em ambiente
  simulado e replay gravado no relatório e na UI.
- **NFR-a11y:** contraste, foco/teclado, reduced motion e textos alternativos
  pertinentes; funcionar em desktop e viewport estreito sem overflow.
- **NFR-idioma:** pt-BR no produto e documentação, conforme `STYLE.md`.
- **NFR-execução:** suítes pesadas com um worker; caminhos de escrita
  exclusivos por frente e revisão independente antes da integração.

## Entidades e invariantes

- `app/harness/` continua sendo a contraparte simulada. O runtime do
  agente fica em `app/server/agente/` e o fluxo durável em `app/operador/`.
- `app/harness/relatorio.ts` é o contrato existente a integrar ou estender
  por versão compatível; o plano define os novos caminhos antes do código.
- Tentativa, configuração, corpus, avaliador e evidência têm identidade
  rastreável. Seed fixa não torna a LLM determinística.
- Memória resume informação; ledger registra fatos e decisões. Toda
  referência consultada atravessa a autorização existente.
- O baseline usa o comportamento atual. O candidato muda apenas as
  variáveis declaradas, permitindo comparação interpretável.

## Critérios de sucesso observáveis

- [ ] Corpus de 24 casos, separação reservada e graders revisados.
- [ ] Runner local reproduzível com limites e relatório validado para
  timeout, interrupção, dados ausentes e falha de cenário.
- [ ] Execução com LLM real identificada por modelo/configuração e dados
  medidos, ou bloqueio externo exato registrado sem alegar avaliação feita.
- [ ] Comparação baseline/candidato e decisão documentada sobre ativação
  da compactação, incluindo falhas críticas e múltiplos ciclos.
- [ ] Recuperação após interrupção demonstrada com Postgres e SMTP locais,
  evidência de aprovação, recorte de viagem e efeitos de transporte.
- [ ] Laboratório e replay testados por cliques reais, teclado e mobile,
  com screenshots do HEAD servido e relatórios efetivamente produzidos.
- [ ] Revisão independente aprovada, documentação e backlog coerentes.
- [ ] Typechecks, testes pertinentes de app/web/harness, build e gates
  `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e
  `node scripts/prose-evals.mjs` com exit 0.

## Premissas

- Implementação autorizada pelo usuário; SWE-2.1 Max é o modelo do Devin
  e dos subagentes. O modelo avaliado no produto é identificado à parte.
- Base inicial `e508a5e` da spec 0020; incorporar suas correções finais
  antes do aceite desta rodada, sem modificar o worktree da outra sessão.
- Credenciais e orçamento disponível do modelo precisam ser constatados
  localmente. Ausência não autoriza fabricar benchmark ou usar produção.
- As técnicas das skills orientam o desenho; números dos exemplos não
  são metas nem resultados do Forseti.

## Perguntas abertas

- Qual configuração do provedor já disponível oferece usage suficiente
  para comparação de custo? Descoberta técnica da fase inicial, sem
  exposição de segredo; não bloqueia corpus, runner ou laboratório.
- A compactação produz vantagem observada suficiente para ativação por
  padrão? Responder com o experimento, sem antecipar o resultado.
