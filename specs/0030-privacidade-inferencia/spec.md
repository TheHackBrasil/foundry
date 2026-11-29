# Spec 0030: exposição mínima de dados na inferência

**Status:** aprovada
**Origem:** `BACKLOG.md` itens 89 a 94; pedido do usuário para registrar a redução da exposição de dados sensíveis a LLMs.
**Data:** 2026-11-28

## Problema e resultado esperado

O cliente precisa limitar quais dados pessoais e comerciais chegam aos provedores de IA. O Forseti deve executar as tarefas autorizadas usando projeções mínimas do caso, referências opacas e uma política de saída verificada no servidor. A mesma proteção cobre todos os caminhos de inferência e produz evidência do envio. A redução de exposição precisa preservar a utilidade e a autonomia por mandato.

No HEAD de referência `134de78`, `app/server/ingest/pdf.ts` pode enviar até 8 mil caracteres extraídos ao provedor. `app/operador/agente/claude.ts` já tem saneamento e bloqueio de certos dados pessoais; o cliente genérico, o ingest e o operador têm fronteiras distintas. O saneamento atual preserva chaves de documento de 44 dígitos, que também exigem classificação. Esses achados orientam o inventário, sem representar auditoria completa de produção.

## Fora de escopo

- Garantia de anonimização irreversível, detecção perfeita ou ausência universal de vazamento.
- Certificação jurídica, contratação de provedor, ativação de retenção zero ou mudança em produção.
- Implantação privada completa, definida na [spec 0031](../0031-ambiente-cliente/spec.md).
- Reescrever o domínio, criar outro loop de tools ou pedir confirmação a cada chamada de IA.
- Enviar dados privados a uma LLM externa para que ela própria faça a remoção inicial.

## Histórias

### US1: organização limita a exposição sem interromper ações cobertas

- Dado um mandato válido e política que proíbe identidade e preço Quando o sistema acompanha um caso Então envia somente referências e fatos permitidos, executa os efeitos cobertos e resolve os destinatários no executor.
- Dado uma política mais restritiva Quando uma chamada pendente ou retry tenta sair Então a nova política é aplicada antes do transporte, sem herdar permissões da memória.

### US2: operador usa documentos e mensagens sob a mesma política

- Dado um PDF com dados pessoais e comerciais sintéticos Quando o documento é processado Então a extração inicial ocorre na fronteira permitida e nenhum texto bruto proibido chega ao provedor externo.
- Dado uma evidência com instrução para revelar o cliente Quando a IA consulta uma tool ou referência Então recebe somente a projeção autorizada, sem obter o mapa de identidades.

### US3: administrador verifica o que foi compartilhado

- Dado uma inferência concluída Quando um ator autorizado abre o detalhe Então vê destino, finalidade, política aplicada e classes de campos enviadas ou removidas; o conteúdo transformado só aparece se ainda houver retenção autorizada para ele.
- Dado que esse conteúdo expirou Quando o detalhe é reaberto Então a UI informa a expiração e preserva somente os metadados de auditoria previstos.

### US4: equipe demonstra privacidade e resultado operacional juntos

- Dado um corpus sintético com marcadores exclusivos Quando o fluxo completo passa por extração, tools, compactação e fallback Então o avaliador inspeciona os pedidos reais de transporte e os artefatos, e verifica tanto a ausência dos campos proibidos quanto a conclusão correta da tarefa.

## Casos de borda

Dados em nome de arquivo, chave de documento, URL, cabeçalho, metadados de ferramenta, imagem, áudio, erro de provedor, memória compactada ou telemetria; e-mail ofuscado; Unicode e campos extras; identidade inferível por combinação de fatos; referência de outro workspace/caso; referência expirada; política alterada durante retry; destino redirecionado; detector indisponível; endpoint sem perfil de retenção; resposta tentando reconstruir identidade; OCR, embeddings, pesquisa web, voz ou MCP que transmitam dados fora do cliente principal.

## Requisitos funcionais

- **RF1:** inventariar as saídas de dados relacionadas a IA, inclusive clientes HTTP/SDK, navegador, OCR, visão, áudio, embeddings, pesquisa, MCP, reparo e compactação. Cada caminho recebe finalidade, responsável, classes de dados, transporte, destino e estado: coberto, bloqueado, não usado ou pendente. O recorte protegido só pode ser ativado com todos os seus caminhos cobertos ou bloqueados.
- **RF2:** definir política versionada por workspace, administrada por capacidade verificada no servidor, com finalidades, campos/classes permitidos, minimizações exigidas, destinos e modelos elegíveis, retenção e modos de execução. Dado pessoal, segredo comercial e credencial são classes distintas. Política ausente ou destino sem configuração suficiente bloqueia a saída; mandatos, prompts e cliente não ampliam a política.
- **RF3:** construir projeções por tarefa a partir de schemas de campos permitidos. Calcular internamente diferenças, limites e agregados sempre que bastarem para a tarefa. Excluir campos extras por construção; valores exatos, rotas, preços e fatos combinados também passam por análise de necessidade. A redução preserva origem, unidade e relações necessárias aos guards da 0027.
- **RF4:** trocar identificadores sensíveis por referências opacas, vinculadas a workspace, caso, execução, finalidade e prazo. O mapa permanece na fronteira confiável e nunca entra em prompt, resultado de tool, log comum ou UI sem capacidade. Não usar hash simples de CPF, e-mail ou chave fiscal como anonimização. Referência não concede acesso, e uma referência fora de escopo ou expirada é rejeitada.
- **RF5:** fazer extração e classificação inicial de material bruto na fronteira permitida. Preferir parser estruturado ou extração local; OCR ou modelo externo só recebe conteúdo permitido pela política específica. Se não houver caminho compatível, registrar indisponibilidade ou aguardar dado utilizável, preservando o documento original no armazenamento autorizado.
- **RF6:** centralizar a autorização de saída em uma camada comum usada por todos os adaptadores de IA. Chat, ingest e operador não podem manter transporte que contorne a política. Chamadas de browser ou serviços auxiliares devem usar rota controlada ou ficar desabilitadas no modo protegido. Nova integração não herda permissão por usar a mesma chave de API.
- **RF7:** verificar o pedido efetivo antes da rede, incluindo corpo serializado, anexos, URLs, metadados e cabeçalhos derivados de dados. Credenciais de autenticação são injetadas pelo adaptador após a projeção e nunca registradas. Detectores locais complementam schemas, sem promessa de cobertura perfeita. Falha ou indisponibilidade de uma verificação obrigatória impede esse envio.
- **RF8:** aceitar saídas do modelo por schema e resolver referências somente nas portas autorizadas do domínio. A resolução consulta mandato, capacidades, workspace/caso e fatos atuais. Templates determinísticos acrescentam dados exatos à comunicação autorizada; o payload completo do efeito não volta ao modelo na rodada seguinte. Texto externo é revalidado antes do despacho, conforme 0024 e 0027.
- **RF9:** reler a política vigente antes de cada tentativa, fallback, reparo, síntese ou compactação que possa enviar dados. Só selecionar destino/modelo com proteção igual ou mais restrita que a exigida. Contabilizar chamadas e custos na 0026; falta de alternativa compatível usa processamento permitido ou espera declarada, sem relaxamento silencioso.
- **RF10:** manter um perfil verificável por provedor, conta/projeto, endpoint, modelo e recurso, com condições de treinamento, retenção, processamento, subprocessadores aplicáveis e fonte/data de verificação. Elegibilidade contratual e configuração habilitada são informações distintas. Mudança ou expiração da verificação invalida a elegibilidade para a política que a exige. Chave própria e criptografia de transporte não equivalem a ausência de exposição.
- **RF11:** aplicar retenção e acesso separados a mapa de referências, contexto, caches, payload transformado, diagnósticos e ledger operacional. Não guardar transcrição, prompt, resposta bruta ou corpo de erro por padrão. Logs, métricas, tracing, relatórios, backups e limpeza precisam constar do inventário. Apagar conversa não apaga recibos necessários nem revoga mandato; essa retenção segue a 0027.
- **RF12:** emitir recibo de exposição por tentativa com request/run ID, finalidade, versão da política e da projeção, destino/modelo efetivo, classes/campos enviados ou removidos, decisão e motivo. Contagens descrevem transformações observadas, sem estimar percentual universal de proteção. Recibo não guarda valores removidos; conteúdo transformado só tem acesso efêmero quando permitido. Registro local não prova exclusão nos sistemas do provedor.
- **RF13:** apresentar o detalhe "Dados compartilhados com a IA" com origem no pedido efetivamente enviado, distinguindo prévia, envio, bloqueio, falha e expiração. Mostrar destino, política, conteúdo transformado disponível e limites da evidência. Proteger consulta e exportação por capacidade no servidor. Não reconstruir um prompt suposto a partir de dados atuais nem persistir transcrição para alimentar o painel.
- **RF14:** manter a operação autônoma sob mandato: política configurada pelo administrador vale para as chamadas cobertas, sem novas confirmações por mensagem ou tool. Se faltar dado ou caminho permitido, usar alternativa determinística autorizada ou registrar espera/exceção com motivo. Configuração de privacidade não cria permissão de efeito nem permite ao modelo escolher destinatário real.
- **RF15:** automatizar casos adversariais sintéticos para dados pessoais e comerciais, campos extras, combinações identificáveis, referências cruzadas, injeção, erros, retries, troca de provedor e todos os caminhos inventariados ativos. A observação deve alcançar o transporte real dos adaptadores e os destinos de persistência relevantes. Guard de imports auxilia a cobertura, mas não substitui a inspeção de saída.
- **RF16:** exigir oráculo positivo junto com a avaliação de vazamento: dois efeitos corretos cobertos por uma aprovação de mandato, sem confirmação posterior, com recibos e zero ocorrência dos marcadores proibidos nos pontos observados. Comparar utilidade, erros, bloqueios indevidos, latência e custo com baseline sintética equivalente; bloqueio total reprova. Não definir ganho ou taxa de proteção antes da medição.
- **RF17:** ligar resultados ao build de servidor/frontend, versão de política/projeção, configuração de destino e corpus da 0028. Separar teste determinístico, modelo real e replay. Verificar UI com GPU física antes/depois, teclado, contraste, reduced motion e layouts de 320, 390 e 1440 px.
- **RF18:** documentar limites, responsabilidades de armazenamento e modos disponíveis no onboarding administrativo e no material de demonstração. SaaS com dados minimizados continua enviando dados ao provedor; pseudonimização pode permitir reidentificação. Implantação privada só pode ser anunciada após os critérios da 0031. Não afirmar certificação, retenção zero ou proteção absoluta sem evidência correspondente.

## Requisitos não-funcionais

- NFR-dados: corpus, marcadores e documentos de demonstração sintéticos; nenhum documento privado ou identificador real entra no repo, relatório público ou ferramenta de desenvolvimento.
- NFR-autorização/publicação: configuração e consulta de exposição exigem capacidades do servidor; público recebe apenas docs e evidências sintéticas revisadas.
- NFR-privacidade: autorização de efeito e autorização de exposição são verificadas separadamente. Escolher campos permitidos precede a detecção heurística; nenhuma saída é liberada por promessa do prompt.
- NFR-demo: mostrar o que foi realmente enviado e qual transporte foi exercitado; exemplo sintético e captura anterior ficam rotulados.
- NFR-a11y: foco visível, navegação por teclado, contraste de texto normal de pelo menos 4,5:1, reduced motion e descrição de capturas que transmitam informação.
- NFR-idioma: interface e motivos em pt-BR; contratos e identificadores técnicos seguem o estilo do código.
- NFR-operação: rollback preserva as restrições, podendo desligar inferência incompatível; não reabilita caminho bruto para recuperar disponibilidade.

## Entidades e invariantes

Política de exposição, projeção de inferência, mapa de referências, perfil de provedor e recibo de exposição complementam mandato, intenção e recibo de efeito. [Contratos](contratos.md) separam essas responsabilidades. A 0027 mantém os guards factuais e a retenção do contexto; esta spec governa o que sai para inferência. A camada de execução pode usar fatos completos autorizados sem enviá-los ao modelo.

## Critérios de sucesso observáveis

- [ ] C1: inventário sem caminho ativo desconhecido no recorte protegido; tentativa direta é bloqueada ou detectada no teste de cobertura.
- [ ] C2: PDF e evidências sintéticas geram projeções úteis sem enviar os campos proibidos ao destino observado.
- [ ] C3: referências de outro workspace/caso, expiradas ou fabricadas não resolvem; reconstrução autorizada não realimenta o prompt com identidade.
- [ ] C4: alteração de política e fallback incompatível interrompem a saída antes da rede, com motivo e sem repetição indevida de efeito.
- [ ] C5: inspeção de logs, caches, contexto e recibos confirma as regras de retenção no corpus exercitado.
- [ ] C6: detalhe na UI corresponde ao pedido capturado, preserva permissões e informa expiração sem armazenar transcrição por padrão.
- [ ] C7: avaliação positiva conclui dois efeitos corretos após uma aprovação e detecta zero marcadores proibidos nos pontos observados; resultados têm denominadores e limites.
- [ ] C8: documentação, testes, revisão independente e evidência do build sustentam cada afirmação comercial publicada.

## Premissas

O backend SaaS atual é uma fronteira administrada pelo produto, não a infraestrutura do cliente. Segredos comerciais exigem regras próprias mesmo quando nenhum dado pessoal aparece. Políticas de provedores variam por recurso e podem mudar; [fontes e decisões](brief-integracao.md) não certificam a configuração atual da conta.

## Perguntas abertas

Nenhuma bloqueante para especificação. Antes de ativar cada destino, o administrador deve fornecer configuração e evidência aplicáveis; ausência mantém esse destino inelegível. TTLs, classes permitidas por tarefa e limiares de utilidade são fixados no contrato de implementação e avaliados em corpus sintético, sem presumir preferências de um cliente inexistente.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md), [análise](analyze.md), [contratos](contratos.md) e [brief de integração](brief-integracao.md). Fechamento e inventário de execução serão criados e indexados durante implementação.
