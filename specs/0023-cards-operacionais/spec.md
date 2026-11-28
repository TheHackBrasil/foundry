# Spec 0023: cards operacionais, A2UI e correções finais de UI

**Status:** em progresso
**Origem:** pedido explícito do usuário em 28/11/2026; pesquisa A2UI em `/home/thiago/hackbrasil/auditorias/2026-11-28-uiux/pesquisa-a2ui/relatorio.md`; autorização ampliada em `/home/thiago/hackbrasil/auditorias/2026-11-28-uiux/pesquisa-a2ui/execucao-completa-devin.md`.
**Data:** 2026-11-28

## Problema e resultado esperado

O produto responde com texto e renderiza blocos GenUI, mas a ação ainda não
fica centrada em cards operacionais persistentes. O card de cobrança permite
editar uma mensagem que não chega à operação; divergência, decisão e
acompanhamento exigem navegação ou comandos textuais; a interface útil espera
o texto final; e A2UI foi provado apenas em protótipo isolado. Quatro achados
da UI premium também continuam abertos.

O resultado esperado é um fluxo real em que o operador veja divergência,
decisão, cobrança, execução, documento e simulação como cards com contrato,
autorização, confirmação e estado persistente. A2UI 1.0 entra em uma fatia
real com catálogo próprio e renderer oficial, sem migração de runtime e sem
executar código arbitrário do modelo.

## Escopo

Entra: correções C1-C4; fluxo completo de cobrança editável; cards de
divergência/decisão, execução/resultado persistente, revisão documental,
simulação e comparação suportada pelo domínio; área de trabalho do caso;
entrega progressiva da primeira UI útil; adaptador ViewSpecV2/A2UI; catálogo
permitido; SSE; validação de ações; lazy loading; medição de bundle e evals de
interação.

Não entra: CopilotKit, AG-UI ou Vercel AI SDK como migração de runtime;
segundo LLM para converter UI sem necessidade medida; HTML/JS/URLs de efeito
arbitrários vindos do modelo; exactly-once universal; deploy; produção;
contatos reais; alteração da spec 0022 entregue.

## Ondas obrigatórias

1. Pendências C1-C4 e ligação do formulário de cobrança à operação real.
2. Três cards completos: divergência com decisão, cobrança editável e
   execução/resultado persistente.
3. Área de trabalho do caso, ação antes da explicação e primeira UI útil
   após resultado estruturado suficiente.
4. Integração A2UI real com catálogo próprio, adaptador, SSE, API autenticada,
   segurança de lista permitida, lazy loading e medição de bundle.
5. Revisão documental, simulação de impacto e comparação de planos dentro das
   capacidades de domínio existentes.

As ondas são ordem de execução, não escopo opcional.

## Requisitos funcionais

- **RF1:** registrar todos os itens da pesquisa e das ondas no BACKLOG com prioridade honesta.
- **RF2:** o texto editado no card chega idêntico ao contrato HTTP, validação de servidor, aprovação, registro de auditoria e transporte local.
- **RF3:** destinatário, canal, evidência, versão, revisão, confirmação e resultado aparecem no próprio card.
- **RF4:** vazio/limites validados; rascunho preservado em falha e atualizações externas.
- **RF5:** pendente, confirmado, falhou ou incerto refletem domínio/ledger. Aceite de SMTP não fecha divergência.
- **RF6:** repetição não duplica efeito; versão obsoleta e aprovação revogada são rejeitadas no servidor.
- **RF7:** divergência com decisão mostra campo, valores, unidade, documento, versão e evidência, sem aprovação tácita por clique em citação.
- **RF8:** execução e resultado persistem após reload; reconexão SSE e eventos repetidos/fora de ordem são tratados; retry só quando autorizado.
- **RF9:** diagnóstico curto e ação precedem explicação; área persistente do caso preserva edição, foco e seleção.
- **RF10:** primeira UI útil sai após resultado estruturado suficiente, sem esperar todo o texto final e sem apresentar dados parciais como decisão final.
- **RF11:** surface/componentes têm identidade e versão estáveis; atualizações mudam o card existente em vez de empilhar cópias.
- **RF12:** integrar A2UI 1.0 com `@a2ui/react@0.16.1`, `@a2ui/web_core@0.16.1` e `zod@3.25.76` após confirmar compatibilidade, em chunk carregado sob demanda.
- **RF13:** adaptador explícito de ViewSpecV2/resultados estruturados para mensagens A2UI 1.0, com schema, catálogo permitido e fallback legível.
- **RF14:** ações retornam pela API autenticada; servidor valida ator, escopo, versão esperada, aprovação e idempotência. Componente/ação fora da lista é rejeitado.
- **RF15:** revisão documental corrige campos extraídos com fonte/trecho/versão, validação e auditoria, sem alterar o arquivo fiscal original.
- **RF16:** simulação edita parâmetros suportados, recalcula impacto antes/depois e diferencia simulação de execução.
- **RF17:** comparação de planos apresenta alternativas e consequências verificáveis apenas quando suportadas pelo domínio; controles falsos são proibidos.
- **RF18:** corrigir C1-C4: reduced motion real na demo, contraste dos números, detalhes técnicos progressivos e capturas estáveis.
- **RF19:** medir bundle antes/depois, tempo até primeira UI útil, turnos/cliques e fidelidade da edição em tarefas equivalentes.
- **RF20:** validar browser real local em 320/390/768/1440 px, claro/escuro, teclado, zoom 200%, foco, contraste, reduced motion e console.
- **RF21:** revisão independente nativa aprova ou gera correções antes da integração local.

## Critérios de aceite

1. Texto aprovado idêntico no transporte local e auditoria.
2. Repetição não duplica efeito; conflito, revogação e falha ambígua têm comportamento de domínio verificável.
3. Fluxo real da harness chega à ação e ao resultado com A2UI integrado.
4. Nenhum componente, URL, HTML, JS ou ferramenta arbitrária do modelo é executado.
5. Cards persistem após reload e se atualizam sem destruir rascunho ou foco.
6. Evidências visuais são estáveis e dados sintéticos ficam rotulados.
7. Gates e revisão independente passam; publicação continua fora do escopo.
