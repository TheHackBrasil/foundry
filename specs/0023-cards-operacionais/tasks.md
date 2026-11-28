# Tasks: Spec 0023

Formato: `- [ ] TNNN descrição: path: verificação`

## Coordenação

- [ ] T001 registrar BACKLOG, frente, branch, worktree e brief: `speckit/frentes.json`: `node scripts/frente-check.mjs` exit 0
- [ ] T002 reproduzir desacoplamento do rascunho e C1-C4 no HEAD: evidência inicial com arquivo/tela

## Fluxo de cobrança em card

- [ ] T010 estender contrato web/server para mensagem revisada, versão e idempotência: `app/web/src/apiOps.ts`, `app/server/`: testes server
- [ ] T011 validar mensagem vazia/limites e autorização no servidor: `app/server/`: testes de contrato
- [ ] T012 registrar aprovação/auditoria/ledger sem contornar autorização: `app/server/`: auditoria local
- [ ] T013 transportar texto exato em canal local sintético: `app/server/`: transporte local e teste
- [ ] T014 rejeitar repetição, versão obsoleta e aprovação revogada: `app/server/`: testes significativos
- [ ] T015 desenhar revisão, confirmação e resultado no card: `app/web/src/components/genui/`: browser real
- [ ] T016 preservar rascunho em falha e atualizações externas: `app/web/src/`: teste/browser
- [ ] T017 representar pendente, confirmado, falhou e incerto sem fechar divergência por aceite SMTP: domínio/UI: browser e testes
- [ ] T018 reduzir primazia textual nesta fatia e estudar emissão após primeiro resultado estruturado: `app/server/agente/motor.ts`, `PalcoGenUI`: decisão registrada

## Correções finais de UI

- [ ] T020 corrigir reduced motion da demo: `app/web/src/insights.css`: medida computada e browser
- [ ] T021 corrigir contraste dos números do primeiro uso no escuro: `app/web/src/insights.css`: contraste medido 4,5:1
- [ ] T022 mover namespace, ID sintético e quota para Detalhes técnicos e revisar rótulos: `DemoInterativa`: browser
- [ ] T023 recapturar evidências estáveis nos temas corretos: auditoria: screenshots nomeadas com viewport/tema

## Validação e fechamento

- [ ] T030 validar browser com API/banco/canais locais, 320/390/desktop, temas, teclado, zoom 200%, reduced motion e console: evidências
- [ ] T031 revisão independente nativa e correção de achados: relatório arquivo:linha
- [ ] T032 gates web/server/guard/prose/diff/frente e integração local: saída real
- [ ] T033 atualizar BACKLOG, errata datada e relatório final distinguindo implementado, integrado, testado e publicado
