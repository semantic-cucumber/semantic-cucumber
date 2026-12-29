import { defineConfig } from 'vitest/config';

import root from '../../vitest.config.ts';

// The plays raise the services' containers on fixed ports: one file at a time.
export default defineConfig({
  ...root,
  test: {
    ...root.test,
    include: ['apps/demo-shop/*/test/report/**/*.mutations.test.ts', 'examples/technical-bench/browser/test/report/**/*.mutations.test.ts', 'examples/technical-bench/test/report/**/*.mutations.test.ts', 'examples/technical-bench/identification/test/report/**/*.mutations.test.ts', 'examples/technical-bench/declaration-forms/test/report/**/*.mutations.test.ts'],
    pool: 'forks',
    fileParallelism: false,
  },
});
