# Aditamento: fatia da demo gravável de mandatos

Data: 2026-11-29. Base integradora: `integra/demo-pronta` em `80038fc`.
Este aditamento não altera o status das specs 0024, 0025 ou 0028. Ele recorta
o trabalho necessário para gravar uma demo local, com dados sintéticos e
transporte loopback.

## Autoridade e limite

A autorização continua definida pela spec 0024: a UI envia intenções e o
servidor decide. A cobertura de interface usa a spec 0025, principalmente
RF5 e RF8 a RF14. A evidência observável usa a spec 0028, principalmente
RF3, RF4, RF5, RF6, RF13 e RF14. O candidato M2 `79b7c96` permanece fora
desta base até a revisão independente dele aprovar a incorporação.

## Resultado desta fatia

Um caso logístico sintético mostra um problema operacional e dois alvos
coerentes. O percurso gravável é: abrir o caso, criar proposta com escopo e
limites, aprovar uma vez com credencial de aprovador, observar duas ações
automáticas, abrir recibos e recarregar sem repetir efeito. Também entram
um bloqueio de escopo e uma pausa ou revogação, sem contato real.

## Requisitos concretos

1. Depois da aprovação, o acompanhamento vira o conteúdo principal: objetivo,
estado, escopo resumido, limites e consumo, duas ações e recibos. O formulário
de criação recolhe e continua acessível por "Novo mandato".
2. A primeira tela de desktop precisa juntar contexto do caso e acompanhamento
sem coluna vazia dominante. Seleção, foco e edição local não podem ser
perdidos por atualização do servidor.
3. A página usa tokens e componentes Forseti e respeita Claro/Escuro. O título
fica na escala operacional das telas vizinhas. Nada de estética laranja do
site público nem nova biblioteca decorativa.
4. Pedidos, casos e parceiros aparecem com nomes legíveis resolvidos das APIs
que alimentam a operação. IDs, hashes, motivos internos e payload completo
ficam em detalhes expansíveis.
5. Rótulos em pt-BR distinguem próxima ação, espera, bloqueio, falha,
incerteza, captura local e resultado observado. Captura loopback nunca é
chamada de entrega real.
6. A credencial fica preparada em área de sessão expansível ou padrão já
existente. Ela vive só em memória de página: nada de hardcode, bundle, URL,
log ou localStorage. Toda transição continua autenticada no servidor.
7. Aprovar, pausar, retomar e revogar têm estado de envio, sucesso e erro.
Transições ficam entre 150 e 220 ms sempre que possível, priorizam
transform/opacity e respeitam reduced motion.
8. Reload e reconexão recompõem o estado pelo servidor sem repetir comando
de escrita. Animação não inventa percentual, progresso ou espera.
9. O ambiente usa DBOS e Postgres locais quando disponíveis, transporte
loopback e workspace sintético isolado `demo-*`. Modo degradado aparece sem
maquiagem. Reset é append-only ou limitado ao namespace demo, nunca apaga
outros bancos ou workspaces.
10. O ensaio não depende de LLM nem serviço pago para o núcleo do percurso.
Qualquer exceção precisa estar identificada e já configurada.

## Contrato de dados combinado

A preparação cria um workspace demo válido, um pedido sintético e duas
pendências ou casos distintos ligados ao mesmo problema logístico. Cada alvo
do mandato usa a tupla exata `(pedidoId, casoId, destinatario)` existente no
workspace. Os destinatários terminam em `loopback.test` e têm nomes legíveis
na agenda de contatos daquele workspace. A UI resolve nomes por
`/api/pedidos`, `/api/casos` e `/api/contatos`; não inventa apelidos locais.
A preparação entrega um manifesto não secreto com workspace, pedido, casos,
contatos, HEAD e comandos usados. Esse manifesto fica fora do repo quando
contiver estado local, ou entra como fixture revisada quando for só modelo
sintético estático.

## Skills lidas e decisões orientadas

| Skill | Arquivo lido | Decisão concreta |
| --- | --- | --- |
| impeccable | `/home/thiago/.agents/skills/impeccable/SKILL.md` | Superfície classificada como Operate: precisão, contenção e verificação visual real. |
| impeccable polish | `/home/thiago/.agents/skills/impeccable/reference/polish.md` | Corrigir primeiro fluxo bloqueado, estados e hierarquia; detector não substitui inspeção. |
| impeccable craft floor | `/home/thiago/.agents/skills/impeccable/reference/craft-floor.md` | Remover eyebrow, hero excessivo, cards vazios e decoração sem função. |
| frontend UI engineering | `/home/thiago/.agents/skills/frontend-ui-engineering/SKILL.md` | Separar carregamento de apresentação, cobrir teclado, estados e 320/768/1024/1440. |
| ui-animation | `/home/thiago/.agents/skills/ui-animation/SKILL.md` | Feedback no próprio controle, CSS transitions, sem `transition: all` nem layout animado. |
| ui-animation referências | `references/decision-framework.md`, `references/component-patterns.md`, `references/transition-recipes.md`, `references/performance-deep-dive.md` | Usar crossfade curto para estados, press feedback discreto e transform/opacity. |
| accessible-animation | `/home/thiago/.config/devin/skills/accessible-animation/SKILL.md` | Reduced motion vira fade curto, não teleporte nem remoção de feedback essencial. |
| react-doctor | `/home/thiago/.agents/skills/react-doctor/SKILL.md` | Rodar depois das mudanças React e corrigir achados materiais desta alteração. |
| agent-browser | `/home/thiago/.agents/skills/agent-browser/SKILL.md` | Carregar `agent-browser skills get core` antes de qualquer comando de browser. |
| humanizer | `/home/thiago/.agents/skills/humanizer/SKILL.md` | Prosa da documentação e da UI sem infladores, fórmulas ou afirmação sem fonte. |

`find-skills` não foi necessária: o catálogo local já cobre UI, motion,
React, browser e prosa.

## Frentes registradas

- `demo-ui`: interface da página de mandatos e testes web estritamente
  necessários. Brief em `specs/0025-stream-ui-tipados/brief-demo-ui.md`.
- `demo-ensaio`: fixtures sintéticas, scripts de ambiente e roteiro. Brief em
  `specs/0028-evals-rastreabilidade/brief-demo-ensaio.md`.

A revisão independente e a auditoria visual acontecem depois dos candidatos,
na integração. O autor de uma frente não aprova a própria entrega.

## Decisões da frente

- D-DEMO-F01, 2026-11-29: a fatia preserva a base `80038fc` e não incorpora
  M2 antes da aprovação da revisão independente. UI e preparação usam os
  contratos já integrados; adaptação à ponte M2 fica sequencial e explícita.
- D-DEMO-F02, 2026-11-29: dois alvos coerentes significam duas tuplas exatas
  distintas no mesmo problema logístico. A restrição atual do mandato exige
  `casoId` distinto para cada efeito, então a fixture cria duas pendências
  ou casos distintos no mesmo pedido sintético.
