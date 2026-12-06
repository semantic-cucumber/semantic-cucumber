import { defineConfig } from 'vitest/config';

// Kept apart from the root config: the contract tests need the bench databases up,
// which `npm run test:unit` must never require.
export default defineConfig({
  test: {
    include: ['test/contract/**/*.contract.test.ts'],
  },
});
