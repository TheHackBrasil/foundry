# Spec 0019: costuras operacionais do Forseti

**Status:** aprovada
**Origem:** pedido explícito do usuário em 27/11/2026, após a demo que expôs resposta evasiva tratada como resposta útil, divergências duplicadas, entrada temporária, caso fragmentado, harness estática e documentação defasada. Reconhece também BACKLOG 50 e 51 e os P0.3/P0.7 registrados no adendo da spec 0018.
**Data:** 2026-11-27

## Problema e resultado esperado

O produto já cobra, recebe respostas, abre casos e mostra uma fila, mas as costuras não fecham: "vou verificar" encerra a cobrança, exceções equivalentes viram casos distintos, a entrada some depois da apresentação, o caso não funciona como investigação única, a harness não reproduz o operador completo e a documentação descreve um estado antigo. Quando esta spec estiver implementada, uma resposta será classificada antes de mudar o ciclo de coleta, compromissos de retorno terão vencimento acompanhado, exceções terão identidade canônica consolidada sem reescrever o ledger, a entrada será uma mesa permanente com ações reais, o caso abrirá por deep link com contexto e evidência, a harness reproduzirá cenários locais com relatório exportável e o README dirá o que realmente existe.

## Fora de escopo

- Redesign visual, novo grid, nova identidade ou motion novo.
- Ligações reais, envio real de mensagens, compra de serviços, push ou deploy.
- Implementação de fornecedores novos de voz ou outro discador.
- Entidade transportadora completa, redespacho, OCOREN e portal com login.
- Validação de LLM ou voz real. Doubles locais precisam dizer o que substituem.
- Edição de specs entregues, fontes primárias ou histórico já aplicado. Correções entram por artefato novo ou errata datada.

## Histórias

### US1: analista quer que uma resposta seja entendida antes de mudar o estado da cobrança

- **Dado** uma resposta com status explícito **Quando** ela entra pelo caminho de e-mail ou pela revisão **Então** o sistema separa recebimento, satisfação do objetivo de coleta e resolução da exceção.
- **Dado** uma resposta "vou verificar e retorno" sem prazo confiável **Quando** ela é processada **Então** a cobrança não fica respondida, a escada não trava e o prazo original continua valendo.
- **Dado** uma resposta com compromisso de retorno e prazo válido **Quando** ela é aceita conforme a política vigente **Então** o compromisso é persistido, o vencimento é acompanhado e um retorno vencido vira evento operacional.
- **Dado** uma declaração rejeitada na revisão **Quando** o operador acorda **Então** o tempo já decorrido não reinicia e o caso segue a política do canal.
- **Dado** um caso fechado **Quando** ainda existir acompanhamento pendente **Então** os passos não enviados são cancelados e nenhum contato novo sai.

### US2: analista quer uma fila de exceções que não mente

- **Dado** fontes que divergem em ordens diferentes **Quando** os documentos entram **Então** a contradição tem uma identidade canônica independente da ordem.
- **Dado** reingestão alterada ou divergência recorrente **Quando** a mesma exceção volta **Então** ela é agrupada como recorrência com evidência preservada, não como caso novo duplicado.
- **Dado** uma base com casos históricos duplicados **Quando** a projeção roda **Então** os agrupamentos aparecem consolidados sem editar nem apagar eventos anteriores.
- **Dado** a entrada e a Operação abertas na mesma sessão **Quando** os números aparecem **Então** os rótulos dizem quando medem a mesma coisa e quando medem coisas distintas.

### US3: analista quer abrir o produto e continuar o trabalho

- **Dado** uma sessão com pendências humanas, acompanhamentos do operador e mudanças recentes **Quando** a entrada abre **Então** ela mostra uma mesa permanente com esses itens e deep links reais.
- **Dado** a apresentação de stories já vista ou nunca vista **Quando** a pessoa quiser revê-la **Então** ela abre como apresentação opcional, sem esconder a mesa de trabalho.
- **Dado** falha parcial de um endpoint **Quando** a entrada renderiza **Então** o estado parcial é explícito e as partes disponíveis continuam utilizáveis.

### US4: analista quer investigar um caso sem remontar o contexto

- **Dado** um deep link de caso **Quando** a página abre **Então** o caso mostra estado, motivo, responsável, prazo quando existir, próximo passo, evidências, revisão relacionada e linha do tempo.
- **Dado** uma revisão aberta a partir do caso **Quando** o analista volta **Então** o contexto do caso é restaurado.
- **Dado** uma declaração em revisão **Quando** o analista a examina **Então** vê fonte, trecho relevante, campos atuais e propostos, e a consequência de aprovar ou descartar.
- **Dado** uma ação sem contrato real **Quando** a tela é renderizada **Então** ela não aparece como botão cenográfico.

### US5: time quer uma harness reproduzível do domínio e do operador

- **Dado** um cenário nomeado e uma seed **Quando** a harness roda **Então** a carga evolui por eventos e tempo, a contraparte usa conhecimento separado do fato físico e o relatório exporta esperado, observado, runId, seed e commit.
- **Dado** o mesmo estado de domínio **Quando** e-mail ou voz de teste o consome **Então** ambos usam o mesmo modelo de contraparte, sem implementar fornecedores reais novos.
- **Dado** um cenário de integração local **Quando** ele executa **Então** o fluxo passa por aplicação, operador, transportes, revisão e fechamento reais, com doubles apenas em fornecedores e modelos externos.
- **Dado** o reset de uma execução **Quando** outra começa **Então** um namespace novo é usado e o ledger de negócio anterior não é apagado.

### US6: time e banca querem documentação fiel ao estado entregue

- **Dado** o app/README atual **Quando** uma pessoa segue o setup **Então** os comandos existem, as variáveis estão explicadas e o exemplo reproduzível roda localmente.
- **Dado** backlog, referências 0017/0018 e status atuais **Quando** a documentação é atualizada **Então** registros históricos permanecem e correções entram como texto novo ou errata, sem reescrever artefato imutável.

## Casos de borda

- Resposta automática, bounce, fora de thread ou sem relação com a carga.
- Retorno prometido sem data, com data passada, ambígua ou inválida.
- Segunda resposta antes ou depois do prazo prometido.
- Revisão aprovada, descartada ou aprovada com campos vazios.
- Divergência entre respostas contraditórias de canais diferentes.
- Entrega declarada sem comprovante: a declaração não vira comprovante.
- Caso fechado enquanto plano, cobrança ou compromisso ainda existe.
- Workspace isolado: nenhum caso, evidência, contato ou compromisso cruza sessão.
- UI em 320 px, 768 px, 1024 px e desktop largo, com teclado, foco visível e reduced motion.
- Falha parcial de API, lista vazia, dados incompletos e SSE atrasado.

## Requisitos funcionais

### Resposta e acompanhamento

- **RF1**: Toda resposta de contraparte classificada em uma taxonomia explícita: `status_informado`, `retorno_prometido`, `pergunta_sem_informacao`, `automatica` ou `nao_relacionada`.
- **RF2**: O sistema registra separadamente recebimento da mensagem, satisfação do objetivo de coleta e resolução da exceção. Nenhum dos três é inferido só pela chegada de bytes.
- **RF3**: Resposta automática não fecha cobrança nem pausa como declaração humana. Resposta não relacionada não altera o objetivo de coleta.
- **RF4**: `retorno_prometido` com prazo válido persiste compromisso da contraparte com evidência, canal, cobrança ou tentativa e vencimento. Sem prazo válido, vale a política determinística documentada: o prazo original de cobrança e escada não muda.
- **RF5**: Retorno vencido gera evento operacional e acorda o fluxo; não cria prazo novo nem contato duplicado.
- **RF6**: Revisão rejeitada acorda o operador como resposta não utilizável e não reinicia o tempo já decorrido.
- **RF7**: Fechamento do caso cancela passos ainda não enviados e impede contatos novos para aquele caso.
- **RF8**: Criação de cobrança tem garantia no banco contra duplicidade por workspace e pedido aberto, sem depender só de check-then-insert.
- **RF9**: Resposta de e-mail em revisão pausa a escada da mesma forma que WhatsApp e ligação.

### Exceções e métricas

- **RF10**: Identidade canônica da exceção é independente da ordem das fontes: contradição usa campo, tipo e par ordenado de fontes; mudança usa campo, tipo e fonte; pendência usa motivo. Workspace e pedido fazem parte do escopo, não do texto exposto.
- **RF11**: A projeção consolida ocorrências atuais, recorrências e histórico por identidade canônica, preservando os eventos originais e distinguindo caso que exige ação de caso apenas histórico.
- **RF12**: Ingestão nova não abre duplicata para a mesma exceção canônica ativa. Recorrência após resolução reabre o caso principal ou registra ciclo novo conforme a projeção documentada, com evento compensatório append-only.
- **RF13**: Contagens de entrada, Operação e métricas usam a mesma projeção consolidada quando dizem "casos" ou "exceções". Quando um número medir outra coisa, o rótulo precisa dizer isso.
- **RF14**: O caso principal agrega evidências e recorrências, com dono, prazo quando existir e próximo passo calculado dos dados reais.

### Entrada e caso

- **RF15**: A entrada inicial é uma mesa permanente com decisões humanas, acompanhamentos do operador e mudanças relevantes. Stories continuam disponíveis como apresentação opcional e reentrável.
- **RF16**: Todo item acionável da entrada aponta para deep link específico de caso, aprovação, revisão ou evidência. Nenhum link genérico leva ao pedido quando existe alvo mais preciso.
- **RF17**: A entrada usa um período verdadeiro e explícito, como "últimas 24 horas", ou um marcador persistido de última visita. Texto ambíguo sem marcador não vale.
- **RF18**: A entrada cobre carga, vazio, erro e dados parciais, sem inventar métricas.
- **RF19**: A página de caso aceita deep link estável por id de caso, sem token de parceiro, segredo ou credencial na URL.
- **RF20**: A página de caso apresenta resumo persistente de estado, motivo, responsável, prazo quando existir e próxima ação; a navegação entre pedido, evidência, revisão e operador preserva o contexto do caso.
- **RF21**: A revisão aberta pelo caso mostra a declaração correta, fonte, trecho relevante, campos atuais e propostos e a consequência da aprovação. Voltar restaura o caso.
- **RF22**: A UI só oferece aceitar, corrigir ou descartar quando o contrato do servidor executa essa ação de verdade.

### Harness e integração

- **RF23**: A harness modela carga por eventos e tempo, com pelo menos três livros separados: fato físico, conhecimento informado à contraparte e declaração repassada. Quando houver redespacho simulado, o quarto livro é explícito.
- **RF24**: O mesmo estado de contraparte serve adaptadores de e-mail e de voz de teste. O adaptador de voz usa o contrato existente ou declara exatamente o que substitui.
- **RF25**: Relógio de domínio e gerador de IDs são controlados por seed e não contaminam timeout monotônico de infraestrutura. Reset usa namespace novo e nunca apaga ledger de negócio.
- **RF26**: Existem cenários nomeados para cooperativa, honesta sem informação com retorno prometido, silêncio com escalada, informação contraditória e entrega declarada sem comprovante.
- **RF27**: O relatório exportável contém runId, cenário, seed, commit, esperado, observado, evidências e rótulo explícito de dados sintéticos. Nada é ancorado como dado real.
- **RF28**: O teste de integração corrige a fonte da previsão para uma fonte semanticamente válida e executa o caminho aplicação, operador, transporte, revisão e fechamento. Doubles ficam documentados no próprio teste.
- **RF29**: O cenário verifica previsão, promessa de retorno, timeout, não duplicação e fechamento correto, sem afirmar validação de LLM ou voz real.

### Documentação

- **RF30**: `app/README.md` descreve setup real, comandos executados, variáveis novas, canais disponíveis, exemplo reproduzível, diferença operador/harness e limites restantes.
- **RF31**: Backlog e status ficam reconciliados com evidências reais. Referências equivocadas a 0017 no material do harness são esclarecidas como 0018 onde a edição for permitida.
- **RF32**: A documentação nova é curta e não cria coleção redundante de documentos.

## Requisitos não-funcionais

- **NFR-dados:** ledger append-only intacto. Nada de UPDATE, DELETE ou TRUNCATE em `events`. Histórico duplicado é consolidado por projeção ou compensado por eventos novos. Fontes primárias de `.specify/immutable.txt` não são tocadas.
- **NFR-autorização/publicação:** isolamento por workspace na camada de dados. Deep links não carregam token, segredo, credencial, conteúdo de evidência nem PII de outra sessão.
- **NFR-privacidade:** nenhuma pessoa nova é nomeada. Dados de teste são sintéticos.
- **NFR-demo:** cenários, relatórios e mensagens da harness carregam rótulo de simulação ou dado sintético.
- **NFR-a11y:** contraste, foco visível, navegação por teclado, reduced motion e alt text conforme A6. Sem autoplay quando reduced motion estiver ativo.
- **NFR-idioma:** produto e documentação em pt-BR; identificadores técnicos em inglês conforme o repo.
- **NFR-operação:** efeitos externos reais permanecem proibidos nos testes. SMTP, IMAP, voz e LLM externos ficam em doubles locais ou fora da execução.

## Entidades e invariantes

- `events` segue append-only por workspace, pedido e sequência.
- `review_queue` continua sendo a fronteira de declaração sem assinatura.
- Cobrança aberta é única por workspace e pedido após a migração de schema desta spec.
- Resposta útil não é sinônimo de exceção resolvida. O motor determinístico continua fechando casos só pelas regras documentadas.
- Caso canônico é projeção ou compensação append-only, nunca reescrita do passado.
- O modelo não decide fatos. Extração por LLM só propõe campos; validação, reconciliação e aprovação seguem os contratos determinísticos e humanos vigentes.
- A harness não altera o núcleo com `if` de simulação. Ela fala pelas bordas ou por portas explícitas.

## Critérios de sucesso observáveis

- [ ] Testes de servidor e shared cobrem resposta útil, insuficiente, retorno prometido, retorno vencido, revisão rejeitada, resposta tardia, cancelamento por caso fechado e corrida de cobrança.
- [ ] Testes provam par de fontes invertido e reingestão alterada sem duplicar exceção canônica, além de consolidação de histórico existente.
- [ ] Harness tem cenários nomeados, relatório exportável e integração local do operador com exit 0.
- [ ] Entrada e caso têm testes web para deep links, estados parciais, navegação de contexto e próximo passo.
- [ ] `npm test` em `app/`, suíte da harness, typechecks e build passam com exit codes reais.
- [ ] `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` passam com exit 0.
- [ ] Inspeção em browser desktop e mobile confirma foco, teclado, contraste básico e reduced motion, com dados sintéticos locais.

## Premissas

- O pedido do usuário em 27/11 aprova a direção de produto desta spec.
- Postgres local e PGlite seguem disponíveis para testes; DBOS depende de Postgres real quando o teste cruza workflows.
- Nenhuma credencial nova será criada. Ausência de LLM, SMTP real ou voz real degrada para doubles declarados.
- A documentação pública do repo continua tratada como pública.

## Perguntas abertas

Nenhuma. Escolhas rotineiras serão resolvidas pelo repositório, como autorizado.
