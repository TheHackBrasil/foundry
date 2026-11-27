# Brief · costuras-harness

Base: branch `integra/forseti-costuras` no worktree indicado pelo orquestrador.
Spec: `specs/0019-costuras-operacao/spec.md`, `plan.md`, `tasks.md` e `checklist.md`.
Modelo: SWE-2.1 Max. Não troque de modelo.
Skills obrigatórias antes de implementar: typescript-clean-code, typescript-unit-testing, typescript-e2e-testing.

## Escopo

Implementar T020 a T024 dentro de `app/harness/`: domínio evolutivo, conhecimento separado do fato físico, cenários nomeados, relógio de domínio, ids por seed, adaptadores de e-mail e voz de teste, relatório exportável e integração local.

Pontos de atenção obrigatórios:
- A harness fala pelas bordas ou portas; nada de `if` de simulação no núcleo.
- Use o contrato de voz existente ou um adaptador de teste executável com o mesmo estado; declare exatamente o que foi substituído.
- Não implemente fornecedores reais de voz nem outro discador.
- Reset é namespace novo; nunca apagar ledger de negócio.
- Corrija a fixture da integração: previsão não vem de NF-e; use fonte semanticamente válida como planilha.
- Não afirme validação de LLM/voz real com stub.

## Paths que esta frente pode escrever

- `app/harness/`
- `specs/0019-costuras-operacao/brief-harness.md`

## Critérios de aceite da frente

- Cenários cooperativa, honesta sem informação/retorno prometido, silêncio/escalada, informação contraditória e entrega declarada sem comprovante existem e têm testes.
- Relatório exportável inclui runId, cenário, seed, commit, esperado, observado, evidências e rótulo sintético.
- Integração cobre previsão, promessa, timeout, não duplicação e fechamento, ou o bloqueio de contrato externo fica explícito.
- `cd app && npx tsc -p harness/tsconfig.json --noEmit` exit 0.
- `cd app && npx vitest run --config harness/vitest.config.ts` exit 0.

## Proibido

- Push, merge em `main`, force-push, rebase sobre trabalho de outra frente.
- Editar `.env*`, fontes primárias, specs entregues ou arquivos fora dos paths.
- Efeitos externos reais: ligação, mensagem, compra, deploy ou chamada real a fornecedor.
- Declarar revisão independente feita por você mesmo.
- Commit com trailers ou identidade diferente da configurada no clone.

## Execução

1. Leia constituição, AGENTS.md, STYLE.md, spec, plano, tasks e este brief antes de editar.
2. Carregue as skills listadas e diga no relatório quais usou.
3. Trabalhe no worktree da frente, em branch `wt/costuras-harness`.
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

Nenhuma ainda.
