# Checklist: Spec 0019: privacidade, publicação, imutabilidade e material sintético

Checklist avalia a **qualidade dos requisitos** (a spec), não o código. IDs `CHK###`.

## Requisitos: completude

- [x] CHK001 Todo RF é verificável por comando ou inspeção direta? Sim: RF1 a RF32 têm critérios em "Critérios de sucesso observáveis" e tasks com verificação em `specs/0019-costuras-operacao/tasks.md`.
- [x] CHK002 Fora-de-escopo fecha as brechas óbvias? Sim: proíbe redesign, efeitos externos reais, fornecedores novos, validação falsa de LLM/voz e edição de imutáveis.
- [x] CHK003 Nenhum `[NEEDS CLARIFICATION]` restante sem resposta? Sim: a seção "Perguntas abertas" diz que não há pendências.

## Área de risco: privacidade e autorização

- [x] CHK010 A spec exige isolamento por workspace na camada de dados? Sim: NFR-autorização/publicação e RF19.
- [x] CHK011 Deep links estão proibidos de carregar token, segredo, credencial, evidência ou PII? Sim: RF19 e NFR-autorização/publicação.
- [x] CHK012 Nenhuma pessoa nova entra sem inventário? Sim: NFR-privacidade.

## Área de risco: imutabilidade e ledger

- [x] CHK020 A spec proíbe reescrever eventos ou apagar ledger? Sim: NFR-dados e invariantes.
- [x] CHK021 Consolidação histórica é projeção ou compensação append-only? Sim: RF11 e RF12.

## Área de risco: material sintético e afirmações

- [x] CHK030 Todo material de harness precisa ser rotulado sintético? Sim: NFR-demo e RF27.
- [x] CHK031 A spec proíbe apresentar stub como validação de LLM ou voz real? Sim: fora de escopo e RF29.

## Veredito

- [x] Spec apta para `plan`.
