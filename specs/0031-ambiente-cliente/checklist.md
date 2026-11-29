# Checklist: Spec 0031

Revisão dos requisitos em 2026-11-28. Área de risco: exposição de dados, autorização, publicação e afirmações comerciais. Marcações avaliam a presença dos requisitos, não o produto implementado.

- [x] CHK001 Modos identificam componentes e fronteiras. Evidência: `spec.md:40` (RF1).
- [x] CHK002 Conector usa acesso mínimo e projeção autorizada. Evidência: `spec.md:41` (RF2).
- [x] CHK003 Ausência de modelo não aciona fallback ou download externo. Evidência: `spec.md:42` (RF3).
- [x] CHK004 Controle de rede inclui auxiliares e permite canais de negócio autorizados. Evidência: `spec.md:43` (RF4).
- [x] CHK005 Segredos, capacidades e suporte têm restrição. Evidência: `spec.md:44` (RF5).
- [x] CHK006 Execução durável independe da página e revalida autorização. Evidência: `spec.md:45` (RF6).
- [x] CHK007 Restauração não reativa autorização revogada. Evidência: `spec.md:46` (RF7).
- [x] CHK008 Pacote é sintético e reproduzível antes de oferta real. Evidência: `spec.md:47` (RF8).
- [x] CHK009 UI e claims refletem modo efetivo e medidas. Evidência: `spec.md:48` (RF9).
- [x] CHK010 Aceite exige isolamento observado e autonomia positiva. Evidência: `spec.md:49` (RF10).

## Veredito

Requisitos aptos para o plano. Fontes, limites, casos de borda, critérios positivos e condições de indisponibilidade estão explícitos. Decisões operacionais pendentes ficam fechadas por padrão até configuração, sem exigir escolha de fornecedor ou nova autorização do usuário nesta rodada documental.
