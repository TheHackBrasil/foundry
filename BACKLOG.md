# BACKLOG: fila local

Fila versionada de trabalho. Ordem = prioridade. Item não-trivial entra
em execução só via spec (`speckit/specify.md`). Status: `todo` /
`spec` (→ NNNN) / `doing` / `done` / `blocked`.

## Em execução

- Entrega da fase online (30/11, 23h59): repositório, demo pública e
  vídeo do produto de até 3 minutos. Demo já no ar (D-038); o vídeo do
  produto segue na fila.

## Fila

| # | Item | Status | Nota |
|---|---|---|---|
| 53 | Evals operacionais com LLM real: corpus versionado, critérios verificáveis, baseline, repetições e conjunto reservado | done | entregue na spec 0021; matriz real publicada no laboratório |
| 54 | Laboratório visual: execuções, esperado x observado, evidências, falhas e comparação entre configurações | done | entregue na spec 0021; relatórios reais e recuperação publicados |
| 55 | Recuperação de falhas demonstrável: interrupção, retomada, envio incerto, aprovação e recorte de cargas | done | entregue na spec 0021; 2/2 cenários ok, evidência de aprovação/recorte parcial documentada |
| 56 | Contexto estruturado por caso e compactação incremental, comparados ao truncamento atual | done | entregue na spec 0021; truncamento segue padrão e estruturado experimental |
| 57 | UI premium: sistema visual, ícones, microinterações e acabamento por tela conforme briefing de 28/11 | done | entregue na spec 0022; revisão independente e correções integradas |
| 58 | UI-01 P1: overflow mobile em 320/390 por largura intrínseca de grids/flex e IDs longos | done | medido 320/390/768/1440 sem scroll horizontal e sem `overflow-x` global |
| 59 | UI-02 P1: demo contada como primeiro uso real por confundir `daSessao` com origem e perda do rótulo sintético | done | contrato aditivo `proveniencia`; demo fica sintética e fora do uso real |
| 60 | UI-03 P1: contraste 2,76:1 no onboarding escuro e tokens ausentes | done | medido 10,81:1 claro e 14,71:1 escuro para texto principal |
| 61 | UI-04 P1: botões de tema e ícone sem nome acessível no mobile | done | nomes, `aria-pressed`, foco e alvos de 44 px verificados em browser |
| 62 | UI-05 P1: conclusão da demo deixa fila pendente até Atualizar | done | cinco passos concluídos sem refresh; invalidação com guarda contra resposta obsoleta |
| 63 | UI-06 P2: primeiro uso demora a mostrar benefício e esconde caminhos de exemplo/documento | done | primeiro uso compacto; documento e demo no primeiro viewport; conclusão liga caso/evidência |
| 64 | UI-07 P2: responsável, prazo, próxima ação e dossiê ficam escondidos no caso | done | resumo operacional com responsável, prazo, ação e acesso ao dossiê |
| 65 | UI-08 P2: Enter durante debounce da busca pode abrir resultado anterior | done | teste e browser confirmam consulta atual antes do debounce |
| 66 | UI-09 P2: bundle JS único grande na entrada | done | entrada caiu de 864,35 kB/247,39 gzip para 706,81 kB/202,34 gzip; laboratório e assistente separados |
| 67 | Cards operacionais e A2UI: cobrança editável, três cards, área progressiva, integração real A2UI, documento e simulação | doing | escopo completo autorizado em 28/11; executar ondas em sequência |
| 68 | C1: reduced motion da demo ainda anima passos/resultado por ordem de CSS | spec (→ 0023) | corrigir sem declarar passe por teste de drawer |
| 69 | C2: números dos passos do primeiro uso medem 1,68:1 no tema escuro | spec (→ 0023) | medir contraste final mínimo 4,5:1 |
| 70 | C3: namespace, ID sintético e quota deslocam a ação da demo | spec (→ 0023) | mover para Detalhes técnicos e revisar rótulos internos |
| 71 | C4: evidências finais precisam de capturas estáveis com tema/viewport corretos | spec (→ 0023) | recapturar sem transição visual em andamento |
| 72 | Card de divergência com decisão: comparação, evidência, versão e ação específica | spec (→ 0023) | onda 2; próxima prioridade junto da cobrança editável |
| 73 | Card de execução e acompanhamento persistente da execução | spec (→ 0023) | onda 2; reload, SSE, ordem/repetição e retry seguro |
| 74 | Emissão progressiva do primeiro card após resultado estruturado, antes do texto final | spec (→ 0023) | onda 3; medir tempo até primeira UI útil |
| 75 | Integração real A2UI: catálogo próprio, adaptador ViewSpecV2, lazy loading, segurança e bundle real medido | spec (→ 0023) | onda 4; protocolo 1.0, renderer oficial e sem código arbitrário do modelo |
| 76 | Medição comparativa da interação: tempo até primeiro card, turnos/cliques e fidelidade da edição | spec (→ 0023) | tarefas equivalentes antes/depois; não alegar ganho sem medida |
| 77 | Revisão de campos extraídos de documento em card | spec (→ 0023) | onda 5; correção explícita com validação e auditoria |
| 78 | Simulação de impacto e comparação de planos em cards | spec (→ 0023) | onda 5; só capacidades suportadas pelo domínio |
| 79 | Área persistente do caso com ação antes da explicação e sem duplicar telas concorrentes | spec (→ 0023) | onda 3; preservar foco, seleção e edição local |
| 80 | Identidade/versionamento de surface e atualização sem pilha de cards repetidos | spec (→ 0023) | onda 3; SSE, cancelamento, erro e reconexão |
| 81 | Segurança do catálogo A2UI: rejeitar componente, ação, HTML, JS, URL ou ferramenta arbitrária | spec (→ 0023) | onda 4; testes de segurança no servidor/adaptador |
| 82 | Acabamento visual e microinterações dos cards com reduced motion e identidade Forseti | spec (→ 0023) | uma ação principal por card, sem métricas ou glow decorativo |
| 83 | P0: mandatos versionados, autorização durável, execução automática e serviço comum de efeitos | spec (→ 0024) | usuário aprova o mandato; ações cobertas dispensam confirmação intermediária; guards determinísticas |
| 89 | P0: inventário e barreira comum de saída para inferência, com campos permitidos por tarefa | spec (→ 0030) | antes de ampliar IA com dados reais; todos os caminhos ativos cobertos ou bloqueados; sem confirmação por chamada |
| 84 | P1: SSE versionado, reset localizado, cards de mandato e acompanhamento da execução | spec (→ 0025) | preservar rascunho/foco; reconexão sem repetir efeito; pausa/revogação explícitas |
| 85 | P1: registry de tools, capacidades, orçamento total, fan-out, concorrência e fallback | spec (→ 0026) | incluir chamadas LLM internas, reparo, compactação e síntese nos limites |
| 86 | P1: guards factuais, contexto por capacidade e memória com TTL/privacidade | spec (→ 0027) | memória não concede autorização; fallback determinístico; ledger operacional preservado |
| 87 | P1: evals de autonomia, efeitos/recibos, telemetria por execução e identidade do build | spec (→ 0028) | provar ações cobertas sem cliques intermediários e bloqueio fora do mandato |
| 90 | P1: minimização de dados pessoais/comerciais, referências opacas e extração na fronteira permitida | spec (→ 0030) | destinatários e valores exatos resolvidos no domínio sob mandato; pseudonimização com limites explícitos |
| 91 | P1: política por workspace e elegibilidade de provedor/modelo/recurso, incluindo fallback | spec (→ 0030) | treinamento, retenção e processamento separados; perfil sem evidência suficiente não habilita destino |
| 92 | P1: retenção por categoria, logs sem conteúdo bruto e recibos de exposição minimizados | spec (→ 0030) | mapa de referências e contexto com limpeza; ledger operacional preservado; recibo não prova exclusão remota |
| 93 | P1: painel Dados compartilhados com a IA baseado no pedido efetivo | spec (→ 0030) | permissões server-side, conteúdo transformado efêmero, destino/política e estados de bloqueio/expiração |
| 94 | P1: evals de privacidade com inspeção de transporte e oráculo positivo de autonomia | spec (→ 0030) | marcadores sintéticos pessoais/comerciais, todos os caminhos ativos, build/política/corpus; bloqueio total reprova |
| 88 | P2: adaptador AI SDK, conformidade e decisão de adoção com baseline | spec (→ 0029) | experimento reversível; um único loop; domínio e mandatos permanecem próprios |
| 95 | P2: implantação no ambiente do cliente, conector mínimo, inferência compatível e controle de rede | spec (→ 0031) | após 0030; manifesto, pacote reproduzível, recuperação e prova de rede; sem promessa de capacidade já entregue |
| 12 | Vídeo do produto (até 3 min) para a entrega de 30/11 | todo | regulamento 7.3; o `pitch-v10` existe mas é anterior ao produto funcionando |
| 14 | Faixa `.vtt` de legendas no vídeo `pitch-v10` do site | todo | axe `video-caption` |
| 20 | `og:url`/`og:image` em `site/src/layouts/Base.astro` apontam o domínio antigo da marca (resíduo no `<head>` do site da equipe) | todo | achado do reviewer da `hardening`, 23/11; path é da `escopo-produto` |
| 21 | Nota de deploy do `CLIENT_IP_HEADER`: ausente atrás de proxy vira bucket global (demo congela para visitante novo); presente sem proxy que sobrescreva é spoofável | todo | documentar no README/`deploy/`; achado do reviewer da `hardening`, 23/11 |
| 22 | `MAX_WRITING_WORKSPACES=0` recusa toda primeira escrita: documentar como kill-switch ou exigir mínimo 1 em `config.ts` | todo | achado do reviewer da `hardening`, 23/11 |
| 23 | Menores da revisão da `hardening`: `parser.destroy()` no `finally` pode mascarar `ErroParser` em `pdf.ts`; `confianca > 1` aceito; `e.message` do mailparser entra no payload de revisão visível a outras sessões; `JanelaFixa` poda só acima de 10 mil chaves expiradas | todo | achados do reviewer da `hardening`, 23/11 |
| 25 | Follow-ups da spec 0007 (F-01 a F-05 do `brief-ai-mandatos.md` + D-G3 do `brief-ai-ingest.md`): fetch LLM/Nvoip dentro da tx segurando conexão do pool; teto de `eventosPorWorkspace` para derivados; `simular` sem validação de tipo do `valor`; `alvo` no payload do mandato; `bateFornecedor` lê só a primeira NF-e; `remetente` do template é o nome do arquivo (trocar a derivação da chave quando existir envelope/remetente real) | todo | registrados como decisões conscientes em 23/11 |

| 27 | Notificação por e-mail transacional (Resend/Postmark free tier): canal `email` da agenda hoje devolve `canal_incompativel`; juiz cadastra o próprio e-mail e recebe a tarefa ao vivo, sem a fricção de template da Nvoip | todo | sugestão aceita 23/11; tapa o buraco da Nvoip no wow de entrega |
| 29 | Ingest por imagem (foto de DANFE/screenshot -> versão): `gpt-6.2-sol` aceita `image_url` no mesmo endpoint; falta `llm.ts` aceitar conteúdo de imagem e o front aceitar `image/*` | todo | sugestão aceita 23/11; estende "manda qualquer documento" até o papel |
| 30 | QR de onboarding de contato na agenda ("convidar parte" -> form que PUT o contato no papel): dramatiza a história de onboarding real | todo | sugestão aceita 23/11 |
| 31 | Descartados para demo: passkeys (sessão anônima é a wedge; roadmap de auth), verificação facial (fora da tese), mapas/rastreio (território de tracker, não da camada de verdade) | todo | registrado 23/11 para não reabrir |

| 33 | Fonte externa de rastreio: polling de páginas públicas das transportadoras da lista (item 32) como fonte consultiva no painel; spec 0013 escrita em 24/11 (registro data-driven, evento `rastreio` com dedup, vocab normalizado, guard SSRF, Firecrawl só para SPA) | spec pronta | THE-30; implementação aguarda frente `app-operacao` (dona de `app/server/`) ou coordenação de paths |
| 34 | Cadastrar Resend (conta, domínio de envio, API key) para destravar o item 27; ação externa do usuário | todo | pedido do usuário 24/11; bloqueia 27 |
| 35 | Busca fuzzy global no site inteiro: campo único que varre pedidos, documentos, campos, contatos, tarefas e eventos; destaque do trecho casado no resultado, preview rico do alvo ao lado (card do pedido, trecho do documento, status da cadeia), navegação completa por teclado e UI/UX polida | todo | pedido do usuário 25/11; fuzzy search com preview rico e highlight dos matches |
| 36 | Log completo de e-mail com histórico acessível pelo harness do agente: toda mensagem enviada ou recebida (SMTP/IMAP) persistida com thread, anexos e linha do tempo consultável; usuário vai mandar a transcrição da call como material | todo | pedido do usuário 25/11 |

| 38 | Tela de entrada de insights ("stories"): abrir `#/` sem pedido mostra sequencia de insights prontos cross-pedido ("N notas divergem do CT-e", maior atraso, tarefas por setor, R$ em risco com rotulo de simulacao), cada um navegavel para o pedido/divergencia exata; compositor deterministico sem LLM sobre GETs existentes; a lista de ate 8 pedidos com selos que hoje ocupa a entrada (`App.tsx:451-524`) vira fallback degradado | spec pronta | spec 0016; decisao central da call 26/11: jurado leigo decide em segundos. Recon 26/11: dados ja saem por GETs (`index.ts:413`, `atrasoDias` `model.ts:478`, metricas `index.ts:964-969`, sinais `model.ts:253-258`); deep-link + `AlvoFocoGenUI`/`focoPendenteTorre` ja existem; sem auth ja e o design (P-010). Insights por transportadora ficam fora ate o item 43 |
| 48 | Higiene de demo para o juri: documentar `SEED_ON_BOOT` e `RATE_LIMIT_NEW_SESSIONS_PER_10MIN` em `app/.env.example` (ambas ausentes); avaliar cota de sessoes novas por IP (juri inteiro no mesmo IP compartilha o bucket na primeira escrita de cada um, `config.ts:141` + `index.ts:375-380`, amarra no item 21); aviso na UI quando `MAX_WRITING_WORKSPACES=0` (estende o item 22); IDs seed hardcoded no front (`api.ts:28-29`) degradam silenciosamente se o corpus mudar | todo | achados do recon de 26/11; risco real no dia do juri; esforco S |
| 50 | Harness: livro-verdade da carga como maquina de estados de ciclo de vida (coletado, transito, excecao, entrega) que evolui entre cobrancas, no lugar do snapshot estatico de hoje | spec (→ 0019) | lacuna de produto da frente harness-transp, registrada na integracao 27/11; adendo da spec 0018 secao 4 |
| 51 | Harness: variedade semeada nas respostas (PRNG com seed explicita, imperfeicao de texto operacional, ruido de canal) para o parser e a extracao trabalharem de verdade; resposta limpa demais nao prova nada | spec (→ 0019) | mesma lacuna; principio "produto, nao hardcode pra demo" do usuario em 27/11 |
| 52 | Costuras operacionais da demo 27/11: semântica de resposta, exceções consolidadas, entrada permanente, caso investigativo, harness reproduzível e documentação fiel | spec (→ 0019) | pedido explícito do usuário em 27/11; execução autorizada sem push nem efeitos externos |

| 49 | Confirmar no regulamento se commits apos 30/11 23h59 sao permitidos (resultados saem 02/12) | todo | call 26/11 [1:14:19]; acao externa do usuario, nao e codigo |
| 39 | Toolbar da torre enxuta (recorte minimo entregue 26/11 na spec 0017: menu Layout; resta mover IA p/ topbar + superficie de configuracoes): condensar TorreVistas num unico menu "Layout" (visiveis so presets+densidade; salvar/restaurar/pin/excluir/cards vao para dentro); recorte completo move a barra da IA para a topbar no modo leve (campo captura e navega via `abrirAssistente(comando)`, `App.tsx:169-175`) e o toggle de tema para superficie de configuracoes nova | spec 0017 | call 26/11 [40:04]: "muita coisa, ate o cara descer ja desistiu". Recon: 6 faixas antes do primeiro card, ~15-25 controles; so o TorreVistas soma 5 presets+3 densidades+2 acoes+dropdown (`TorreVistas.tsx:284-504`). Preservar a11y APG (`teclaRadio` :173-184, roving tabindex :377-381, toast com Desfazer :276-280). `comandoInicialIA` ja executa na pagina IA; prop `aoAbrirAssistente` morta em `BarraMandatos.tsx:95`. Esforco M (menu) a L (recorte completo) |
| 47 | Contestacao em um clique com retry: fluxo canal oficial, WhatsApp, ligacao, transcricao, interpretacao com retry automatico; amarrar com os itens 36 (log de e-mail como evidencia) e 27/34 (sem e-mail transacional a perna "canal oficial" nao entrega) | spec (→ 0018) | call 26/11: diferencial central do pitch; divisao fechada: Gui no harness/bot de chamadas (entrega quinta de manha). Spec 0018: escada e-mail, WhatsApp e ligação com aprovação |
| 45 | API/MCP read-only para consulta externa da camada de verdade | spec (→ 0018) | decidido na call 26/11; a 0018 entrega o MCP só de leitura preso a um caso (RF15) para o agente de voz; consulta externa ampla fica para depois |
| 46 | Heatmap de calendario de entregas | todo | decidido na call 26/11 |
| 44 | Custodia entre transportadoras (ultimo do ultimo do roadmap) | todo | decidido na call 26/11 como o item mais distante |
| 4 | Publicar `slides/` do deck de descoberta Enviagora | todo | arquivos já portados; subir no mesmo deploy |
| 6 | Capítulo pós-call Enviagora no diário | blocked | call remarcada sem data: escrever só com resultado real |
| 10 | Capítulo "MVP no ar" no site | todo | demo pública no ar desde 23/11 (D-038) |

## Especificação por mandatos em 28/11: itens 83 a 88

O usuário esclareceu que a aprovação acontece via mandato e a harness
executa dentro do escopo sob guardrails determinísticas. As specs 0024 a
0029 cobrem os 12 conceitos do blueprint e a avaliação de AI SDK. O
[brief de integração](specs/0024-mandatos-autonomia/brief-integracao.md)
registra contratos, prioridades, dependências e mudança da aprovação por
contato para autorização por mandato nos novos fluxos. Esta rodada cria
specs, planos e tasks; a implementação permanece pendente.

## Privacidade de inferência em 28/11: itens 89 a 95

Pedido do usuário: minimizar a exposição de dados sensíveis de possíveis
clientes e registrar backlog e specs. A [0030](specs/0030-privacidade-inferencia/spec.md)
centraliza política de saída, projeções mínimas, referências opacas, extração
na fronteira permitida, perfis de destino, retenção e evidência na UI. Seus
evals precisam provar ausência dos marcadores proibidos nos pontos observados
e execução correta sob mandato, sem confirmações intermediárias.

A [0031](specs/0031-ambiente-cliente/spec.md) define a evolução P2 para ambientes
controlados pelo cliente. Diferencia SaaS minimizado, híbrido e privado, com
manifesto, rede, pacote reproduzível e aceitação própria. As duas specs têm
planos, tasks, checklist e análise; implementação e habilitação contratual
permanecem pendentes. O [brief](specs/0030-privacidade-inferencia/brief-integracao.md)
registra decisões e fontes. As correções do primeiro marco de mandatos
continuam primeiro; a barreira de inferência antecede a ampliação com dados reais.

## Rodada técnica autorizada em 28/11: itens 53 a 56

Execução: Devin SWE-2.1 Max, com subagentes do mesmo modelo, skills por
frente e revisão independente. A integração acontece em
`integra/forseti-evals`, partindo de `e508a5e`. O fechamento da spec 0020
continua em `integra/forseti-valor`; suas correções finais entram antes do
aceite da nova rodada. Escopo e critérios completos na
[spec 0021](specs/0021-evals-contexto-laboratorio/spec.md).

- **Evals, item 53:** começar com 24 casos sintéticos em pt-BR. Cobrir
  entrega sem comprovante, promessa de retorno, contradição entre fontes,
  referência ambígua, documento antigo, instrução em evidência e conversa
  longa. Reservar famílias de cenários para avaliação sem ajuste de
  prompts. Rodar o caminho real do agente com o modelo configurado e
  canais locais; registrar modelo, configuração, versão do prompt,
  commit, corpus, seed, tentativa, esperado, observado e evidências.
  Separar testes determinísticos de execuções com LLM real. Medir
  resolução correta, encaminhamento correto, fechamento indevido, efeito
  fora do escopo, retenção de fatos, chamadas, tokens e latência. Custo
  ausente fica desconhecido. Repetir três vezes por configuração quando
  o orçamento permitir; comparar duas configurações do mesmo modelo.
  Avaliadores de código verificam efeitos; clareza textual pode receber
  rubrica humana ou LLM calibrada. Contabilizar falhas e interrupções.
- **Laboratório, item 54:** lista e detalhe de execuções, filtros úteis,
  comparação de configurações e navegação da falha para a evidência.
  Mostrar fato físico simulado, conhecimento da contraparte e declaração
  enviada em camadas distintas. O agente não recebe a verdade reservada
  ao avaliador. Métricas mostram amostra, denominador e limitações. UI
  usa os relatórios reais, funciona no celular e tem navegação por
  teclado. Replay de uma execução gravada não aparece como nova chamada
  ao modelo; executar benchmarks pagos continua sendo uma ação local.
- **Recuperação, item 55:** interromper o executor antes do envio e após
  o aceite do SMTP local, antes da confirmação no banco; retomar com
  Postgres descartável e inspecionar ledger e transporte. Verificar
  envio incerto, ausência de reenvio automático indevido, aprovação
  vencida/revogada e chegada de outra carga durante o retry. Registrar
  evidências para reprodução na UI, sem alegar garantia universal de
  entrega exatamente uma vez.
- **Contexto, item 56:** montar memória estruturada com objetivo,
  restrições, pendências, promessas e prazos, contradições e referências
  às fontes. Guardar eventos originais e consultar documentos sob
  demanda. Compactar incrementalmente o trecho antigo e manter o
  histórico recente. Não transformar resumo em fato ou autorização;
  reler permissões e aprovações antes de efeitos. Orçamento considera
  tokens de entrada, saída reservada, ferramentas, compactação e
  consultas adicionais. Comparar ao truncamento de 10 mensagens e
  limites por caracteres; testar múltiplos ciclos e continuidade.
  Ativação por padrão depende dos resultados, sem ganho presumido.

Skills descobertas com `find-skills`: [llm-evaluation](https://skills.sh/wshobson/agents/llm-evaluation)
e [context-compression](https://skills.sh/muratcankoylan/agent-skills-for-context-engineering/context-compression).
Aplicar também as skills locais de TypeScript, frontend, acessibilidade,
Playwright e revisão conforme a frente. Fontes e revisões das skills
estão no [brief de integração](specs/0021-evals-contexto-laboratorio/brief-integracao.md).

Ordem: baseline e contrato do relatório, laboratório e recuperação,
compactação comparada, integração e revisão final. Sem push, merge em
main, deploy, contatos reais ou banco de produção nesta rodada. Não
abrir uma plataforma genérica de agentes nem acrescentar dependências
de observabilidade externa para executar os critérios acima.

## Feito

| # | Item | Data |
|---|---|---|
| 53-56 | Evals operacionais, laboratório visual, recuperação e contexto estruturado entregues na spec 0021; decisões, limites e evidências em `specs/0021-evals-contexto-laboratorio/fechamento.md` | 2026-11-28 |
| 51 | Valor operacional e experiência Forseti entregue na branch `integra/forseti-valor` (spec 0020): fila por prioridade, decisão entre setores, caso, dossiê, parceiros/viagem, demo isolada e resultados auditáveis | 2026-11-28 |
| 43 | Transportadora como entidade do pedido e superfície de parceiros/viagem, absorvida e entregue pela spec 0020 | 2026-11-28 |
| 37 | Migração para Turso avaliada e descartada: o Postgres fica (D-064). O ledger depende de trigger PL/pgSQL, inclusive para TRUNCATE; o Turso não tem NOTIFY nem suporte a DBOS ou Temporal | 2026-11-26 |
| 8 | Build do MVP (atraso propagado): demo funcional em 23/11 (`specs/0004`) | 2026-11-23 |
| 15 | Identidade Brandbook v4 nas telas do app e no site (`specs/0006`, D-030 a D-035) | 2026-11-23 |
| 16 | LP do produto em `lp/` no ar: forseti-br.vercel.app (D-036, D-038) | 2026-11-23 |
| 17 | Demo pública no ar: app + Postgres na Railway (D-037, smoke 10/11, soak SSE ok) | 2026-11-23 |
| 18 | Integração das frentes v4 e deploy na `main` (sessão 14 do `DECISIONS.md`) | 2026-11-23 |
| 13 | Responder 413 (não 422) em upload acima do limite | 2026-11-23 |
| 24 | Blindagem pública (spec 0008): auditorias corrigidas, review aprovado, redeploy com smoke 11/11 | 2026-11-23 |
| 19 | "Cadeia viva": GrafoDomino + SimuladorVivo entregues como blocos GenUI na onda 2 (D-045); twin 3D segue fora (plano-mvp) | 2026-11-24 |
| 32 | Pesquisa de transportadoras por setor: `docs/transportadoras-rastreio.md` com ~28 mapeadas, top 5 por cobertura e 17/20 URLs vivas (D-049) | 2026-11-24 |
| 28 | Webhook de saída: canal `webhook` na agenda entrega tarefa por POST JSON sem Nvoip (spec 0012, D-049; smoke 18/18) | 2026-11-24 |
| 36 | P2/P3 da revisão da onda 2 corrigidos (D-048): teto de 8k na saída de tool no contexto, tools novas recusadas após abort, `destino` mascarado em contexto e payload `fim`, dedup de chamada idêntica no turno, `max_completion_tokens`, shape de `ev.bloco`, helpers deduplicados | 2026-11-24 |
| 26 | Voz -> mandato: `useVoz` (Web Speech, pt-BR) + `VisualizadorVoz` ligados na `BarraMandatos`; limitação conhecida: SpeechRecognition depende do serviço de nuvem do Chrome | 2026-11-24 |
| 35 | Retrabalho visual do front `ai-web`: absorvido pela reforma craft da onda 2 (materialidade mineral/papel, tipografia editorial, motion 60fps, anti-slop) | 2026-11-24 |
| 7 | Escopo do MVP fechado: atraso propagado (`specs/0004`, D-015 a D-018) | 2026-11-20 |
| 11 | Frentes do MVP: worktrees por frente, dono por pasta, hook de pre-commit | 2026-11-20 → `specs/0005` |
| · | Publicação dos docs de pesquisa | 2026-11-19 → `specs/0001` |
| · | Pipeline SDD local (constitution, speckit, guard, DECISIONS, RULES) | 2026-11-19 |
| 9 | `site/assets/` + `slides/` portados e commitados | 2026-11-19 |
| 2 | Release `pitch-v10` com `pitch-v10-share.mp4` + vídeo no site (D-014) | 2026-11-19 |
| 1 | Site público na identidade Foundry (specs 0002 + 0003) | 2026-11-19 |
| 3 | README definitivo com SVG animado + OG/Twitter | 2026-11-19 |
| 5 | Site no ar e verificado em the-foundry-alpha.vercel.app | 2026-11-19 |

| 52 | Operador autônomo por política + "openbot": specs 0019 (autonomia por níveis, laço decide/age, bancada) e 0021 (portal via navegador, visão em comprovantes, memória semântica, sugestões, webhooks SMS/portal, voz conversada) entregues na sessão 27; WhatsApp segue bloqueado no app da Meta | 2026-11-28 |

## Regras da fila

- Um item `doing` por vez; `blocked` sempre com o desbloqueio nomeado.
- Reordenação é edição livre; remoção de item pede motivo no commit.
- Nada aqui vira trabalho sem spec quando a mudança for não-trivial.

## Integração seletiva sobre a base Devin (2026-11-29)

- [x] Executar [spec 0032](specs/0032-integracao-seletiva-gui/spec.md): implementação local concluída na branch `integra/gui-sobre-devin`; retomada de MIME e conclusão de comprovante registrada em `fechamento-retomada.md`. Aceite externo Codex concluído em `fd46644`: 27 casos e guards verdes, conforme `aceite-externo.md`.
- [x] Registrar os canais e efeitos adiados com suas dependências de executor e privacidade; não ativar caminhos paralelos de autorização.

## Núcleo essencial (2026-11-29)

- [x] Implementar [spec 0033](specs/0033-nucleo-essencial/spec.md): aposentar índice wiki e apresentação temporizada da home, separar ferramentas auxiliares e corrigir leitura da revisão em telas estreitas. Preservar mandatos, guardrails, OpenAI, demo isolada, laboratório e gates. Execução local autorizada, sem publicação e sem polling.

Aceite externo da 0033 concluído por Codex: 628 testes selecionados,
typechecks/builds e 47 checks de browser com GPU física. Evidências e
limites em [fechamento](specs/0033-nucleo-essencial/fechamento.md).

- [ ] Próximo polish de vocabulário: trocar nomes técnicos de campos nos títulos
  da fila, como `previsaoEntrega`, por rótulos do domínio no formatter
  compartilhado. Reproduzido antes e depois da 0033; não fazer substituição
  de texto ad hoc no cliente. Exige nova spec antes da implementação.
