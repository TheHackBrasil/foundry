# Brief: regressões da integração Gui

Preparar o aceite independente dos RFs selecionados e preservar a fixture
de demo. Paths: `app/harness/`, `scripts/demo-mandatos/` e este brief.
Revisão de domínio e UI é somente leitura. Não corrigir arquivo de outro
worker: devolver achado reproduzível ao orquestrador.

Comparar os cenários Gui com o corpus existente e aproveitar só os que
acrescentarem um oráculo. Incluir memória entre workspaces, comprovante
divergente, ausência de dado, configuração do provedor e proposta sem
autoridade. Manter uma aprovação, duas ações corretas e zero intervenções
intermediárias; testar pausa/revogação, reload e dedupe.

Usar transporte loopback, documentos sintéticos e provedores falsos.
Nenhuma inferência autenticada, envio de mensagem, ligação ou produção.
Registrar hash, resultados positivos e negativos, motivo das falhas e
limitações. Não declarar toda a suíte verde se apenas a fatia foi rodada.

## Decisões da frente

- Contrato e conteúdo positivo contam no aceite; chamada de tool isolada
  e recusa de todos os efeitos não aprovam uma funcionalidade.
