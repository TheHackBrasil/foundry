// Degrau de WhatsApp por sessao pareada (spec 0025). A biblioteca e a
// @whiskeysockets/baileys, que fala o protocolo do WhatsApp Web: um
// numero qualquer pareia como "aparelho conectado" e o degrau manda
// texto livre sem verificacao de empresa nem template. E o caminho de
// demo enquanto a conta da Meta segue travada (131031); quando ela
// destravar, o mesmo degrau volta a ser servido pelo adaptador da spec
// 0024 sem mexer no fluxo (mesma interface AdaptadorCanal).
//
// Declarado: protocolo nao oficial, numero sujeito a ban, nada disfarca
// isso. A sessao (creds + keys do Signal) vive em operador_config para
// sobreviver ao redeploy da Railway; o pareamento sai por codigo de 8
// caracteres (WA_BAILEYS_NUMERO) ou QR no log.
//
// Como o degrau da Meta: repete a checagem de destino da politica,
// exige hashRoteiro e le o roteiro da evidencia (RF11); o texto e o
// mesmo textoWhatsapp da spec 0024. O id externo e o key.id do envio.
// Sem chave de idempotencia: mesma ressalva da 0024. consultar devolve
// desconhecido: a entrega chega pelo proprio socket e fica fora do
// escopo.

import makeWASocket, {
  BufferJSON,
  DisconnectReason,
  Browsers,
  initAuthCreds,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  fetchLatestWaWebVersion,
} from '@whiskeysockets/baileys';
import qrcodeTerminal from 'qrcode-terminal';
import type {
  AuthenticationState,
  SignalKeyStore,
  SignalDataSet,
  SignalDataTypeMap,
  WASocket,
  WAMessage,
} from '@whiskeysockets/baileys';
import type { AdaptadorCanal, PedidoEnvio, RespostaConsulta, RespostaEnvio } from '../fluxo/caso.js';
import { destinoPermitido, normalizarTelefoneE164 } from '../politica.js';
import type { RoteiroPlano } from '../roteiro.js';
import { textoWhatsapp } from './whatsapp.js';

export const FORNECEDOR_WHATSAPP_BAILEYS = 'baileys';
export const CHAVE_SESSAO_WA_BAILEYS = 'wa_baileys_auth';
const LIMITE_TEXTO_ENTRADA = 4_000;
const MAX_IDS_ENVIADOS = 500;
const RETENTA_MS = 2_000;

type Env = Readonly<Record<string, string | undefined>>;

// ILogger da baileys nao sai pelo index do pacote; e estrutural, um
// pino/fastify logger (ou um filho silenciado) satisfaz a interface.
export interface LoggerBaileys {
  level: string;
  child(obj: Record<string, unknown>): LoggerBaileys;
  trace(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface ConfigWhatsappBaileys {
  // DDI+DDD do numero que vai parear, so para emitir o codigo de 8
  // caracteres; sem ele o pareamento sai por QR no log.
  numeroPareamento: string | null;
}

// null quando WA_BAILEYS != '1': o canal nao sobe por este driver e a
// faixa mostra sem_canal (ou o adaptador da Meta, se configurado).
export function configWhatsappBaileysDoEnv(env: Env = process.env): ConfigWhatsappBaileys | null {
  if (env['WA_BAILEYS']?.trim() !== '1') return null;
  const numero = (env['WA_BAILEYS_NUMERO'] ?? '').replace(/\D/g, '');
  return { numeroPareamento: numero || null };
}

// ------------------------------------------------------------------
// Sessao no banco (RF2): o que o useMultiFileAuthState faz em disco,
// aqui numa linha JSONB de operador_config. creds e keys sao
// serializados com BufferJSON (os tipos do Signal tem Buffers dentro).
// ------------------------------------------------------------------

export interface PortaSessaoBaileys {
  ler(): Promise<unknown>;
  gravar(valor: unknown): Promise<void>;
}

interface DocSessaoBaileys {
  creds?: unknown;
  keys?: Record<string, unknown>;
}

export async function useDbAuthState(o: {
  sessao: PortaSessaoBaileys;
  logger?: LoggerBaileys;
}): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  limpar: () => Promise<void>;
}> {
  const doc = (await o.sessao.ler()) as DocSessaoBaileys | null;
  const creds = doc?.creds
    ? (JSON.parse(JSON.stringify(doc.creds), BufferJSON.reviver) as AuthenticationState['creds'])
    : initAuthCreds();
  // O mapa guarda a forma ja serializada; a reviver volta a aplicar no
  // get. Custo de memoria ~ o de qualquer sessao (dezenas de KB).
  const mapa = new Map<string, unknown>(Object.entries(doc?.keys ?? {}));

  let fila: Promise<void> = Promise.resolve();
  const persistir = (): Promise<void> => {
    fila = fila.then(() =>
      o.sessao.gravar({
        creds: JSON.parse(JSON.stringify(creds, BufferJSON.replacer)),
        keys: Object.fromEntries(mapa),
      }),
    );
    return fila;
  };

  const keys: SignalKeyStore = {
    get<T extends keyof SignalDataTypeMap>(type: T, ids: string[]) {
      const out: { [id: string]: SignalDataTypeMap[T] } = {};
      for (const id of ids) {
        const raw = mapa.get(`${type}.${id}`);
        if (raw !== undefined) out[id] = JSON.parse(JSON.stringify(raw), BufferJSON.reviver);
      }
      return Promise.resolve(out);
    },
    set(data: SignalDataSet) {
      for (const [type, entradas] of Object.entries(data)) {
        for (const [id, v] of Object.entries(entradas ?? {})) {
          const k = `${type}.${id}`;
          if (v === null || v === undefined) mapa.delete(k);
          else mapa.set(k, JSON.parse(JSON.stringify(v, BufferJSON.replacer)));
        }
      }
      return persistir();
    },
    clear() {
      mapa.clear();
      return persistir();
    },
  };

  return {
    state: { creds, keys: makeCacheableSignalKeyStore(keys, o.logger) },
    saveCreds: persistir,
    limpar: async () => {
      mapa.clear();
      await o.sessao.gravar(null);
    },
  };
}

// ------------------------------------------------------------------
// Parser de entrada (RF5): puro e testavel, decide o que vira
// "mensagem recebida" e o que e eco de envio ou lixo ignoravel.
// ------------------------------------------------------------------

export interface MensagemBaileysEntrada {
  de: string; // digitos com DDI, sem + (mesmo formato do `from` da Meta)
  texto: string;
  id: string; // stanza id: vai ao dedupe do inbound
}

export function entradaDeMensagemBaileys(
  msg: WAMessage,
  jidProprio: string | null,
  idsEnviados: ReadonlySet<string>,
): MensagemBaileysEntrada | null {
  const key = msg.key;
  // Conversa nova chega enderecada por @lid (endereco de privacidade, sem
  // telefone); o servidor manda o numero junto em sender_pn, que a lib
  // expoe como key.remoteJidAlt. Grupo, broadcast e @lid sem numero ficam
  // fora: o efeito espera um telefone.
  const alt = key?.remoteJidAlt;
  const jid = key?.remoteJid?.endsWith('@lid') && alt?.endsWith('@s.whatsapp.net') ? alt : key?.remoteJid;
  if (!jid || !jid.endsWith('@s.whatsapp.net')) return null;
  const id = typeof key?.id === 'string' && key.id ? key.id : null;
  if (!id) return null;

  const proprio = jidProprio !== null && jidNormalizedUser(jid) === jidProprio;
  if (key.fromMe) {
    // Conversa consigo mesmo (RF5): a resposta da "transportadora" no
    // self-chat chega como fromMe no JID proprio; o que o adaptador
    // enviou ecoa com o mesmo id e nao pode entrar de novo.
    if (!proprio || idsEnviados.has(id)) return null;
  }

  const texto = (msg.message?.conversation ?? msg.message?.extendedTextMessage?.text ?? '').trim();
  if (!texto) return null;
  return { de: jidNormalizedUser(jid).replace(/@s\.whatsapp\.net$/, ''), texto: texto.slice(0, LIMITE_TEXTO_ENTRADA), id };
}

// ------------------------------------------------------------------
// Socket (RF3 e RF6): sobe uma vez por processo, reconecta em qualquer
// close que nao seja loggedOut, fecha no fim do servidor.
// ------------------------------------------------------------------

export interface MensageriaBaileys {
  enviarTexto(para: string, texto: string): Promise<{ id: string }>;
}

export interface SocketBaileys {
  mensageria: MensageriaBaileys;
  pronto: () => boolean;
  fechar: () => void;
}

export interface OpcoesSocketBaileys {
  config: ConfigWhatsappBaileys;
  sessao: PortaSessaoBaileys;
  aoMensagem?: (m: MensagemBaileysEntrada) => Promise<void> | void;
  // Log da casa (uma linha de texto + contexto opcional).
  log?: (msg: string, extra?: unknown) => void;
  // Logger pino que a baileys exige internamente (silenciar no teste).
  logger?: LoggerBaileys;
  fazerSocket?: typeof makeWASocket;
}

export async function iniciarSocketBaileys(o: OpcoesSocketBaileys): Promise<SocketBaileys> {
  const log = o.log ?? (() => {});
  const carregar = () => useDbAuthState({ sessao: o.sessao, ...(o.logger ? { logger: o.logger } : {}) });
  // Recomecar troca o auth inteiro (creds, mapa e cache do Signal): so
  // trocar auth.state.creds deixava o persistir gravando o objeto velho,
  // e o restart seguinte logava com chave errada (401 em loop).
  const recomecar = async () => {
    await auth.limpar();
    auth = await carregar();
  };
  let auth = await carregar();
  // Pareamento pela metade (codigo pedido, nunca confirmado): creds.me
  // existe sem account e o login seria recusado com 401.
  if (auth.state.creds.me && !auth.state.creds.account) await recomecar();
  const idsEnviados = new Set<string>();
  let jidProprio: string | null = null;
  let aberto = false;
  let parado = false;
  let sock: WASocket | null = null;
  // A versao embutida na lib (e o pin que fetchLatestBaileysVersion le
  // do Defaults da branch) fica atras do cliente real em producao e o
  // WhatsApp recusa o handshake com close 405, antes do QR. A versao
  // vigente sai do sw.js do web.whatsapp.com; sem ela, usa um pin
  // aceito por ultimo, nunca a embutida.
  const VERSAO_PIN_ACEITA: [number, number, number] = [2, 3000, 1056633114];
  const versao = o.fazerSocket
    ? undefined
    : await fetchLatestWaWebVersion()
        .then((v) => (v.isLatest ? (v.version as [number, number, number]) : VERSAO_PIN_ACEITA))
        .catch(() => VERSAO_PIN_ACEITA);

  const ligar = (): void => {
    if (parado) return;
    let codigoPedido = false;
    const s = (o.fazerSocket ?? makeWASocket)({
      auth: auth.state,
      printQRInTerminal: false,
      logger: o.logger,
      browser: Browsers.macOS('Desktop'),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      // Cada QR (e o codigo de pareamento junto) vive 5 min: o padrao
      // (~20-60s) expira antes de a pessoa digitar o codigo no celular.
      qrTimeout: 300_000,
      ...(versao ? { version: versao } : {}),
    });
    sock = s;

    s.ev.on('creds.update', () => {
      void auth.saveCreds().catch((e) => log('whatsapp baileys: falha ao salvar creds', e));
    });
    s.ev.on('connection.update', (u) => {
      if (u.qr) {
        log('whatsapp baileys: QR de pareamento (escaneie ou use WA_BAILEYS_NUMERO)', { qr: u.qr });
        try {
          qrcodeTerminal.generate(u.qr, { small: true }, (q) => log(`\n${q}`));
        } catch {
          /* log sem TTY: o QR cru ja bastava */
        }
        // Um codigo por socket: pedir outro invalida o que a pessoa esta
        // digitando, e so vale com creds virgens (sem creds.me).
        if (!codigoPedido && !auth.state.creds.me && o.config.numeroPareamento) {
          codigoPedido = true;
          void s
            .requestPairingCode(o.config.numeroPareamento)
            .then((c) => log(`whatsapp baileys: codigo de pareamento ${c}`))
            .catch((e) => log('whatsapp baileys: pairing code falhou, use o QR', e));
        }
      }
      if (u.connection === 'open') {
        aberto = true;
        jidProprio = s.user?.id ? jidNormalizedUser(s.user.id) : null;
        log('whatsapp baileys: sessao aberta', { numero: jidProprio });
      }
      if (u.connection === 'close') {
        aberto = false;
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output
          ?.statusCode;
        // Sessao morta (despareada no celular, conflito) ou close antes de
        // o pareamento fechar (QR expirou, codigo pendente): religar com
        // essas creds faz login em vez de registro e a Meta devolve 401.
        // Sem account, recomeca do zero; com account, so retenta (515 do
        // pos-pareamento, queda de rede).
        if (code === DisconnectReason.loggedOut || !auth.state.creds.account) {
          void recomecar()
            .then(() => setTimeout(ligar, RETENTA_MS).unref())
            .catch((e) => log('whatsapp baileys: falha ao recomecar a sessao', e));
          log(`whatsapp baileys: close ${code ?? '?'} sem sessao valida; novo pareamento`);
          return;
        }
        setTimeout(ligar, RETENTA_MS).unref();
      }
    });
    s.ev.on('messages.upsert', (ev) => {
      if (ev.type !== 'notify') return;
      for (const m of ev.messages) {
        const entrada = entradaDeMensagemBaileys(m, jidProprio, idsEnviados);
        if (!entrada) {
          log('whatsapp baileys: mensagem ignorada', { jid: m.key?.remoteJid, remoteJidAlt: m.key?.remoteJidAlt, fromMe: m.key?.fromMe });
          continue;
        }
        log('whatsapp baileys: mensagem recebida', { de: entrada.de });
        void Promise.resolve(o.aoMensagem?.(entrada)).catch((e) => log('whatsapp baileys: falha no inbound', e));
      }
    });
  };
  ligar();

  return {
    pronto: () => aberto,
    fechar: () => {
      parado = true;
      try {
        sock?.end(undefined);
      } catch {
        /* socket ja morto */
      }
    },
    mensageria: {
      async enviarTexto(para: string, texto: string): Promise<{ id: string }> {
        const s = sock;
        if (!s || !aberto) throw new Error('whatsapp baileys: socket desconectado');
        const enviada = await s.sendMessage(`${para}@s.whatsapp.net`, { text: texto });
        const id = enviada?.key?.id;
        if (!id) throw new Error('whatsapp baileys: id da mensagem ausente');
        idsEnviados.add(id);
        if (idsEnviados.size > MAX_IDS_ENVIADOS) idsEnviados.delete(idsEnviados.values().next().value!);
        return { id };
      },
    },
  };
}

// ------------------------------------------------------------------
// Adaptador (RF4): as mesmas checagens da 0024, so troca o transporte.
// A mensageria chega por getter porque o socket sobe depois do mapa de
// canais ser montado (e pode cair/voltar a qualquer momento).
// ------------------------------------------------------------------

export interface OpcoesCanalWhatsappBaileys {
  destinosPermitidos: readonly string[] | (() => readonly string[]);
  lerRoteiro(workspace: string, hashRoteiro: string): Promise<RoteiroPlano | null>;
  // null ate o socket abrir: enviar lanca (incerto) e o fluxo retenta.
  mensageria: () => MensageriaBaileys | null;
  custoEstimadoBrl?: number;
}

export function criarCanalWhatsappBaileys(o: OpcoesCanalWhatsappBaileys): AdaptadorCanal {
  const listaDestinos = (): readonly string[] =>
    typeof o.destinosPermitidos === 'function' ? o.destinosPermitidos() : o.destinosPermitidos;

  return {
    canal: 'whatsapp',
    fornecedor: FORNECEDOR_WHATSAPP_BAILEYS,
    custoEstimadoBrl: o.custoEstimadoBrl ?? 0,

    async enviar(pedido: PedidoEnvio): Promise<RespostaEnvio> {
      if (pedido.canal !== 'whatsapp') return { status: 'recusado', motivo: 'canal_incompativel' };
      const destino = normalizarTelefoneE164(pedido.destino);
      if (!destino || !destinoPermitido(listaDestinos(), destino)) return { status: 'recusado', motivo: 'destino_nao_permitido' };
      if (!pedido.hashRoteiro) return { status: 'recusado', motivo: 'sem_roteiro' };
      const roteiro = await o.lerRoteiro(pedido.workspace, pedido.hashRoteiro);
      if (!roteiro || roteiro.canal !== 'whatsapp') return { status: 'recusado', motivo: 'roteiro_indisponivel' };

      const m = o.mensageria();
      if (!m || !m.enviarTexto) throw new Error('whatsapp baileys: socket desconectado');
      const { id } = await m.enviarTexto(destino.replace(/^\+/, ''), textoWhatsapp(roteiro));
      return { status: 'aceito', idExterno: id };
    },

    async consultar(): Promise<RespostaConsulta> {
      return { status: 'desconhecido' };
    },
  };
}
