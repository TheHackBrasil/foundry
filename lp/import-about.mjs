import { cpSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const from = new URL('../site/dist/', import.meta.url);
const to = new URL('./public/sobre-nos/', import.meta.url);
const source = readFileSync(new URL('index.html', from), 'utf8');
const canonical = 'https://forseti-production-fcb91f35.up.railway.app/landing/sobre-nos/';

if (!source.includes('id="forja"') || !source.includes('Build in public')) {
  throw new Error('O build do site The Foundry está incompleto.');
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
console.log(`Sobre nós atualizado em ${fileURLToPath(to)}`);
