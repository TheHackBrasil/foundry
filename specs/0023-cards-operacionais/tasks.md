# Tasks: Spec 0023

Formato: `- [ ] TNNN descrição: path: verificação`

## Coordenação e reprodução

- [ ] T001 registrar BACKLOG completo, frente, branch, worktree e brief: `speckit/frentes.json`: frente-check exit 0
- [ ] T002 reproduzir desacoplamento do rascunho, C1-C4 e medir baseline de bundle/interação: evidência inicial
- [ ] T003 reler direção antes de cada onda e registrar decisões no brief: brief: relatório do implementador

## Onda 1: operação e correções finais

- [ ] T010 estender contrato web/server para mensagem revisada, versão, operação e idempotência: `app/web/src/apiOps.ts`, `app/server/`: testes server
- [ ] T011 validar mensagem vazia/limites, autorização, versão obsoleta, revogação e repetição: `app/server/`: testes significativos
- [ ] T012 registrar aprovação/auditoria/ledger e transportar texto exato em canal local: `app/server/`: auditoria e transporte local
- [ ] T013 corrigir reduced motion da demo, contraste dos números e detalhes técnicos progressivos: `app/web/src/`: medidas browser
- [ ] T014 recapturar evidências C4 estáveis nos temas/viewports corretos: auditoria: screenshots nomeadas

## Onda 2: três cards completos

- [ ] T020 implementar divergência com decisão, comparação, evidência, versão e ação permitida: `app/web/src/components/genui/`: browser/testes
- [ ] T021 implementar cobrança editável com revisão, confirmação e estados de domínio: `BlocoCartoesDespacho`: browser/testes
- [ ] T022 implementar execução/resultado persistente com reload, SSE, ordem/repetição e retry seguro: `app/web/`, `app/server/`: browser/testes

## Onda 3: área de trabalho e entrega progressiva

- [ ] T030 colocar diagnóstico curto e ação antes da explicação nesta fatia: `PalcoGenUI`, página assistente/caso: browser
- [ ] T031 criar área persistente do caso sem duplicar telas concorrentes: `app/web/src/`: browser desktop/mobile
- [ ] T032 emitir primeira UI útil após resultado estruturado suficiente e medir tempo até card utilizável: `app/server/agente/motor.ts`: teste/eventos e medição
- [ ] T033 estabelecer identidade/versão de surface e atualizar cards sem empilhar cópias nem perder foco/edição: testes/browser
- [ ] T034 cobrir carregamento, erro, cancelamento e reconexão sem progresso inventado: testes/browser

## Onda 4: integração A2UI real

- [ ] T040 confirmar compatibilidade/licenças e adicionar `@a2ui/react@0.16.1`, `@a2ui/web_core@0.16.1`, `zod@3.25.76`: package files: lockfile e build
- [ ] T041 criar catálogo próprio do Forseti com componentes/ações permitidas: `app/web/src/`: schema/testes
- [ ] T042 adaptar ViewSpecV2/resultados estruturados para mensagens A2UI 1.0 com fallback legível: `app/shared/` ou `app/web/`: testes
- [ ] T043 transportar mensagens por SSE existente e intenções pela API autenticada: `app/server/`, `app/web/`: fluxo harness real
- [ ] T044 rejeitar componente/ação/HTML/JS/URL/ferramenta arbitrária fora da lista: servidor/adaptador: testes de segurança
- [ ] T045 carregar renderer/core sob demanda e medir bundle inicial/chunks antes/depois: build: medidas gzip
- [ ] T046 validar fluxo real da harness até ação e resultado usando catálogo A2UI: browser/API local: evidência

## Onda 5: revisão documental e simulação

- [ ] T050 implementar revisão de campos extraídos com fonte/trecho/versão, correção validada e auditoria: domínio/UI: testes/browser
- [ ] T051 implementar simulação de impacto em parâmetros suportados, antes/depois e rótulo de simulação: domínio/UI: testes/browser
- [ ] T052 implementar comparação de planos apenas onde o domínio suporta consequências/aprovação: domínio/UI: testes ou limite explícito

## Validação e fechamento

- [ ] T060 validar browser real com API/banco/canais locais, tarefas equivalentes e métricas de interação: evidências
- [ ] T061 validar 320/390/768/1440, temas, teclado, zoom 200%, foco, contraste, reduced motion e console: evidências
- [ ] T062 revisão independente nativa e correção de achados: relatório arquivo:linha
- [ ] T063 gates web/server/shared/build/guard/prose/diff/frente sequenciais: saída real
- [ ] T064 integrar localmente, atualizar BACKLOG/errata/fechamento e relatório final distinguindo implementado, integrado, testado e publicado
