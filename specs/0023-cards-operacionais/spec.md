# Spec 0023: cards operacionais e correções finais de UI

**Status:** em progresso
**Origem:** pedido explícito do usuário em 28/11/2026; pesquisa A2UI em `/home/thiago/hackbrasil/auditorias/2026-11-28-uiux/pesquisa-a2ui/relatorio.md`; revisão complementar Codex.
**Data:** 2026-11-28

## Problema e resultado esperado

O produto já renderiza cards GenUI, mas o card de cobrança permite editar
uma mensagem que não chega à ação. A operação exige revisão humana,
confirmação do conteúdo exato, transporte local verificável e resultado
persistentemente ligado ao caso. Ao mesmo tempo, quatro pendências da UI
premium continuam reproduzidas e precisam de correção sem reabrir a spec
0022 entregue.

O resultado esperado é um fluxo em que a pessoa revise o destinatário,
canal, evidência, versão e mensagem; confirme uma vez; veja pendência,
confirmação, falha ou envio incerto; e confira o mesmo texto no transporte
local e na auditoria. A resposta textual deixa de ser o centro quando um
card operacional resolve a ação.

## Escopo

Entra: `BlocoCartoesDespacho`, contrato web/server de notificação direta,
validação de mensagem, registro de aprovação/auditoria, transporte local,
proteções de repetição/versão/aprovação revogada, composição visual do card,
correções C1-C4 e validação browser.

Entra como estudo limitado: emissão de card após o primeiro resultado
estruturado em `motor.ts`, sem prometer streaming completo.

Não entra: migração ampla para A2UI, CopilotKit, AG-UI ou AI SDK; HTML/JS/URLs
arbitrários do modelo; novos provedores; deploy; contatos reais; exactly-once
universal; alteração da spec 0022 entregue.

## Requisitos funcionais

- **RF1:** registrar todos os itens da pesquisa A2UI no BACKLOG com prioridade honesta.
- **RF2:** o texto editado no card chega idêntico ao contrato, à validação de servidor, ao registro de auditoria/aprovação e ao transporte local.
- **RF3:** o card mostra destinatário, canal, evidência, versão, revisão, confirmação e resultado no mesmo fluxo.
- **RF4:** mensagem vazia e limites são validados; rascunho permanece em falha e durante atualizações externas.
- **RF5:** pendente, confirmado, falhou ou incerto refletem o domínio e o ledger. Aceite de SMTP não fecha divergência.
- **RF6:** repetição não duplica efeito; versão obsoleta e aprovação revogada são rejeitadas no servidor, com testes significativos e sem promessa de exactly-once universal.
- **RF7:** diagnóstico curto e ação vêm antes da explicação textual nesta fatia; detalhes ficam em divulgação progressiva.
- **RF8:** corrigir C1: reduced motion da demo não anima passos/resultado por ordem de CSS.
- **RF9:** corrigir C2: números dos passos no tema escuro atingem contraste mínimo de 4,5:1.
- **RF10:** corrigir C3: namespace, IDs e quota ficam em Detalhes técnicos; ação e resultado vêm primeiro, com dados sintéticos ainda rotulados.
- **RF11:** corrigir C4: evidências finais usam capturas estáveis com tema e viewport corretos.
- **RF12:** validar desktop, 320/390 px, claro/escuro, teclado, zoom 200%, foco, reduced motion e console em browser com API/banco/canais locais.
- **RF13:** revisão independente nativa aprova ou gera correções antes do merge local.
- **RF14:** registrar como próximos itens de BACKLOG divergência com decisão, acompanhamento persistente, revisão de documentos, simulação, integração A2UI progressiva e medição comparativa.

## Critérios de aceite

1. Texto editado exato aparece no transporte local e na auditoria.
2. Confirmar duas vezes não duplica efeito; falha ambígua preserva incerteza; caso continua aberto até evidência de resolução.
3. Versão obsoleta e aprovação revogada são recusadas pelo servidor.
4. Card funciona por teclado, 320/390 px, temas, zoom 200% e reduced motion.
5. Evidências finais são estáveis e rotulam dado sintético.
6. Gates web/server/guard/prose/diff/frente passam com saída real.
