# Brief · integração da rodada valor

Escopo: coordenar a spec 0020, contratos compartilhados, merges locais, gates finais, documentação e relatório. A integração não delega a verificação: lê diffs, roda gates e confere browser.

Base: `integra/forseti-costuras` em `a48fb3a`. Branch de entrega: `integra/forseti-valor`. Não alterar `main`. Não fazer push.

Paths: integração pode editar o necessário para unir frentes, mas não deve competir com uma frente ativa no mesmo arquivo durante a onda. Depois do merge da frente, a integração pode corrigir e registrar decisão.

Skills obrigatórias nesta rodada: `antislop`, `antislop-ui`, `antislop-copywriting`, `humanizer`, `better-writing`, `frontend-ui-engineering`, `ui-ux-pro-max`, `better-accessibility`, `react-dev`, `typescript-clean-code`, `supabase-postgres-best-practices`, `playwright-best-practices`. Se uma não se aplicar a um trecho, o relatório diz por quê.

Modelo: SWE-2.1 Max para integrador e subagentes. A API nativa de subagentes não expõe seletor de modelo; briefs devem registrar a herança e proibir troca silenciosa.

## Contrato de frentes

- `wt/valor-dominio`: dona de `app/shared/`, `app/server/`, `app/operador/`, metadados de app e `brief-dominio.md`.
- `wt/valor-demo`: dona de `app/harness/` e `brief-demo.md`.
- `wt/valor-web`: dona de `app/web/` e `brief-web.md`.
- Integração: specs, `speckit/frentes.json`, README, BACKLOG, DECISIONS e correções finais depois do merge.

## Contratos congelados antes da UI

1. API de fila retorna itens com `id`, `caseId` quando existir, `pedidoId`, `identificador`, `empresa`, `destino`, `problema`, `prazo`, `responsavel`, `ultimaAcao`, `motivoPrioridade`, `cta` e `fontesIncompletas`. Campo ausente é `null` ou rótulo de desconhecido, nunca urgência inventada.
2. API de decisões registra `tipo`, `motivo`, `autor`, `setor`, `prazo`, `evidencias` e estado. Envio externo só por canal existente e política de aprovação.
3. Transportadora tem `id` estável por workspace, identificadores documentais, contatos próprios e viagens/romaneios separados do contato legado da agenda.
4. Dossiê expõe narrativa e integridade separadas. Compartilhamento tem credencial somente leitura e escopo declarado.
5. Métricas retornam definição e composição: unidade, janela, denominador, filtro workspace, origem demo/real e links de casos/eventos.
6. Demonstração usa namespace explícito e adaptadores de borda. Nenhum `if` de simulação novo entra no domínio.

## Regras operacionais

- Máximo de três executores simultâneos. Suites pesadas em sequência com `--maxWorkers=1` quando houver contenção.
- Todo commit sai com `user.name=thisux1` e `user.email=125291983+thisux1@users.noreply.github.com`, sem trailers.
- Proibido push, merge em `main`, deploy, contato externo, envio real, uso de banco de produção ou remoção de caches fora dos worktrees.
- `app/node_modules` untracked e symlinks de dependência não entram em commit.
- Decisões da frente entram na seção final do brief da frente. A integração copia o que for decisão de produto ou arquitetura para `DECISIONS.md` no fechamento.

## Decisões da frente

- 2026-11-27: a rodada usa uma única spec 0020 porque as sete entregas compartilham o mesmo contrato de caso, evidência, decisão e métricas. A divisão em frentes é por camada de código, não por promessa de produto, para evitar sete implementações paralelas do mesmo modelo.
- 2026-11-27: o recon confirmou que `contatos` tem `UNIQUE(workspace_id, parte, canal)` e que esse contato segue como principal da parte. Transportadoras ganham tabelas aditivas próprias; o caminho antigo de `contatoDaParte` não é reescrito embloc.
- 2026-11-27: o recon confirmou que o token do parceiro pode sair no payload do comprovante antigo. O dossiê novo filtra `token` de payloads serializados e usa escopo de assinatura próprio, separado do poder de contestar.
- 2026-11-27: métricas passam a separar operação real, seed pública e namespaces de demonstração por workspace/namespace explícito. O filtro não depende de telemetry externa nem de flag solta por evento quando o namespace já é a fronteira.
- 2026-11-27: namespaces de demonstração precisam de exclusão explícita em qualquer política de operador que use wildcard, além das portas de adaptador. Isso evita que `OPERADOR_WORKSPACES=*` transforme cenário sintético em efeito real.
- 2026-11-27: no mobile a correção estrutural é por superfície ativa: rota de caso mostra detalhe como tela principal e rota de fila mostra fila. Desktop mantém fila e detalhe lado a lado.
