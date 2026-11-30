# Guia do avaliador: teste da demo em produção

App em produção: https://forseti-production-fcb91f35.up.railway.app/

A demo mostra o ciclo completo do produto: documentos fiscais entram por
arquivo ou e-mail, o sistema cruza as fontes do pedido, abre um caso a
cada divergência e um operador de IA cobra a transportadora por e-mail,
WhatsApp e ligação até obter resposta. Cada passo fica registrado na
linha do tempo do caso e na trilha de evidências.

## Como o acesso funciona

Abra a URL. A primeira visita cria uma sessão própria (cookie do
navegador): seus envios, contatos e casos ficam isolados dos demais
visitantes. Em janela anônima cada sessão é nova.

A página inicial mostra também os exemplos públicos (três pedidos,
casos e revisões de demonstração). Eles são somente leitura: servem
para navegar, não aceitam ações reais. O teste real acontece na sua
sessão, a partir dos passos abaixo.

## Caminho 1: demonstração guiada, 5 minutos

Zero configuração. Não usa seu telefone nem seu e-mail: toda a
transportadora é sintética e rotulada como tal.

1. Na página inicial, clique em **Iniciar demonstração**.
2. O roteiro executa cinco etapas: cobrança por e-mail, resposta
   insuficiente da transportadora, retorno prometido, revisão do
   analista e conclusão.
3. Acompanhe cada etapa na linha do tempo e abra as evidências geradas.

É o caminho mais rápido para ver o produto andando. O caminho 2 usa os
canais de verdade, com mensagens chegando no seu aparelho.

## Caminho 2: fluxo real, com seu e-mail e celular

São três preparos de um minuto cada: agenda, documentos, acionar.

### Passo 1: agenda de contatos

O operador só fala com contatos cadastrados na sua sessão. No topo da
tela, botão **Agenda** abre a "Agenda dos 5 setores". Cadastre na parte
**transportadora** três contatos, um por canal:

- e-mail: seu endereço de e-mail
- WhatsApp: seu celular no formato +55 DDD número (ex.: +55 11 99999-0000)
- ligação: o mesmo celular

Sem contato do canal, o operador pula para o próximo da escada; sem
nenhum, o caso escala para o analista.

### Passo 2: enviar documentos que divergem

Botão **Enviar documento** na página inicial. Os formatos aceitos:
.xml (NF-e, CT-e, CC-e), .csv e .xlsx (planilha), .eml (e-mail com
anexo) e .pdf.

Para o teste, use o kit de exemplos do próprio app: na janela de envio,
baixe **nfe-ok.xml**, **cte-ok.xml** e **planilha.csv** e envie os três
juntos. O kit é montado para divergir de propósito: a NF-e declara 10
volumes e 495 kg, o CT-e declara 12 volumes e 520 kg, a planilha
confirma os números do CT-e e marca o embarque como atrasado.

O cruzamento abre casos de divergência automaticamente. Eles aparecem
em **Casos** (#/casos): um para peso (responsável: transportadora), um
para volumes (responsável: CD).

### Passo 3: acionar o operador

Abra o caso de **peso** (é o que cobra a transportadora) e clique em
**Acionar operador**. A partir daí a linha do tempo do caso mostra cada
decisão: o operador assume, consulta a agenda, planeja o contato e pede
aprovação. **Aprove o plano** quando o painel de aprovação aparecer
(basta o clique; a demo não pede senha).

### Passo 4: responder nos canais

A escada de contato é e-mail primeiro, depois WhatsApp, depois ligação.
Responda em qualquer um para interagir com o agente:

- **E-mail:** a cobrança chega no endereço cadastrado. Responda o
  e-mail normalmente; o sistema classifica a resposta e registra no
  caso. Sem resposta, o operador sobe de degrau depois do prazo (30 min
  nesta demo).
- **WhatsApp:** a mensagem chega no celular cadastrado. Responda à
  vontade: enquanto a conversa estiver aberta, o agente responde sempre
  no contexto do caso. Se a pessoa mandar várias mensagens seguidas, o
  agente espera a rajada parar e responde uma vez só.
- **Ligação:** o degrau final liga para o celular com voz sintética. A
  transcrição e a gravação viram evidências do caso.

Cada envio, resposta e decisão aparece na **linha do tempo** do caso.
Respostas classificadas entram na **fila de revisão**, e a transcrição
completa fica disponível nas **evidências** e no dossiê do caso.

### O que experimentar além do caminho feliz

- Mande um WhatsApp solto para o número do sistema depois que a
  conversa fechar: chega o aviso fixo de que não há pendência para o
  número (um aviso por dia por número).
- Não responda nada: a escada sobe sozinha pelos degraus (e-mail, 30
  min; WhatsApp, 15 min) até a ligação ou o escalonamento.
- Envie uma planilha de colunas desconhecidas (exemplo
  planilha-desconhecida.xlsx): a IA classifica e manda para a fila de
  revisão em vez de forçar a leitura.

## Regras que ficam ligadas na demo

A demo está aberta para teste, mas alguns limites continuam valendo por
serem do produto:

- O operador só contata pessoas da sua agenda, e só dentro de um caso
  aberto. Mensagem solta fora de conversa não ganha resposta livre.
- Limite de tentativas por número por dia (100 na demo) e teto de custo
  estimado por caso e por dia.
- Exemplos públicos e contatos importados de documentos não aceitam
  ação do operador; só contatos manuais da sua sessão.
- Em caso de saída anômala, o operador encerra e escala para o analista
  em vez de insistir.

## Se algo não acontecer

| Sintoma | Provável causa | O que fazer |
|---|---|---|
| Cobrança de e-mail não chega | caixa de spam ou envio em fila | confira o spam; a tentativa fica na linha do tempo |
| WhatsApp não chega e canal aparece indisponível | driver do WhatsApp fora do ar em prod | teste e-mail e ligação; avise o time |
| Ligação não dispara | degraus anteriores ainda em prazo | espere a escada ou responda em outro canal |
| Botão de acionar não aparece | caso é dos exemplos públicos (somente leitura) | envie o kit na sua sessão e acione o caso dele |
| Plano esperando aprovação | aprovação aberta pede só o clique | aprove no painel que aparece no caso |

## O que observar como avaliador

- Rastreabilidade: cada decisão do agente tem evento com raciocínio na
  linha do tempo e evidência com hash no dossiê.
- Política antes de ação: nenhum contato sai sem passar por janela,
  lista de destinos, limite e aprovação; o motivo do bloqueio fica
  registrado.
- Encerramento honesto: sem canal, sem contato ou sem resposta, o caso
  escala para humano com o motivo declarado, nunca some.
