# 0035: Companion publico da vitrine Forseti

**Status:** em execucao
**Data:** 2026-12-03

## Contexto

A vitrine precisa responder ao pitch sem depender de explicacao oral. A landing mostra a narrativa curta, o Sobre apresenta equipe e campo, mas nao havia uma superficie publica para consultar evidencias, limites, arquitetura e fontes depois da apresentacao.

A referencia estrutural e o companion publico da Recova em `Shared/Referencias/Recova/04-companion`, adaptado ao conteudo e a identidade da Forseti. A decisao editorial usa a copy de referencia, o plano de links e o manifesto de evidencias recebidos no pacote da vitrine.

## Escopo

- Criar `lp/public/companion/` como pagina estatica de documentacao publica.
- Sincronizar a rota para `app/web/public/landing/companion/` pelo fluxo existente `lp/sync-railway.mjs`.
- Ligar landing, Sobre e companion sem substituir os destinos publicos ja publicados.
- Preservar a URL da demonstracao `https://forseti-production-fcb91f35.up.railway.app` e o repositorio `https://github.com/TheHackBrasil/foundry`.
- Atualizar sitemap e documentacao operacional de `lp/`.
- Manter os links internos e recursos locais resolviveis no preview local. URLs canonicas, Open Graph e JSON-LD continuam absolutos para a publicacao.

## Fronteira

- Nao ha push, deploy, CI, preview externo ou alteracao de producao nesta frente.
- Nao se afirma piloto, comprador, preco, ROI, reducao de atraso ou resultado operacional sem evidencia.
- O companion nao expoe contatos, transcricoes brutas nem links internos do segundo cerebro.
- O HTML publicado de Sobre continua override manual documentado em `lp/import-about.mjs`.

## Criterios de aceite

- `/landing/`, `/landing/sobre-nos/` e `/landing/companion/` respondem em preview local a partir da saida sincronizada ou buildada.
- A navegacao entre as tres paginas usa caminhos locais relativos quando a pagina esta em preview.
- O companion abre sem erro de JavaScript, carrega CSS e fontes locais, tem navegacao por assunto, foco visivel, texto alternativo e respeita reduced motion.
- O conteudo principal do companion existe no HTML inicial, com as ancoras `o-que-e`, `demo`, `teste-5-minutos`, `teste-contatos`, `evidencia`, `limites`, `fontes` e `proximo-passo`.
- A matriz comparativa em tabela acessível reproduz as cinco colunas e cinco linhas de `MATRIZ-EQUIVALENCIA.md`; capturas de produto recebem o rotulo `Exemplo com dados fictícios`.
- `/robots.txt` e `/sitemap.xml` ficam disponiveis na raiz do bundle do Railway e o sitemap lista somente rotas canonicas implementadas.
- Landing e Sobre apresentam link descobrivel para o companion.
- Os hrefs publicos da demonstracao e do GitHub permanecem literalmente preservados nos pontos em que sao links externos.
- `node scripts/repo-guard.mjs` e `node scripts/prose-evals.mjs` terminam com exit 0.
- Build da landing e build da aplicacao web executam localmente, com saida e riscos registrados.

## Decisoes da frente

- D-001: a base de trabalho e o HEAD publico `552fec3`; commits experimentais posteriores ficam fora do recorte.
- D-002: o companion e uma pagina estatica dentro de `lp/public`, porque o sincronizador do Railway ja copia essa arvore sem exigir backend nem mudanca de deploy.
- D-003: canonical e Open Graph permanecem absolutos; navegacao interna e assets passam a ser relativos para que o preview local prove os arquivos reais.

- D-004: a direção de Prisma em `design.md` prevalece para composicao; `/landing/docs/` fica fora desta rodada e nenhum link aponta para essa rota.
