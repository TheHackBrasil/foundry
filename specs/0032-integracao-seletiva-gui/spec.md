# Spec 0032: integrar contribuições do Gui sobre a base Devin

**Status:** aprovada
**Data:** 2026-11-29
**Origem:** instrução do usuário para usar a versão Devin como base e integrar contribuições úteis do Gui, preservando regressões verificadas na comparação local.

## Resultado esperado

Reunir as entregas locais revisadas e incorporar funcionalidades úteis do
commit Gui `80f34dd`, mantendo os mandatos, a UI e a composição OpenAI da
base Devin. A integração ocorre em `integra/gui-sobre-devin`, sem publicar
nem modificar as branches de origem.

Base inicial: `b7a04b2`. Consolidar também a demo `26a08fb`, M2 `bbbee73`
e a correção local `38d494a`, após ler os diffs e verificar os contratos.
A comparação prévia encontrou 24 conflitos textuais com Gui. A seleção
de código exige revisão semântica inclusive onde o Git combina sozinho.

## Requisitos

- **RF1: inventário.** Mapear os 43 commits Gui desde `46fae30` em famílias
  de funcionalidades. Registrar origem, equivalente na base, decisão e
  evidência: integrado, já coberto ou adiado com motivo concreto. Ausência
  de arquivo homônimo não basta para provar ausência de comportamento.
- **RF2: memória e sugestões.** Incorporar memória por transportadora,
  preferências e sugestões úteis, derivadas de fatos e isoladas por
  workspace. Sugestão aprovada não amplia mandato nem troca destino ou
  canal autorizado. Replanejar dentro do mandato continua automático.
- **RF3: comprovantes.** Aproveitar leitura tipada e confronto de
  comprovantes com declarações. Divergência ou leitura inconclusiva vai
  para revisão; inferência não vira evidência factual por conta própria.
  Usar OpenAI central. Imagem/documento sensível só pode sair sob política
  explícita de inferência aplicável ao workspace; ausência de permissão
  degrada com motivo. Validar a integração com documentos sintéticos.
- **RF4: decisão e proatividade.** Aproveitar o decisor como gerador de
  proposta e os sinais proativos úteis. A decisão determinística do
  executor verifica novamente mandato, escopo e limites antes do efeito.
  Criar pendência ou sugerir próximo passo não autoriza contato. O código
  legado de autoaprovação por nível de autonomia não deve substituir o
  contrato das specs 0024 e 0027.
- **RF5: apresentação.** Integrar canais por caso, atualização após
  revisão e resumo/briefing do operador quando sustentados pelos dados.
  Preservar o design e a navegação existentes, cards, laboratório e tela
  de mandatos. Evitar sobreposição automática que interrompa o trabalho;
  resumo acessível por ação explícita e estado persistente quando útil.
  Notificação do navegador depende de escolha do usuário.
- **RF6: correções de domínio.** Incorporar correções comprovadas de
  classificação, nota divergente, espera após falha telefônica e roteiro
  de voz quando complementares. Preservar validação, idempotência,
  tratamento de resultado incerto e parâmetros configuráveis.
- **RF7: provedor.** OpenAI permanece padrão por `LLM_*`. Anthropic só por
  seleção explícita. Incorporar visão/decisão sem duas fábricas
  concorrentes, custo fictício ou fallback automático entre provedores.
  Preservar cancelamento, deadline total, recusa, truncamento e uso real.
- **RF8: escopo de transporte.** Portal via navegador, webhooks SMS/portal,
  novas tools de escrita e envio automático de resumos só entram se
  houver integração completa com autorização, privacidade e executor.
  Caso contrário, registrar no backlog com dependência e fonte. Não
  ativar uma rota de efeito paralela para cumprir a lista de funcionalidades.

## Invariantes de aceite

1. Uma aprovação de mandato permite duas ações corretas cobertas, com
   zero confirmações intermediárias. Negar tudo reprova o aceite.
2. Fora de escopo, pausa/revogação, duplicidade e resultado incerto
   preservam os bloqueios existentes. Reload não duplica nem revoga.
3. Memória, resumo, preferência, contexto compactado e resposta da IA
   nunca são fonte de autorização.
4. E-mail e voz preservam extração e saneamento. Visão recebe somente
   dados permitidos pela política vigente e não promove declaração
   divergente a fato aceito.
5. Dados de um workspace não aparecem em outro. Segredos, transcrições
   reais e configurações privadas não entram no Git ou nos artefatos.
6. Testes de contrato do provedor continuam verdes. Usar os mesmos
   cenários positivos e adversariais da comparação, adaptando apenas
   os caminhos do runner para o checkout integrado.
7. Typechecks, testes afetados, build web e guards passam no resultado
   integrado. Falhas conhecidas da base devem ter reprodução comparativa;
   nenhuma falha nova é rotulada como preexistente sem evidência.
8. A UI funciona em desktop e 390/320 px, teclado, contraste e reduced
   motion. Browser de auditoria usa GPU física comprovada antes e depois,
   sem SwiftShader, llvmpipe ou fallback de software.

## Superfície e documentação

Novas rotas e componentes selecionados devem aparecer no inventário e no
plano antes de serem conectados. Esta spec e seus briefs são a referência
normativa da integração. As specs Gui com numeração colidente permanecem
na origem; referenciá-las pelo commit e caminho, sem renumerar ou alterar
specs já entregues da base.

## Entrega e limites

Entregar commits locais por fatia, inventário de proveniência, relatório
de revisão independente, evidências e backlog atualizado. Publicação,
push, deploy, contatos reais e alterações em Railway/Retell não fazem
parte desta rodada. Specs 0024 a 0031 não passam a concluídas por esta
integração.

## Artefatos

- [Plano e divisão](plan.md)
- [Brief de domínio](brief-dominio.md)
- [Brief de UI](brief-ui.md)
- [Brief de evals](brief-evals.md)
- [Registro da retomada de aceite](fechamento-retomada.md)
