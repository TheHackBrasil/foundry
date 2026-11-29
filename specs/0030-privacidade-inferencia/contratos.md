# Contratos de exposição de dados para inferência

Data: 2026-11-28. Especificação de comportamento futuro; nenhum tipo abaixo é apresentado como implementado.

## Limites de confiança

O usuário pode consultar dados completos conforme suas capacidades. Essa capacidade não significa permissão para enviá-los a qualquer provedor. Documento, mensagem, nome de arquivo, resultado de tool e saída de modelo são dados não confiáveis para conceder autorização.

No SaaS, a fronteira confiável proposta abrange o backend e o armazenamento autorizados do Forseti. Na 0031, o manifesto declara quais componentes ficam no ambiente do cliente. Nenhuma dessas definições transforma logs externos, modelos de desenvolvimento ou observabilidade terceirizada em destinos implicitamente permitidos.

## Política e decisão

`InferenceDataPolicy` contém workspace, versão, autor com capacidade, vigência, finalidades, schemas/projeções permitidos, classes proibidas, perfis de destino, retenção e modo. O cliente envia uma referência à política; o servidor carrega sua versão vigente e aplica restrições adicionais do mandato, quando existirem.

`ExposureDecision` devolve `allow`, `local_only` ou `block`, com código de motivo, versão e projeção validada. A chamada passa por decisão antes de serializar e por validação imediatamente antes do transporte. Mudança de versão invalida decisão ainda não despachada. Um pedido já enviado recebe recibo histórico; mudança posterior não desfaz a exposição.

Não há regra universal permitindo números ou datas: quantidades, preços, coordenadas e combinações de fatos podem ser sensíveis. Cada projeção declara o necessário à tarefa. Autorizações diferentes nunca são unidas para ampliar escopo.

## Projeção e referências

`InferenceProjection` descreve finalidade, versão do schema, fatos mínimos, referências opacas e proveniência suficiente para validação. Extratos e texto livre entram somente por campos explicitamente permitidos. Campo novo não é automaticamente enviado.

`OpaqueReference` usa identificador aleatório sem embutir identidade. `ReferenceMap` mantém vínculo com workspace, caso, execução, finalidade, recurso autorizado e expiração; armazenamento e acesso são restritos. Não reutilizar pseudônimo estável entre clientes. Resolver uma referência exige validação atual; conhecer seu texto não basta.

Exemplo sintético de projeção possível, condicionado à política da tarefa:

```json
{
  "caseRef": "case_demo_a",
  "contactRef": "contact_demo_b",
  "facts": {
    "status": "aguardando_comprovante",
    "deadlineExceeded": true
  },
  "allowedIntent": "solicitar_comprovante"
}
```

O modelo pode sugerir a intenção. O executor verifica o mandato e resolve contato e documento sem aceitar endereço livre do modelo. O transporte recebe o texto final montado e validado com fatos completos autorizados. O resultado de tool retorna uma projeção do recibo, sem devolver destinatário ou corpo completo à LLM.

## Transporte e perfil de provedor

`ProviderDataProfile` identifica conta/projeto, endpoint, modelo e recursos permitidos, condições de retenção/treinamento, regiões declaradas, fonte, data de verificação e validade da avaliação. Informação desconhecida não equivale a ausência de retenção. Perfil é configuração revisada; não consulta contratos privados nem altera contas automaticamente.

O adaptador recebe somente `PreparedInferenceRequest` após a política. Redirecionamento HTTP, fallback para outro host, telemetria do SDK e recursos hospedados precisam manter a decisão válida ou ser recusados. Credencial vem do secret store e só é enviada ao endpoint autenticado permitido. O recibo omite esse valor.

Um schema do TypeScript não impede chamadas HTTP por si só. A implementação combina portas estreitas, busca de clientes diretos, testes de transportes e, na implantação 0031, controle de saída de rede. A garantia publicada se limita à cobertura demonstrada.

## Recibo e prévia

`ExposureReceipt` registra IDs opacos de request/run, tentativa, finalidade, versão da política e da projeção, provedor/modelo efetivo, decisão, classes e caminhos de campos permitidos/removidos, contagens observadas, estado do transporte e referência à evidência autorizada.

Prévia usa a mesma projeção que será serializada. O recibo referencia o pedido daquela tentativa, não uma reconstrução posterior. Conteúdo transformado é efêmero e opcional; quando não retido, a UI mostra apenas metadados e informa que o conteúdo não está disponível. Não incluir valores proibidos em hash simples, texto de erro, razão do bloqueio ou contagem que revele o valor.

## Retenção e continuidade

O mapa de referências de conversa pode expirar. A execução durável guarda a intenção e os vínculos de domínio autorizados, não depende de pseudônimos expirados para retomar. A retomada carrega mandato e fatos atuais e emite novas referências quando precisar de inferência. Limpeza de chat não apaga o ledger nem interrompe trabalho autorizado.

Na implementação, `dados.md` deve fixar TTL, acesso, descarte e efeito em backups para cada categoria. Proibir corpos brutos em logs por padrão inclui respostas de erro do provedor. Retenção zero do provedor exige evidência específica; recibo local descreve a configuração aplicada e não demonstra eliminação remota.

## Oráculo de aceitação

O avaliador conhece marcadores sintéticos que a IA não recebe como lista de teste. Captura as requisições de cada adaptador antes da rede e inspeciona persistência/telemetria relevante após sucesso, erro e retomada. Em execução com modelo real, usa dados sintéticos e registra o destino efetivo; captura local não atesta a retenção interna desse destino.

PASS exige efeito de negócio correto, autonomia, isolamento e ausência dos marcadores proibidos nos pontos observados. Testes incluem dado comercial sem PII, caminho de compactação, OCR/voz ativo, referência forjada, política alterada, saída codificada e fallback para destino inelegível. Casos de reidentificação por combinação são avaliados sobre os campos permitidos; trocar nomes por referências não encerra essa análise.

O avaliador distingue destinos de IA/telemetria de transportes de negócio. Um dado necessário enviado ao destinatário coberto pelo mandato não é, por si, vazamento para a IA; o teste verifica sua ausência no contexto e nos destinos que a política proíbe. Retornar esse dado ao modelo na síntese seguinte continua proibido quando não houver permissão de exposição.
