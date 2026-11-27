# Brief · costuras-dominio

Base: branch `integra/forseti-costuras` no worktree indicado pelo orquestrador.
Spec: `specs/0019-costuras-operacao/spec.md`, `plan.md`, `tasks.md` e `checklist.md`.
Modelo: SWE-2.1 Max. Não troque de modelo.
Skills obrigatórias antes de implementar: typescript-clean-code, typescript-unit-testing, typescript-e2e-testing, supabase-postgres-best-practices.

## Escopo

Implementar T010 a T016: semântica explícita de resposta, compromisso de retorno, integração com escada/revisão/caso fechado, garantia de cobrança única, identidade canônica de exceções, consolidação e contagens nas APIs.

Pontos de atenção obrigatórios:
- "vou verificar" não é status nem resolução.
- Resposta automática já é detectada; classifique-a na mesma taxonomia sem fechar cobrança.
- Separe recebimento, satisfação da coleta e resolução da exceção.
- Prazo prometido só existe quando a data for válida e inequívoca; sem prazo, não altere o prazo original.
- Não invente prazo extraído ausente.
- E-mail em revisão pausa a escada como WhatsApp/ligação.
- Corrida de cobrança precisa de garantia no banco, não só check-then-insert.
- Consolidação deve agrupar histórico por projeção sem reescrever eventos antigos.

## Paths que esta frente pode escrever

- `app/shared/`
- `app/server/`
- `app/operador/`
- `app/package.json`
- `app/package-lock.json`
- `app/tsconfig.json`
- `app/vitest.config.ts`
- `app/.env.example`
- `specs/0019-costuras-operacao/brief-dominio.md`

## Critérios de aceite da frente

- Testes novos cobrem resposta útil, insuficiente, automática, promessa de retorno, retorno vencido, revisão rejeitada, resposta tardia, caso fechado e corrida de cobrança.
- Testes novos cobrem par invertido, reingestão alterada, consolidação de histórico e contagens consistentes.
- `cd app && npm run typecheck` exit 0.
- `cd app && npx vitest run shared server operador --maxWorkers=3` exit 0, ou evidência clara de teste dependente de Postgres indisponível.
- Nenhum efeito externo real.

## Proibido

- Push, merge em `main`, force-push, rebase sobre trabalho de outra frente.
- Editar `.env*`, fontes primárias, specs entregues ou arquivos fora dos paths.
- Efeitos externos reais: ligação, mensagem, compra, deploy ou chamada real a fornecedor.
- Declarar revisão independente feita por você mesmo.
- Commit com trailers ou identidade diferente da configurada no clone.

## Execução

1. Leia constituição, AGENTS.md, STYLE.md, spec, plano, tasks e este brief antes de editar.
2. Carregue as skills listadas e diga no relatório quais usou.
3. Trabalhe no worktree da frente, em branch `wt/costuras-dominio`.
4. Faça commits atômicos locais, em pt-BR, sem trailers.
5. Rode os gates possíveis dentro da sua área e cole exit codes reais.
6. Se uma escolha rotineira não estiver coberta, siga a convenção do repo e registre em "Decisões da frente" ao final deste brief.
7. Não edite arquivos de outra frente. Se faltar contrato, implemente o que depender só da sua área e reporte o contrato necessário.

## Reporte obrigatório

- Conclusão por critério, com evidência `arquivo:linha`.
- Testes rodados, comando exato e exit code real.
- O que ficou pendente e por quê.
- Lista de commits locais.
- Decisões novas da frente.

## Decisões da frente

1. Recebimento e satisfação separados (RF2): toda resposta que casa com cobrança aberta grava `resposta_cobranca`; só o destino `satisfacao` fecha a cobrança (`cobranca_respondida` + encerra compromissos). `automatica` registra e encerra o processamento, sem revisão e sem fechar nada (RF3).
2. Prazo prometido só existe em data inequívoca: `AAAA-MM-DD` (vale o fim do dia UTC) ou data-hora ISO com fuso. Texto vago ou data no passado não viram compromisso nem tocam o prazo original (RF4). Promessa sem prazo fica só no recibo; promessa em canal não autenticado vai a revisão e, aprovada, revalida o prazo na aprovação.
3. Compromisso consumido pela escada fecha o ciclo (`consumido_em` e `encerrado_em` juntos): a leitura seguinte vê `nenhuma`, a mesma promessa não escala duas vezes e não prende o fluxo em espera de um segundo.
4. Identidade canônica (RF10): `contradicao:<campo>:<fonteA|fonteB ordenadas>`, `mudanca:<campo>:<fonte>` (vale também quando `fonteA === fonteB` sem `tipo`) e `pendencia:<motivo>`. Escopo do agrupamento: workspaceId quando a rota o conhece, mais pedidoId e identidade.
5. `caso_recorrencia` agrega no caso principal (ativo mais antigo; sem ativo, o mais recente) e o reabre quando estava resolvido: status `aberto`, mais um ciclo, sem duplicata (RF12). Recorrência não cria tarefa nem token de parceiro novos: o caso principal já carrega o fluxo e a evidência da ocorrência fica no payload do evento.
6. Pendência só "volta" em episódio novo: `pendenciaRecorrente` exige evento de documento depois da resolução; a mesma parada contínua não reabre e a resolução manual do episódio permanece válida. `inicioDosCasos` trata `caso_recorrencia` sobre caso resolvido como reabertura, então o documento que precedeu a recorrência não fecha o caso de novo pelo motor.
7. Contagens (RF13): `casos*` continuam contando ocorrências; `excecoesTotal` e `excecoesAbertas` contam identidades canônicas consolidadas na mesma `metricasDosCasos`. `/api/casos` e `/api/casos/:id` expõem `excecao` (identidade, principalId, ocorrencias, recorrencias, exigeAcao) por caso.
8. `email_transportadora` não entrou em `FONTES_OPERADOR`: na aprovação da revisão ele recebe sinal e aviso tratados à parte. Compromisso aprovado não gera sinal nem documento, e não reinicia prazo de cobrança.
9. Risco de contrato registrado: respostas insuficientes (evasiva, pergunta) deixam de marcar a cobrança como respondida. O cenário de integração da harness pode depender do comportamento antigo; o caminho `app/harness/` não é desta frente.
