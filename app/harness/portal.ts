// Portal web simulado da transportadora (spec 0021, RF2, T140). Servidor
// http do proprio Node, sem framework, em porta de teste (0 = efemera), para
// o canal portal do operador ser demonstravel de ponta a ponta sem terceiro
// real. Login por credencial fixa de teste (demo/demo123), consulta por
// chave de 44 digitos ou numero da nota, pagina de status e comprovante
// para baixar (PDF minimo valido, com data, assinatura e ressalva
// configuraveis por cenario).
//
// Tudo aqui e SIMULACAO (A7): cada resposta sai com o rotulo no HTML e no
// cabecalho x-simulacao. A credencial de teste nunca serve para producao.
//
//   const portal = await criarPortalSimulado({ notas: { [CHAVE]: { status: 'em_transito', previsaoDias: 2 } } });
//   // url: http://127.0.0.1:<porta>/  (o caminho /login abre o formulario)

import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

// Credencial fixa de teste, claramente de simulacao (A7). Em producao a
// credencial real fica na env do operador, fora do repo.
export const USUARIO_PORTAL_TESTE = 'demo';
export const SENHA_PORTAL_TESTE = 'demo123';

// O que o portal mostra de uma nota: o livro da transportadora simulada.
export interface StatusPortal {
  status: string; // 'em_transito' | 'entregue' | 'atrasada' | 'emitida' | 'cancelada'
  previsaoDias?: number; // previsao mostrada: hoje + N dias
  local?: string; // trecho citado ("patio de Cajamar")
  ressalva?: string; // texto de ressalva no status e no comprovante
  assinatura?: string; // nome de quem recebeu, no comprovante
  dataEntregaDias?: number; // entrega aconteceu hoje + N dias (0 = hoje)
  volumes?: number; // volumes no comprovante
}

export interface OpcoesPortalSimulado {
  porta?: number; // 0 (padrao) = porta efemera escolhida pelo sistema
  host?: string; // padrao 127.0.0.1
  usuario?: string;
  senha?: string;
  // Status por nota: a chave e a chave de 44 digitos ou o numero da nota.
  notas?: Readonly<Record<string, StatusPortal>>;
  // Status padrao: toda nota consultada responde com ele. Sem ele e sem
  // entrada em `notas`, a consulta cai na pagina de "nao encontrada".
  status?: StatusPortal;
  agora?: () => Date;
}

export interface PortalSimulado {
  url: string; // URL base, ex.: http://127.0.0.1:4321
  porta: number;
  encerrar(): Promise<void>;
}

const STATUS_TEXTO: Record<string, string> = {
  em_transito: 'em transito',
  atrasada: 'em atraso',
  entregue: 'entregue',
  emitida: 'emitida',
  cancelada: 'cancelada',
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

function dataRelativa(agora: Date, dias: number): { iso: string; br: string } {
  const d = new Date(agora.getTime() + dias * 86_400_000);
  return {
    iso: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    br: `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`,
  };
}

function escapar(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Rotulo de simulacao em toda pagina (A7): cabecalho visivel e marcador de
// teste, para a tela nunca se passar por portal de verdade.
function pagina(titulo: string, corpo: string): string {
  return [
    '<!doctype html>',
    '<html lang="pt-BR"><head><meta charset="utf-8">',
    `<title>${escapar(titulo)}</title>`,
    '<style>body{font-family:sans-serif;max-width:560px;margin:3em auto;padding:0 1em}',
    '.sim{background:#7a2e00;color:#fff;padding:.4em .8em;font-weight:bold;display:inline-block;margin-bottom:1em}',
    'label{display:block;margin:.8em 0 .2em}input{padding:.4em;width:100%}button{padding:.6em 1.4em;margin-top:1em}',
    '.erro{color:#a00}.campo{margin:.6em 0}</style></head><body>',
    '<div class="sim" data-testid="simulacao">SIMULACAO — portal de teste da transportadora (harness)</div>',
    `<h1>${escapar(titulo)}</h1>`,
    corpo,
    '</body></html>',
  ].join('\n');
}

// PDF minimo valido (uma pagina, Helvetica) com as linhas do comprovante.
// Bytes deterministicos: o sha256 e estavel para a mesma entrada.
export function pdfComprovante(linhas: readonly string[]): Buffer {
  // So ASCII imprimivel; \\( ) escapam para nao quebrar a string do PDF.
  const linha = (l: string): string =>
    l.replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const texto = linhas.map((l, i) => `BT /F1 12 Tf 50 ${780 - i * 20} Td (${linha(l)}) Tj ET`).join('\n');
  const partes: string[] = [];
  const offsets: number[] = [];
  const empurrar = (s: string): void => {
    partes.push(s);
  };
  const bytes = (s: string): number => Buffer.byteLength(s, 'latin1');
  const objetos = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${bytes(texto)}>>stream\n${texto}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let pos = bytes('%PDF-1.4\n');
  empurrar('%PDF-1.4\n');
  objetos.forEach((obj, i) => {
    offsets.push(pos);
    const bloco = `${i + 1} 0 obj\n${obj}\nendobj\n`;
    pos += bytes(bloco);
    empurrar(bloco);
  });
  const xref = pos;
  const linhasXref = [
    'xref',
    `0 ${objetos.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n `),
    'trailer',
    `<</Size ${objetos.length + 1}/Root 1 0 R>>`,
    'startxref',
    String(xref),
    '%%EOF',
  ];
  empurrar(linhasXref.join('\n'));
  return Buffer.from(partes.join(''), 'latin1');
}

const html = (res: ServerResponse, corpo: string, status = 200): void => {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'x-simulacao': 'harness-portal' });
  res.end(corpo);
};

const redirecionar = (res: ServerResponse, para: string): void => {
  res.writeHead(302, { location: para, 'x-simulacao': 'harness-portal' });
  res.end();
};

// POST de formulario ou JSON: campos do corpo como Record.
async function camposPost(req: IncomingMessage): Promise<Record<string, string>> {
  const pedacos: Buffer[] = [];
  for await (const p of req) pedacos.push(p as Buffer);
  const bruto = Buffer.concat(pedacos).toString('utf8');
  const tipo = (req.headers['content-type'] ?? '').split(';')[0]!.trim();
  if (tipo === 'application/json') {
    try {
      const o = JSON.parse(bruto) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : String(v ?? '')]));
    } catch {
      return {};
    }
  }
  const params = new URLSearchParams(bruto);
  return Object.fromEntries(params.entries());
}

export async function criarPortalSimulado(opcoes: OpcoesPortalSimulado = {}): Promise<PortalSimulado> {
  const usuario = opcoes.usuario ?? USUARIO_PORTAL_TESTE;
  const senha = opcoes.senha ?? SENHA_PORTAL_TESTE;
  const agora = opcoes.agora ?? (() => new Date());
  const sessoes = new Set<string>();

  const notaPara = (nota: string): StatusPortal | null => {
    const limpa = nota.trim();
    if (opcoes.notas && Object.hasOwn(opcoes.notas, limpa)) return opcoes.notas[limpa]!;
    return opcoes.status ?? null;
  };

  const paginaStatus = (nota: string, s: StatusPortal): string => {
    const a = agora();
    const prev = s.previsaoDias !== undefined ? dataRelativa(a, s.previsaoDias) : null;
    const entrega = s.dataEntregaDias !== undefined ? dataRelativa(a, s.dataEntregaDias) : null;
    const statusTxt = STATUS_TEXTO[s.status] ?? s.status;
    const campos = [
      `<div class="campo">Status: <strong data-testid="status" data-valor="${escapar(s.status)}">${escapar(statusTxt)}</strong></div>`,
      prev ? `<div class="campo">Previsao de entrega: <span data-testid="previsao" data-valor="${prev.iso}">${prev.br}</span></div>` : '',
      entrega ? `<div class="campo">Entrega realizada em: <span data-testid="data-entrega" data-valor="${entrega.iso}">${entrega.br}</span></div>` : '',
      s.local ? `<div class="campo">Ultima posicao: <span data-testid="local">${escapar(s.local)}</span></div>` : '',
      s.ressalva ? `<div class="campo">Ressalva: <span data-testid="ressalva">${escapar(s.ressalva)}</span></div>` : '',
      s.volumes !== undefined ? `<div class="campo">Volumes: <span data-testid="volumes" data-valor="${s.volumes}">${s.volumes}</span></div>` : '',
      `<div class="campo"><a data-testid="comprovante" href="/comprovante?nota=${encodeURIComponent(nota)}">Baixar comprovante (PDF)</a></div>`,
    ].join('\n');
    return pagina(`Status da nota ${escapar(nota.slice(-12))}`, campos);
  };

  const servidor: Server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const caminho = url.pathname.replace(/\/+$/, '') || '/';
      const sessao = (req.headers.cookie ?? '').split(';').map((c) => c.trim().split('='));
      const autenticado = sessoes.has(sessao.find(([k]) => k === 'sessao')?.[1] ?? '');

      if (caminho === '/login' && req.method === 'POST') {
        const c = await camposPost(req);
        if (c['usuario'] === usuario && c['senha'] === senha) {
          const id = `sim-${randomUUID()}`;
          sessoes.add(id);
          res.writeHead(302, { location: '/consulta', 'set-cookie': `sessao=${id}; Path=/; HttpOnly`, 'x-simulacao': 'harness-portal' });
          return res.end();
        }
        return html(
          res,
          pagina('Portal da transportadora', '<p class="erro" data-testid="erro-login">Usuario ou senha invalidos.</p><p><a href="/login">Voltar</a></p>'),
          401,
        );
      }

      if (caminho === '/' || caminho === '/login') {
        if (autenticado) return redirecionar(res, '/consulta');
        return html(
          res,
          pagina(
            'Portal da transportadora',
            `<form method="post" action="/login">
              <label for="usuario">Usuario</label>
              <input id="usuario" name="usuario" data-testid="usuario" autocomplete="username">
              <label for="senha">Senha</label>
              <input id="senha" name="senha" type="password" data-testid="senha" autocomplete="current-password">
              <button type="submit" data-testid="entrar">Entrar</button>
            </form>`,
          ),
        );
      }

      // Daqui para baixo tudo pede sessao.
      if (!autenticado) return redirecionar(res, '/login');

      if (caminho === '/consulta') {
        return html(
          res,
          pagina(
            'Consulta de entrega',
            `<form method="get" action="/status">
              <label for="nota">Chave da NF-e ou numero da nota</label>
              <input id="nota" name="nota" data-testid="nota">
              <button type="submit" data-testid="consultar">Consultar</button>
            </form>`,
          ),
        );
      }

      if (caminho === '/status') {
        const nota = url.searchParams.get('nota') ?? '';
        const s = notaPara(nota);
        if (!s) {
          return html(
            res,
            pagina('Consulta de entrega', '<p class="erro" data-testid="erro-consulta">Nota nao encontrada neste portal.</p><p><a href="/consulta">Nova consulta</a></p>'),
            404,
          );
        }
        return html(res, paginaStatus(nota, s));
      }

      if (caminho === '/comprovante') {
        const nota = url.searchParams.get('nota') ?? '';
        const s = notaPara(nota);
        if (!s) {
          return html(res, pagina('Comprovante', '<p class="erro" data-testid="erro-consulta">Nota nao encontrada.</p>'), 404);
        }
        const a = agora();
        const entrega = dataRelativa(a, s.dataEntregaDias ?? 0);
        const pdf = pdfComprovante([
          'COMPROVANTE DE ENTREGA (SIMULACAO)',
          `Nota: ${nota}`,
          `Status: ${STATUS_TEXTO[s.status] ?? s.status}`,
          `Data: ${entrega.br}`,
          `Recebedor: ${s.assinatura ?? 'Recebedor de teste (simulacao)'}`,
          s.ressalva ? `Ressalva: ${s.ressalva}` : 'Ressalva: nenhuma',
          s.volumes !== undefined ? `Volumes: ${s.volumes}` : 'Volumes: -',
          `Emitido pelo portal de teste do harness (${createHash('sha256').update(nota).digest('hex').slice(0, 12)})`,
        ]);
        res.writeHead(200, {
          'content-type': 'application/pdf',
          'content-disposition': `attachment; filename="comprovante-${nota.slice(-9)}.pdf"`,
          'x-simulacao': 'harness-portal',
        });
        return res.end(pdf);
      }

      return html(res, pagina('Nao encontrado', '<p class="erro">Caminho inexistente.</p>'), 404);
    } catch {
      return html(res, pagina('Erro', '<p class="erro">Falha interna da simulacao.</p>'), 500);
    }
  });

  const host = opcoes.host ?? '127.0.0.1';
  const porta = await new Promise<number>((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(opcoes.porta ?? 0, host, () => {
      const end = servidor.address();
      resolve(typeof end === 'object' && end ? end.port : 0);
    });
  });
  return {
    url: `http://${host}:${porta}`,
    porta,
    encerrar: () =>
      new Promise<void>((resolve, reject) => {
        servidor.close((e) => (e ? reject(e) : resolve()));
        servidor.closeAllConnections?.();
      }),
  };
}
