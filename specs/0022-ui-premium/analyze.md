# Analyze: Spec 0022

Data: 2026-11-28

## Consistência

- A spec corrige primeiro comportamento e dados, depois aparência. Isso evita cobrir falha de sincronização com polimento visual.
- O plano permite contrato aditivo em server/shared para proveniência. A alternativa de inferir origem por `daSessao` está rejeitada porque a auditoria provou falsidade.
- A divisão por ondas respeita dependências: overflow e sincronização antes de animações.
- A revisão independente é somente leitura até produzir achados, preservando a regra de um implementador pesado.

## Riscos aceitos

- O trabalho é amplo e toca componentes compartilhados. Por isso há apenas uma frente ativa e um implementador pesado por vez.
- Medidas de contraste em camadas translúcidas dependem do navegador. A evidência precisa medir cor composta, não só tokens.
- Lazy loading pode aumentar complexidade de rotas. A exigência é melhorar o custo inicial sem quebrar navegação nem estado de erro.

## Inconsistências corrigidas

- A validação por preview estático usada na 0021 não basta. Esta spec exige API e banco locais de ponta a ponta.
- Screenshots de tela vazia não bastam. O roteiro inclui demo executada, caso editável, busca, laboratório e deep links.
