# Plano: Spec 0023

Data: 2026-11-28

## Resumo

A frente `cards-operacionais` executa as cinco ondas autorizadas em sequência: correção da operação, três cards, área de trabalho progressiva, integração A2UI real e revisão/simulação. A implementação reutiliza os componentes e serviços existentes. A2UI entra como camada declarativa carregada sob demanda, não como migração de runtime.

## Constitution Check

| Artigo | Evidência |
| --- | --- |
| A1 | Fluxos funcionam de caso a decisão, efeito local, recibo e persistência. |
| A2 | Servidor valida workspace, ator, escopo, aprovação, versão e idempotência. |
| A3 | Adaptadores, validação, idempotência e simulação ficam em funções testáveis. |
| A4 | Spec, frente e fechamento ficam indexados. |
| A5 | Somente dados e canais sintéticos locais. |
| A6 | pt-BR, identidade, a11y, mobile, teclado e reduced motion. |
| A7 | Simulações e demo têm rótulo explícito. |
| A8 | Gates locais e browser real antes do merge. |
| A9 | Spec 0022 não é editada; correções entram nesta spec e errata nova. |
| A10 | Intenção registrada nesta spec, plano, tasks e brief. |

## Caminhos da frente

`app/web/`, `app/shared/`, `app/server/`, `specs/0023-cards-operacionais/brief-cards-operacionais.md`. A frente é ampla porque contratos, UI e servidor precisam mudar juntos. Nenhum outro implementador escreve nesses arquivos nesta rodada.

## Estratégia técnica

1. Reproduzir falhas e medir baseline de bundle/interação.
2. Estender contratos aditivos com mensagem, versão, operação e chave de idempotência conforme domínio.
3. Implementar servidor, ledger, aprovação, auditoria, transporte local e proteções.
4. Implementar cards e área persistente sem duplicar telas concorrentes.
5. Emitir primeira UI útil após resultado estruturado suficiente e atualizar surface estável.
6. Adicionar dependências A2UI somente na onda 4, após confirmar compatibilidade, com lazy loading e adapters.
7. Implementar revisão documental e simulação dentro das capacidades existentes.
8. Medir, validar browser, revisar independentemente, corrigir e integrar.

## Riscos e limites

- A2UI é jovem; a implementação deve seguir documentação da versão instalada e reproduzir incompatibilidades antes de declarar bloqueio.
- O delta de 107,05 kB gzip do protótipo não é orçamento nem acréscimo medido no Forseti.
- O SMTP local pode aceitar sem garantir entrega final. Estado incerto permanece explícito.
- Se uma capacidade de simulação/comparação não existir no domínio, o contrato delimita o suporte em vez de criar controles falsos.
