# Brief: integração documental de mandatos e harness

Data: 2026-11-28. Branch `integra/specs-mandatos`, base `a284b56` de `integra/forseti-evals`. Worktree local: `foundry-wt-specs-mandatos`.

## Entrega desta rodada

Especificar as melhorias do blueprint sob autonomia por mandato, com plano, tasks, revisão de requisitos e cobertura. Este checkout é uma instância isolada de integração documental, dona dos índices e backlog desta branch. Nenhuma frente de implementação é aberta nem código de produto alterado nesta rodada. A integração com a branch de Devin deve preservar alterações posteriores feitas por ele no backlog e no índice.

Paths desta entrega: `specs/0024-mandatos-autonomia/`, `specs/0025-stream-ui-tipados/`, `specs/0026-runtime-tools-orcamento/`, `specs/0027-guards-contexto-privacidade/`, `specs/0028-evals-rastreabilidade/`, `specs/0029-adaptador-ai-sdk/`, `specs/README.md`, `BACKLOG.md` e o ponteiro de planejamento em `README.md`.

Proibido nesta rodada: editar código, dependências, configuração de produção, fonte primária, spec entregue, migration aplicada, abrir CI/tracker externo, fazer push/deploy ou merge em main. Gates documentais: `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs`, `node scripts/prose-evals.mjs` e `git diff --check`.

## Modelo de produto confirmado

O usuário aprova uma versão do mandato: objetivo, recursos, ações, canais, regra de contatos, vigência e limites. A harness propõe passos e o executor avalia cada um com guardrails determinísticas. A intenção registra o conteúdo e o destino concretos de um efeito; o recibo registra o que ocorreu. Aprovação de mandato não exige aprovação humana da intenção de cada efeito coberto.

| Situação | Comportamento esperado | Intervenção humana |
| --- | --- | --- |
| Ação dentro do mandato e da política | Executar e registrar intenção/recibo | Nenhuma por efeito |
| Evidência muda, escopo permanece válido | Replanejar e revalidar automaticamente | Nenhuma por mudança irrelevante de versão |
| Horário ainda fora da janela | Aguardar e retomar conforme política vigente | Não pedir confirmação rotineira |
| Ação exige ampliar canal, destinatário, recurso ou teto | Bloquear efeito e propor alteração de mandato | Aprovar nova versão, se desejado |
| Mandato expirou ou foi revogado | Impedir novos efeitos | Nova autorização para renovar ou substituir |
| Política proíbe a ação, opt-out ou kill switch | Bloquear, com motivo verificável | Aprovar mandato não remove a proibição |
| Resultado externo incerto | Consultar/reconciliar; não reenviar cegamente | Somente quando a reconciliação automática não é possível |
| Usuário fecha a página | Encerrar observação efêmera; manter operação durável conforme mandato | Nenhuma |
| Usuário pausa ou revoga o mandato | Impedir admissões/despachos futuros no ponto definido | Ação de controle explícita |

## Mapa do blueprint

| Conceito fornecido | Spec responsável | Adaptação |
| --- | --- | --- |
| 1. SSE tipado | [0025](../0025-stream-ui-tipados/spec.md) | Versão, IDs, trechos e recuperação |
| 2. GenUI tipada | [0025](../0025-stream-ui-tipados/spec.md) | Catálogo operacional existente, cards de mandato e execução |
| 3. Registry declarativo | [0026](../0026-runtime-tools-orcamento/spec.md) | Schema único, capacidades e política de efeito |
| 4. Escrita em dois passos | [0024](spec.md) | Aprovar mandato; efeitos cobertos são autônomos e registrados |
| 5. Guard de resposta | [0027](../0027-guards-contexto-privacidade/spec.md) | Fatos estruturados, um reparo limitado e fallback |
| 6. Provider com orçamento/fallback | [0026](../0026-runtime-tools-orcamento/spec.md), [0029](../0029-adaptador-ai-sdk/spec.md) | Orçamento compartilhado e adaptador reversível |
| 7. Loop limitado | [0026](../0026-runtime-tools-orcamento/spec.md) | Fan-out, concorrência, síntese e limites internos |
| 8. Evals determinísticos/live | [0028](../0028-evals-rastreabilidade/spec.md) | Autonomia positiva, proibições, efeitos e identidade do build |
| 9. Telemetria por request | [0028](../0028-evals-rastreabilidade/spec.md) | Correlação de request, run, mandato, intenção e recibo |
| 10. Contexto por papel/página | [0027](../0027-guards-contexto-privacidade/spec.md), [0026](../0026-runtime-tools-orcamento/spec.md) | Capacidades do servidor; página como contexto |
| 11. Chat local | [0027](../0027-guards-contexto-privacidade/spec.md) | Conversa limitada, TTL e auditoria operacional durável |
| 12. Streaming híbrido | [0025](../0025-stream-ui-tipados/spec.md), [0027](../0027-guards-contexto-privacidade/spec.md) | Buffer só do trecho protegido; cards continuam progressivos |
| AI SDK e extração de kernel | [0029](../0029-adaptador-ai-sdk/spec.md) | Adaptador testável; pacote depende de dois consumidores |

## Ondas e coordenação

1. Integrar e verificar a spec 0023 sem declarar as novas capacidades prontas. Reconciliar este pacote documental com o HEAD da integração.
2. Implementar 0024: contrato do mandato, política, serviço de efeitos, migração de entradas e testes de autonomia. Registrar frente, branch `wt/<nome>` e brief em `speckit/frentes.json` antes do worktree de implementação.
3. Implementar 0026 sobre o executor, para que geração, tools e chamadas internas compartilhem orçamento. Em seguida, 0027 para fatos, reparo e contexto. A parte de protocolo de 0025 necessária ao texto segmentado pode ser preparada antes, com um único dono de `model.ts`, `motor.ts` e `index.ts`.
4. Concluir 0025 com UI de mandato, acompanhamento, pausa/revogação e protocolo integrado. Entregar o fluxo inteiro, incluindo cards e contexto factual, antes do aceite integrado de 0024 a 0027.
5. Concluir 0028 com evals do build, telemetria e demo de autonomia/recuperação. Preparar corpus antes é permitido, mas o passe depende da implementação real.
6. Executar 0029 como experimento P2, depois de obter baseline verificável. O resultado pode ser manter o adaptador experimental.

Implementação futura por Devin SWE-2.1 Max com subagents nativos conforme a preferência do usuário. Usar subagents de investigação/revisão e ownership exclusivo para escrita. Sobreposições de paths exigem sequência, não dois agentes alterando o mesmo arquivo. Revisor independente confere autonomia positiva, cobertura de todas as entradas de efeito, UI e evidências antes da integração.

Skills: `humanizer` para documentos; skills de UI/acessibilidade e testes pertinentes na implementação. A skill `find-skills` já foi usada na descoberta A2UI. Não instalar coleções de skills ou trocar modelos sem necessidade da tarefa.

## Decisões da integração documental

- 2026-11-28: o esclarecimento do usuário define mandato como unidade de aprovação. Confirmação por efeito coberto não é requisito do produto.
- 2026-11-28: a spec 0024 substitui, nos novos fluxos por mandato, a aprovação obrigatória por plano/canal descrita na 0018 RF7/RF11 e invariante 2. Preservar a spec antiga e registros aplicados. Isso não concede autorização retroativa nem remove guardrails de canal/custo/contato.
- 2026-11-28: as specs 0020 a 0022 entregues continuam imutáveis. Os conceitos de aprovação de 0023 passam a conviver com mandato: revisão opcional de texto e controle de exceção permanecem; a UI principal acompanha execução autônoma.
- 2026-11-28: o parecer anterior que priorizava prévia/aprovação de cada ação é corrigido por estas specs. Intenção por efeito é persistência/idempotência; não constitui uma nova exigência de clique humano.
- 2026-11-28: criar specs completas e backlog nesta rodada; deixar todas as tasks de implementação pendentes. Não executar a migração do SDK nem mudar produção por consequência da criação das specs.

## Fontes e estado consultado

Fonte de produto: esclarecimento do usuário nesta sessão em 28/11/2026, registrado na Origem da spec 0024. Base documental: `a284b56`; leitura da frente de cards durante sua evolução até `cbbdf89`, sem editar essa frente. Fontes locais: `app/server/mandatos.ts`, `app/operador/politica.ts`, `app/shared/casos.ts`, specs 0018/0021/0023 e `app/harness/evals/README.md`. Os arquivos do outro app não foram importados; o material fornecido foi o blueprint.

Documentação do AI SDK está citada na spec 0029. Versões e capacidades devem ser verificadas novamente na implementação, contra dependências fixadas.

## Validação desta entrega

[Resultado dos gates e inspeção documental](validacao-documental.md). A implementação continua pendente nas tasks de cada spec.
