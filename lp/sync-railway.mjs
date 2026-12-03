import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = new URL('./public/', import.meta.url);
const target = new URL('../app/web/public/landing/', import.meta.url);
const webRoot = new URL('../app/web/public/', import.meta.url);
const aboutFile = 'sobre-nos/index.html';
const landing = readFileSync(new URL('./src/landing.tpl', import.meta.url), 'utf8');
const about = readFileSync(new URL(aboutFile, source), 'utf8');

mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
writeFileSync(new URL('index.html', target), landing.replaceAll('__PRODUCT_URL__', '/'));
writeFileSync(new URL(aboutFile, target), about.replaceAll('href="https://forseti-production-fcb91f35.up.railway.app"', 'href="/"'));
for (const file of ['robots.txt', 'sitemap.xml']) cpSync(new URL(file, source), new URL(file, webRoot));

// Clear stale generated files when a source asset is renamed.
const sourceDirectory = fileURLToPath(source);
const targetDirectory = fileURLToPath(target);
for (const entry of readdirSync(targetDirectory, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  const asset = relative(targetDirectory, path);
  if (asset !== 'index.html' && !existsSync(join(sourceDirectory, asset))) unlinkSync(path);
}
