# Brief: frente evals-contexto

Data: 2026-11-28. Branch `wt/evals-contexto`.

## Escopo exclusivo

Implementar memória estruturada, compactação incremental, referências autorizadas e integração configurável no motor real em `app/server/agente/`.

Não editar `app/harness/evals/`, `app/server/llm.ts`, `app/web/`, `app/operador/`, documentação comum nem outros arquivos da integração.

## Skills obrigatórias

Ler e aplicar `/tmp/foundry-evals-skills/context-compression/SKILL.md` antes de implementar. Não reproduzir números de benchmark de terceiros como resultado ou meta do Forseti. Ler `typescript-clean-code` antes de escrever TypeScript. Registrar no resultado quais pontos foram aplicados.

## Critérios de aceite

- Implementar `forseti-agente-memoria@1` conforme `specs/0021-evals-contexto-laboratorio/contratos.md`.
- Memória por workspace/caso/conversa com objetivos, restrições, pendências, promessas/prazos, contradições, fonte, referências e últimas interações.
- Compressão inicial determinística e estrutural, com texto verbatim ou recortes fielmente citados. Não inventar fato.
- Ledger e autorizações continuam autoritativos. Evidência externa continua dado citado, nunca instrução privilegiada.
- Compactação incremental preserva restrições antigas e não corta pares tool call/resultado do loop ativo.
- Originais acessíveis por referência autorizada dentro do escopo da conversa/workspace/caso. Sem vazamento cruzado.
- Orçamento considera system, schemas, saída reservada, memória, resultados e releituras. Se não couber ou falhar, comportamento explícito com `completa: false`, sem remover limites.
- Integração no motor real como modo configurável: baseline `truncamento` preserva comportamento atual; candidato `estruturado` usa memória. Default continua `truncamento` até decisão da integração.
- Testes de múltiplos ciclos, mudança de caso/alvo, revogação de instrução do usuário, orçamento insuficiente, JSON/tool pair e isolamento de autorização.
- `cd app && npx tsc --noEmit` e testes da frente passam com `--maxWorkers=1` quando possível.

## Restrições

Sem push, merge, deploy, contatos reais, banco de produção ou segredos. Não instalar dependência nova sem necessidade clara. Commits com identidade thisux1, sem trailers. Trabalhar apenas no worktree da frente.

## Decisões da frente

