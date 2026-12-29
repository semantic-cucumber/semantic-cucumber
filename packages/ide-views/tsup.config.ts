import { defineConfig } from 'tsup';
import { pageScriptEsbuildPlugin } from './build/page-script-text';

export default defineConfig({
  entry: { index: 'src/index.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  external: ['@semantic-cucumber/cucumber'],
  esbuildPlugins: [pageScriptEsbuildPlugin],
  loader: { '.css': 'text' },
});
