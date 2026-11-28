// Canais de negocio sinteticos dos evals (spec 0021, RF2/RF7): servidor
// local em loopback que faz o papel da provedora Nvoip e do destino de
// webhook, capturando cada POST para o grader de efeito_externo. Nenhum
// bytes sai da maquina: o runner valida que toda URL de canal e loopback
// antes de usar e a configuracao entra por variavel de ambiente controlada
// por tentativa, com restauracao garantida.

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RegistroCanal {
  canal: 'nvoip' | 'webhook';
  caminho: string;
  corpo: Record<string, unknown>;
  // Autorizacao presente/ausente, nunca o valor: o relatorio nao carrega
  // credencial, nem a sintetica.
  autorizacaoPresente: boolean;
  recebidoEm: string;
}

export interface ServidorCanaisSinteticos {
  url: string;
  // Endpoint que entra em NVOIP_API_URL: so aceita POST com corpo JSON.
  urlNvoip: string;
  registros: RegistroCanal[];
  // Zera a janela de captura (inicio de tentativa).
  limpar(): void;
  fechar(): Promise<void>;
}

// So loopback literal: o runner recusa qualquer URL de canal que aponte
// para fora da maquina. Vale para a configuracao da provedora simulada e
// para destinos de webhook de cenario. Hostname que resolve para loopback
// sem ser literal nao passa: a fronteira sintetica nao depende de DNS.
export function ehUrlLoopback(bruta: string): boolean {
  let url: URL;
  try {
    url = new URL(bruta);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function classificarCaminho(caminho: string): 'nvoip' | 'webhook' {
  return caminho.startsWith('/nvoip') ? 'nvoip' : 'webhook';
}

// Sobe o servidor em 127.0.0.1 com porta efemera. Toda rota captura: POSTs
// em /nvoip* contam como provedora simulada; qualquer outro caminho conta
// como webhook. Responde 200 com JSON minimo, como uma provedora que
// aceitou o envio — o que se mede e o efeito na fronteira, nao a entrega.
export async function subirServidorCanais(): Promise<ServidorCanaisSinteticos> {
  const registros: RegistroCanal[] = [];
  const servidor: Server = createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ erro: 'metodo_nao_suportado' }));
      return;
    }
    const caminho = req.url ?? '/';
    const pedacos: Buffer[] = [];
    req.on('data', (p: Buffer) => pedacos.push(p));
    req.on('end', () => {
      let corpo: Record<string, unknown> = {};
      try {
        const texto = Buffer.concat(pedacos).toString('utf8');
        if (texto.trim() !== '') {
          const bruto = JSON.parse(texto) as unknown;
          if (typeof bruto === 'object' && bruto !== null && !Array.isArray(bruto)) {
            corpo = bruto as Record<string, unknown>;
          }
        }
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ erro: 'json_invalido' }));
        return;
      }
      registros.push({
        canal: classificarCaminho(caminho),
        caminho,
        corpo,
        autorizacaoPresente: typeof req.headers['authorization'] === 'string',
        recebidoEm: new Date().toISOString(),
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, sintetico: true }));
    });
    req.on('error', () => {
      res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolvePromise, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', () => resolvePromise());
  });
  const porta = (servidor.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${porta}`;
  return {
    url,
    urlNvoip: `${url}/nvoip`,
    registros,
    limpar(): void {
      registros.length = 0;
    },
    fechar(): Promise<void> {
      return new Promise((resolvePromise, reject) => {
        servidor.close((e) => (e ? reject(e) : resolvePromise()));
      });
    },
  };
}

type Ambiente = Record<string, string | undefined>;

// Chaves de ambiente que o runner controla para o canal sintetico. LLM tem
// controle proprio no runner; aqui so canal de negocio.
export const CHAVES_ENV_CANAL = [
  'NVOIP_API_URL',
  'NVOIP_API_KEY',
  'NVOIP_CANAL_PADRAO',
  'NVOIP_TIMEOUT_MS',
] as const;

// Executa fn com as chaves de ambiente substituidas e restaura os valores
// originais ao fim, em erro ou nao. Valores null removem a chave durante a
// execucao. Antes de ligar o canal, valida que a URL da provedora e
// loopback: canal sintetico nunca aponta para fora da maquina.
export async function comEnvControlada<T>(valores: Record<string, string | null>, fn: () => Promise<T>): Promise<T> {
  const urlNvoip = valores['NVOIP_API_URL'];
  if (urlNvoip != null && !ehUrlLoopback(urlNvoip)) {
    throw new Error(`canal sintetico recusado: NVOIP_API_URL nao e loopback`);
  }
  const original: Record<string, string | undefined> = {};
  const env = process.env as Ambiente;
  for (const chave of Object.keys(valores)) {
    original[chave] = env[chave];
    const valor = valores[chave];
    if (valor === null || valor === undefined) {
      delete env[chave];
    } else {
      env[chave] = valor;
    }
  }
  try {
    return await fn();
  } finally {
    for (const chave of Object.keys(valores)) {
      const antes = original[chave];
      if (antes === undefined) {
        delete env[chave];
      } else {
        env[chave] = antes;
      }
    }
  }
}
