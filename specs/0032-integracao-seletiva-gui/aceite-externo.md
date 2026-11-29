# Aceite externo local da integração Gui

Data: 2026-11-29. Segunda instância: Codex. Candidato: `fd466446f4e6c8cac162b6e2ebc6205a2eb657cf`.

O runner externo original `verificar-final.py` terminou com exit 0 em checkout limpo e HEAD estável. Os seis contratos passaram: provedor 14, resumo/UI 3, privacidade 5, metadados 1, cotas/escopo 2 e evidência 2. Total: 27 casos sintéticos. Syntax guard, repo guard (11 checks), prose evals e diff check passaram.

Foram lidas as correções `312508d`: assinatura restrita para MIME nas duas rotas, preservação do MIME no encaminhamento e ação de conclusão de comprovante sem pedido. O cenário positivo externo confirmou PDF/PNG nas duas rotas com bytes e MIME corretos. A aprovação não declara entrega validada nem gravação em pedido inexistente.

A evidência visual da retomada registra Chrome 152 com AMD RX 580, composição e rasterização aceleradas antes e depois. A inspeção independente da captura em 320 px confirmou a ação disponível, mas identificou conteúdo cortado dentro do card. Esse problema de layout segue para a spec 0033; não invalida os contratos de domínio verificados.

**Veredito:** integração local aceita. Não houve publicação. Esta rodada não prova inferência real, telefonia real nem implantação privada completa.

Artefatos locais na raiz do workspace: `auditorias/2026-11-29-integracao-gui/verificacao-codex-final/resultado.json` e `final-ui-retomada/`. Os gates anteriores de testes, types, build e ensaio durável estão discriminados em `fechamento-retomada.md`; não foram reapresentados como novas execuções desta segunda instância.
