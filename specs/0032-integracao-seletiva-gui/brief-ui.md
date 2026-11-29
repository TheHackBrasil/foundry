# Brief: UI da integração Gui

Preservar a base visual e funcional Devin. Incorporar canais por caso,
atualização após revisão e resumo do operador com dados reais do contrato
do domínio. Usar o trabalho Gui como fonte, adaptando ao sistema de
componentes existente. Evitar duplicar painéis e sobreposições automáticas.

Paths: `app/web/` e este brief. Compartilhados e rotas de servidor são da
frente de domínio; combinar o contrato antes de escrever consumidores.

Aceite: testes dos comportamentos afetados, typecheck/build web, quatro
itens de acessibilidade e inspeção de desktop/390/320 px. GPU física
obrigatória no browser; seguir o launcher verificado informado pelo
orquestrador. Falta de GPU não autoriza fallback de software.

Skills: frontend-ui-engineering ou impeccable, better-writing para copy,
react-doctor ao concluir mudanças React. Aproveitar skills instaladas e
a direção visual já autorizada. Não redesenhar a aplicação inteira.

## Decisões da frente

- Resumo tem entrada explícita e mantém foco/navegação. Notificações do
  navegador dependem de escolha do usuário.
- Mandatos, cards e laboratório continuam disponíveis e funcionais.

### Entregue

- **Pulso pós-revisão** (Gui `2530702`): `useTorre.pulsar()` dispara
  `pulsoEventoSeq`; a decisão da Fila de revisão e o encaminhamento pelo
  envio recarregam casos e auxiliares sem refresh.
- **Faixa de canais por caso** (adaptado de `e44268b`): ícone + tooltip
  dentro da seção Operador. `FaixaCanais` renderiza `CanaisDoCaso`;
  `derivarCanaisDoCaso` monta a faixa da agenda de contatos (mesma cadeia
  de motivos do `lerCanais` do fluxo: sem_contato, contato_seed,
  contato_documento, nao_contatar_ia), da linha do tempo (canal usado) e
  dos planos (canal previsto). `fundirCanaisDoCaso` sobrepõe a resposta de
  `GET /api/casos/:id/canais` quando a rota existe (preferido + motivos que
  só o servidor conhece: sem_canal, destino_nao_permitido). Copy diz canal
  operacional/proposto, nunca autorização de contato. Chips são botões que
  abrem a linha de motivo: alcançável por teclado e toque, não só por
  hover. Alvo mínimo de toque 32px; o chip desligado leva borda tracejada
  e texto em `--text2` (contraste AA medido por `check_contrast.py`, nunca
  opacidade reduzida). Faixa derivada da agenda diz "contatos da agenda"
  e etiqueta "agenda" nos canais livres; disponibilidade de política só
  aparece com a rota. Estado vazio por origem (`textoFaixaVazia`):
  derivada diz "a agenda não tem contato usável da parte X"; servidor diz
  "a parte X não tem canal disponível" e aponta os motivos nos chips,
  nunca promete escalada.
- **Comprovante na revisão**: `GET /api/revisao/:id/evidencia` abre a
  evidência quando o item carrega `docId` no payload. `EvidenciaBotao`
  (LinhaTempoCaso) serve os dois pontos: áudio, imagem inline, PDF em
  iframe `sandbox="allow-same-origin"`, fallback texto/transcrição, link
  "abrir em nova aba" e revogação da URL de blob ao fechar ou desmontar.
  `ROTULO_MOTIVO` cobre os motivos de comprovante (visão desligada, sem
  permissão, não lido, sem pedido, diverge, leitura inconclusiva) e
  `ROTULO_TIPO` aceita `documento_lido`, `entrega_conferida` e
  `comprovante_revisado` como rótulos de evento.
- **Briefing do operador** (adaptado de `37185b1`/`2eb05cc`/`ba9763a`):
  `StoryOverlay` compartilhado (véu, cartão, segmentos de progresso,
  teclado completo, trap de foco, reduced-motion sem autoplay), compositor
  `briefing.ts` (capa, atividade, fila, decisões, resolução, cta) e
  `BriefingOperador` aberto só por ação explícita ("Resumo do operador" no
  cabeçalho; pilula "N para você" quando o resumo traz escaladas). Sem
  auto-abertura, sem marca de visto, sem notificações. Estados honestos:
  carregando, erro com a mensagem crua, dia zerado com texto e convite.
  O topo dos slides marca o início do período (`desde HH:MM`), não a
  hora da coleta.

### Contratos assumidos (dependência da frente de domínio)

- `GET /api/operador/resumo` → `ResumoOperador` (shape em
  `operacao/api.ts`, mesmo do Gui). `custoEstimadoBrl` aceita `null`
  (custo do dia indisponível, não zero) e `custoParcial` marca estimativa
  com coleta em andamento: o slide de resolução distingue os três casos
  ("indisponível", "custo parcial", "custo estimado") em vez de quebrar
  no `null`. Sem a rota o overlay mostra o estado de erro honesto; a
  pilula some. `escopo` (opcional enquanto o servidor não envia) declara a
  fronteira da contagem (trilha legada, mandatos fora): a capa mostra a
  frase do servidor verbatim, nunca uma soma inventada.
- `GET /api/casos/:id/canais` → `CanaisDoCaso` (shape em `operacao/canais.ts`).
  Sem a rota a faixa deriva da agenda; preferido e motivos de política só
  aparecem com ela.

### Selos de divergência: adiado (sem dado equivalente na base)

O selo de conferência do Gui (`entrega_conferida`, `conferida`/`divergencias`
na projeção da linha do tempo, `documento_diverge` na revisão) nasce da
visão em comprovantes da spec 0021 dele. A base não tem o evento, a
projeção nem a leitura tipada do comprovante; renderizar selo aqui seria
inventar dado. Fica para quando o RF3 de domínio trouxer a projeção;
`seloConferencia`/`divergenciasDoItem` do Gui são a referência de UI.
