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
- `sem_vinculo`: pedido sem vínculo e sem contato identificável.

Fallback documentado: o agrupamento cai para `contato:<id>` e depois para
`sem_vinculo`; a chave nunca é o nome livre da transportadora.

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

## 4. Leitura de comprovante por visão (RF3, RF7)

Módulo `operador/agente/visao-comprovante.ts` sobre a porta OpenAI central
(`PortaMensagensOpenAI`, `LLM_*`): a mídia entra como parte `image_url`
(data URL base64) ou `file` (PDF em `file_data` data URL), antes dos
blocos de texto. Anthropic não entra nesta fatia.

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
permissão a leitura nem tenta e o arquivo segue o caminho atual dele;
não é flag de cliente nem mera presença de chave.

Rotas:

- `GET /api/operador/permissoes/visao` → `{ workspaceId, visaoComprovante }` da sessão.
- `PUT /api/operador/permissoes/visao` `{ workspaceId?, visaoComprovante }`
  com credencial de aprovador → `{ ok: true, workspaceId, visaoComprovante }`.

Integração no ingest (`processarArquivo`): imagem ou PDF tenta a visão
antes do caminho tipado quando o workspace tem permissão. Conferência
determinística cruza `dataEntrega` (>1 dia de diferença da declarada) e
`ressalva` lida sem ressalva declarada; divergência abre revisão com
motivo `documento_diverge`. Eventos novos:

```ts
// 'documento_lido': { docId, pedidoId, casoId?, mimeType, arquivo,
//   assinatura, dataEntrega, recebedor, ressalva, modelo }
// 'entrega_conferida': { docId, pedidoId, casoId, seqDeclaracao,
//   resultado: 'conferida' | 'diverge', divergencias: string[] }
```

`ehComprovante !== true`, indisponível, recusa ou JSON quebrado devolvem
null e o arquivo segue o caminho atual; nenhum fato nasce da inferência.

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

## 6. Correções no fluxo do caso (RF6)

Falha de rede telefônica: `contato_falhou` no degrau `ligacao` com motivo
em `falhaDeRede` espera `ESPERA_RELIGAR_MIN = 5` minutos registrados e
tenta o mesmo degrau uma vez; na segunda falha segue a escada. O registro
usa o evento novo `operador_decidiu` com `acao: 'aguardar'`,
`motivo: 'espera_religar'` e `minutos`. Eventos novos desta fatia entram
em `TipoEvento` e `TIPOS_OPERADOR` com a mesma regra de sigilo: só ids,
chaves, códigos e hashes no payload.

## 7. Resumo do operador (RF5)

`GET /api/operador/resumo?desde=<ISO>` (default: meia-noite America/Sao_Paulo)
projetado do ledger do workspace da sessão:

```ts
interface ResumoOperador {
  desde: string;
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

Custo ausente nunca vira zero: `custoEstimadoBrl` só é número quando ao
menos um evento trouxe `custoEstimadoBrl` finito, e `custoParcial` marca
mistura de eventos com e sem custo. Sem resolução, `custoPorResolucaoBrl`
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
