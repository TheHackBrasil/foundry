# Checklist: Spec 0024

Revisão dos requisitos, não da implementação. Data: 2026-11-28. Áreas: autorização, superfície pública, afirmações factuais e privacidade.

## Completude

- [x] CHK001 Histórias têm Dado/Quando/Então e resultados observáveis: `spec.md:18`; RFs em `spec.md:39`.
- [x] CHK002 Fora de escopo delimita efeitos e importações indevidas: `spec.md:11`.
- [x] CHK003 Não há decisão bloqueante sem resposta; escolhas de configuração/experimento estão delimitadas: `spec.md:87`.

## Riscos especificados

- [x] CHK010 Decisão determinística usa autorização e política atuais. Evidência: `spec.md:45` (RF5).
- [x] CHK011 Aprovação por mandato substitui confirmação por efeito coberto. Evidência: `spec.md:47` (RF7).
- [x] CHK012 Concorrência e repetição têm contrato de reserva/deduplicação. Evidência: `spec.md:51` (RF11).
- [x] CHK013 Revogação concorrente e efeitos já iniciados têm semântica explícita. Evidência: `spec.md:52` (RF12).
- [x] CHK014 Resultado incerto não autoriza reenvio. Evidência: `spec.md:54` (RF14).
- [x] CHK015 Migração não promove autorização legada silenciosamente. Evidência: `spec.md:56` (RF16).
- [x] CHK020 Privacidade, publicação, simulação e a11y têm requisitos explícitos: `spec.md:58`.
- [x] CHK021 Critérios de sucesso são verificáveis e continuam desmarcados até implementação: `spec.md:73`.

## Veredito

Apta para plano e decomposição de implementação. As marcações acima validam a presença e coerência dos requisitos. Não certificam código, testes de produto, migração ou deploy.
