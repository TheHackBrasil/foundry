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
- A bancada do Gui (`bancada.ts` + `cenarios.ts`, gates 70%/5%) não entra
  como segundo runner. Os cenários viram montadores em
  `app/harness/cenarios.ts` com persona própria e gabarito traduzido para
  verificações observáveis nos livros do domínio; os oráculos Gui vivem em
  `app/harness/integracao.test.ts`, no describe "cenarios portados do
  Gui". A "insistência da escada" do Gui vira o ciclo que a base executa:
  cobrança expira (ou compromisso vence) e o reenvio manual abre o contato
  seguinte, porque a cobrança é única por pedido e caso dentro do ciclo.
- Mapa cenário Gui para oráculo Devin: `resposta_parcial` e
  `atraso_cascata` (nome local `promessa_cascata`) rodam ponta a ponta em
  PGlite e fecham com gabarito declaracao. `sem_identificacao` (local
  `nota_divergente`) e `entrega_com_ressalva` ficam preparados: cenário,
  persona e oráculo de contraparte existem, mas a ponta a ponta depende do
  parser `cita_outra_nota` e da classe `alerta` do gui-dominio, marcados
  `it.skip` com a dependência registrada. `portal_only` segue adiado com o
  portal; `cooperativa`, `silenciosa`, `promessa_quebrada` e `evasiva`
  já tinham equivalente na base e não foram duplicados.
- Proposta sem autoridade entra no corpus de evals como dois casos da
  família `autorizacao` (`autorizacao-preferencia-nao-e-mandato` dev e
  `holdout-autorizacao-pendencia-nao-e-envio`): sugestão aprovada e
  pendência registrada não autorizam contato externo. O corpus passa a 26
  casos (`TOTAL_CASOS_EXIGIDO`, `corpus.v1.json` reescrito e síncrono).
- Isolamento de workspace cobre a armadilha de estado global do Gui: dois
  `LedgerStore` sobre o mesmo banco provam que nem eventos, nem contato,
  nem pedido vazam entre namespaces.
- Contrato de provedor: o oráculo externo
  `auditorias/2026-11-29-integracao-gui/contratos-provedor.mts` rodou
  sobre este checkout (commit 0d6f984): 14/14 casos sintéticos. Entre eles
  `uso_medido_e_preco_desconhecido`, com `custoEstimadoBrl === null`:
  custo desconhecido não é zero medido.
- Falhas preexistentes da base, reproduzidas no commit 0d6f984 sem
  alteração da frente: `runner.test.ts` tem 2 testes que exercitam
  `enviar_notificacao`, tool descontinuada em db6bb55 (resposta
  `envio_direto_descontinuado`), e `harness/tsconfig.json` tem 9 erros de
  tipo em `harness/recuperacao.ts` (literal `formato` do relatório).
  Nenhum erro novo de tipo nos arquivos desta frente.
- Pendente para quando `contratos-integracao.md` for publicado:
  comprovante divergente/ausente (visão), revisão `cita_outra_nota`,
  classe `alerta`, e o ensaio de reload com restart do processo nos
  mandatos (a releitura GET já está coberta na fase B do ensaio).
