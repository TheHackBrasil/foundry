import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Importa o build do site The Foundry (site/dist) para lp/public/sobre-nos.
//
// O diretório publicado carrega correções manuais que NÃO existem no build do
// site (SEO/Twitter/JSON-LD, vídeo local + track VTT + transcrição, stickers
// webp, correções de nav/header mobile, SVGs da logo). Para o import não
// destruir essas correções, os arquivos listados em OVERRIDES são preservados:
// o script guarda o conteúdo versionado atual antes de copiar o build e o
// restaura ao final, por cima do que veio do site.
//
// Como evoluir:
// - corrigiu algo à mão em lp/public/sobre-nos após um import? Adicione o
//   caminho do arquivo em OVERRIDES com uma linha de motivo, senão o próximo
//   import apaga a correção.
// - o build do site mudou de verdade? Os hashes de _astro mudam e o override
//   fica obsoleto: o script avisa cada override sem correspondente fresco no
//   build, e cabe a quem importa reavaliar a correção manual sobre a nova base.
const OVERRIDES = [
  // HTML publicado: SEO/Twitter/JSON-LD, vídeo local com track VTT e seção de
  // transcrição, URLs absolutas de produção — nada disso existe no build fonte.
  'index.html',
  // JS com URLs resolvidas via new URL(..., import.meta.url) para os assets
  // locais da página (o build emite caminhos quebrados fora do Vercel).
  '_astro/Parties.BpL4QkDR.js',
  '_astro/Pitch.astro_astro_type_script_index_0_lang.CbqNVhqt.js',
  // Progresso vivo: versão publicada busca o estado em vez do snapshot estático do build.
  '_astro/Progress.astro_astro_type_script_index_0_lang.DYfP3eiQ.js',
  // CSS final: correções de nav/header mobile e estilo da transcrição.
  '_astro/index.OlLXIlrq.css',
  // SVGs oficiais da logo, diferentes dos emitidos pelo build do site.
  'assets/forseti-lockup-negativo.svg',
  'assets/forseti-lockup-petroleo.svg',
];

const from = new URL('../site/dist/', import.meta.url);
const to = new URL('./public/sobre-nos/', import.meta.url);
const source = readFileSync(new URL('index.html', from), 'utf8');
const canonical = 'https://forseti-production-fcb91f35.up.railway.app/landing/sobre-nos/';

if (!source.includes('id="forja"') || !source.includes('Build in public')) {
  throw new Error('O build do site The Foundry está incompleto.');
}

// 1. Guarda o conteúdo atual dos overrides antes de qualquer cópia.
const preserved = new Map();
for (const file of OVERRIDES) {
  const url = new URL(file, to);
  if (existsSync(url)) preserved.set(file, readFileSync(url));
}

mkdirSync(to, { recursive: true });
for (const file of ['assets', '_astro', 'favicon.svg', 'favicon.ico']) {
  cpSync(new URL(file, from), new URL(file, to), { recursive: true });
}

const bundles = new URL('_astro/', to);
const current = new Set(readdirSync(new URL('_astro/', from)));
for (const file of readdirSync(bundles, { withFileTypes: true })) {
  if (!file.isFile()) continue;
  const url = new URL(file.name, bundles);
  if (!current.has(file.name)) {
    unlinkSync(url);
  } else if (file.name.endsWith('.css')) {
    const css = readFileSync(url, 'utf8').replaceAll('/_astro/', './');
    writeFileSync(url, css);
  }
}

const html = source
  .replaceAll('/_astro/', './_astro/')
  .replace(/<title>[^<]*<\/title>/, '<title>Sobre nós | The Foundry e Forseti</title>')
  .replace('property="og:title" content="Forseti · camada de reconciliação e coordenação"', 'property="og:title" content="Sobre nós | The Foundry e Forseti"')
  .replace('property="og:url" content="https://the-foundry-alpha.vercel.app/"', `property="og:url" content="${canonical}"`)
  .replaceAll('https://the-foundry-alpha.vercel.app/assets/og.png', `${canonical}assets/og.png`)
  .replace('</head>', `<link rel="canonical" href="${canonical}"></head>`)
  .replace('href="#topo" aria-label="Forseti, voltar ao topo"', 'href="../" aria-label="Voltar à landing da Forseti"')
  .replace('<div class="hero-copy">', '<div class="hero-copy"><p class="fine">Sobre nós · The Foundry</p>')
  .replace('<a href="#topo">Voltar ao topo</a>', '<a href="../">Voltar à Forseti</a><a href="#topo">Voltar ao topo</a>');

writeFileSync(new URL('index.html', to), html);

// 2. Restaura os overrides por cima do build importado.
const freshFiles = new Set();
(function collect(dir, base) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = `${base}${entry.name}`;
    if (entry.isDirectory()) collect(new URL(`${entry.name}/`, dir), `${rel}/`);
    else freshFiles.add(rel);
  }
})(to, '');

const restored = [];
const firstRun = [];
const stale = [];
for (const file of OVERRIDES) {
  const content = preserved.get(file);
  if (content === undefined) {
    firstRun.push(file);
    continue;
  }
  writeFileSync(new URL(file, to), content);
  restored.push(file);
  if (!freshFiles.has(file)) stale.push(file);
}

console.log(`Sobre nós atualizado em ${fileURLToPath(to)}`);
if (restored.length) {
  console.log(`Overrides preservados (${restored.length}):`);
  for (const file of restored) console.log(`  · ${file}`);
}
if (firstRun.length) {
  console.log(`Overrides ainda inexistentes no destino, nada a preservar (${firstRun.length}):`);
  for (const file of firstRun) console.log(`  · ${file}`);
}
if (stale.length) {
  console.log(`ATENÇÃO: overrides sem correspondente no build fresco — reavalie a correção manual (${stale.length}):`);
  for (const file of stale) console.log(`  · ${file}`);
}
