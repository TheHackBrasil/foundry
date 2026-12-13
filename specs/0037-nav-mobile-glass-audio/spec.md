# 0037: Navegação mobile em pill de vidro, modal de IA e shader de áudio reativo

Status: em execucao
Data: 2026-12-13

## Contexto

A spec 0036 entregou a base mobile-first, mas a navegação do app em telas
estreitas ainda concentra seis controles na barra superior e não tem
navegação inferior polegar-friendly. O usuário aprovou (2026-12-13) a
proposta visual v2 (`proposta-nav-mobile-v2-2026-12-13.md`, pranchas 01 a
07) com decisões cravadas:

1. Pill inferior única (Opção A) com os quatro destinos e o botão de menu
   Liquid Glass em CSS, largura constante entre abas (316 px em 390 px,
   273 px em 320 px).
2. Ícone da IA: Variante 1 Prisma Mineral, neutro sem borda/tint roxo.
3. Seletor de tema exclusivo na barra lateral em todas as larguras.
4. Drawer lateral abre pela esquerda.
5. Busca volta ao modal/paleta: no mobile vira bottom sheet alinhada embaixo
   (zona do polegar); no desktop permanece o modal centralizado atual.
6. Labels padronizados: ícone em cima, label 12 px embaixo centralizado,
   visível somente na aba ativa.
7. Visualizador de áudio com shader reativo real (protótipo Estúdio Neon,
   `audio-visualizer-neon-2026-12-13.md`) no modal de IA e na rota `#/ia`,
   com animação de stream.

## Escopo

- Topo mobile (< 60 rem) fino (~56 px): símbolo + nome "Forseti" à esquerda
  e gatilho mínimo de busca; sem botão de menu, sem pill de tema e sem
  botão solto de Fila de Revisão.
- `BuscaUniversal` em bottom sheet no mobile (`16 px` no input, safe-area,
  acompanhamento do `visualViewport` com teclado) e sem regressão no modal
  desktop.
- Componente novo de navegação inferior (só mobile) com slots de largura
  fixa e igual, alvos >= 44 px, label só na aba ativa, ponto lavanda de
  revisão pendente no botão de menu, recolhimento dentro da rota `#/ia` em
  foco de composer/escuta, padding-bottom do conteúdo para nunca cobrir o
  último card/CTA.
- Drawer lateral (esquerda, mobile e desktop): seletor Claro/Escuro no
  rodapé do rail; `.tema` removido do topo em todos os tamanhos; no mobile,
  Fila de Revisão como linha de 44 px em Operação acima de Agenda.
- Modal de IA dedicado (bottom-aligned): pílula de contexto do pedido,
  segmentado Digitar/Falar, CTA que chama `abrirAssistente(comando,
  pedidoId)` existente; fallback texto quando mic/Web Speech indisponível.
- Shader de áudio reativo portado do protótipo Estúdio Neon
  (`prisma-acustico.frag.glsl`): passe único WebGL, contrato de uniforms do
  relatório, estados idle/listening/thinking/streaming, usado no modal IA
  (modo Falar, área ~342x156) e na rota `#/ia` (palco ~340x112), com DPR
  cap, tetos de FPS (20/30/60), fallback SVG em prefers-reduced-motion e
  tratamento de perda de contexto.
- Otimização dos shaders existentes em mobile: `SuperficieMineralIA` com
  teto de DPR efetivo 0.65-0.75 em coarse/<60 rem, `powerPreference`
  low-power no mobile, throttle adaptativo ~30 fps em repouso (60 só em
  pulso/escuta), passos adaptativos em coarse sem mudar o visual desktop
  fine; `CamadaShader` com DPR cap 1.25 sob pointer coarse.
- Testes web cobrindo as regras novas.

## Fronteira

- Nenhuma alteração de API, banco, migrations, regras de domínio ou
  contratos de dados. O envio ao assistente usa exclusivamente o caminho
  existente (`abrirAssistente` + auto-execução na página).
- Nenhuma nova dependência de npm.
- Nenhum push, merge, deploy ou publicação.
- Visual desktop fine sem regressão; navegação desktop (topo com Revisão,
  Agenda, Buscar Ctrl+K) preservada à exceção da saída do seletor de tema.
- `precision highp` do `SuperficieMineralIA` não é rebaixado sem spike com
  prova de ausência de banding.

## Criterios de aceite

### Pill inferior (mobile, < 60 rem)

- Largura constante medida ao trocar de aba (delta 0 px) em 390 e 320 px.
- Slots de largura igual, alvos de toque >= 44 x 48 px, label de 12 px
  centralizado visível somente na aba ativa, regra idêntica nos 4 destinos.
- Aba IA visualmente neutra (sem borda nem tint roxo), diferenciada no
  estado ativo apenas por label e preenchimento neutro sutil.
- Ponto lavanda de 7 px no botão de menu quando houver revisão pendente.
- Zero overflow horizontal em 320 e 390 px; conteúdo das rotas com
  padding-bottom suficiente para a pill nunca cobrir o último card/CTA.
- Na rota `#/ia`, com composer focado ou escuta de voz ativa, a pill
  recolhe (não disputa com composer/teclado).

### Topo e drawer

- Topo mobile com símbolo e nome "Forseti" sempre visíveis, sem botão de
  menu, sem pill de tema e sem botão solto de Fila de Revisão.
- Seletor Claro/Escuro presente no rodapé do rail em mobile e desktop;
  `.tema` ausente do topo em todas as larguras.
- Drawer abre pela esquerda; no mobile, Fila de Revisão aparece em Operação
  acima de Agenda como linha de 44 px com ícone, rótulo e badge tabular.
- Desktop >= 60 rem: busca modal centralizada inalterada, demais controles
  do topo sem regressão.

### Busca bottom sheet (mobile)

- Paleta ancorada embaixo com input de 16 px (anti-zoom iOS), respiro de
  safe-area e acompanhamento do teclado via visualViewport.
- Combobox APG, atalhos Ctrl/Cmd+K e "/" e comportamento desktop inalterados.

### Modal de IA

- Bottom-aligned no mobile, com pílula de contexto do pedido ativo (ou
  "Todos os pedidos"), segmentado Digitar/Falar.
- Digitar: textarea 16 px, chips contextuais e CTA que chama
  `abrirAssistente` com o texto.
- Falar: shader reativo em área ~342x156, transcrição editável e CTA de
  envio; fallback textual completo sem mic/Web Speech.

### Shader de áudio

- Mesmo GLSL nos dois enquadramentos (`uLayout`), estados com leitura
  distinta (orbe/listening, íris/thinking, correnteza/streaming).
- Tetos de FPS medidos no código: idle 20, thinking 30, ativo até 60.
- Fallback SVG estático em prefers-reduced-motion; recuperação de perda de
  contexto; DPR cap documentado.

### Gates

- repo-guard e prose-evals verdes (0 duras), tsc app+web exit 0, vitest
  app+web verde, vite build verde.
