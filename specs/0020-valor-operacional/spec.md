# Spec 0020: valor operacional e experiência Forseti

**Status:** aprovada
**Origem:** pedido do usuário em 27/11, relatado em `/tmp/foundry-devin-valor-brief.md`, e direção externa em `/tmp/foundry-devin-valor-direcao.md`
**Data:** 2026-11-27

## Problema e resultado esperado

O Forseti já detecta divergências, cobra contrapartes e guarda evidências, mas a operação ainda exige que a pessoa monte a fila, interprete o risco, reabra o contexto do caso e reconstrua a prova. Quando esta spec estiver implementada, a entrada mostrará o trabalho por prioridade real, o caso explicará problema, prazo, responsável, evidência e próxima decisão, as transportadoras e viagens terão identidade operacional, o dossiê será legível e compartilhável com segurança, a demonstração poderá ser experimentada sem efeito externo e os resultados exibirão só o que puder ser auditado nos eventos.

## Fora de escopo

- Push, deploy, compra de serviço, contato com pessoas reais, clientes, mentores ou fornecedores.
- Envio real de e-mail, WhatsApp, ligação ou qualquer efeito externo nesta rodada.
- Redesenho decorativo da identidade, troca de paleta ou abandono do grid da torre.
- Engine genérica de regras, scoring opaco, aprendizado sem evidência ou telemetry externa.
- Novo sistema de autenticação. Compartilhamento usa credencial restrita e escopo explícito.
- Edição de artefatos imutáveis, specs entregues, eventos históricos ou releases publicados.
- Promessa de economia de tempo ou dinheiro sem baseline medido.
- Tratar as sete entregas como backlog indefinido: cada uma tem critério, implementação e verificação nesta spec.

## Histórias

### US1: analista quer abrir a entrada e agir pela prioridade certa

- **Dado** casos com prazo vencido, prazo próximo, janela operacional e decisão humana pendente **Quando** a entrada abre **Então** uma fila dominante ordena o trabalho por regra determinística e explica o motivo da posição.
- **Dado** um item da fila **Quando** o analista o lê **Então** vê identificador operacional legível, empresa ou destino quando existirem, problema, prazo, responsável, o que já foi feito e a ação específica seguinte.
- **Dado** uma falha repetida de configuração, como SMTP ausente **Quando** ela afeta vários pedidos **Então** aparece uma vez como aviso consolidado com destino real de correção.
- **Dado** carregamento, erro parcial, lista vazia ou SSE atrasado **Quando** a entrada renderiza **Então** cada estado fica explícito sem bloquear as fontes que responderam.

### US2: analista quer entender consequência e conduzir a decisão entre setores

- **Dado** uma divergência documental **Quando** o caso abre **Então** ele explica impacto demonstrável, quem age, antes de qual prazo e quais dados são fato físico, declaração ou política.
- **Dado** campos operacionais ausentes **Quando** o sistema não tem fonte válida **Então** eles aparecem como desconhecidos e podem ser confirmados por humano, nunca inventados.
- **Dado** uma decisão humana fundamentada **Quando** ela é registrada **Então** o sistema cria ações ou tarefas por setor, guarda autor, motivo, evidência e prazo, e usa os canais existentes com aprovação quando houver envio.
- **Dado** uma entrega declarada sem comprovante **Quando** a decisão é registrada **Então** a pendência física não é encerrada indevidamente.

### US3: analista quer o caso como superfície principal de navegação

- **Dado** um deep link de caso no desktop **Quando** a página abre **Então** fila e detalhe convivem, com problema, prazo, responsável, próxima decisão, evidência, operador e histórico nessa ordem de leitura.
- **Dado** o mesmo deep link no mobile **Quando** a página abre **Então** o detalhe é a tela principal, com Voltar à fila, foco e scroll corretos, sem empilhar a fila inteira antes.
- **Dado** navegação entre caso, revisão, evidência e volta **Quando** o histórico do browser é usado **Então** o contexto anterior é preservado.
- **Dado** a navegação principal **Quando** a pessoa procura uma tarefa **Então** encontra Visão geral, Casos, Pedidos e Parceiros; configuração fica em superfície secundária.

### US4: analista quer compartilhar um dossiê legível sem entregar poder de escrita

- **Dado** um caso com trilha e comprovante **Quando** o analista abre o dossiê **Então** vê problema, declarações com fonte e hora, decisões com autor, pendências e documentos ou trechos pertinentes.
- **Dado** identificadores técnicos, hashes e âncoras **Quando** o dossiê é lido por humano **Então** eles ficam em Verificar integridade, sem ocupar a narrativa principal.
- **Dado** uma ação explícita de compartilhar **Quando** o link é criado **Então** ele é somente leitura, tem escopo mínimo e não permite contestar, aprovar ou escrever no caso.
- **Dado** dados privados ou desnecessários **Quando** o dossiê é compartilhado **Então** eles não saem do workspace por padrão.

### US5: operador comercial quer tratar transportadora e viagem como entidades reais

- **Dado** duas transportadoras no mesmo workspace **Quando** contatos são cadastrados **Então** um contato não sobrescreve o outro nem recebe cobrança do pedido errado.
- **Dado** um CT-e com CNPJ válido da transportadora **Quando** o documento é processado **Então** o sistema usa esse identificador como candidato forte e pede confirmação quando houver ambiguidade.
- **Dado** várias cargas da mesma viagem ou romaneio **Quando** o operador solicita posição **Então** uma solicitação agrupa o recorte correto sem misturar destinatários, workspaces, autorizações ou respostas.
- **Dado** uma resposta ambígua da transportadora **Quando** o casamento por referência não é forte **Então** ela vai para revisão em vez de ser aplicada indiscriminadamente.

### US6: visitante quer experimentar o caso e primeiro uso sem efeito externo

- **Dado** um exemplo com o convite Experimentar este caso **Quando** o visitante aceita **Então** nasce um cenário sintético isolado por namespace de demonstração, rotulado e resetável.
- **Dado** o cenário em andamento **Quando** o visitante executa a próxima ação **Então** ele acompanha cobrança, resposta insuficiente, retorno prometido, revisão e conclusão, entendendo o resultado de cada passo.
- **Dado** relógio acelerado na demonstração **Quando** ele é usado **Então** a aceleração fica visível e nunca é apresentada como tempo real medido.
- **Dado** um primeiro uso real **Quando** a pessoa envia documentos **Então** ela confere o pedido identificado, associa transportadora e contato, resolve ambiguidades e chega à primeira exceção sem estudar a arquitetura.

### US7: time quer resultados auditáveis e custo honesto

- **Dado** resultados operacionais **Quando** a visão é aberta **Então** contatos executados, respostas úteis, retornos vencidos, tempo até informação válida, casos concluídos e intervenções humanas são ligados aos casos e eventos que os compõem.
- **Dado** uma métrica **Quando** ela é exibida **Então** unidade, janela, denominador, workspace e separação entre demonstração e operação real são explícitos.
- **Dado** uma estimativa de custo sem fonte operacional **Quando** a hierarquia principal renderiza **Então** ela não aparece como impacto real; simulação só existe como ferramenta secundária rotulada.
- **Dado** retries de contato **Quando** o resultado é calculado **Então** eles não contam como trabalho distinto nem inflam economia.

## Casos de borda

- Prazo vencido, prazo ausente, janela operacional desconhecida, responsável ausente e dados contraditórios.
- Configuração ausente repetida por pedido e indisponibilidade parcial de APIs.
- Campo extraído semanticamente inválido, ambíguo ou sem fonte.
- Decisão humana contraditória com pendência física ainda aberta.
- Dois parceiros de transporte com nomes parecidos ou contatos diferentes no mesmo workspace.
- CT-e sem CNPJ válido, CNPJ repetido em contextos diferentes e resposta sem referência forte.
- Mesma viagem com cargas de destinatários diferentes e respostas que não se aplicam a todas as notas.
- Link de leitura usado em tentativa de escrita, contestação ou acesso a outro workspace.
- Reset de namespace de demonstração e coexistência com operação real.
- SSE atrasado, erro parcial, lista vazia, mobile em 320 px e navegação por teclado.
- Custos duplicados, valor de pedido tratado como prejuízo e métricas sem denominador.

## Requisitos funcionais

### Entrada orientada a prioridade

- **RF1**: A entrada substitui três colunas de mesmo peso por fila de trabalho dominante, com acompanhamento e atividade em superfícies secundárias.
- **RF2**: A prioridade é determinística e documentada, combinando prazo vencido ou próximo, janela operacional e necessidade de decisão humana. Campo ausente é desconhecido e não gera urgência inventada.
- **RF3**: Cada item da fila mostra identificador operacional legível, empresa ou destino quando existirem, problema, prazo, responsável, última ação conhecida e CTA específica. Chave fiscal completa fica no detalhe ou em ação de copiar.
- **RF4**: Falha repetida de configuração por pedido vira aviso consolidado com destino real para correção e não ocupa várias posições da fila como decisões distintas.
- **RF5**: Entrada cobre carregamento, vazio, erro parcial e atualização SSE sem apagar dados já disponíveis. Histórico e contadores não dominam a ação.

### Consequência e ciclo de decisão

- **RF6**: Caso e pedido carregam dados operacionais mínimos com fonte e autoria: janela de recebimento, responsável, prazo de resposta e tolerância quando houver regra configurada.
- **RF7**: Dado extraído só entra quando semanticamente válido; dado ausente ou ambíguo fica desconhecido ou vai para confirmação humana.
- **RF8**: A divergência explica impacto demonstrável, quem age e antes de qual prazo. Informação e política ficam separadas de fato físico.
- **RF9**: O ciclo registra decisão humana fundamentada com tipos mínimos: confirmação de campo, pedido de correção, solicitação de comprovante e encaminhamento ao responsável.
- **RF10**: A decisão pode gerar ações e tarefas por setor, com autor, motivo, prazo, estado, evidência e confirmação de ciência ou conclusão.
- **RF11**: Avisos usam canais existentes e política de aprovação. O agente nunca assume compromisso pelo usuário nem substitui aprovação humana.
- **RF12**: O domínio, os eventos e os contratos existentes são reutilizados; não é criado workflow paralelo desconectado do caso.
- **RF13**: Pelo menos um teste de divergência documental e um de entrega declarada sem comprovante provam que decisão não encerra pendência física indevidamente.

### Caso e navegação

- **RF14**: Desktop apresenta fila e detalhe, com hierarquia de leitura: problema, prazo, responsável, próxima decisão, evidência, operador e histórico.
- **RF15**: Indicadores gerenciais ficam em resumo recolhível ou visão geral, não em sete blocos acima do caso.
- **RF16**: Deep link mobile abre detalhe como tela principal, com Voltar à fila, foco, scroll e histórico do browser corretos.
- **RF17**: Contexto de caso e revisão é preservado ao ir e voltar; rotas antigas continuam como aliases quando necessário.
- **RF18**: Navegação principal é orientada a tarefas: Visão geral, Casos, Pedidos e Parceiros. Configuração fica secundária. A ambiguidade Torre operacional e Operação é removida da copy principal.
- **RF19**: Assistente contextual no caso ou pedido recebe alvo predefinido e contexto, sem exigir que a pessoa recontenha a história. A página completa do assistente permanece acessível.
- **RF20**: Copy principal remove seed, ledger e ocorrências registradas como termos de usuário, sem esconder estado real nem origem sintética.
- **RF21**: Drawer de revisão mostra declaração correta, valores, evidência e efeito da ação.
- **RF22**: A11y, responsividade e reduced motion são verificados em fluxo real, não só em captura estática.

### Dossiê e compartilhamento

- **RF23**: O dossiê resume caso ou pedido em linguagem humana: problema, declarações com fonte e hora, decisões com autor, pendências e documentos ou trechos pertinentes.
- **RF24**: O dossiê tem visualização adequada para compartilhamento por ação explícita e exportação ou impressão em PDF pelo browser quando tecnicamente suficiente, sem fornecedor novo desnecessário.
- **RF25**: Identificadores técnicos, hashes e âncoras ficam na área Verificar integridade. A narrativa separa declarado, confirmado e comprovado.
- **RF26**: Compartilhamento respeita fronteira de dados, escopo e permissão. Credencial de leitura não pode contestar, aprovar ou escrever. Evidências privadas ficam restritas ao workspace.
- **RF27**: O conteúdo compartilhável é mínimo e não publica e-mail, telefone, áudio, transcrição ou segredos por padrão.
- **RF28**: Testes provam isolamento de workspace e impossibilidade de escrita com a credencial de compartilhamento.

### Transportadora e viagem

- **RF29**: Transportadora é entidade estável por workspace, com identificadores, contatos e canais próprios. Duas transportadoras não colidem na agenda.
- **RF30**: Pedidos podem ser associados a transportadora e agrupados por viagem ou romaneio, com validação no servidor e edição pela UI.
- **RF31**: CNPJ ou identificador de documento válido pode ser aproveitado como evidência. Nome parecido não basta para inferir identidade; ambiguidade exige confirmação.
- **RF32**: Página Parceiros mostra contatos, pedidos, compromissos vencidos e abertos, histórico relevante e links de ação.
- **RF33**: Solicitação de posição por viagem pode cobrir várias cargas do mesmo recorte sem misturar destinatários, empresas, workspaces ou autorizações.
- **RF34**: Resposta com referência forte casa com a carga certa; resposta ambígua vai para revisão e não é aplicada indiscriminadamente.
- **RF35**: Testes cobrem não duplicação de transportadoras e correlação entre cargas da mesma viagem.
- **RF36**: Histórico de cumprimento de promessas deriva de eventos. Não há scoring opaco nem aprendizado sem evidência.

### Demonstração e primeiro uso

- **RF37**: Exemplos têm ação Experimentar este caso, que cria cenário sintético isolado por sessão ou namespace de demonstração, editável e resetável.
- **RF38**: A demonstração acompanha cobrança, resposta insuficiente, retorno prometido, revisão e conclusão. O visitante pode executar a próxima ação e entender o resultado.
- **RF39**: A harness usa adaptadores de demonstração explícitos nas bordas. Não há `if` de simulação espalhado no domínio.
- **RF40**: A fronteira da demonstração não expõe servidor SMTP arbitrário, certificados, discagem real, fornecedor real ou infraestrutura de teste. Eventos sintéticos são rotulados.
- **RF41**: Demonstração é isolada de operador de produção, tem quota e reset por namespace. Relógio acelerado, quando usado, fica visível.
- **RF42**: Primeiro uso real permite enviar documentos, conferir pedido identificado, associar transportadora e contato, revisar ambiguidades e chegar à primeira exceção em fluxo curto.
- **RF43**: O visitante da demonstração não precisa fornecer contato pessoal.
- **RF44**: Existe roteiro curto de teste de usabilidade para analista resolver caso sem tutorial, com instrumentação local e sem inventar validação com usuário real.

### Resultados e custo honesto

- **RF45**: O custo padrão de R$800 por exceção sai da hierarquia principal. Estimativa sem dados não é impacto real. Simulação só permanece como ferramenta secundária claramente rotulada.
- **RF46**: Custo operacional exibido precisa ser cadastrado ou fonteado a regra com escopo adequado, sem multiplicar valor de pedido como prejuízo nem somar duplicatas.
- **RF47**: Resultados auditáveis incluem contatos executados automaticamente sem contar retries como trabalho distinto, respostas úteis, retornos vencidos acompanhados, tempo até informação válida, casos concluídos e intervenções humanas.
- **RF48**: Toda métrica define unidade, janela, denominador, filtro de workspace e separação entre demonstração e operação real, com drill-down aos casos e eventos que a compõem.
- **RF49**: Caso encerrado não é chamado de atraso resolvido quando isso não for verdade.
- **RF50**: Eventos necessários ao replay são registrados de forma consistente. Não há telemetry externa.

## Requisitos não-funcionais

- **NFR-dados:** eventos seguem append-only. Mudanças de schema são aditivas e locais. Nada de UPDATE, DELETE ou TRUNCATE no histórico. Fontes primárias e artefatos imutáveis não são tocados.
- **NFR-autorização/publicação:** autorização e isolamento por workspace são verificados na camada de dados ou no contrato de servidor equivalente. Links não carregam segredo além da credencial restrita necessária nem permitem poder maior que o escopo exibido.
- **NFR-privacidade:** dados de teste e demonstração são sintéticos. Nenhuma pessoa real nova é nomeada nem contatada. Dados pessoais não entram no compartilhamento por padrão.
- **NFR-demo:** cenários e resultados de demonstração carregam rótulo explícito de dado sintético e nunca se apresentam como medição real.
- **NFR-a11y:** contraste, foco visível, navegação por teclado, reduced motion e alt text seguem A6. Interações críticas precisam ser concluídas por teclado.
- **NFR-idioma:** produto e documentação em pt-BR. Identificadores técnicos seguem a convenção do repo.
- **NFR-operação:** efeitos externos reais ficam proibidos nesta rodada. Canais reais podem ser construídos atrás de outbox, aprovação ou adaptadores locais, sem envio.
- **NFR-performance:** suites pesadas rodam em sequência com `--maxWorkers=1` quando houver contenção. Não há regressão funcional do grid da torre.

## Entidades e invariantes

- `events` permanece append-only e é a fonte de replay dos resultados.
- Workspace é fronteira obrigatória de casos, evidências, contatos, transportadoras, viagens, métricas e compartilhamento.
- Declarado, confirmado e comprovado são estados distintos. Integridade de hash não significa veracidade.
- Decisão humana não cria fato físico nem comprovante; ela registra escolha, motivo e consequência operacional.
- Transportadora não é inferida por nome parecido. Identidade forte usa identificador documental válido ou confirmação humana.
- Relógio de demonstração não contamina tempo real medido. Métricas reais excluem namespaces sintéticos.
- A agenda existente não pode fazer duas transportadoras sobrescreverem contatos uma da outra.
- Chave fiscal completa permanece disponível em detalhe ou cópia, sem dominar a fila.

## Critérios de sucesso observáveis

- [ ] Entrada mostra fila dominante com motivo explícito de prioridade, CTA específica e aviso consolidado de configuração; testes cobrem vazio, erro parcial e SSE.
- [ ] Caso no desktop e mobile mostra problema, prazo, responsável, próxima decisão, evidência, operador e histórico com navegação real por browser e teclado.
- [ ] Pelo menos um caso de divergência documental e um de entrega declarada sem comprovante passam por decisão humana e provam o ciclo completo em testes.
- [ ] Dossiê legível abre, imprime pelo browser e compartilha por credencial somente leitura; teste de escrita com essa credencial falha.
- [ ] Duas transportadoras no mesmo workspace mantêm contatos separados; cargas de uma viagem podem ser agrupadas sem misturar workspaces ou destinatários.
- [ ] Demonstração isolada executa cobrança, resposta insuficiente, retorno prometido, revisão e conclusão sem fornecedor real, com rótulo sintético e reset por namespace.
- [ ] Primeiro uso real percorre upload, pedido, transportadora, contato e primeira exceção em fluxo curto, com dados locais.
- [ ] Resultados auditáveis têm drill-down para casos e eventos, separam demonstração de real e removem custo padrão da hierarquia principal.
- [ ] `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` passam com exit 0.
- [ ] Suíte app, suíte harness, testes DBOS com Postgres local, typechecks, testes web e build passam com exit 0 no HEAD integrado.
- [ ] Browser desktop e mobile verifica fluxos clicando: primeira experiência da demo, decisão do caso, revisão e voltar, parceiro e agrupamento, dossiê e drill-down de resultado.
- [ ] Revisão independente de código/dados e revisão independente visual/tarefas não têm achado bloqueante aberto.

## Premissas

- O pedido do usuário em 27/11 aprova a direção de produto desta spec e autoriza implementação local completa.
- A base `integra/forseti-costuras` em `a48fb3a` é a referência preservada. A entrega sai em `integra/forseti-valor`, sem alterar `main` nem fazer push.
- Postgres local existe, mas instâncias e portas precisam ser confirmadas antes de uso. Banco de negócio não é reutilizado para testes destrutivos.
- Nenhuma credencial nova será criada. Ausência de SMTP, voz ou LLM real degrada para adaptadores locais declarados.
- O conteúdo do repositório continua tratado como público.

## Perguntas abertas

Nenhuma. Escolhas rotineiras serão resolvidas pelo repositório, como autorizado.
