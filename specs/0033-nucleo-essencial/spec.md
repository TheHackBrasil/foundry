# Spec 0033: núcleo essencial e leitura sem cortes

**Status:** aprovada
**Data:** 2026-11-29
**Origem:** Thiago autorizou simplificar o produto, remover excesso e fazer polish real, preservando gates e OpenAI principal.

## Resultado esperado

O fluxo visível prioriza fila de trabalho, caso, autorização por mandato e evidência. O usuário aprova o escopo uma vez; o executor aplica guardrails e registra os efeitos. Recursos auxiliares continuam acessíveis sem competir com esse percurso.

## Requisitos e aceite

- **RF1: navegação.** Quatro destinos principais: Visão geral, Casos, Mandatos e Pedidos. Parceiros, Assistente IA e Laboratório ficam em grupo auxiliar recolhível, com abertura automática quando a rota ativa estiver nele. Preservar URLs, back/forward, busca e acesso por teclado/mobile. O laboratório continua útil para prova técnica; não apagar evals.
- **RF2: índice lateral.** Aposentar o índice wiki duplicado de parceiros, documentos e regras, junto com modo compacto/detalhado e persistência sem consumidor. Usar lista simples de pedidos apenas onde o contexto do pedido ajuda. Sem GETs de versões por pedido no shell. Preservar o leitor/cache compartilhado em `menuwiki/rede.ts` enquanto `useTorre` depender dele. Excluir apenas código, CSS e testes exclusivos das superfícies aposentadas, com inventário.
- **RF3: entrada.** Aposentar a apresentação temporizada de insights da home, seu timer, storage e dependência de métricas exclusiva. Manter fila priorizada, motivo, exceções, estados de erro/parcial, upload, demo isolada e resultados auditáveis. Não retirar o briefing do operador, que informa seu escopo legado. Remover funções e estilos da apresentação somente se comprovadamente sem consumidores. A entrada deve ter CTA visível para Mandatos; demo e onboarding não devem dominar quem já tem operação real.
- **RF4: revisão legível.** Corrigir overflow interno em 320 e 390 px: cabeçalho, badges, título, nome de arquivo, evidência e ações devem caber e quebrar linha. IDs/textos longos não podem ampliar card nem exigir scroll horizontal para ler ou concluir revisão. Manter scroll local em tabelas e código quando necessário. Manter MIME, bytes, isolamento, CSP e rótulo honesto de conclusão sem pedido.
- **RF5: polish.** Ajustar hierarquia e espaço das superfícies alteradas usando os tokens existentes. Estados hover/focus/ativo legíveis em claro/escuro, alvos mobile de 44 px e reduced-motion. Não adicionar bibliotecas, animações de apresentação, novas flags ou outra arquitetura.
- **RF6: limites.** Não tocar em credenciais, configuração privada, autoridade do executor ou cadeia de modelos. OpenAI permanece principal. Não fazer push, merge em main/staging, deploy, publicação, inferência paga ou contato real. Sem watchers ou polling do Devin.

## Gates

1. Testes web completos e novos contratos comportamentais para navegação e superfícies aposentadas; não substituir testes de domínio por snapshots.
2. Typecheck app/web e build app/web; guards do repositório e diff check.
3. Regressões dirigidas da integração e mandato: positivo de uma aprovação para duas ações e fronteiras de pausa/revogação/escopo preservadas.
4. Browser com GPU física confirmada antes e depois, em desktop, 390 e 320 px, claro/escuro: navegar núcleo e auxiliares, abrir pedido e revisão, validar leitura interna e conclusão sem pedido. Registrar screenshots e oráculo de geometria no card, não só largura da página. Teclado, foco, Escape, reduced-motion e erros de console.
5. Revisão independente do diff e relatório com removido, mantido, adiado e evidência por gate. Simulação permanece rotulada.

## Plano de execução

Aceite externo da 0032 concluído antes da implementação. Duas frentes Devin SWE-2.1 Max em worktrees próprias: núcleo (RF1 a RF3) e revisão (RF4). Orquestrador integra e valida sequencialmente; revisor nativo independente verifica o candidato. Não executar dois builds ou browsers sobre os mesmos recursos. Codex faz a segunda instância final.

As decisões e evidências desta mudança ficam neste diretório e no doc vivo da raiz do workspace. Specs entregues, migrations e fontes imutáveis permanecem preservadas.
