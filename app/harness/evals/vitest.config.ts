// Vitest da frente evals-runner: os testes da frente vivem nesta pasta (e
// em corpus/), fora do include do vitest.config do app e do harness. Rode
// da pasta app/:
//   npx vitest run --config harness/evals/vitest.config.ts --maxWorkers=1
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: dirname(fileURLToPath(import.meta.url)),
  test: {
    include: ['*.test.ts', 'corpus/*.test.ts'],
    // PGlite por tentativa e sockets reais de canal podem passar de 5 s.
    testTimeout: 30_000,
  },
});
