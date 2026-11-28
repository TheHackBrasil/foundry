# Checklist: Spec 0028

Revisão dos requisitos, não da implementação. Data: 2026-11-28. Áreas: autorização, superfície pública, afirmações factuais e privacidade.

## Completude

- [x] CHK001 Histórias têm Dado/Quando/Então e resultados observáveis: `spec.md:15`; RFs em `spec.md:31`.
- [x] CHK002 Fora de escopo delimita efeitos e importações indevidas: `spec.md:11`.
- [x] CHK003 Não há decisão bloqueante sem resposta; escolhas de configuração/experimento estão delimitadas: `spec.md:74`.

## Riscos especificados

- [x] CHK010 Oracle fica fora do contexto do agente. Evidência: `spec.md:34` (RF2).
- [x] CHK011 Aceite exige autonomia positiva e evita recusa universal. Evidência: `spec.md:36` (RF4).
- [x] CHK012 Build avaliado e servido precisam corresponder. Evidência: `spec.md:40` (RF8).
- [x] CHK013 Concorrência não mistura telemetria. Evidência: `spec.md:42` (RF10).
- [x] CHK014 Uso/custo desconhecido permanece explícito. Evidência: `spec.md:43` (RF11).
- [x] CHK015 Relatório público contém apenas dados sintéticos revisados. Evidência: `spec.md:46` (RF14).
- [x] CHK020 Privacidade, publicação, simulação e a11y têm requisitos explícitos: `spec.md:48`.
- [x] CHK021 Critérios de sucesso são verificáveis e continuam desmarcados até implementação: `spec.md:61`.

## Veredito

Apta para plano e decomposição de implementação. As marcações acima validam a presença e coerência dos requisitos. Não certificam código, testes de produto, migração ou deploy.
