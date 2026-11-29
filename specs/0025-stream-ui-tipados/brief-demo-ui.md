# Brief · demo-ui

Escopo: transformar `PaginaMandatos` em superfície operacional de proposta e
acompanhamento, pronta para gravação. O fluxo precisa ligar contexto do caso,
proposta, aprovação única, execução automática, recibos e reload. Não há
botão de confirmação por efeito coberto.

Base: `integra/demo-pronta` em `80038fc`, com o aditamento
`specs/0025-stream-ui-tipados/aditamento-demo.md`.

## Paths exclusivos

- `app/web/src/components/PaginaMandatos.tsx`
- `app/web/src/components/pagina-mandatos.css`
- `app/web/src/components/PaginaMandatos.test.tsx`
- `app/web/src/mandatoAutonomia.ts`
- `app/web/src/mandatoAutonomia.test.ts`
- `specs/0025-stream-ui-tipados/brief-demo-ui.md`

Qualquer path novo precisa voltar ao orquestrador antes da escrita. Não
escrever backend, fixtures, scripts de demo, `App.tsx`, rotas globais,
tokens globais ou specs 0030/0031.

## Entrega exigida

1. Acompanhar como conteúdo principal depois da aprovação, com objetivo,
estado, escopo resumido, limites, consumo, ações e recibos visíveis.
2. Formulário recolhido após proposta ou aprovação, com "Novo mandato"
acessível. Em desktop, contexto e acompanhamento cabem na primeira tela sem
coluna vazia dominante.
3. Resolver nomes legíveis por `/api/pedidos`, `/api/casos` e
`/api/contatos`. IDs e hashes completos ficam em detalhes expansíveis. Quando
a API não tiver nome, mostrar fallback honesto e curto.
4. Links de caso usam o formato canônico `#/casos/caso/<id>`. Não editar o
roteador para isso.
5. Credencial preparada em área expansível de sessão ou padrão existente,
apenas em memória. Nunca persistir nem expor em URL, log, bundle ou
localStorage.
6. Estados de envio, sucesso e erro para aprovar, pausar, retomar e revogar.
Preservar seleção, foco e edição durante polling. Feedback no controle que
recebeu a ação.
7. Tema Claro/Escuro por tokens Forseti. Título na escala operacional. Usar
componentes e padrões vizinhos, sem eyebrow e sem biblioteca nova.
8. Microinterações discretas entre 150 e 220 ms, priorizando transform e
opacity. Reduced motion mantém feedback por fade ou cor e remove deslocamento.
9. Textos em pt-BR distinguem captura local, transporte simulado, aceite
observado, espera, bloqueio, falha e incerteza. Não chamar captura loopback
de entrega real nem ação executada de problema resolvido.
10. Testes significativos de comportamento puro ou renderização estática
quando couber: rótulos, resolução de nomes, preservação de seleção e ausência
de confirmação por efeito.

## Leitura obrigatória

Ler de verdade, antes de editar:

- `specs/0025-stream-ui-tipados/aditamento-demo.md`
- `specs/0025-stream-ui-tipados/spec.md`, RF5 e RF8 a RF14
- `/home/thiago/.agents/skills/impeccable/SKILL.md`
- `/home/thiago/.agents/skills/impeccable/reference/polish.md`
- `/home/thiago/.agents/skills/impeccable/reference/craft-floor.md`
- `/home/thiago/.agents/skills/frontend-ui-engineering/SKILL.md`
- `/home/thiago/.agents/skills/ui-animation/SKILL.md` e só as referências de
  decisão, botões, crossfade/listas, painel/text swap e performance
- `/home/thiago/.config/devin/skills/accessible-animation/SKILL.md`
- `/home/thiago/.agents/skills/humanizer/SKILL.md`

Rodar `/home/thiago/.agents/skills/impeccable/scripts/impeccable context --target app/web/src/components/PaginaMandatos.tsx`
uma vez no worktree da frente. Se falhar, ler o contexto do projeto sem
tentar reparar drift. Ao concluir mudanças React, seguir
`/home/thiago/.agents/skills/react-doctor/SKILL.md` e corrigir problemas
materiais desta alteração.

## Proibido

Push, merge, rebase sobre outra frente, edição de backend ou executor,
credencial hardcoded, localStorage para credencial, mock apresentado como
integração real, confirmação intermediária para efeito coberto, alteração de
specs entregues, segredos, contatos reais e escrita fora dos paths.

## Gates

No worktree da frente, sequencialmente e com saída real:

```bash
node --check scripts/repo-guard.mjs
node scripts/repo-guard.mjs
node scripts/prose-evals.mjs
git diff --check
npm --prefix app/web run typecheck
./app/web/node_modules/.bin/vitest run --root "$PWD/app/web" --maxWorkers=1
npm --prefix app/web run build
```

Se dependências estiverem ausentes, usar `npm ci` sem atualizar versões.
Browser visual fica para a integração, porque exige GPU física coordenada.

## Reporte

Reportar commit, arquivos, decisões, saídas de gate com cwd e exit code,
limitações e o que depende de fixture. Evidência precisa citar arquivo:linha.
Não marcar a spec 0025 como concluída.
