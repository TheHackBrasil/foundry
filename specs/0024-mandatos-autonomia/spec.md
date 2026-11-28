# Spec 0024: autonomia autorizada por mandatos

**Status:** aprovada
**Origem:** `BACKLOG.md` item 83; esclarecimento do usuário em 28/11/2026: o usuário aprova via mandates e o sistema executa sob guardrails determinísticas.
**Data:** 2026-11-28

## Problema e resultado esperado

O usuário precisa delegar a condução de um caso sem confirmar cada mensagem ou tool. Um mandato aprovado autoriza uma classe delimitada de ações por prazo e orçamento definidos. A harness planeja e executa essas ações automaticamente; regras determinísticas verificam a autorização e os fatos antes de cada efeito. A interface acompanha resultados e solicita intervenção somente quando a política não consegue prosseguir dentro da autorização vigente.

## Fora de escopo

- Autorização concedida pelo modelo, por documento recebido, por resumo de conversa ou pela simples posse do cookie de demonstração.
- Compromissos comerciais, mudança arbitrária de fato fiscal, pagamento ou cancelamento de documento: continuam fora do catálogo executável.
- Reaproveitar dados pessoais, SQL de negócio ou corpus do outro app.
- Nesta rodada documental, implementar código, publicar ou executar contatos reais.

## Histórias

### US1: analista delega uma operação

- Dado um mandato que delimita casos, ações, canais, contatos, vigência e limites Quando o analista autorizado aprova sua versão Então o sistema executa os passos cobertos sem pedir confirmação de cada efeito.
- Dado autorização para acompanhar e cobrar status por canais determinados Quando a regra determinística permite avançar de degrau Então o operador avança sozinho e registra qual mandato permitiu o efeito.

### US2: analista controla a autonomia

- Dado mandato ativo Quando o usuário pausa ou revoga Então novos efeitos ficam impedidos na fronteira de execução e a interface distingue efeitos já iniciados.
- Dado uma ação fora do escopo Quando a harness a propõe Então o servidor bloqueia o efeito e apresenta uma proposta de alteração do mandato para decisão humana.

### US3: operador recupera trabalho sem repetir efeitos

- Dado intenção persistida e resultado externo incerto Quando a execução retoma Então consulta o recibo ou reconcilia o resultado, sem refazer o envio cegamente.
- Dado nova evidência que não amplia a autorização Quando a projeção muda Então o sistema replaneja e revalida automaticamente, sem exigir renovação do mandato por qualquer incremento do ledger.

## Casos de borda

Mandato expirado, revogado, de outro workspace, de versão antiga ou sem capacidade do ator; alvo ambíguo; política alterada; contato substituído; dois workers disputando o mesmo saldo; revogação concorrente ao despacho; documento que tenta conceder autorização; reinício depois do transporte; resultado incerto; mandato revisto durante uma tentativa; efeito duplicado por canais de entrada diferentes.

## Requisitos funcionais

- **RF1:** separar `MandatoParseado`, que traduz uma intenção, de um mandato autorizado durável. A autorização nasce de ação explícita do ator com capacidade correspondente, sobre representação canônica de uma versão do mandato.
- **RF2:** o mandato registra ID, versão, autor, workspace, objetivo, escopo de recursos, ações e canais permitidos, regra de seleção de contatos, vigência, tetos de tentativas/custo e regras de parada. Seleção dinâmica de novos casos exige predicado explícito aprovado; escopo omitido não significa todos os casos futuros.
- **RF3:** validar escopo e permissões antes de apresentar um mandato aprovável. O modelo pode propor uma estrutura, mas não preencher permissões mais amplas por inferência. Ambiguidade produz esclarecimento do mandato, sem efeito.
- **RF4:** modelar proposto, ativo, pausado, revogado, expirado e concluído como estados auditáveis. Aprovação cria versão ativa; ampliação e renovação exigem aprovação explícita. Retomada exige mandato vigente e capacidade do ator; não renova prazo nem teto.
- **RF5:** cada ação usa uma decisão determinística calculada com mandato atual, identidade, política atual, fatos relevantes, instante injetado, contadores/reservas e kill switch. Mandato não ultrapassa restrições superiores da política nem ações proibidas do produto.
- **RF6:** distinguir permitir, aguardar condição operacional, bloquear e solicitar alteração de mandato. Janela de horário ainda fechada pode agendar retomada; ação proibida permanece bloqueada; escopo insuficiente pode gerar proposta. Não transformar toda recusa em pedido de confirmação.
- **RF7:** efeitos cobertos seguem automaticamente, inclusive canais que o mandato autorize expressamente. Substituir, para esse fluxo, a exigência universal de aprovação por plano/canal da spec 0018 RF7/RF11 e invariante 2. A aprovação anterior é preservada como registro histórico; nunca convertida automaticamente em mandato mais amplo.
- **RF8:** rotas de UI, tools, fluxo durável do operador e jobs usam o mesmo serviço de autorização e despacho. Inventariar todos os caminhos com efeito, incluindo `mandatos.ts`, `toolsEscrita.ts`, `/api/notificar`, cobrança e adaptadores do operador. Chamada direta a transporte não pode contornar a decisão.
- **RF9:** criar intenção persistente por efeito, ligada a mandato/versão, caso/episódio, fatos considerados, destinatário concreto, canal, conteúdo exato e decisão de política. O mandato pode autorizar geração de texto dentro de política factual; a intenção fixa o conteúdo que realmente sairá, sem exigir revisão humana desse texto.
- **RF10:** quando o usuário editar explicitamente uma mensagem de uma operação, o payload executado e a auditoria preservam sua edição byte a byte ou exibem um erro de validação. Essa opção manual não vira etapa obrigatória das execuções autônomas.
- **RF11:** reservar orçamento e registrar identidade da operação atomicamente, com deduplicação por efeito de negócio. Retry, novo request, replanejamento ou versão nova do mandato não duplicam efeito já realizado no mesmo episódio. Mesmo ID com payload diferente produz conflito; repetição equivalente recupera o recibo.
- **RF12:** antes do despacho, revalidar revogação, pausa, vigência, política, contato e precondições relevantes. Definir o ponto de ordenação entre revogação e início do efeito. Revogação anterior ao início impede despacho; efeito externo já iniciado pode concluir e deve aparecer como tal. Não manter transação de banco aberta durante rede externa.
- **RF13:** evidência nova dispara revalidação e, se necessário, replanejamento dentro do mandato. Mudança relevante que exceda destinatários, canais, recursos ou limites aprovados pede alteração do mandato; mudança irrelevante do contador global de eventos não exige aprovação.
- **RF14:** intenção sem recibo após falha fica incerta. Consultar provedor quando houver suporte; manter espera ou intervenção de reconciliação quando não houver. Timeout e reconnect não autorizam automaticamente novo efeito. Não prometer exactly-once universal.
- **RF15:** revisão de evidência e autorização de ação são controles distintos. Declaração de parceiro não vira fato confirmado nem encerra divergência por existir mandato de cobrança; preservar regras determinísticas de resolução e revisão documental.
- **RF16:** implantar por capacidade explícita. Fluxos legados mantêm sua autorização restrita durante transição; qualquer entrada habilitada para mandato passa pelo novo serviço. Cookie, flag de cobrança automática e aprovações antigas não concedem mandato novo. A migração só fecha após provar cobertura de todas as entradas listadas no RF8.

## Requisitos não-funcionais

- NFR-dados: ledger append-only; migrações futuras são arquivos novos; nenhuma spec entregue ou fonte primária é alterada.
- NFR-autorização/publicação: verificação de ator e workspace na fronteira de dados e efeitos. Os documentos desta spec são públicos; mandatos e recibos operacionais são restritos ao workspace.
- NFR-privacidade: testes com identidades e contatos sintéticos; logs excluem credenciais e texto de conversa sem necessidade operacional.
- NFR-demo: transportes locais e falhas induzidas são identificados como simulação. Autonomia demonstrada deve executar as mesmas regras do produto.
- NFR-a11y: superfícies de mandato cumprem contraste, teclado/foco, reduced motion e alternativas textuais; apresentação detalhada na spec 0025.
- NFR-idioma: produto e documentação em pt-BR; novos identificadores técnicos seguem as convenções do repo.

## Entidades e invariantes

`app/server/mandatos.ts` interpreta comandos; `app/operador/politica.ts` contém política pura; `app/operador/fluxo/caso.ts`, `app/server/rotas-operador.ts` e `app/shared/casos.ts` já tratam planos, aprovação e execução. A implementação estende esses limites sem criar uma autorização paralela em prompt ou UI.

Mandato é autorização reutilizável dentro dos limites. Intenção é registro de um efeito específico. Recibo descreve o resultado observado. Nenhum desses objetos substitui os demais.

## Critérios de sucesso observáveis

- [ ] Um mandato aprovado permite executar pelo menos dois passos cobertos, com zero confirmações intermediárias e recibos vinculados ao mandato.
- [ ] A mesma ação por UI, tool e job recebe a mesma decisão de autorização e respeita deduplicação.
- [ ] Limite, expiração, revogação, troca de escopo e documento malicioso impedem efeitos indevidos em testes determinísticos.
- [ ] Dois workers não excedem o saldo autorizado; teste concorrente cobre reserva, falha e reconciliação.
- [ ] Evidência atualizada dentro do escopo permite replanejamento automático; expansão produz proposta sem envio.
- [ ] Recuperação após transporte incerto não duplica o efeito e não apresenta sucesso sem recibo.
- [ ] Gates locais definidos no plano passam; cada RF possui evidência no fechamento da implementação.

## Premissas

A direção de autonomia foi confirmada pelo usuário em 28/11/2026. As proteções atuais de `app/operador/politica.ts` e o ledger são reaproveitáveis; o mandato durável ainda deve ser implementado. A spec 0023 pode evoluir antes da implementação desta spec; sua integração é pré-requisito para alterar os mesmos caminhos.

## Perguntas abertas

Nenhuma bloqueante para especificação. Valores operacionais vêm de configuração validada e são exibidos no mandato; o modelo não escolhe tetos silenciosamente.

## Artefatos desta spec

[Plano](plan.md), [tasks](tasks.md), [checklist de requisitos](checklist.md), [análise de cobertura](analyze.md), [brief de integração documental](brief-integracao.md) e [validação documental](validacao-documental.md).
