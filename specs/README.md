# specs/: índice

Specs de mudanças não-triviais (regra de obrigatoriedade em
`.specify/README.md`). Diretório `NNNN-nome-curto/`, numeração de
4 dígitos, única e crescente. Specs nunca são deletadas; `entregue` é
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
| [0019](0019-operador-autonomo/spec.md) | Operador autônomo por política: o agente decide e age sozinho dentro dos limites do backoffice, e só exceções vão ao analista | aprovada | 2026-11-27 |
| [0020](0020-operador-proativo/spec.md) | Operador proativo: varredura da carteira, memória por transportadora, entrada espontânea por e-mail, aviso de exceções, painel e conversa pelo Assistente IA | aprovada | 2026-11-28 |
| [0021](0021-operador-openbot/spec.md) | Operador openbot: canal portal por navegador, visão nos comprovantes com conferência cruzada, memória semântica, sugestão de política com aprovação humana, mais ferramentas do Assistente, notificações e narrador | aprovada | 2026-11-28 |
| [0022](0022-llm-provedor-fallback/spec.md) | Provedor OpenAI na composição de LLM: porta no contrato do Claude, fallback por ordem de env, mesmas quatro pontas (decisor, extrações e visão) | aprovada | 2026-11-29 |
| [0023](0023-landing-forseti/spec.md) | Landing Forseti com página Sobre nós e versão estática no Railway | aprovada | 2026-11-29 |
| [0024](0024-whatsapp-cloud-api/spec.md) | Canal WhatsApp pela Cloud API da Meta: adaptador com janela honesta (texto na janela, template fora) e webhook assinado que entra como o SMS | aprovada | 2026-11-29 |
| [0025](0025-whatsapp-baileys/spec.md) | Canal WhatsApp por sessão pareada (Baileys): mesmo degrau e mesmo roteiro, sessão no banco, pareamento por código ou QR, inbound sem webhook | aprovada | 2026-11-29 |
| [0026](0026-whatsapp-twilio/spec.md) | Canal WhatsApp pelo sandbox da Twilio: número compartilhado verificado, opt-in por join, webhook assinado X-Twilio-Signature, mesmo efeito e mesmo texto | aprovada | 2026-11-29 |
| [0027](0027-conversa-whatsapp/spec.md) | Conversa no WhatsApp: contato aceito abre conversa, resposta vai para o caso certo, toda mensagem recebida ganha resposta do agente com prompt fixo e filtro de compromisso, fim com transcrição e declaração na revisão | aprovada | 2026-11-29 |

**Próximo número livre:** `0028`

## Lacunas conhecidas

Nenhuma.
