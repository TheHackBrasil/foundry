# Spec 0031: execução no ambiente controlado pelo cliente

**Status:** aprovada
**Origem:** `BACKLOG.md` item 95; evolução empresarial da spec 0030 solicitada para o backlog.
**Data:** 2026-11-28
**Prioridade:** P2, após a cobertura e avaliação do modo protegido da 0030.

## Problema e resultado esperado

Alguns clientes exigem que documentos, extração e inferência permaneçam no ambiente que controlam. O Forseti precisa descrever e comprovar onde cada componente processa dados, permitir uma implantação compatível e preservar a execução autônoma por mandato. Disponibilidade de banco privado ou chave própria não basta para anunciar execução privada.

## Fora de escopo

- Provisionar infraestrutura de cliente, contratar recursos ou modificar produção nesta rodada.
- Garantir equivalência de qualidade/custo entre modelos sem avaliação, ou suportar todos os modelos e ambientes.
- Certificação regulatória e promessa de ausência universal de saída de rede.
- Confundir bloqueio de saída para provedores de IA com bloqueio dos canais de negócio autorizados por mandato.

## Histórias

### US1: administrador escolhe uma fronteira verificável

- Dado um cliente que proíbe envio a LLM externa Quando ativa o modo privado Então documentos, extração, referências, inferência, contexto e registros necessários permanecem nos componentes declarados, e chamadas incompatíveis são bloqueadas.
- Dado um modo híbrido que usa LLM externa Quando consulta a configuração Então vê quais projeções saem e para qual destino; a UI não o apresenta como ausência de exposição externa.

### US2: operação continua no ambiente do cliente

- Dado mandato aprovado Quando o browser fecha ou o executor reinicia Então a execução durável retoma, revalida política e mandato e reconcilia efeitos sem nova confirmação nem reenvio cego.

### US3: equipe valida o pacote antes de oferecer a um cliente

- Dado uma instalação descartável com dados sintéticos Quando roda os cenários positivos e tentativas proibidas de saída Então registra resultado operacional, conexões observadas, controles de bloqueio e limites da prova.

## Casos de borda

Modelo/OCR ausente, fallback para internet, download automático de pesos, telemetria e crash reports, serviço de voz do browser, endpoint em nuvem pública com nome privado, falha de DNS, atualização com dependência externa, proxy com logs, isolamento entre clientes, perda de credencial, backup fora da fronteira, modelo local incompatível e retomada com política alterada.

## Requisitos funcionais

- **RF1:** definir manifesto versionado de implantação que localiza ingest, OCR, inferência, banco, mapas, contexto, ledger, observabilidade, backups, UI e canais de negócio. Distinguir SaaS minimizado, híbrido e privado; declarar quem administra cada componente, destinos permitidos e processamento fora da fronteira.
- **RF2:** permitir ingest e consultas por conector com capacidades mínimas no ambiente do cliente, sem copiar o banco inteiro para o SaaS. Modo híbrido envia somente as projeções da 0030; modo privado mantém dados e inferência dentro da fronteira declarada. O plano de controle externo, quando usado, recebe apenas metadados explicitamente permitidos.
- **RF3:** suportar um primeiro conjunto explícito de parser/OCR/modelo executável na fronteira aprovada, usando os contratos comuns. Registrar versão, licença, requisitos de hardware e resultados medidos; ausência ou incompatibilidade gera indisponibilidade declarada. Não recorrer automaticamente a API externa nem baixar artefato durante uma tarefa operacional.
- **RF4:** aplicar e verificar controle de saída de rede nos componentes do modo privado. Lista de destinos, autenticação, DNS, proxies e redirects precisam corresponder ao manifesto. Diferenciar conectividade de manutenção, canais autorizados de negócio e inferência. Tentativa de recurso externo não permitido é bloqueada e registrada sem conteúdo privado.
- **RF5:** manter isolamento de workspace/caso, capacidades, segredos e configuração no servidor. Credenciais vêm do mecanismo do ambiente, não de prompts nem arquivos versionados. Operação de suporte tem acesso mínimo e rastreável; atualização de política exige ator capaz.
- **RF6:** executar mandatos e ledger durável na fronteira declarada, preservando reservas, idempotência e reconciliação da 0024. Queda de browser ou do plano de controle não cancela autorização válida; perda de componente necessário suspende com motivo, sem deslocar o trabalho para nuvem externa como fallback.
- **RF7:** definir retenção, descarte, criptografia, backup/restauração e observabilidade por categoria de dado, incluindo mapas, diagnósticos e conteúdo transformado. A política da 0030 continua vigente; restaurar backup não reativa mandato revogado nem transforma histórico antigo em autoridade. A restauração bloqueia novos efeitos até reconciliar política e revogações com estado vigente verificável.
- **RF8:** disponibilizar pacote reproduzível de demonstração local, manifesto de exemplo sintético, procedimento de instalação, verificação, atualização e reversão. Dependências e downloads necessários ficam declarados antes da execução. Não publicar segredo, configuração de cliente ou artefato com dados reais.
- **RF9:** mostrar modo e fronteira efetivos, saúde dos componentes, versão e limites verificados na UI administrativa. Não usar selo de conformidade nem chamar modo híbrido de privado. Material comercial só descreve combinações instaladas e avaliadas, com custo/latência/qualidade medidos e limites da amostra.
- **RF10:** validar a instalação exata com corpus sintético e observação de rede/logs: zero envio proibido nos destinos observados, tentativas negativas bloqueadas e dois efeitos corretos após uma aprovação, sem confirmações intermediárias. Exercitar reinício, recuperação e ausência do modelo. Separar prova do ambiente local de qualquer instalação futura de cliente.

## Requisitos não-funcionais

- **NFR-dados:** artefatos públicos contêm dados sintéticos; dados reais permanecem fora do repo e das ferramentas de desenvolvimento.
- **NFR-autorização/publicação:** fronteira é configuração executável e observada; acesso à UI não concede autoridade de execução ou exposição.
- **NFR-privacidade:** todo caminho externo, incluindo dependências auxiliares, precisa de finalidade e permissão; infraestrutura privada não elimina necessidade de minimização.
- **NFR-demo:** instalação validada e instalação proposta são diferenciadas; nenhum custo, benchmark ou isolamento é presumido.
- **NFR-a11y:** UI administrativa preserva contraste, teclado/foco, reduced motion e descrições de imagens; browser de auditoria usa GPU física comprovada antes/depois.
- **NFR-idioma:** configuração explicada em pt-BR, com identificadores técnicos consistentes com os contratos.

## Entidades e invariantes

Manifesto de implantação e conector complementam a 0030. O mesmo executor, registry, políticas e evals permanecem a fonte de verdade; não criar um fork funcional do produto. Fronteira de dados e autorização do transporte de negócio são controles distintos.

## Critérios de sucesso observáveis

- [ ] C1: cada componente e destino ativo corresponde ao manifesto, com responsável e evidência de instalação.
- [ ] C2: modo privado recusa inferência/telemetria incompatível e não faz fallback externo quando faltar modelo.
- [ ] C3: modo híbrido mostra corretamente as projeções e destinos externos permitidos.
- [ ] C4: instalação sintética conclui dois efeitos sob mandato e recupera interrupção sem duplicação observada.
- [ ] C5: inspeção de rede e armazenamento sustenta isolamento e retenção para os cenários executados, com limites explícitos.
- [ ] C6: pacote reproduzível, UI e documentação correspondem ao build avaliado e às combinações suportadas.

## Premissas

A implementação depende da 0030 e do executor/runtime já avaliados. Seleção do primeiro modelo e do ambiente ocorre por experimento sintético com licença e recursos verificados, sem escolha implícita de fornecedor ou compra. Rede isolada ainda precisa permitir os transportes de negócio explicitamente autorizados.

## Perguntas abertas

Nenhuma bloqueante para o escopo documental. Dimensionamento, modelo e forma de distribuição são decisões da fase de viabilidade, antes do pacote executável. Uma combinação sem resultado satisfatório fica não suportada; não exige reduzir os critérios de privacidade para concluir a tarefa.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist](checklist.md) e [análise](analyze.md). [Brief do programa](../0030-privacidade-inferencia/brief-integracao.md).
