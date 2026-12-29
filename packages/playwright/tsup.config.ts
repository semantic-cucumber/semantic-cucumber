import { defineConfig } from 'tsup';
import { rrwebBundleEsbuildPlugin } from '../replay/build/rrweb-bundle-text';

/**
 * A package of its own, so that a back-only project never pulls Playwright. `@playwright/test` stays external, the
 * project's; so does `@semantic-cucumber/system`, imported at run time, of which only one instance may exist.
 */
export default defineConfig({
  entry: { index: 'src/index.ts' },
  format: ['esm', 'cjs'],
  dts: { compilerOptions: { stripInternal: true } },
  clean: true,
  sourcemap: true,
  // `@semantic-cucumber/replay` is bundled, not external: a corpus must not have to install it.
  external: ['@playwright/test', '@semantic-cucumber/system'],
  esbuildPlugins: [rrwebBundleEsbuildPlugin],
});
