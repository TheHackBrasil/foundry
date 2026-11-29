// resetar.mjs: reset append-only da sessao demo. POST /api/demo/reset
// preserva a raiz do namespace e sobe a geracao (g<N+1>) sem apagar nada;
// a geracao nova nasce vazia e o preparo roda de novo nela. Reescreve
// .local/manifesto.local.json. Nao e read-only: chama a rota de reset e
// refaz a fixture na geracao nova.

import {
  baseUrl,
  escreverManifestoLocal,
  falhar,
  headGit,
  lerEnvLocal,
  lerManifestoEstatico,
  lerManifestoLocal,
  prepararSessao,
  reqJson,
} from './lib.mjs';

const env = lerEnvLocal();
const local = lerManifestoLocal();
if (!env?.PORT || !local?.namespace) falhar('falta demo.env ou manifesto.local.json; rode iniciar.mjs e preparar.mjs');
const base = baseUrl(env);
const manifesto = lerManifestoEstatico();

const reset = await reqJson(`${base}/api/demo/reset`, { metodo: 'POST', cookie: local.namespace });
if (reset.status !== 200 || !reset.corpo?.namespace) falhar(`POST /api/demo/reset falhou (HTTP ${reset.status})`, reset.corpo);
const novo = reset.corpo.namespace;
console.log(`reset append-only: ${local.namespace} -> ${novo} (geracao ${reset.corpo.estado?.geracao ?? '?'})`);

const fixture = await prepararSessao(base, novo, manifesto, { rotulo: 'reset' });

escreverManifestoLocal({
  geradoEm: new Date().toISOString(),
  head: headGit(),
  base,
  namespace: novo,
  namespaceAnterior: local.namespace,
  pedidoId: manifesto.fixture.pedidoId,
  documento: manifesto.fixture.documento.nome,
  contatos: manifesto.fixture.contatos,
  casos: fixture.casos,
  definicaoMandato: fixture.definicaoMandato,
  definicaoMandatoPausa: fixture.definicaoMandatoPausa,
  alvoForaDoEscopo: fixture.alvoForaDoEscopo,
  credencialAprovador: env.OPERADOR_APROVADOR_TOKEN,
  nota: 'Credencial de ensaio local, nao secreta. Geracao nova apos reset; a anterior continua no banco como substituida.',
});
console.log('');
console.log(`manifesto.local.json atualizado para ${novo}`);
