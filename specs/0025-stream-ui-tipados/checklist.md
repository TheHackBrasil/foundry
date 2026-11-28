# Checklist: Spec 0025

Revisão dos requisitos, não da implementação. Data: 2026-11-28. Áreas: autorização, superfície pública, afirmações factuais e privacidade.

## Completude

- [x] CHK001 Histórias têm Dado/Quando/Então e resultados observáveis: `spec.md:15`; RFs em `spec.md:31`.
- [x] CHK002 Fora de escopo delimita efeitos e importações indevidas: `spec.md:11`.
- [x] CHK003 Não há decisão bloqueante sem resposta; escolhas de configuração/experimento estão delimitadas: `spec.md:74`.

## Riscos especificados

- [x] CHK010 Reset preserva cards e edição. Evidência: `spec.md:35` (RF3).
- [x] CHK011 Reconexão não repete escrita. Evidência: `spec.md:37` (RF5).
- [x] CHK012 Desconexão não revoga mandato. Evidência: `spec.md:38` (RF6).
- [x] CHK013 Fluxo autônomo não exige confirmação por efeito. Evidência: `spec.md:41` (RF9).
- [x] CHK014 Ação de UI é revalidada no servidor. Evidência: `spec.md:42` (RF10).
- [x] CHK015 Estado visual não fabrica resultado. Evidência: `spec.md:45` (RF13).
- [x] CHK020 Privacidade, publicação, simulação e a11y têm requisitos explícitos: `spec.md:48`.
- [x] CHK021 Critérios de sucesso são verificáveis e continuam desmarcados até implementação: `spec.md:61`.

## Veredito

Apta para plano e decomposição de implementação. As marcações acima validam a presença e coerência dos requisitos. Não certificam código, testes de produto, migração ou deploy.
