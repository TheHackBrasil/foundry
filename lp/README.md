# Landing page da Forseti

A página de produto fica em `src/landing.tpl`. O Sobre nós fica em
`public/sobre-nos/` e acompanha o site de The Foundry em `site/`, com o
pitch, a pesquisa de campo, a cronologia, o progresso no GitHub e a equipe.
O companion público fica em `public/companion/` e documenta o que a demo mostra,
como testar, o significado da evidência, os limites, as fontes e o próximo
passo. A matriz comparativa é HTML acessível e as capturas levam rótulo de
dados fictícios.

## Desenvolver e publicar

Em `lp/`, rode `npm ci` e `npm run dev`. Para gerar a versão da Vercel,
rode `npm run build`. Na Vercel, `/produto` redireciona para a demonstração.

Rode `node sync-railway.mjs` para atualizar os arquivos gerados da landing
em `app/web/public/landing/`. O build existente do Vite os inclui na versão
do Railway, onde o botão da landing abre a raiz do mesmo servidor.

Após atualizar o site The Foundry, gere `site/dist` com `npm run build`
em `site/`. Rode `node import-about.mjs` em `lp/` e confira o Sobre nós
antes de atualizar a versão do Railway.

## Companion e preview local

O companion é estático e entra no Railway pelo mesmo `sync-railway.mjs`:
`lp/public/companion/` vira `app/web/public/landing/companion/` e o build do
Vite copia a rota para `app/web/dist/landing/companion/`. O sincronizador
também copia `robots.txt` e `sitemap.xml` para `app/web/public/`, para que o
host Railway possa servir os dois arquivos na raiz. Canonical e Open Graph
continuam absolutos. Os links entre landing, Sobre e companion usam caminhos
relativos para que o preview local valide os arquivos reais.

Depois de `node sync-railway.mjs` e `npm run build` em `app/web/`, sirva
`app/web/dist` e valide `/landing/`, `/landing/sobre-nos/` e
`/landing/companion/`. Em PowerShell ou Bash local, um servidor simples de
arquivos estáticos é suficiente para essas rotas porque elas são diretórios
com `index.html`.
