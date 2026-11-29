# Contratos de integração: domínio Gui sobre a base Devin

Status: publicado para UI e evals antes da implementação (brief-dominio).
Origem Gui: commit `80f34dd`, somente leitura. Base: consolidação Devin.
Tudo aqui é contrato tipado de fronteira: módulo, rota ou evento que UI e
evals podem consumir. Nada neste documento cria autorização; memória,
sugestão, decisão proposta e leitura de visão são dados, nunca mandato.

## 1. Armazenamento por workspace

Configuração do operador que varia por workspace sai da tabela global
`operador_config` e vai para a nova tabela aditiva:

```sql
CREATE TABLE IF NOT EXISTS operador_workspace_config (
  workspace_id TEXT NOT NULL,
  chave        TEXT NOT NULL,
  valor        JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, chave)
);
```

Chaves fechadas: `preferencias_transportadora`, `sugestoes_decididas`,
`permissao_visao`. Leitura e gravação passam por métodos novos do
`LedgerStore` (`lerConfigWorkspace`, `gravarConfigWorkspace`), sempre no
escopo de `paraWorkspace`. Dois workspaces com a mesma transportadora não
compartilham preferência, decisão de sugestão nem permissão.

## 2. Chave estável da transportadora

A memória, a sugestão e a preferência usam uma chave por transportadora:

- `transp:<id>`: `transportadoraId` do evento `transportadora_vinculada`
  mais recente do pedido, quando existe;
- `contato:<contatoId>`: contato da agenda usado pelo `contato_iniciado`
  do pedido, quando não há transportadora vinculada;
- `pedido:<pedidoId>`: pedido sem vínculo e sem contato identificável.

Fallback documentado: o agrupamento cai para `contato:<id>` e depois para
`pedido:<id>`; a chave nunca é o nome livre da transportadora. O antigo
agregado `sem_vinculo` misturava o histórico de cargas sem contraparte
identificada: memória e preferência ficam por pedido, e `gerarSugestoes`
só emite para `transp:` e `contato:` (nenhuma sugestão compartilhada sai
de chave sem identidade comprovada).

## 3. Memória e sugestões (RF2)

Projeção pura dos eventos do workspace, últimos 30 dias por padrão.

```ts
type CanalMemoria = 'email' | 'whatsapp' | 'ligacao' | 'portal';
interface MemoriaCanal { tentativas: number; respostas: number; minutosMedioResposta: number | null }
type HistoricoTransportadora = Partial<Record<CanalMemoria, MemoriaCanal>>;
interface ContatoQueRespondeu { canal: CanalMemoria; em: string; contatoId?: number; nome?: string; destino?: string }
interface NotasTransportadora {
  canalMelhor: CanalMemoria | null;
  faixasPorCanal: Partial<Record<CanalMemoria, Partial<Record<'manha' | 'tarde' | 'noite', number>>>>;
  ultimoContatoQueRespondeu: ContatoQueRespondeu | null;
}
interface MemoriaSemantica { historico: HistoricoTransportadora; notas: NotasTransportadora }
```

Conta como tentativa: `contato_aceito` (payload.canal). Conta como
resposta: `resposta_cobranca` com `classe` em `status_informado`,
`retorno_prometido` ou `pergunta_sem_informacao`, e `ligacao_concluida`
com `resultado` em `user_hangup`, `agent_hangup`, `call_transfer` e
`duracaoS >= 10`. `automatica` e `nao_relacionada` não são resposta.

```ts
interface SugestaoPolitica {
  id: string;               // '<chaveTransportadora>:canalInicial' | ':janelaPreferida'
  transportadora: string;   // a chave estável do item 2
  rotulo: string;           // nome legível quando a entidade existe
  tipo: 'canalInicial' | 'janelaPreferida';
  ajuste: { canalInicial?: CanalMemoria; janelaPreferida?: 'manha' | 'tarde' | 'noite' };
  texto: string;
  geradaEm: string;         // ISO
}
interface DecisaoSugestao { status: 'aprovada' | 'recusada'; motivo?: string; decididaEm: string }
interface SugestaoItem extends SugestaoPolitica { status: 'pendente' | 'aprovada' | 'recusada'; motivo?: string; decididaEm?: string }
```

Regras de emissão: canal com 3+ tentativas sem resposta havendo outro que
responde gera `canalInicial`; faixa com 80%+ das respostas e 2+ respostas
gera `janelaPreferida`. Preferência aprovada vale por workspace e por
transportadora e só reordena a escada dentro dos canais disponíveis;
nunca cria canal, destino nem efeito novo.

Rotas (sessão lê a própria; decidir exige credencial de aprovador, mesma
regra do plano):

- `GET /api/operador/memoria` → `{ geradaEm, transportadoras: Array<{ chave, rotulo, memoria: MemoriaSemantica }> }`
- `GET /api/operador/sugestoes` → `{ sugestoes: SugestaoItem[] }`
- `POST /api/operador/sugestoes/decidir` `{ id, acao: 'aprovar'|'recusar', motivo? }`
  → `{ ok: true, sugestao: SugestaoItem }`; idem potente por id.

A decisão e o ajuste da preferência são uma só gravação: a rota abre
`s.transaction`, trava a chave com `travarConfigWorkspace`
(`pg_advisory_xact_lock` sobre `hashtext(workspace:chave)`), lê os dois
mapas e grava `sugestoes_decididas` e `preferencias_transportadora` na
mesma transação. Duas decisões simultâneas serializam; nunca fica decisão
sem o ajuste dela nem ajuste sem a decisão.

## 4. Leitura de comprovante por visão (RF3, RF7)

Módulo `operador/agente/visao-comprovante.ts` sobre a porta OpenAI central
(`PortaMensagensOpenAI`, `LLM_*`): a mídia entra como parte `image_url`
(data URL base64) ou `file` (PDF em `file_data` data URL), antes dos
blocos de texto. O `filename` do file input é sempre o rótulo neutro
`comprovante.pdf`: o nome original pode conter pessoa ou empresa e não
vira metadado do provedor; a pista textual do nome entra saneada no
contexto e passa pelo preflight. Anthropic não entra nesta fatia.

```ts
type MimeComprovante = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'application/pdf';
interface ComprovanteEntrada { mimeType: string; bytes?: Uint8Array; base64?: string; nomeArquivo?: string }
interface LeituraComprovante {
  assinatura: boolean;
  dataEntrega: string | null;  // YYYY-MM-DD validada
  recebedor: string | null;    // saneado, curto
  ressalva: string | null;     // saneado, curto
  modelo: string;
  uso?: UsoClaude;
}
lerComprovante(porta, entrada, opcoes): Promise<LeituraComprovante | null> // nunca lança
```

Permissão executável por workspace (`operador_workspace_config`,
chave `permissao_visao`): `{ visaoComprovante: boolean }`, escrita só por
rota com credencial de aprovador, lida no servidor a cada chamada. Sem
permissão a leitura nem tenta; não é flag de cliente nem mera presença
de chave.

Rotas:

- `GET /api/operador/permissoes/visao` → `{ workspaceId, visaoComprovante }` da sessão.
- `PUT /api/operador/permissoes/visao` `{ workspaceId?, visaoComprovante }`
  com credencial de aprovador → `{ ok: true, workspaceId, visaoComprovante }`.
  O alvo é sempre o workspace da sessão: `workspaceId` divergente dela
  responde 403 (`workspace_divergente`) e um valor que não é UUID 400.

Integração no ingest (`processarArquivo`): imagem ou PDF com cara de
canhoto passa primeiro por `conferirComprovante`, depois das cotas do
envio: `exigirCabe(1)` (a mídia é um documento do envio) e, para PDF,
`antesDoPdf` correm antes de qualquer armazenamento de evidência ou
inferência, e uma única vez mesmo quando o arquivo cai no parse textual
(sem cobrança dupla no fallback). A leitura positiva grava
`documento_lido` e esse evento conta no uso persistido da sessão para as
cotas de documentos, sem entrar em `TIPOS_DOCUMENTO` nem virar fonte do
fold. A identificação vem antes dos gates de
visão: pedido resolvido (por `pedidoId` explícito ou pelo nome do
arquivo, chave de 44 dígitos ou número da nota) mais marca de
comprovante no nome ou contexto de entrega (declaração no caso ou
pendência `entrega_sem_confirmacao`). Identificado, o arquivo é sujeito
à política e nunca volta ao caminho textual: visão desligada, permissão
negada ou leitura falha viram revisão `comprovante_visao_desligada`,
`comprovante_sem_permissao` ou `comprovante_nao_lido`, com a evidência
guardada por hash; nem `parsePdf` nem outra chamada externa roda. Marca
de comprovante no nome sem pedido resolvido também não cai no parse:
falta de vínculo não é permissão, a revisão sai `comprovante_sem_pedido`
com `pedidoId` nulo e a evidência guardada. Só `fora_de_escopo` e
`sem_pedido` sem marca seguem para o parser normal.

Conferência determinística cruza `dataEntrega` (>1 dia de diferença da
declarada) e `ressalva` lida sem ressalva declarada; divergência abre
revisão `documento_diverge`. Leitura sem `dataEntrega` nem `ressalva`
não prova nada: `entrega_conferida` sai `inconclusiva` e abre revisão
`leitura_inconclusiva`. Eventos novos:

```ts
// 'documento_lido': { docId, pedidoId, casoId?, mimeType, arquivo,
//   assinatura, dataEntrega, recebedor, ressalva, modelo }
// 'entrega_conferida': { docId, pedidoId, casoId, seqDeclaracao,
//   resultado: 'conferida' | 'diverge' | 'inconclusiva', divergencias: string[] }
```

`ehComprovante !== true`, indisponível, recusa ou JSON quebrado devolvem
null e viram `nao_lido` quando o arquivo é comprovante identificado;
nenhum fato nasce da inferência.

Revisão humana e evidência (RF8): o item `comprovante` da fila carrega
`docId` (hash da evidência guardada), `arquivo`, `mimeType`, `pedidoId`
(nulo em `comprovante_sem_pedido`) e `casoId` quando há vínculo com caso
aberto. O arquivo é servido por `GET /api/revisao/:id/evidencia`,
somente no workspace dono do item; fora isso responde 404. O `docId` dos
eventos `documento_lido`, `entrega_conferida` e `comprovante_revisado`
entra em `hashes` na linha do tempo do caso e abre também por
`GET /api/casos/:id/evidencias/:hash`, na mesma regra de sessão dona.

A decisão humana sobre o item nunca promove documento nem leitura:
`POST /api/revisao/:id/decisao` com `aprovado` ou `descartado` grava no
pedido, quando há vínculo, o evento novo de veredito:

```ts
// 'comprovante_revisado': { docId, revisaoId, casoId?, motivo,
//   decisao: 'aceito' | 'descartado',
//   resultadoLeitura?: 'diverge' | 'inconclusiva' }
```

`resultadoLeitura` só existe quando houve leitura (motivos
`documento_diverge` e `leitura_inconclusiva`). Item sem pedido
(`comprovante_sem_pedido`) resolve a fila sem evento: não existe ledger
de pedido onde registrar o veredito.

## 5. Parser, confiança, classificador e decisor (RF4, RF6)

Módulos novos em `operador/agente/`: `parser-resposta.ts`,
`confianca.ts`, `classificador.ts`, `filtro-compromisso.ts`,
`decisor.ts`. Todos puros, exceto o decisor que recebe `ClienteClaude`.

Corroboração por campo (corrige `concordam` do Gui): cada campo vigiado
presente na extração é confrontado com a leitura determinística.

```ts
type VereditoCampo = 'corroborado' | 'divergente' | 'nao_corroborado';
interface CorroboracaoCampos {
  porCampo: Partial<Record<CampoVigiado, VereditoCampo>>;
  promovidos: CamposObservados;   // só os corroborados
  houveDivergencia: boolean;
}
corroborarCampos(parser: CamposObservados, extraido: CamposObservados): CorroboracaoCampos
```

No `processarRespostaEml`, destino `satisfacao` promove apenas
`promovidos`; campo `divergente` ou promoção vazia vai para revisão
(`campos_divergentes`). Resposta que cita outra nota (`citaOutraNota`:
chave de 44 dígitos diferente ou número de NF diverso) vai para revisão
`referencia_ambigua` sem tocar em cobrança, compromisso nem campo.
Detecção determinística de `alerta` e `pedido_de_compromisso` registra o
recebimento e abre revisão (`alerta_transportadora`,
`pedido_compromisso_transportadora`), sem destino automático.

```ts
type AcaoDecisao = 'cobrar' | 'aguardar' | 'escalar' | 'consultar_portal';
type CanalDecisao = 'email' | 'whatsapp' | 'ligacao' | 'portal';
type Decisao =
  | { acao: 'cobrar'; canal: CanalDecisao; motivo: string }
  | { acao: 'consultar_portal'; canal: 'portal'; motivo: string }
  | { acao: 'aguardar'; minutos: number; motivo: string }
  | { acao: 'escalar'; motivo: string };
type ResultadoDecisao =
  | { ok: true; decisao: Decisao; modelo: string; uso?: UsoClaude }
  | { ok: false; motivo: string; uso?: UsoClaude };
proporProximaAcao(cliente: ClienteClaude, ctx: ContextoDecisao): Promise<ResultadoDecisao>
```

O decisor só propõe: `validarDecisao` confere schema, canal contra
`ctx.canaisDisponiveis`, limites de espera (5 a 1440 min) e o filtro de
compromisso no motivo. `portal` entra no tipo porque a decisão pode
existir, mas sem transporte `consultar_portal` falha em `canal_indisponivel`
(quem chama nunca o oferece em `canaisDisponiveis`). Nenhuma proposta vira
efeito: quem executa continua sendo a fronteira de autorização vigente.

Consumidor consultivo: `POST /api/casos/:id/proxima-acao` (sessão dona,
limite de escrita) monta o contexto pelo `montarContextoDecisao` a
partir dos eventos do caso (tentativas por canal, últimos resultados,
momento, decisões anteriores, prazo do último contato, memória da
transportadora) já filtrado pelas guardas do fluxo, e devolve
`{ momento, canaisDisponiveis, proposta: Decisao | null, motivo?, modelo?, uso? }`.
A proposta é dado para o analista: nada aqui executa canal, grava plano
nem decide por conta própria.

## 6. Correções no fluxo do caso (RF6)

Falha de rede telefônica: `contato_falhou` no degrau `ligacao` com motivo
em `falhaDeRede` espera `esperaReligarMin` minutos registrados e tenta o
mesmo degrau uma vez; na segunda falha segue a escada. A espera é
configurável por `OPERADOR_ESPERA_RELIGAR_MIN` (default
`ESPERA_RELIGAR_MIN = 5`, guardado no snapshot da política;
`esperaReligarMinDoSnapshot` devolve o default para ausente, NaN ou não
positivo). O registro usa o evento novo `operador_decidiu` com
`acao: 'aguardar'`, `motivo: 'espera_religar'` e `minutos`. Depois do
`recv` o fluxo relê a autoridade antes de retentar
(`autoridadeParaReligar`): kill switch global ou do workspace, caso
fechado e opt-out durante a espera encerram o fluxo em vez de retentar;
a nova tentativa também relê plano aprovado, contadores e destinos no
passo do efeito. Escopo declarado da releitura: kill switch e estado do
caso; mandatos do MandateStore (spec 0024) têm fluxo próprio e não
passam por aqui. `invalid_destination` não entra na família de rede:
número inválido é falha definitiva de dado e segue a escada na hora, sem
espera nem retentativa. Resultado incerto nunca entra na espera.
Eventos novos desta fatia entram em `TipoEvento` e `TIPOS_OPERADOR` com
a mesma regra de sigilo: só ids, chaves, códigos e hashes no payload.

## 7. Resumo do operador (RF5)

`GET /api/operador/resumo?desde=<ISO>` (default: meia-noite America/Sao_Paulo)
projetado do ledger do workspace da sessão:

```ts
interface ResumoOperador {
  desde: string;
  // Fronteira declarada: a projecao cobre so a trilha do operador legado
  // (TIPOS_RESUMO do ledger de pedidos). Efeitos de mandato (spec 0024)
  // vivem no MandateStore, fora deste ledger; a UI exibe `rotulo` para
  // comunicar a fronteira em vez de somar os dois mundos.
  escopo: { cobertura: 'trilha_operador_legada'; excluidos: ['mandatos']; rotulo: string };
  casosAssumidos: number;
  decisoes: number;          // operador_decidiu
  emails: number;            // cobranca_enviada
  ligacoes: number;          // contato_iniciado canal ligacao
  ligacoesAtendidas: number; // ligacao_concluida atendida
  respostasLidas: number;    // resposta_cobranca
  declaracoesAutomaticas: number; // status_declarado com confiancaComposta forte
  coletasConcluidas: number; // operador_encerrou motivo coleta_concluida
  resolucoes: number;        // encerrado por coleta_concluida ou caso_fechado
  custoEstimadoBrl: number | null;   // null quando nenhum evento trouxe custo
  custoParcial: boolean;             // true quando parte dos eventos tem custo
  custoPorResolucaoBrl: number | null;
  escaladas: Array<{ casoId: string; pedidoId: string; motivo: string; ts: string }>;
  ultimasDecisoes: Array<{ casoId: string; acao: string; canal?: string; racional?: string; ts: string }>;
}
```

Eventos de efeito mandatado que porventura apareçam no ledger carregam
`mandatoId` e ficam fora desta projeção legada; eles pertencem ao
MandateStore. Custo ausente nunca vira zero: `custoEstimadoBrl` só é
número quando ao menos um evento trouxe `custoEstimadoBrl` finito, e
`custoParcial` marca mistura de eventos com e sem custo. Sem resolução, `custoPorResolucaoBrl`
é null.

## 8. Canais do caso (RF5)

`GET /api/casos/:id/canais` responde a disponibilidade pela mesma regra da
escada (agenda de contatos, adaptador configurado no ambiente e destino
permitido pela política) e não pela derivação da tela. Sessão dona do
caso; seed é só leitura e segue a regra do caso.

```ts
interface CanaisDoCaso {
  parte: Parte;                 // propagar(divergencia) ou donoPapel
  canais: CanalDoCaso[];
  preferido?: string;           // só quando o canal preferido também está
}                               // autorizado (preferência não cria canal)

interface CanalDoCaso {
  canal: 'email' | 'whatsapp' | 'ligacao';   // ordem CANAIS_ESCADA
  disponivel: boolean;
  motivo?: 'sem_canal'           // adaptador inexistente neste ambiente
         | 'sem_contato' | 'contato_seed' | 'contato_documento'
         | 'nao_contatar_ia' | 'destino_nao_permitido';
  contato?: { nome: string; destino: string }; // agenda, mesmo bloqueado
}
```

`usado` e `previsto` não saem daqui: a tela os lê da linha do tempo e dos
planos, que já carrega.
