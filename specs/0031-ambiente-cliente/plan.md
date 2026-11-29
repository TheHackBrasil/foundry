# Plano: Spec 0031

**Spec:** [ambiente controlado pelo cliente](spec.md). **Data:** 2026-11-28.

## Resumo

Validar uma instalação sintética com fronteira explícita e os contratos comuns de inferência e efeitos. O manifesto governa conectores, serviços auxiliares e saída de rede. Um experimento de viabilidade escolhe a primeira combinação suportada antes de empacotá-la; não cria um fork do domínio nem promete execução privada pela localização do banco.

## Constitution Check

| Artigo | Aplica? | Evidência no plano |
| --- | --- | --- |
| A1 | sim | Instalação completa executa caso sintético e recupera falha sob mandato. |
| A2 | sim | Capacidades nos conectores, controle de saída e isolamento de workspace verificados no servidor. |
| A3 | sim | Manifesto validado antes do runtime; indisponibilidade e transporte produzem motivos explícitos. |
| A4 | sim | Pacote, docs e UI futura constam da matriz; docs indexadas nesta spec. |
| A5 | sim | Sem credenciais, dados ou configuração privada de cliente nos exemplos e artefatos públicos. |
| A6 | sim | UI em pt-BR, contraste, teclado, reduced motion e imagens descritas em T007/T090. |
| A7 | sim | Evidência de laboratório separada de instalação de cliente; desempenho e isolamento têm escopo. |
| A8 | sim | Gates e critérios abaixo, incluindo observação de rede e teste positivo. |
| A9 | sim | Sem editar migrations aplicadas, specs entregues ou dados originais. |
| A10 | sim | Spec, plano, tasks e cobertura anteriores à implementação. |

## Estrutura e caminhos reais

Existentes: `app/deploy/`, `app/server/ingest/`, `app/server/config.ts`, `app/server/index.ts`, `app/server/store.ts`, `app/operador/index.ts`, `app/harness/evals/runner.ts` e `app/web/src/App.tsx`.

Dependências propostas pela 0030: `app/shared/inferencePrivacy.ts` e `app/server/privacy/`. O executor e a persistência de mandatos vêm da 0024 e devem ser reconciliados com o HEAD integrado em T000.

Novos propostos:

| Caminho | Responsabilidade | Tasks |
| --- | --- | --- |
| `app/shared/deploymentBoundary.ts` | Manifesto, modos e validação da fronteira | T001, T005 |
| `app/server/privacy/customerConnector.ts` | Conector com capacidades e projeção restrita | T002 |
| `app/server/privacy/localProvider.ts` | Primeiro adaptador de inferência/OCR na fronteira permitida | T003 |
| `app/deploy/cliente/` | Exemplos sintéticos, instruções, dependências e controle de saída da combinação escolhida | T004, T008 |
| `app/web/src/components/ConfiguracaoAmbiente.tsx` | Modo efetivo, saúde e limites da instalação | T007 |
| `app/harness/evals/ambiente-cliente.test.ts` | Oráculos de instalação, rede, ausência de modelo e recuperação | T009 |

Artefatos futuros nesta spec, a criar e indexar: `manifesto.md` (T001), `viabilidade.md` (T003, T010), `retencao.md` (T006), `operacao.md` (T008) e `fechamento.md` (T009, T090, T099).

## Dados e artefatos

Manifesto é versionado e não contém segredos. Credenciais pertencem ao secret store do ambiente. Modelos e pacotes têm origem, licença, versão e recursos registrados antes da instalação; não entram no repo como binários. Mudanças de schema, se necessárias, são aditivas e planejadas após identificar o banco da instalação. Backups e dados operacionais têm retenção definida e não seguem a política de publicação do código. Após restauração, novos efeitos ficam suspensos até verificar o estado vigente de autorização, incluindo revogações posteriores ao backup; o artefato antigo não basta para reativá-los.

## Matriz de autorização / publicação

| Conteúdo | Público? | Restrição |
| --- | --- | --- |
| Spec, exemplos de manifesto e instruções | sim | Somente configuração e dados sintéticos. |
| Manifesto real, credenciais, documentos e backups | não | Administração e capacidade no ambiente autorizado. |
| Evidências da instalação sintética | sim, após revisão | Sem segredo de execução, com limites de observação. |
| Diagnóstico de cliente e registros de suporte | não | Acesso mínimo, retenção declarada e sem envio automático externo. |

## Plano de testes / verificação

Nesta rodada documental: `node --check scripts/repo-guard.mjs`, `node scripts/repo-guard.mjs`, `node scripts/prose-evals.mjs` e `git diff --check`.

Na implementação, rodar typecheck/build do app e web pelos scripts existentes, testes do domínio afetado com um worker e os evals a partir de `app/`:

```bash
./node_modules/.bin/vitest run --config harness/evals/vitest.config.ts --maxWorkers=1
./node_modules/.bin/tsc --noEmit -p harness/evals/tsconfig.json
```

T004 registra comandos concretos de firewall, proxy/captura e inspeção de DNS compatíveis com o ambiente escolhido; não apresentar um manifesto YAML como prova de bloqueio. T009 observa destinos dos processos e do browser, executa tentativa proibida e verifica saída autorizada de negócio. Assegurar que captura e configuração se referem ao mesmo build e namespace de rede. UI passa por auditoria com GPU física antes/depois e critérios da A6. Testes pesados e builds são sequenciais.

## Rollout manual

Concluir 0030, escolher primeira combinação por viabilidade, declarar manifesto, montar instalação descartável e avaliar. Falha de isolamento bloqueia a oferta do modo privado; não é resolvida trocando o nome na UI. Documentar recursos, custos e limitações antes de permitir um piloto real. Instalação de cliente, compra de infraestrutura e produção precisam de escopo próprio; esta spec não as executa automaticamente.

Reversão preserva ledger, política e restrições de saída. Atualizações seguem versões de pacote e procedimentos testados; não reativar fallback externo para recuperar disponibilidade. Separar atualizações com rede temporariamente autorizada da operação isolada.

## Desvios de complexidade

Conector e manifesto são necessários para distinguir a localização de dados e inferência. Suporte inicial fica limitado a uma combinação comprovada, sem matriz ampla de plataformas nem fork do produto. O plano de controle externo é opcional e só usa os metadados permitidos.
