# Landing page da Forseti

A página de produto fica em `src/landing.tpl`. O Sobre nós fica em
`public/sobre-nos/` e acompanha o site de The Foundry em `site/`, com o
pitch, a pesquisa de campo, a cronologia, o progresso no GitHub e a equipe.

## Desenvolver e publicar

Em `lp/`, rode `npm ci` e `npm run dev`. Para gerar a versão da Vercel,
rode `npm run build`. Na Vercel, `/produto` redireciona para a demonstração.

Rode `node sync-railway.mjs` para atualizar os arquivos gerados da landing
em `app/web/public/landing/`. O build existente do Vite os inclui na versão
do Railway, onde o botão da landing abre a raiz do mesmo servidor.

Após atualizar o site The Foundry, gere `site/dist` com `npm run build`
em `site/`. Rode `node import-about.mjs` em `lp/` e confira o Sobre nós
antes de atualizar a versão do Railway.
