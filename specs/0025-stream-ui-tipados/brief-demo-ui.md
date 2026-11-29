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

## Decisões da frente

D1. `mandatoAutonomia.ts` novo concentra o domínio puro: rótulos pt-BR de
estados, motivos, transições e atores, classes de pílula por estado, regra de
destinatário de demonstração espelhada do validador do servidor, resolução de
nomes a partir das listas reais (`/api/pedidos`, `/api/casos`,
`/api/contatos`) e sugestão inicial dos dois alvos. Nada chama rede nem DOM.

D2. `DetalheMandato` é componente puramente apresentacional exportado para
renderização estática nos testes; `PaginaMandatos` cuida de fetch, polling de
1,5 s e estado de formulário. Rascunho, seleção e foco sobrevivem ao polling
porque só `itens` é reescrito.

D3. Proposta, credencial e lista ficam em uma coluna lateral estreita; o
acompanhamento (objetivo, estado, escopo, consumo contra teto, efeitos,
decisões, histórico) ocupa a coluna principal, como na fila de casos. O
formulário fecha sozinho quando já existe mandato e a credencial abre sozinha
após criar, guiando a sequência criar, credenciar, aprovar.

D4. Credencial de aprovador só em memória React (`useState`), input
`type="password"`, enviada como `Authorization: Bearer` nas transições.
Sem credencial, a página abre a área e explica; nunca finge decidir pelo
servidor. Erros 401/409/403 viram mensagens honestas; 409 recarrega.

D5. Botões sempre visíveis, desabilitados conforme a máquina de estados
espelhada no cliente (`transicoesDisponiveis`); o servidor revalida versão e
estado. Rótulo de envio por ação ("Aprovando…"), `aria-busy` no controle e
no artigo, aviso de sucesso em `role="status"`.

D6. Rótulos honestos por estado: "Aceito no transporte simulado" (nunca
entregue), "Captura local", "Em espera", "Bloqueado pela regra", "Falhou sem
efeito", "Resultado incerto". Vínculo de deduplicação aparece como "Efeito
coberto por deduplicação". Motivos internos viram frases curtas; o código
bruto fica nos detalhes técnicos.

D7. IDs completos, hashes, payloads e recibos ficam em `<details>`
expansíveis; o primeiro nível mostra caso linkado para `#/casos/caso/<id>`,
nome do pedido (emitente) e nome+endereço do contato quando a agenda conhece.
Fallback curto usa `chaveCurta`, nunca apelido inventado.

D8. CSS reescrito sobre os tokens do tema (`--surface`, `--text`, `--border`,
pílulas da casa), claro/escuro automático, sem fundo fixo escuro nem eyebrow.
Efeitos usam borda completa tingida pelo estado (sem barra lateral). Grade de
duas colunas até 860 px, depois empilha; campos e colunas internas colapsam
em 420 px.

D9. Animação só onde o motor suporta: chevron dos summaries (160 ms),
`interpolate-size`/`::details-content` (220 ms) sob
`prefers-reduced-motion: no-preference`; com reduced motion os detalhes
abrem instantâneos e o feedback de cor continua.

D10. `react-doctor` rodou em `src` (`--no-lint --no-supply-chain`): score
91/100, um aviso de JSX duplicado em `components/BarraMandatos.tsx`, arquivo
de outra frente, fora do escopo e mantido intacto.

D11. Integração, 2026-11-29: erro de carga e erro de ação ficam separados,
porque o polling não pode apagar a recusa de uma transição nem o conflito 409
antes da leitura. Editar o formulário marca o painel como tocado; a seleção
ativa ganha `aria-current`; a sugestão ignora casos resolvidos e contatos
marcados como não contatar pela IA.

D12. Integração, 2026-11-29: o recibo externo do loopback fica só nos
dados técnicos expansíveis. A leitura principal diz que o recibo foi
registrado, sem expor hash completo fora do detalhe.
