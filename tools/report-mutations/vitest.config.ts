import { defineConfig } from 'vitest/config';

import root from '../../vitest.config';

// The plays raise the services' containers on fixed ports: one file at a time, in one process.
export default defineConfig({
  ...root,
  test: {
    ...root.test,
    include: ['apps/demo-shop/*/test/report/**/*.mutations.test.ts', 'examples/technical-bench/browser/test/report/**/*.mutations.test.ts', 'examples/technical-bench/test/report/**/*.mutations.test.ts'],
    pool: 'forks',
    poolOptions: { forks: { ...root.test?.poolOptions?.forks, singleFork: true } },
    fileParallelism: false,
  },
});
