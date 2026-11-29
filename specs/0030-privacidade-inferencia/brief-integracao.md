# Brief: privacidade na inferência e ambiente do cliente

Data: 2026-11-28. Rodada documental solicitada pelo usuário após discutir a exposição de dados de potenciais clientes a LLMs. Specs 0030 e 0031 definem trabalho futuro; não declaram controles implementados nem configuração de provedor verificada.

## Escopo e ownership desta rodada

Base de referência: `134de78`. Branch documental de integração: `integra/specs-privacidade`, no checkout documental já existente `foundry-wt-specs-mandatos`. A branch anterior `integra/specs-mandatos`, em `75c3aa2`, permanece preservada. Escrita desta rodada: specs 0030/0031, referência aditiva na spec 0027, índice de specs e backlog. Nenhuma escrita em `app/`, migrations, specs entregues ou no worktree ativo de mandatos.

Antes de implementar, a integração registra frente, worktree e paths exclusivos, conforme T000. O implementador de mandatos continua dono do código atual; uma frente de privacidade não escreve em `llm.ts`, `motor.ts`, `index.ts` ou nos contratos compartilhados ao mesmo tempo que ele.

## Ordem e dependências

As correções do primeiro marco da 0024 continuam primeiro. Em seguida, inventário, contratos e barreira de saída da 0030 precedem a ampliação de caminhos de IA com dados reais. Preparação documental e cenários sintéticos podem anteceder a estabilização do runtime. A 0031 é prioridade P2, posterior à validação do modo protegido no produto atual.

| Spec existente | Relação com a 0030 |
| --- | --- |
| 0024 | Executor resolve referências e dados exatos sob mandato; política de exposição não concede autoridade de efeito. |
| 0025 | Detalhe de dados compartilhados usa projeção/recibo tipados, sem expor conteúdo proibido em SSE ou exigir aprovação por chamada. |
| 0026 | Todos os adaptadores e chamadas internas usam política e orçamento; fallback precisa de elegibilidade de dados. |
| 0027 | Guards factuais e retenção continuam próprios; a 0030 controla a saída para inferência, inclusive compactação. |
| 0028 | Runner registra build/política/corpus e verifica vazamento junto com utilidade e autonomia positiva. |
| 0029 | O adaptador AI SDK preserva a barreira, a política de recursos e os mesmos evals; SDK não muda fronteira de confiança. |

## Decisões da frente

- D-0030-01: começar por minimização e lista de campos permitidos, com detecção local como defesa complementar. Pseudonimização não é anonimização garantida.
- D-0030-02: centralizar autorização de saída para todos os clientes de IA; extração, tools, memória, erros e serviços auxiliares entram no inventário.
- D-0030-03: resolver identidade e destinatário no executor, mantendo autonomia por mandato. Não acrescentar confirmação humana a cada chamada.
- D-0030-04: distinguir não treinamento, retenção, residência/processamento e implantação privada. Chave própria não prova nenhum desses controles sozinha.
- D-0030-05: detalhe na UI deriva do pedido efetivo; conteúdo transformado é efêmero quando permitido. Auditoria persistente contém metadados minimizados.
- D-0030-06: teste de privacidade exige tarefa útil concluída. Bloquear toda inferência sem executar o caso não satisfaz a spec.
- D-0030-07: implantação no ambiente do cliente é outra spec, com manifestos e prova de rede; não anunciar capacidade antes da aceitação.
- D-0030-08: esta entrega inclui backlog e especificações. Nenhum teste de runtime, contratação, deploy, alteração de conta ou migração de dados é declarado como realizado.

## Fontes verificadas em 28/11/2026

- [OpenAI: controles de dados da API](https://developers.openai.com/api/docs/guides/your-data): treinamento, monitoramento, retenção e elegibilidade por endpoint/recurso são dimensões distintas. Consultar de novo antes de habilitar um perfil; esta fonte não comprova elegibilidade da conta do produto.
- [Anthropic: API e retenção](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention): arranjos de retenção têm elegibilidade por modelo e recurso. Um fallback exige avaliação do destino efetivo.
- [Presidio: documentação](https://presidio.dataprivacystack.org/): detectores automatizados podem deixar de identificar informação sensível. A ferramenta é candidata a experimento local, sem adoção ou instalação decidida nesta rodada.
- Código de referência em `134de78`: `app/server/ingest/pdf.ts`, `app/server/llm.ts`, `app/server/agente/motor.ts`, `app/operador/agente/claude.ts` e `app/web/src/useVoz.ts`.

## Próxima delegação de implementação

Usar Devin SWE-2.1 Max e subagents nativos com responsável por path. Começar pelo inventário de saídas e pelos casos de aceitação, registrar a frente e implementar um fluxo completo que atravesse importação, projeção, modelo, executor, recibos e UI. Revisão independente deve procurar caminhos sem política e regressão da autonomia. Auditoria visual usa GPU física comprovada antes e depois; testes de domínio/rede não dependem de GPU.

Não apresentar contagem de dados removidos como índice de segurança. Reportar commit, cobertura de caminhos, classes exercitadas, resultado operacional, limitações e pendências de configuração contratual.
