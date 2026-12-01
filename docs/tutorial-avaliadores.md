# Guia do avaliador: teste da demo em produção

App em produção: https://forseti-production-fcb91f35.up.railway.app/

A demo mostra o ciclo completo do produto: documentos fiscais entram por
arquivo ou e-mail, o sistema cruza as fontes do pedido, abre um caso a
cada divergência e um operador de IA cobra a transportadora por e-mail,
WhatsApp e ligação até obter resposta. Cada passo fica registrado na
linha do tempo do caso e na trilha de evidências.

## Acesso e primeira tela

Abra a URL. A primeira visita cria uma sessão própria (cookie do
navegador): seus envios, contatos e casos ficam isolados dos demais
visitantes. Em janela anônima cada sessão é nova.

A página inicial abre na **Fila de trabalho** e traz a seção
"Começar por um documento de exemplo", com ingestão em um clique.
Abaixo, o bloco recolhido **Guia opcional** reúne dois caminhos:

- **Demonstração guiada**: cenário guiado e isolado da operação real,
  sem usar contatos pessoais. É o caminho A abaixo.
- **Começar com dados reais**: checklist de cinco etapas para operar de
  verdade, a começar por "Enviar um documento real". É o caminho B.

Os pedidos e casos que já aparecem (Krona, PackSul, fornecedores
fictícios) são exemplos públicos somente leitura: servem para navegar,
não aceitam ações. O teste real acontece na sua sessão.

Na primeira visita, o **Tour guiado** pode abrir sozinho; ele também
fica disponível no botão "Tour guiado". Ao iniciar a demonstração, o
roteiro cruza home, Casos, Revisão e envio; no último passo, "Voltar à
demonstração" retorna ao card.

## Caminho A: demonstração guiada, 5 minutos

Zero configuração. Não usa seu telefone nem seu e-mail: toda a
transportadora é sintética e rotulada como tal.

No card **Demonstração guiada**, dentro de **Guia opcional**, o
primeiro botão é "Iniciar demonstração". Depois o botão principal usa o
título da próxima etapa. O efeito de cada clique é discreto e fica
dentro do próprio card: a barra "Etapa X de 5" avança, o passo
executado ganha uma linha de resumo com o relógio simulado, e a próxima
ação aparece destacada. Não há mudança de tela; o que vale olhar depois
está fora do card.

1. **Enviar cobrança sintética**: a cobrança sai pelo servidor para a
   transportadora sintética.
2. **Receber promessa sem posição e abrir revisão**: a resposta
   insuficiente vira item na fila de **Revisão** (contador no topo da
   tela sobe; abra para ver o item da demonstração).
3. **Avançar o relógio da demo e receber o retorno**: a simulação
   avança o tempo e o retorno prometido chega.
4. **Descartar a promessa superada e aprovar a posição recebida**.
5. **Conferir cobrança respondida e caso concluído**.

Se errar ou quiser recomeçar, "Reiniciar demonstração" zera o cenário.
O link "Detalhes técnicos" no card explica o mecanismo (SMTP local,
relógio simulado, dados sintéticos).

## Caminho B: fluxo real, com seu e-mail e celular

Siga o checklist "Começar com dados reais" (botão "Ver etapas" abre a
lista completa). A sequência abaixo cobre o que o checklist pede, com os
detalhes de cada tela.

### B1. Enviar um documento real

Clique em **Enviar documento** (na home ou no botão fixo no canto
inferior esquerdo). A home também tem exemplos prontos em 1 clique;
para o caminho sem chave de IA, use **Planilha operacional**
(`planilha.csv`). Na janela de envio, o **Kit de download** traz links
para baixar e reenviar nos formatos aceitos (.xml de NF-e/CT-e/CC-e,
.csv/.xlsx de planilha, .eml, .pdf).

Para abrir casos de divergência de verdade, baixe e envie juntos os
três arquivos do kit divergente:

- https://forseti-production-fcb91f35.up.railway.app/exemplos/nfe-ok.xml
- https://forseti-production-fcb91f35.up.railway.app/exemplos/cte-ok.xml
- https://forseti-production-fcb91f35.up.railway.app/exemplos/planilha.csv

Os três falam da mesma NF-e e divergem de propósito: a NF-e declara 10
volumes e 510 kg, o CT-e declara 12 volumes e 520 kg, a planilha
confirma o CT-e e marca o embarque como atrasado. (Os mesmos arquivos
estão no repositório em `app/web/public/exemplos/`.)

Ao enviar, o "Resultado dos envios" mostra os eventos criados no
pedido. Os casos aparecem em **Casos** no menu lateral: divergências de
peso (transportadora), volumes (CD) e status, marcados como da sua
sessão.

### B2. Cadastrar seus contatos na Agenda

Antes de acionar, o operador precisa de alguém para contatar. Abra
**Agenda** no topo ("Agenda dos 5 setores") e cadastre na parte
**transportadora** um contato por canal:

- e-mail: seu endereço
- WhatsApp: seu celular no formato +55 DDD número (ex.: +55 11 99999-0000)
- ligação: o mesmo celular

Sem contato no canal, o operador pula para o próximo da escada; sem
nenhum, o caso escala para o analista. A página do caso mostra, canal por
canal, se está disponível ou o que falta ("sem contato na agenda").

**Atalho para ver a ligação em 1 minuto.** A escada completa leva uns 45
minutos até o degrau da ligação (30 min no e-mail, 15 no WhatsApp). Para
ver só a ligação, cadastre na parte **CD** apenas o canal **Ligação** com
o seu celular e acione o caso de **volumes**, que é do CD. Sem e-mail nem
WhatsApp para essa parte, o operador liga em segundos.

### B3. Acionar o operador

Em **Casos**, abra o caso de **peso** da sua sessão (é o que cobra a
transportadora) e clique em **Acionar operador**. A linha do tempo do
caso passa a mostrar cada decisão: operador assume, consulta a agenda,
planeja o contato e aprova o plano. Na demo a aprovação humana está
aberta, então o plano é aprovado sozinho e o contato sai na hora (D-079);
fora da demo, WhatsApp e ligação esperam um clique de aprovação.

### B4. Responder nos canais

A escada é e-mail, depois WhatsApp, depois ligação. Responda em
qualquer um:

- **E-mail**: a cobrança chega na sua caixa. Responda normalmente; o
  sistema classifica a resposta e registra no caso. Sem resposta, o
  operador sobe de degrau depois do prazo (30 min na demo).
- **WhatsApp**: a mensagem chega no celular cadastrado. Converse à
  vontade: enquanto a conversa estiver aberta, o agente responde no
  contexto do caso, e agrupa rajadas de mensagens numa resposta só.
- **Ligação**: o degrau final liga com voz sintética do número
  **+1 618 800 9802** (Estados Unidos). Alguns celulares marcam o número
  como spam ou desconhecido: deixe o telefone à mão e atenda. O agente
  pergunta sobre a divergência; responda algo concreto, como "a entrega
  sai amanhã às 14h". Sem atender, o operador tenta de novo e registra
  "não atendeu". Transcrição e gravação viram evidências do caso.

Cada envio, resposta e decisão aparece na linha do tempo. Respostas
classificadas entram na fila de **Revisão** (contador no topo), e a
transcrição completa fica nas **evidências** e no dossiê do caso.

### O que experimentar além do caminho feliz

- Mande um WhatsApp solto para o número do sistema depois que a
  conversa fechar: chega o aviso fixo de que não há pendência (um aviso
  por dia por número).
- Não responda nada: a escada sobe sozinha (e-mail, 30 min; WhatsApp,
  15 min) até a ligação ou o escalonamento.
- Envie o exemplo planilha-desconhecida.xlsx em 1 clique: a IA
  classifica e manda para a fila de revisão em vez de forçar a leitura.

## Regras que ficam ligadas na demo

A demo está aberta para teste, mas os limites do produto seguem
valendo:

- O operador só contata pessoas da sua agenda, e só dentro de um caso
  aberto. Mensagem solta fora de conversa não ganha resposta livre.
  Na demo, o wildcard `*` na lista de destinos evita bloqueio pelo
  número de teste; limites e aprovação seguem valendo.
- Limite de tentativas por número por dia e teto de custo estimado por
  caso e por dia.
- Exemplos públicos e contatos vindos de documentos não aceitam ação do
  operador; só contatos manuais da sua sessão.
- Sem canal, sem contato ou sem resposta, o caso escala para humano com
  o motivo declarado, nunca some.

## Se algo não acontecer

| Sintoma | Provável causa | O que fazer |
|---|---|---|
| Cobrança de e-mail não chega | caixa de spam ou fila de envio | confira o spam; a tentativa fica na linha do tempo |
| WhatsApp não chega | driver do WhatsApp fora do ar em prod | teste e-mail e ligação; avise o time |
| Ligação não dispara | degraus anteriores ainda em prazo | use o atalho da seção B2 (só Ligação na parte CD) ou espere a escada |
| Celular não tocou | número dos EUA (+1 618 800 9802) filtrado como spam | confira chamadas bloqueadas no aparelho e acione de novo |
| Caso não deixa acionar | caso dos exemplos públicos (somente leitura) | envie o kit na sua sessão e acione o caso dele |
| Plano esperando | aprovação pede só o clique | aprove no painel que aparece no caso |

## O que observar como avaliador

- Rastreabilidade: cada decisão do agente tem evento com raciocínio na
  linha do tempo e evidência com hash no dossiê.
- Política antes de ação: nenhum contato sai sem passar por janela,
  lista de destinos, limite e aprovação; o motivo do bloqueio fica
  registrado.
- Encerramento honesto: sem canal, sem contato ou sem resposta, o caso
  escala para humano com o motivo declarado.
