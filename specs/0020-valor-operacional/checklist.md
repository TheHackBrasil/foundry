# Checklist: Spec 0020: privacidade, autorização, material sintético e afirmações

Checklist avalia a **qualidade dos requisitos** (a spec), não o código. IDs `CHK###`.

## Requisitos: completude

- [x] CHK001 Todo RF é verificável por comando ou inspeção direta? Sim: RF1 a RF50 são singulares e os critérios observáveis ligam as entregas a testes, gates e browser.
- [x] CHK002 Fora-de-escopo fecha as brechas óbvias? Sim: proíbe efeitos externos, deploy, contato real, auth nova, engine genérica, scoring opaco, edição de imutáveis e promessa sem baseline.
- [x] CHK003 Nenhum `[NEEDS CLARIFICATION]` restante sem resposta? Sim: a seção de perguntas abertas registra que não há pendência.

## Área de risco: privacidade e autorização

- [x] CHK010 A spec exige isolamento por workspace? Sim: NFR-autorização/publicação e invariantes.
- [x] CHK011 Compartilhamento somente leitura está proibido de contestar, aprovar ou escrever? Sim: RF26 e RF28.
- [x] CHK012 Conteúdo compartilhável é mínimo e não publica contatos, áudio, transcrição ou segredos por padrão? Sim: RF27.
- [x] CHK013 Nenhuma pessoa real nova é nomeada ou contatada? Sim: fora de escopo e NFR-privacidade.

## Área de risco: imutabilidade e dados

- [x] CHK020 A spec proíbe reescrever eventos ou apagar histórico? Sim: NFR-dados e invariantes.
- [x] CHK021 Mudanças de schema são aditivas e locais? Sim: plano em "Dados e artefatos".
- [x] CHK022 Integridade não é apresentada como veracidade? Sim: RF25 e invariantes.

## Área de risco: material sintético e afirmações

- [x] CHK030 Demonstração precisa ser isolada, rotulada e resetável? Sim: RF37, RF40 e RF41.
- [x] CHK031 Relógio acelerado não pode parecer tempo real medido? Sim: RF41 e US6.
- [x] CHK032 Métricas precisam excluir demonstração dos resultados reais ou rotular a separação? Sim: RF48.
- [x] CHK033 Estimativa sem fonte não pode virar impacto real nem promessa de economia? Sim: RF45, RF46 e fora de escopo.

## Veredito

- [x] Spec apta para `plan`.
