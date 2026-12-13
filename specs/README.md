# specs/: índice

Specs de mudanças não-triviais (regra de obrigatoriedade em
`.specify/README.md`). Diretório `NNNN-nome-curto/`, numeração de
4 dígitos, crescente e única dentro de cada linhagem (ver nota de
colisionamento ao fim da tabela). Specs nunca são deletadas; `entregue` é
imutável (A9).

| Spec | Título | Status | Data |
|---|---|---|---|
| [0001](0001-publicacao-docs-pesquisa/spec.md) | Publicação dos docs de pesquisa | entregue | 2026-11-19 |
| [0002](0002-site-foundry/spec.md) | Site público na identidade Foundry | entregue | 2026-11-19 |
| [0003](0003-site-redesign/spec.md) | Redesign do site: estrutura editorial, logo oficial, stickers | entregue | 2026-11-19 |
| [0004](0004-mvp-atraso-propagado/spec.md) | MVP da camada de coordenação (atraso propagado) | aprovada | 2026-11-20 |
| [0005](0005-mvp-frentes/spec.md) | Frentes paralelas do MVP: worktrees, dono por pasta, hook | implementada | 2026-11-20 |
| [0006](0006-identidade-forseti-v4/spec.md) | Identidade Brandbook v4 no site e nas telas do produto | aprovada | 2026-11-22 |
| [0007](0007-camada-ai-operacional/spec.md) | Camada AI operacional: ingest universal, mandatos e notificação | entregue | 2026-11-23 |
| [0008](0008-blindagem-publica/spec.md) | Blindagem da demo pública (achados de auditoria) | entregue | 2026-11-23 |
| [0009](0009-agente-conversacional-tools/spec.md) | Agente conversacional com tool calling interno | implementada | 2026-11-24 |
| [0010](0010-agente-cobranca-status/spec.md) | Agente de cobrança de status com claim verificável | rascunho | 2026-11-24 |
| [0011](0011-modelo-excecao/spec.md) | Modelo de exceção completo (second brain -> código) | rascunho | 2026-11-24 |
| [0012](0012-webhook-saida/spec.md) | Webhook de saída: canal webhook na agenda entrega tarefa por POST JSON | implementada | 2026-11-24 |
| [0013](0013-rastreio-externo/spec.md) | Rastreio externo: polling de páginas públicas das transportadoras como fonte consultiva | rascunho | 2026-11-24 |
| [0014](0014-ux-v2/spec.md) | UX v2: torre em tiling arrastavel, painel de evidencia autonomo, menu wiki e grafo limpo (THE-15 a THE-20) | implementada | 2026-11-24 |
| [0015](0015-polimento-torre/spec.md) | Polimento da Torre guiado por auditoria multi-persona: motion, layout, performance, vistas e superficie | em execucao | 2026-11-25 |
| [0016](0016-entrada-insights/spec.md) | Entrada de insights: primeira impressao em segundos com stories computados dos dados reais | em especificacao | 2026-11-26 |
| [0017](0017-chrome-simples/spec.md) | Chrome simples: toolbar enxuta, menu compacto, seletor com filtro e resize descobrivel | em execucao | 2026-11-26 |
| [0018](0018-harness-operador/spec.md) | Harness de operações: operador que resolve casos por e-mail, WhatsApp e ligação com aprovação humana | aprovada | 2026-11-26 |
| [0019](0019-costuras-operacao/spec.md) | Costuras operacionais: resposta, exceções, entrada, caso, harness e documentação | aprovada | 2026-11-27 |
| [0019](0019-operador-autonomo/spec.md) | Operador autônomo por política: o agente decide e age sozinho dentro dos limites do backoffice, e só exceções vão ao analista | aprovada | 2026-11-27 |
| [0020](0020-operador-proativo/spec.md) | Operador proativo: varredura da carteira, memória por transportadora, entrada espontânea por e-mail, aviso de exceções, painel e conversa pelo Assistente IA | aprovada | 2026-11-28 |
| [0020](0020-valor-operacional/spec.md) | Valor operacional e experiência Forseti: prioridade, decisão, caso, dossiê, parceiros, demo e resultados | entregue | 2026-11-27 |
| [0021](0021-evals-contexto-laboratorio/spec.md) | Evals operacionais, contexto estruturado, recuperação de falhas e laboratório visual | entregue | 2026-11-28 |
| [0021](0021-operador-openbot/spec.md) | Operador openbot: canal portal por navegador, visão nos comprovantes com conferência cruzada, memória semântica, sugestão de política com aprovação humana, mais ferramentas do Assistente, notificações e narrador | aprovada | 2026-11-28 |
| [0022](0022-llm-provedor-fallback/spec.md) | Provedor OpenAI na composição de LLM: porta no contrato do Claude, fallback por ordem de env, mesmas quatro pontas (decisor, extrações e visão) | aprovada | 2026-11-29 |
| [0022](0022-ui-premium/spec.md) | UI premium, correções auditadas e microinterações | entregue | 2026-11-28 |
| [0023](0023-cards-operacionais/spec.md) | Cards operacionais e correções finais de UI | em progresso | 2026-11-28 |
| [0023](0023-landing-forseti/spec.md) | Landing Forseti com página Sobre nós e versão estática no Railway | aprovada | 2026-11-29 |
| [0024](0024-mandatos-autonomia/spec.md) | Autonomia autorizada por mandatos e executor determinístico | aprovada | 2026-11-28 |
| [0024](0024-whatsapp-cloud-api/spec.md) | Canal WhatsApp pela Cloud API da Meta: adaptador com janela honesta (texto na janela, template fora) e webhook assinado que entra como o SMS | aprovada | 2026-11-29 |
| [0025](0025-stream-ui-tipados/spec.md) | Streaming versionado e UI de acompanhamento por mandato | aprovada | 2026-11-28 |
| [0025](0025-whatsapp-baileys/spec.md) | Canal WhatsApp por sessão pareada (Baileys): mesmo degrau e mesmo roteiro, sessão no banco, pareamento por código ou QR, inbound sem webhook | aprovada | 2026-11-29 |
| [0026](0026-runtime-tools-orcamento/spec.md) | Registry declarativo e orçamento de execução | aprovada | 2026-11-28 |
| [0026](0026-whatsapp-twilio/spec.md) | Canal WhatsApp pelo sandbox da Twilio: número compartilhado verificado, opt-in por join, webhook assinado X-Twilio-Signature, mesmo efeito e mesmo texto | aprovada | 2026-11-29 |
| [0027](0027-guards-contexto-privacidade/spec.md) | Guards factuais, contexto e privacidade | aprovada | 2026-11-28 |
| [0027](0027-conversa-whatsapp/spec.md) | Conversa no WhatsApp: contato aceito abre conversa, resposta vai para o caso certo, toda mensagem recebida ganha resposta do agente com prompt fixo e filtro de compromisso, fim com transcrição e declaração na revisão | aprovada | 2026-11-29 |
| [0028](0028-evals-rastreabilidade/spec.md) | Evals de autonomia e rastreabilidade do artefato | aprovada | 2026-11-28 |
| [0029](0029-adaptador-ai-sdk/spec.md) | Adaptador AI SDK e avaliação de reutilização | aprovada | 2026-11-28 |
| [0030](0030-privacidade-inferencia/spec.md) | Exposição mínima de dados na inferência, política de saída e evidências | aprovada | 2026-11-28 |
| [0031](0031-ambiente-cliente/spec.md) | Execução no ambiente controlado pelo cliente | aprovada | 2026-11-28 |
| [0032](0032-integracao-seletiva-gui/spec.md) | Integração seletiva das contribuições Gui sobre a base Devin | aprovada | 2026-11-29 |
| [0033](0033-nucleo-essencial/spec.md) | Núcleo essencial e leitura sem cortes | entregue | 2026-11-29 |
| [0034](0034-tour-guiado/spec.md) | Tour guiado da visão geral | entregue | 2026-11-30 |
| [0035](0035-companion-vitrine/spec.md) | Companion publico da vitrine Forseti | em execucao | 2026-12-03 |
| [0036](0036-mobile-first/spec.md) | Arquitetura mobile-first no app Forseti | implementada | 2026-12-10 |
| [0037](0037-nav-mobile-glass-audio/spec.md) | Navegação mobile em pill de vidro, modal de IA e shader de áudio reativo | em execucao | 2026-12-13 |

<!-- colisoes-deliberadas-numeracao: 0019 0020 0021 0022 0023 0024 0025 0026 0027 -->

As séries 0019 a 0027 existem em duas linhas paralelas que se numeraram de forma independente: a linha de operação/autonomia (`0019-costuras-operacao` a `0033-nucleo-essencial`) e a linha do operador autônomo/landing/whatsapp (`0019-operador-autonomo` a `0027-conversa-whatsapp`). Os diretórios se distinguem pelo slug. Specs novas seguem a numeração mais alta.

As specs 0024 a 0029 da linha de operação definem o programa de autonomia, parcialmente implementado. O recorte local de mandatos e sua integração têm evidências nas specs 0028 e 0032; as tarefas restantes continuam no backlog. O [brief do programa](0024-mandatos-autonomia/brief-integracao.md) mapeia os 12 conceitos, decisões e ordem de execução. A aprovação do mandato cobre as ações autorizadas; a harness executa com guardrails determinísticas.

As specs 0030 e 0031 estão especificadas, com implementação pendente. O [brief de privacidade](0030-privacidade-inferencia/brief-integracao.md) define a barreira comum de inferência, a relação com 0024 a 0029 e a prioridade P2 da implantação privada.

**Próximo número livre:** `0037`

## Lacunas conhecidas

Nenhuma.
