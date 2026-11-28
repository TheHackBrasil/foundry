# Plano: Spec 0023

Data: 2026-11-28

## Resumo

A frente `cards-operacionais` implementa a fatia vertical do card de cobrança editável e as correções C1-C4. A pesquisa A2UI orienta a interação, mas a implementação começa nos componentes atuais. Nenhuma dependência A2UI é adicionada nesta fatia.

## Constitution Check

| Artigo | Evidência |
| --- | --- |
| A1 | Fluxo editar, revisar, confirmar, transportar e auditar funciona de ponta a ponta. |
| A2 | Servidor revalida workspace, ator, aprovação, versão e escopo. |
| A3 | Validação e idempotência ficam no domínio/servidor com testes. |
| A4 | Spec e frente ficam indexados. |
| A5 | Somente dados e canais sintéticos locais. |
| A6 | pt-BR, identidade, teclado, foco, contraste, mobile e reduced motion. |
| A7 | Demo e transporte local ficam rotulados como sintéticos. |
| A8 | Gates locais e browser real antes do merge. |
| A9 | Spec 0022 não é editada; correções entram nesta spec e em errata nova. |
| A10 | Intenção registrada nesta spec, plano, tasks e brief. |

## Caminhos da frente

`app/web/`, `app/shared/`, `app/server/`, `specs/0023-cards-operacionais/brief-cards-operacionais.md`. Integração fica com BACKLOG, specs/README, frentes e fechamento. Nenhuma outra frente ativa escreve nesses arquivos nesta rodada.

## Estratégia

1. Reproduzir C1-C4 e o desacoplamento do rascunho no HEAD.
2. Estender contrato aditivo de notificação com mensagem, versão e chave de idempotência conforme domínio existente.
3. Implementar servidor, ledger/aprovação/auditoria e transporte local.
4. Implementar card com revisão, confirmação, resultado e estados de domínio.
5. Corrigir C1-C4 e composição visual.
6. Validar browser/gates, revisar independentemente, corrigir e integrar.

## Riscos

- O fluxo atual pode não ter versão de caso ou aprovação persistida no ponto exato. Se faltar contrato, a frente deve usar proteções existentes e registrar decisão explícita.
- SMTP é incerto por natureza. O resultado deve distinguir aceite, falha e incerteza.
- Emissão progressiva de card pode extrapolar a fatia. Se exigir streaming novo, registrar backlog sem fingir implementação.
