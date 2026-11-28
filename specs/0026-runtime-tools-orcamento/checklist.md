# Checklist: Spec 0026

Revisão dos requisitos, não da implementação. Data: 2026-11-28. Áreas: autorização, superfície pública, afirmações factuais e privacidade.

## Completude

- [x] CHK001 Histórias têm Dado/Quando/Então e resultados observáveis: `spec.md:15`; RFs em `spec.md:30`.
- [x] CHK002 Fora de escopo delimita efeitos e importações indevidas: `spec.md:11`.
- [x] CHK003 Não há decisão bloqueante sem resposta; escolhas de configuração/experimento estão delimitadas: `spec.md:72`.

## Riscos especificados

- [x] CHK010 Allowlist não substitui guard de execução. Evidência: `spec.md:33` (RF2).
- [x] CHK011 Chamadas internas e custos persistentes têm cobertura. Evidência: `spec.md:36` (RF5).
- [x] CHK012 Uso desconhecido não vira saldo zero. Evidência: `spec.md:37` (RF6).
- [x] CHK013 Conclusão respeita orçamento restante. Evidência: `spec.md:39` (RF8).
- [x] CHK014 Fallback não contorna política nem repete escrita. Evidência: `spec.md:40` (RF9).
- [x] CHK015 Cancelamento diferencia geração e operação durável. Evidência: `spec.md:41` (RF10).
- [x] CHK020 Privacidade, publicação, simulação e a11y têm requisitos explícitos: `spec.md:46`.
- [x] CHK021 Critérios de sucesso são verificáveis e continuam desmarcados até implementação: `spec.md:59`.

## Veredito

Apta para plano e decomposição de implementação. As marcações acima validam a presença e coerência dos requisitos. Não certificam código, testes de produto, migração ou deploy.
