# Checklist: Spec 0027

Revisão dos requisitos, não da implementação. Data: 2026-11-28. Áreas: autorização, superfície pública, afirmações factuais e privacidade.

## Completude

- [x] CHK001 Histórias têm Dado/Quando/Então e resultados observáveis: `spec.md:15`; RFs em `spec.md:31`.
- [x] CHK002 Fora de escopo delimita efeitos e importações indevidas: `spec.md:11`.
- [x] CHK003 Não há decisão bloqueante sem resposta; escolhas de configuração/experimento estão delimitadas: `spec.md:74`.

## Riscos especificados

- [x] CHK010 Origem/relação factual faz parte da validação. Evidência: `spec.md:34` (RF2).
- [x] CHK011 Reparo é limitado e não cria revisão humana rotineira. Evidência: `spec.md:36` (RF4).
- [x] CHK012 Evidência externa não concede autorização. Evidência: `spec.md:40` (RF8).
- [x] CHK013 Memória não substitui mandato atual. Evidência: `spec.md:41` (RF9).
- [x] CHK014 Transcrição e contexto de inferência estão distinguidos. Evidência: `spec.md:43` (RF11).
- [x] CHK015 Histórico descartável não apaga auditoria operacional. Evidência: `spec.md:45` (RF13).
- [x] CHK020 Privacidade, publicação, simulação e a11y têm requisitos explícitos: `spec.md:48`.
- [x] CHK021 Critérios de sucesso são verificáveis e continuam desmarcados até implementação: `spec.md:61`.

## Veredito

Apta para plano e decomposição de implementação. As marcações acima validam a presença e coerência dos requisitos. Não certificam código, testes de produto, migração ou deploy.
