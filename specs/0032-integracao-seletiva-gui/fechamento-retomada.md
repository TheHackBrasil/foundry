# Registro da retomada de aceite

Data: 2026-11-29. Branch: `integra/gui-sobre-devin`. Base reproduzida: `eae9821`.

Este registro corrige duas falhas encontradas depois do primeiro relatório. Ele não reabre specs entregues nem altera os adiamentos de portal, SMS, transporte real e credenciais.

## Defeitos reproduzidos

1. PDF e PNG divergentes voltavam com bytes corretos, mas MIME errado nas duas rotas de evidência. A rota da revisão respondia `application/octet-stream`; a rota do caso respondia `text/plain`.
2. A gaveta de revisão escondia a ação positiva de um comprovante sem pedido, embora a API permitisse concluir esse item.

## Correção local

- `documento_diverge` e `leitura_inconclusiva` passaram a preservar `mimeType` no payload da revisão.
- As duas rotas passaram a reconhecer PDF e imagens por assinatura, com fallback restrito ao MIME declarado quando ele pertence à mesma allowlist de comprovante. HTML, SVG e tipos desconhecidos voltam como `application/octet-stream`.
- O isolamento por workspace, os bytes, `private, no-store` e a CSP `default-src 'none'; sandbox` foram preservados.
- `acaoAprovarRevisao` passou a permitir comprovante sem pedido com o rótulo `Concluir revisão`. Comprovante vinculado usa `Registrar veredito`. Nenhum rótulo declara entrega validada nem gravação em pedido ausente.

Commit da correção: `312508ddb82871a2836540683660c10b2c83c36b`.

## Verificação desta retomada

| Verificação | Resultado |
|---|---|
| Typecheck app | exit 0 |
| Typecheck web | exit 0 |
| `integracao-gui.test.ts` | exit 0, 58/58 |
| `DrawerRevisao.test.ts` | exit 0, 15/15 |
| Build web | exit 0 |
| `contrato-evidencia.mts` sem alteração | exit 0, 2/2, HEAD `312508d` |
| Revisão nativa curta | DESBLOQUEADO, sem P0/P1 nos dois bugs |
| Repo guard | exit 0, 11/11 |
| Prose evals | exit 0, 0 duras |
| `git diff --check` | exit 0 |

O runner externo confirmou HTTP 200, `application/pdf` ou `image/png` e bytes idênticos nas duas rotas para PDF e PNG.

## Evidência de browser

Browser físico: Chrome 152, AMD RX 580, ANGLE OpenGL, Mesa, hardware acelerado. SystemInfo foi capturado antes e depois. Não houve SwiftShader nem llvmpipe.

Em workspace sintético próprio e gravável:

- PDF divergente abriu no viewer de PDF da revisão.
- PNG divergente abriu como imagem.
- As quatro URLs de evidência responderam 200 com o MIME correto, `private, no-store` e CSP sandbox.
- O botão `Concluir revisão` apareceu em desktop, 390px e 320px, sem rolagem horizontal.
- O contraste medido do botão foi 10.81 nos temas claro e escuro.
- O clique concluiu o item sem pedido; a API passou a responder status `aprovado`. A tela não declarou entrega validada nem gravação em pedido.
- A verificação usou `prefers-reduced-motion: reduce` no fluxo de conclusão.
- `GET /api/casos/:id/canais` e `GET /api/operador/resumo` responderam 200. O e-mail do caso apareceu como controle ativo e o briefing mostrou o escopo do resumo.

Capturas e JSON: `final-ui-retomada/` na auditoria desta rodada.

## Limites e pendência operacional

A correção é local e sintética. Não houve credencial, rede autenticada, contato real, push, deploy ou banco remoto. O reviewer anterior `39f9cd56` não pôde ser retomado pela ferramenta; um reviewer nativo novo fez a revisão curta com o mesmo escopo. Codex executará os runners finais numa segunda instância antes do aceite externo definitivo.
