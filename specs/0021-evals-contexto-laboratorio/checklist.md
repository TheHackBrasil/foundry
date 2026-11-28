# Checklist: Spec 0021: evals, autorização, custo e evidência

Checklist avalia a **qualidade dos requisitos** (a spec), não o código.

## Requisitos: completude

- [x] CHK001 Todo RF é verificável por comando ou inspeção direta? Sim: cada RF aponta para runner, teste, relatório, browser ou documentação.
- [x] CHK002 Fora-de-escopo fecha brechas óbvias? Sim: proíbe contato real, produção, mock apresentado como real, benchmark ilimitado e superfície de escrita no laboratório.
- [x] CHK003 Nenhum `[NEEDS CLARIFICATION]` restante? Sim: provedor preferido é o configurado; ausência de credencial vira limite explícito.

## Área de risco: oracle e autorização

- [x] CHK010 O grader pode usar estado privado sem expor esse estado ao agente? Sim: RF4, RF5 e contrato separam observável, oracle e relatório público.
- [x] CHK011 Referências de memória são autorizadas por workspace/caso/conversa? Sim: RF16 e contrato de memória.
- [x] CHK012 Evidência externa não pode virar instrução privilegiada? Sim: RF14 e invariantes.
- [x] CHK013 A revogação de aprovação precisa impedir efeito posterior? Sim: RF19 e RF24.

## Área de risco: benchmark e custo

- [x] CHK020 Baseline e candidato usam mesmo modelo, corpus e demais configurações? Sim: RF7.
- [x] CHK021 Custos desconhecidos não viram zero? Sim: RF9 e contrato de limites.
- [x] CHK022 Credencial ausente não pode ser disfarçada de eval real? Sim: RF10 e plano de provedor.
- [x] CHK023 Denominadores e repetições são explícitos? Sim: RF8, RF29 e contrato de relatório.

## Área de risco: evidência e laboratório

- [x] CHK030 O laboratório é somente leitura e não dispara custo ou efeito externo? Sim: RF27.
- [x] CHK031 Replay é identificado como replay? Sim: RF26.
- [x] CHK032 Fato físico, conhecimento e declaração ficam separados? Sim: RF25.
- [x] CHK033 Números precisam ter origem, modelo, commit e limites? Sim: RF28 e RF29.

## Veredito

- [x] Spec apta para implementação.
