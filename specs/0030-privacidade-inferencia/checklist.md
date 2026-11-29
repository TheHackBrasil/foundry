# Checklist: Spec 0030

Revisão dos requisitos em 2026-11-28. Área de risco: exposição de dados, autorização, publicação e afirmações comerciais. Marcações avaliam a presença dos requisitos, não o produto implementado.

- [x] CHK001 Histórias e critérios definem resultado útil e observável. Evidência: `spec.md:48` (RF1).
- [x] CHK002 Política inclui dado pessoal e segredo comercial. Evidência: `spec.md:49` (RF2).
- [x] CHK003 Referência opaca não concede autoridade e tem escopo/expiração. Evidência: `spec.md:51` (RF4).
- [x] CHK004 Extração inicial não envia bruto proibido para sanitização externa. Evidência: `spec.md:52` (RF5).
- [x] CHK005 Todos os caminhos ativos precisam de política ou bloqueio. Evidência: `spec.md:53` (RF6).
- [x] CHK006 Falha do verificador e destino incompatível impedem saída. Evidência: `spec.md:54` (RF7).
- [x] CHK007 Resolução no domínio não devolve dado completo à LLM. Evidência: `spec.md:55` (RF8).
- [x] CHK008 Retry e fallback revalidam política e orçamento. Evidência: `spec.md:56` (RF9).
- [x] CHK009 Retenção, treinamento e elegibilidade de conta são distintos. Evidência: `spec.md:57` (RF10).
- [x] CHK010 Retenção e limpeza não apagam ledger ou mandato. Evidência: `spec.md:58` (RF11).
- [x] CHK011 Recibo e UI não criam armazenamento padrão de transcrição. Evidência: `spec.md:59` (RF12).
- [x] CHK012 Autonomia positiva exige dois efeitos sem confirmação posterior. Evidência: `spec.md:63` (RF16).
- [x] CHK013 Claims e auditoria visual têm evidência e limites. Evidência: `spec.md:64` (RF17).

## Veredito

Requisitos aptos para o plano. Fontes, limites, casos de borda, critérios positivos e condições de indisponibilidade estão explícitos. Decisões operacionais pendentes ficam fechadas por padrão até configuração, sem exigir escolha de fornecedor ou nova autorização do usuário nesta rodada documental.
