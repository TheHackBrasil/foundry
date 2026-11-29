# Plano: Spec 0021: operador openbot

**Spec:** `specs/0021-operador-openbot/spec.md` · **Data:** 2026-11-28

## Resumo

Quatro frentes de trabalho sobre a base das specs 0018 a 0020, em arquivos
disjuntos para rodar em paralelo:

- **Presença (A):** novas ferramentas do Assistente IA (acionar com canal,
  e-mail imediato, tarefa, retorno, narração), notificações do navegador na
  escalação/resolução e o narrador de motivos no painel com custo por
  resolução.
- **Cérebro (B):** memória semântica por transportadora (notas derivadas do
  ledger), sugestão de política como projeção pendente que o analista
  aprova ou recusa no backoffice, e fila de pendências ordenada por risco.
- **Visão (C):** leitura de comprovante por imagem/PDF com Claude e
  conferência cruzada contra a declaração; divergência vai à Revisão.
- **Portal (D):** portal web da transportadora simulada no harness, canal
  `portal` do operador via agente de navegador (playwright-core + Chrome do
  sistema), três personas novas e custo por resolução no relatório da
  bancada.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
|---|---|---|
| A1 fatia vertical | sim | cada frente entrega uma fatia ponta a ponta com teste |
| A2 fronteira de dados | sim | sugestões e credenciais de portal só mudam por rotas existentes; host fora do allowlist vai à revisão |
| A3 escritas/domínio puro | sim | notas de memória, sugestões, conferência e score de risco são funções puras; efeito só no passo de efeito |
| A4 superfície pública | sim | páginas existentes ganham campos; portal do harness fica em porta de teste, fora do produto |
| A5 dados pessoais | sim | contexto à IA passa por `sanearTexto`; notas de memória são fatos derivados de evento, sem nome de pessoa |
| A6 idioma/identidade/a11y | sim | rótulos novos em pt-BR; itens de a11y conferidos no painel e no backoffice |
| A7 rótulo de ilustrativo | sim | portal simulado e personas novas rotulados como simulação |
| A8 gate local | sim | testes por frente, typechecks, guard, prose-evals; bancada com gate |
| A9 ledger imutável | sim | só eventos novos (`documento_lido`, `entrega_conferida`); nada reescrito |
| A10 intenção registrada | sim | esta spec |

## Contrato comum (definido antes da implementação)

- Canal novo `'portal'` entra em `CanalContato`/`CANAIS_CONTATO` e nas
  fontes `portal_transportadora`.
- Eventos novos em `model.ts`/`TIPOS_OPERADOR`/`rotulos-operador.ts`:
  `documento_lido` (docId, assinatura, dataEntrega, recebedor, ressalva) e
  `entrega_conferida` (docId, resultado `conferida`/`diverge`,
  divergencias[]).
- Config: `ajustes.preferenciasTransportadora` (Record transportadoraId →
  preferências aprovadas, ex.: `canalInicial: 'ligacao'`) e
  `ajustes.sugestoesDecididas` (Record id → {status, motivo, decididaEm}).
- Rotas novas: cada frente expõe `registrarX(app, deps)` no próprio
  arquivo; a integração só chama os registradores em `index.ts` ou
  `rotas-operador.ts`.
- `playwright-core` é dependência normal mas o canal portal trata a
  ausência do Chrome como indisponibilidade, não como erro fatal.

## Estrutura e caminhos reais (dono por arquivo)

Frente A, presença:

```
app/server/agente/toolsEscrita.ts, toolsLeitura.ts, ferramentas.ts
app/server/agente/tools-operador-0021.test.ts   (novo)
app/server/resumo.ts                            (custo por resolução)
app/server/portas-operador.ts                   (porta de leitura p/ narração)
app/web/src/operacao/PainelOperador.tsx, api.ts, operador.ts
app/web/src/operacao/LinhaTempoCaso.tsx         (selo conferida + narrador)
app/web/src/operacao/notificacoes.ts            (novo, Notification API)
app/web/src/operacao/painel-0021.test.tsx       (novo)
```

Frente B, cérebro:

```
app/operador/memoria.ts, memoria.test.ts        (notas derivadas)
app/operador/sugestao.ts, sugestao.test.ts      (novo, projeção pura)
app/server/backoffice.ts, backoffice.test.ts    (listar/aprovar/recusar)
app/server/pendencia.ts                         (ordenação por risco)
app/web/src/operacao/PaginaAdmin.tsx            (seção de sugestões)
app/web/src/operacao/admin-api.ts               (novo)
```

Frente C, visão:

```
app/operador/agente/visao.ts, visao.test.ts     (novo)
app/operador/evidencia.ts                       (anexar leitura)
app/server/pipeline.ts                          (gancho no ingest de doc)
app/server/store.ts                             (campo de leitura no doc)
app/shared/casos.ts                             (projeção dos eventos novos)
app/server/pipeline-0021.test.ts                (novo)
```

Frente D, portal:

```
app/harness/portal.ts, portal.test.ts           (novo, portal simulado)
app/harness/cenarios.ts, personas.ts            (3 personas novas)
app/harness/bancada.ts                          (custo por resolução)
app/operador/canais/portal.ts, portal.test.ts   (novo, adaptador navegador)
app/operador/agente/decisor.ts                  (ação consultar_portal)
app/operador/politica.ts                        (degrau portal + exceções)
app/operador/fluxo/caso.ts                      (canal portal no fluxo)
app/operador/index.ts                           (registrar adaptador)
app/package.json                                (playwright-core)
```

Integração (eu):

```
app/shared/model.ts, rotulos-operador.ts, casos.ts (contrato)
app/server/index.ts, rotas-operador.ts          (wiring das rotas novas)
app/.env.example                                (envs novas)
specs/0018-harness-operador/brief-harness.md    (DF-22+)
DECISIONS.md, BACKLOG.md                        (integração)
```

## Dados e artefatos

- Artefatos novos: eventos `documento_lido` e `entrega_conferida`; chaves
  `ajustes.preferenciasTransportadora` e `ajustes.sugestoesDecididas` em
  `operador_config`; portal do harness em `app/harness/portal.ts`.
- Artefatos afetados: nenhum evento antigo muda; sugestões são projeção,
  não persistem como evento.
- Migrations: nenhuma; `operador_config` já é JSON.
- Envs novas: `OPERADOR_PORTAL_ATIVO`, `OPERADOR_PORTAL_TIMEOUT_MS`,
  `OPERADOR_PORTAL_CREDENCIAIS` (JSON id→{usuario,senha}, fora do repo).

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
|---|---|---|
| spec, plano, tarefas, código | sim | repo público (A2) |
| credenciais de portal | não | env local, fora do repo |
| notas de memória | não | só fatos derivados, sem nome de pessoa |
| sugestões e decisões | sessão | só na sessão dona do workspace |

## Plano de testes / verificação

- Guard: `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` exit 0.
- Tipos: `npx tsc --noEmit -p app` e `npx tsc --noEmit -p app/web`.
- Unitários por frente: tools novas (schema, injeção, limites), memória
  (notas derivadas), sugestão (N tentativas, aprovar/recusar), visão
  (assinatura, data, ressalva; divergência), risco (ordenação), portal
  (parser da página, timeout, host fora do allowlist).
- Integração: caso acionado pelo Assistente com ligação imediata; doc de
  comprovante divergente vai à Revisão; sugestão aprovada muda a política
  do próximo caso; bancada com o cenário portal-only resolvido só pelo
  portal.
- Manual: painel mostra narrador, custo por resolução e notificação na
  escalação simulada; a11y nos campos novos (A6).

## Rollout manual

1. Contrato (model, rótulos, envs) na branch `feat/0021-operador-openbot`.
2. Quatro frentes em paralelo, gate verde por frente, commit atômico cada.
3. Wiring das rotas e gates completos.
4. Bancada verde antes da integração (custa créditos; rodar uma vez).
5. Integração na main com `FOUNDRY_INTEGRA=1`, diff lido, `## Sessão N`
   no DECISIONS.md.
6. Produção: `OPERADOR_PORTAL_ATIVO` começa desligado; liga quando houver
   credencial e Chrome no host.
