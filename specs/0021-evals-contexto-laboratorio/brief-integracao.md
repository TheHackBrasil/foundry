# Brief: integração de evals, contexto e laboratório

Base inicial: `e508a5e`, branch `integra/forseti-evals`, worktree
`/home/thiago/hackbrasil/foundry-wt-evals-integra`.

Escopo: itens 53 a 56 do BACKLOG e todos os RFs da spec 0021. O usuário
autorizou implementação com Devin, subagentes e skills. Codex preparou
backlog e spec; Devin completa checklist, plan, tasks e analyze antes de
implementar. Não interromper para obter novamente autorização já dada.

## Coordenação e frentes

- A sessão `notch-steel` fecha a spec 0020 no worktree
  `foundry-wt-costuras-integra`. Não escrever lá, não encerrar seu processo
  nem ocupar seus bancos/portas. Ler seu status e incorporar os commits
  finais por merge local quando a rodada estiver fechada.
- Integrador e subagentes usam SWE-2.1 Max. Usar somente o perfil nativo
  `subagent_general`: perfis custom locais fixam SWE-2 Max. Confirmar a
  herança de modelo e registrar identificadores de agentes no status.
- Definir contratos do corpus, relatório e memória antes de abrir as
  frentes. Registrar paths exclusivos e briefs em `speckit/frentes.json`
  na branch de integração, preservando main, e criar worktrees `wt/*`.
- Divisão sugerida: runner/corpus/graders; runtime de contexto; laboratório
  web. Recuperação usa uma onda posterior se compartilhar arquivos do
  runner ou fluxo. Revisor independente não edita arquivos do implementador.
- Enquanto a rodada anterior estiver ativa, limitar a nova sessão a
  pesquisa, especificação e trabalho leve. Evitar gates pesados concorrentes.
- Integrador é dono de contratos compartilhados, metadados, documentação
  e merges. Não delegar arquivos iguais a duas frentes ativas.

## Skills e procedência

Busca realizada com `find-skills` em 28/11/2026: `llm evaluation`,
`context compaction` e `agent observability`. Duas skills selecionadas
foram lidas antes da delegação; aplicar padrões pertinentes ao domínio,
sem importar stack Python nem alegar números dos exemplos como resultados.

| Frente | Skill e fonte | Uso |
|---|---|---|
| Evals | [llm-evaluation](https://github.com/wshobson/agents/blob/c96b5f6552dba32e4492307493ee613581430715/plugins/llm-application-dev/skills/llm-evaluation/SKILL.md) | Corpus, métricas por classe, avaliação de efeitos, baseline e rubricas |
| Contexto | [context-compression](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/blob/9f062cad10b9d2d46c0aa4206b025be6bb5a85b1/skills/context-compression/SKILL.md) | Resumo estruturado incremental, preservação de referências, probes e tokens por tarefa |
| Backend e revisão | `typescript-clean-code`, `code-review-expert` | Tipos, fronteiras e revisão de risco |
| Banco, se alterado | `supabase-postgres-best-practices` | Ler antes de escrever schema, SQL ou migrations PostgreSQL |
| UI | `frontend-ui-engineering`, `impeccable`, `better-accessibility`, `react-dev` | Hierarquia da investigação, componentes e acessibilidade |
| Browser | `playwright-best-practices` e `agent-browser` ou `playwright-skill` | Testar fluxos de leitura, comparação e replay, com sessão isolada |
| Prosa | `humanizer`, `better-writing` e filtro `antislop` pertinente | Texto operacional em pt-BR, sem claims não medidos |

As skills locais ficam em `/home/thiago/.agents/skills/<nome>/SKILL.md`.
As duas selecionadas estão em
`/tmp/foundry-evals-skills/<nome>/SKILL.md`, com commit e URL no
`manifest.json` da mesma pasta. Se o cache não existir, recuperar apenas
os arquivos das revisões fixadas acima. Ler referências somente quando
necessárias. Não instalar plugins, hooks ou configurações globais.

Cada subagente deve ler a skill aplicável, registrar a aplicação no brief
e justificar omissões. Apenas listar nomes no relatório não demonstra uso.

## Sequência de execução

1. Revisar spec contra código, completar SDD e congelar contratos.
2. Criar corpus, graders e runner pelo caminho real do produto. Produzir
   baseline com limites de chamadas, tokens, tempo e concorrência.
3. Produzir laboratório com relatórios reais e recuperação demonstrável.
4. Implementar contexto estruturado e compactação incremental; comparar
   com baseline no mesmo modelo e corpus. Ler evidência antes de ativar.
5. Incorporar o fechamento da 0020, rodar gates pertinentes no integrado,
   revisão independente, browser e documentação final.

Todos os canais de negócio são locais. LLM real pode usar a configuração
existente para os casos sintéticos autorizados, com limite explícito;
sem credencial, continuar as frentes independentes e registrar exatamente
qual avaliação ficou pendente. Não trocar silenciosamente por mock.

## Gate e entrega

Registrar critérios da spec com comando, exit code, HEAD e evidência.
Falha local diagnosticável exige investigação; não encerrar só por faltar
teste, review ou browser. Sem teste novo que apenas espelhe implementação.
Não enfraquecer checks para obter verde. Sem push, deploy ou merge em main.

Status atual em `/tmp/foundry-devin-evals-status.md`, sem diário antigo
misturado ao resumo. Resultado em `/tmp/foundry-devin-evals-resultado.md`:
entregas, commits, agentes/modelo, skills aplicadas, comandos, benchmark,
review, screenshots e limites. Atualizar a cada marco e antes de encerrar.

## Decisões da frente

- 2026-11-28: backlog e spec ficam em integração isolada para preservar o
  fechamento da 0020. O trabalho novo depende das correções finais dela.
- 2026-11-28: prioridade é medir o agente, tornar as evidências legíveis
  e só depois decidir a ativação da compactação. Relatório de benchmark
  distingue modelo real, dados sintéticos e canais simulados.

- 2026-11-28: truncamento segue como padrão e estruturado segue experimental opt-in. A matriz real mediu melhora de 86,1% para 93,1% no passe crítico, com 41,3% mais tokens de entrada, amostra pequena e custo desconhecido.
