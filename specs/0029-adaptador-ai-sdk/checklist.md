# Checklist: Spec 0029

Revisão dos requisitos, não da implementação. Data: 2026-11-28. Áreas: autorização, superfície pública, afirmações factuais e privacidade.

## Completude

- [x] CHK001 Histórias têm Dado/Quando/Então e resultados observáveis: `spec.md:15`; RFs em `spec.md:26`.
- [x] CHK002 Fora de escopo delimita efeitos e importações indevidas: `spec.md:11`.
- [x] CHK003 Não há decisão bloqueante sem resposta; escolhas de configuração/experimento estão delimitadas: `spec.md:63`.

## Riscos especificados

- [x] CHK010 Um único controlador dirige tools. Evidência: `spec.md:29` (RF2).
- [x] CHK011 SDK não adiciona confirmação por efeito coberto. Evidência: `spec.md:31` (RF4).
- [x] CHK012 Fallback tem responsável e política explícitos. Evidência: `spec.md:32` (RF5).
- [x] CHK013 Conformidade inclui falhas depois de efeitos. Evidência: `spec.md:33` (RF6).
- [x] CHK014 Reversão preserva operações duráveis. Evidência: `spec.md:35` (RF8).
- [x] CHK015 Extração genérica exige dois consumidores reais. Evidência: `spec.md:36` (RF9).
- [x] CHK020 Privacidade, publicação, simulação e a11y têm requisitos explícitos: `spec.md:38`.
- [x] CHK021 Critérios de sucesso são verificáveis e continuam desmarcados até implementação: `spec.md:51`.

## Veredito

Apta para plano e decomposição de implementação. As marcações acima validam a presença e coerência dos requisitos. Não certificam código, testes de produto, migração ou deploy.
